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
 * @typedef {object} BaseWorkerRPCRequest
 * @property {number} id                  - Unique request identifier
 * @property {string} [actorId]           - Actor identifier
 * @property {boolean} [create]           - Create a new actor
 * @property {boolean} [destroy]          - Destroy an existing actor
 * @property {boolean} [shutdown]         - Shut down the worker
 * @property {string} [method]            - Method to invoke on actor
 * @property {any[]}  [args]              - Method arguments
 * @property {any[]}  [ctorArgs]          - Constructor arguments
 */

/**
 * @typedef {object} BaseWorkerRPCResponse
 * @property {number} id
 * @property {any} [result]
 * @property {string} [error]
 */

/**
 * Abstract base class for all worker runtimes.
 *
 * Each worker hosts multiple actors of `BaseClass`, identified by `actor`
 * IDs provided by the remote proxy. All RPC requests sent from the main thread
 * are routed here and dispatched to the appropriate actor.
 */
export class BaseWorker {

    /** @type {Map<string, any>} */
    #actors;

    /** @type {boolean} */
    #isShuttingDown = false;

    /** @type {{onRpcMsg: (e: MessageEvent<BaseWorkerRPCRequest>) => void
     *          onRpcMsgError: (e: MessageEvent<BaseWorkerRPCRequest>) => void
     *          onClose: () => void}} */
    #boundedHandlers;

    /**
     * Construct a new worker runtime and bind message listeners.
     * Throws if the concrete worker did not define `static BaseClass`.
     *
     */
    constructor() {
        if (!this.constructor.BaseClass) {
            throw new Error(
                `${this.constructor.name} must define static BaseClass`
            );
        }

        this.#actors = new Map();

        this.#boundedHandlers = {
            onRpcMsg: (e) => this.#onRpcMsg(e),
            onRpcMsgError: (e) => this.#onRpcMsgError(e),
            onClose: () => this.onClose()
        }

        addEventListener("message", this.#boundedHandlers.onRpcMsg);
        addEventListener("messageerror", this.#boundedHandlers.onRpcMsgError);
        addEventListener("close", this.#boundedHandlers.onClose);
    }

    // -------------------------------------------------------------------------
    // Message Handling
    // -------------------------------------------------------------------------

    /**
     * Primary RPC router invoked for every message from the main thread.
     * Determines which internal handler to call based on the request flags.
     * @param {MessageEvent<BaseWorkerRPCRequest>} msg
     */
    async #onRpcMsg(msg) {
        if (this.#isShuttingDown) return;
        const req = msg.data;

        if (!this.#validateRpcReq(req)) {
            postMessage({ id: req?.id, error: "Invalid RPC request" });
            return;
        }

        if (req.shutdown) {
            await this.#shutdown(req.id);
            return;
        }

        if (req.create) {
            await this.#createActor(req);
            return;
        }

        if (req.destroy) {
            await this.#destroyActor(req);
            return;
        }

        if (req.method) {
            await this.#callMethod(req);
            return;
        }

        postMessage({ id: req.id, error: "Malformed request" });
    }

    /**
     * Validate the basic shape of the incoming RPC messages.
     * @param {BaseWorkerRPCRequest} req
     * @returns {boolean}
     */
    #validateRpcReq(req) {
        if (!req || typeof req.id !== "number") return false;
        if (req.create && typeof req.actorId !== "string") return false;
        if (req.destroy && typeof req.actorId !== "string") return false;
        if (req.method && typeof req.method !== "string") return false;

        return true;
    }

    // -------------------------------------------------------------------------
    // Actor Management
    // -------------------------------------------------------------------------

    /**
     * Create a new actor inside the worker.
     * @param {BaseWorkerRPCRequest} req
     */
    async #createActor(req) {
        const { id, actorId, ctorArgs = [] } = req;
        const BaseClass = this.constructor.BaseClass;

        try {
            const actor = new BaseClass(...ctorArgs);
            this.#actors.set(actorId, actor);
            this.onActorCreated(actorId, actor);
            postMessage({ id, result: true });
        } catch (err) {
            postMessage({ id, error: err?.message ?? String(err) });
        }
    }

    /**
     * Destroy an existing actor inside the worker.
     * @param {BaseWorkerRPCRequest} req
     */
    async #destroyActor(req) {
        const { id, actorId } = req;
        this.#actors.delete(actorId);
        postMessage({ id, result: true });
    }

    // -------------------------------------------------------------------------
    // Method Invocation
    // -------------------------------------------------------------------------

    /**
     * Invoke a method on an existing actor.
     * @param {BaseWorkerRPCRequest} req
     */
    async #callMethod(req) {
        const { id, actorId, method, args = [] } = req;
        const actor = this.#actors.get(actor);

        if (!actor) {
            postMessage({ id, error: `Actor '${actor}' not found` });
            return;
        }

        const fn = actor[method];
        if (typeof fn !== "function") {
            postMessage({ id, error: `No method '${method}' on actor` });
            return;
        }

        try {
            this.onBeforeCall(actor, method, args);
            const result = await fn.apply(actor, args);
            this.onAfterCall(actor, method, result);
            postMessage({ id, result });
        } catch (err) {
            postMessage({ id, error: err?.message ?? String(err) });
        }
    }

    // -------------------------------------------------------------------------
    // Shutdown & Errors
    // -------------------------------------------------------------------------

    /**
     * Shut down the worker, clear all actors, and unbind listeners.
     * @param {number} id
     */
    async #shutdown(id) {
        this.#isShuttingDown = true;
        await this.onShutdown();
        this.#actors.clear();
        postMessage({ id, result: true });
        close();
        removeEventListener("message", this.#boundedHandlers.onRpcMsg);
        removeEventListener("messageerror", this.#boundedHandlers.onRpcMsgError);
        removeEventListener("close", this.#boundedHandlers.onClose);
    }

    /**
     * Fired when the worker receives a malformed postMessage().
     * @param {MessageEvent} event
     */
    #onRpcMsgError(event) {
        console.error("Worker received malformed message:", event);
    }

    // -------------------------------------------------------------------------
    // Lifecycle Hooks (override if needed)
    // -------------------------------------------------------------------------

    /**
     * Called when a new actor is created inside the worker.
     * @param {string} actorId
     * @param {any} actor
     */
    onActorCreated(actorId, actor) {}

    /**
     * Called immediately before invoking a method on an actor.
     * @param {string} actorId
     * @param {string} methodName
     * @param {any[]} args
     */
    onBeforeCall(actorId, methodName, args) {}

    /**
     * Called immediately after invoking a method on an actor.
     * @param {string} actorId
     * @param {string} methodName
     * @param {any} result
     */
    onAfterCall(actorId, methodName, result) {}

    /**
     * Called during worker shutdown before all actors are cleared.
     */
    async onShutdown() {}

    /**
     * Called when the worker global scope is closed.
     */
    onClose() {}
}
