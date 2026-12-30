/*
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │                     GREENEYES TELEMETRY SERVER                       │
 * │                   Web Application Component (AGPL)                   │
 * ├──────────────────────────────────────────────────────────────────────┤
 * │ Copyright (C) 2025 Garret Kaye                                       │
 * │                                                                      │
 * │ Licensed under the GNU AGPL v3 or later.                             │
 * │ You may modify and redistribute this work under its terms.           │
 * │                                                                      │
 * │ This software is provided WITHOUT WARRANTY; without even             │
 * │ the implied warranty of MERCHANTABILITY or FITNESS FOR A             │
 * │ PARTICULAR PURPOSE.                                                  │
 * │                                                                      │
 * │ Full license: https://www.gnu.org/licenses/agpl-3.0.html             │
 * ├──────────────────────────────────────────────────────────────────────┤
 * │ SPDX-License-Identifier: AGPL-3.0-or-later                           │
 * └──────────────────────────────────────────────────────────────────────┘
 * @preserve
 */

/**
 * @typedef {'singleton' | 'round-robin' | 'new-thread'} WorkerShareStrategy
 */

/**
 * @typedef {object} ActorRegistryEntry
 * @property {Function} actorClass                        // Actual class the worker instantiates
 * @property {Function} proxyClass                        // Main-thread proxy to return
 * @property {string} workerScript                        // Path to worker script
 * @property {WorkerShareStrategy} shareStrategy          // How to allocate actors
 * @property {number} maxWorkers                          // Hard limit for worker count
 */

/**
 * @typedef {object} WorkerHostRecord
 * @property {Worker} worker                              // The worker instance
 * @property {MessagePort} port                           // Main control port for commands
 * @property {Set<string>} actorIds                       // Set of actors living inside this worker
 * @property {number} load                                // Used for round-robin (approximate)
 */

export class CoreWorkerOrchestrator {

    /**
     * @readonly
     * @type {CoreWorkerOrchestrator}
     */
    static shared = new CoreWorkerOrchestrator();

    /** @type {Map<Function, ActorRegistryEntry>} */
    #registry = new Map();

    /** @type {Map<Function, WorkerHostRecord[]>} */
    #workerPools = new Map();

    /** @type {Map<string, any>} */
    #actorProxies = new Map(); // actorId → proxy instance

    /** @type {number} */
    #nextActorId = 1;

    /**
     * @private
     */
    constructor() {}

    // -------------------------------------------------------------------------
    // REGISTRATION API
    // -------------------------------------------------------------------------

    /**
     * Registers a new Actor type with the orchestrator.
     * @param {Function} actorClass
     * @param {ActorRegistryEntry} entry
     */
    registerActorType(actorClass, entry) {
        if (this.#registry.has(actorClass)) {
            throw new Error(`Actor type already registered: ${actorClass.name}`);
        }
        this.#registry.set(actorClass, entry);
        this.#workerPools.set(actorClass, []);
    }

    // -------------------------------------------------------------------------
    // PUBLIC API: GET ACTOR
    // -------------------------------------------------------------------------

    /**
     * Returns a proxy instance for an actor, creating a worker and/or
     * actor inside a worker if necessary.
     * @template T
     * @param {Function<T>} actorClass
     * @param  {...any} ctorArgs
     * @returns {Promise<T>}
     */
    async getActor(actorClass, ...ctorArgs) {
        const reg = this.#registry.get(actorClass);
        if (!reg) throw new Error(`Actor type not registered: ${actorClass.name}`);

        const pool = this.#workerPools.get(actorClass);

        const workerRecord = this.#allocateWorker(reg, pool);

        const actorId = `a${this.#nextActorId++}`;

        // Create the actor inside the worker
        const creationResult = await this.#callWorker(workerRecord, {
            op: "createActor",
            actorId,
            className: reg.actorClass.name,
            ctorArgs
        });

        if (creationResult?.error) {
            throw new Error(`Failed to create actor: ${creationResult.error}`);
        }

        workerRecord.actorIds.add(actorId);

        // Instantiate proxy
        const proxy = new reg.proxyClass(this, actorId, workerRecord);
        this.#actorProxies.set(actorId, proxy);

        return proxy;
    }

    // -------------------------------------------------------------------------
    // INTERNAL: WORKER ALLOCATION
    // -------------------------------------------------------------------------

    /**
     * Chooses or creates a worker for an actor based on the registry policy.
     * @param {ActorRegistryEntry} reg
     * @param {WorkerHostRecord[]} pool
     * @returns {WorkerHostRecord}
     */
    #allocateWorker(reg, pool) {

        // --- SINGLETON STRATEGY ---
        if (reg.shareStrategy === "singleton") {
            if (pool.length === 0) {
                pool.push(this.#spawnWorker(reg));
            }
            return pool[0];
        }

        // --- NEW-THREAD STRATEGY ---
        if (reg.shareStrategy === "new-thread") {
            const worker = this.#spawnWorker(reg);
            pool.push(worker);
            return worker;
        }

        // --- ROUND ROBIN STRATEGY ---
        if (reg.shareStrategy === "round-robin") {

            // If no workers exist, create one
            if (pool.length === 0) {
                const w = this.#spawnWorker(reg);
                pool.push(w);
                return w;
            }

            // if below max, create new
            if (pool.length < reg.maxWorkers) {
                const w = this.#spawnWorker(reg);
                pool.push(w);
                return w;
            }

            // choose worker with lowest load
            return pool.reduce((best, next) =>
                next.load < best.load ? next : best
            );
        }

        throw new Error(`Unknown share strategy: ${reg.shareStrategy}`);
    }

    // -------------------------------------------------------------------------
    // INTERNAL: SPAWN WORKER
    // -------------------------------------------------------------------------

    /**
     * Creates a new worker and its control port.
     * @param {ActorRegistryEntry} reg
     * @returns {WorkerHostRecord}
     */
    #spawnWorker(reg) {
        const worker = new Worker(reg.workerScript, { type: "module" });

        const channel = new MessageChannel();
        const port = channel.port1;

        // Give port2 to the worker
        worker.postMessage({ op: "init", port: channel.port2 }, [channel.port2]);

        const record = {
            worker,
            port,
            actorIds: new Set(),
            load: 0
        };

        // Worker replies update load
        port.onmessage = (ev) => {
            if (ev.data?.op === "actorLoadUpdate") {
                record.load = ev.data.load;
            }
        };

        return record;
    }

    // -------------------------------------------------------------------------
    // INTERNAL: SEND RPC TO WORKER
    // -------------------------------------------------------------------------

    /**
     * Sends a message to a worker and waits for response.
     * @param {WorkerHostRecord} record
     * @param {any} msg
     * @returns {Promise<any>}
     */
    #callWorker(record, msg) {

        return new Promise((resolve) => {
            const reqId = Math.random() * 1e9;

            const handler = (ev) => {
                if (ev.data?.reqId === reqId) {
                    record.port.removeEventListener("message", handler);
                    resolve(ev.data.payload);
                }
            };

            record.port.addEventListener("message", handler);

            record.port.postMessage({ reqId, ...msg });
        });
    }

}
