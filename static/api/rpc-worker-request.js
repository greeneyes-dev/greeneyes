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

// rpc-request.js

export class RpcWorkerRequest {

    // ---------------------------------------------------------------------
    // Static opcode enum (numeric = cheapest over the wire)
    // ---------------------------------------------------------------------

    /** @type {number} */ static OPCODE_ACTOR_CREATE = 0;
    /** @type {number} */ static OPCODE_ACTOR_DESTROY = 1;
    /** @type {number} */ static OPCODE_ACTOR_RPC   = 2;
    /** @type {number} */ static OPCODE_KILL   = 3;

    /**
     * Auto-incrementing global request ID
     * @type {number}
     */
    static #globalReqId = 0;


    // ---------------------------------------------------------------------
    // Instance fields (declared here for IDE/static analysis goodness)
    // ---------------------------------------------------------------------

    /** @type {number} */ reqId;
    /** @type {number} */ opcode;
    /** @type {string | undefined} */ actorId;
    /** @type {string | undefined} */ method;
    /** @type {any[]} */ args;


    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    /**
     * @param {object} opts
     * @param {number} opts.opcode
     * @param {string} [opts.actorId]
     * @param {string} [opts.method]
     * @param {any[]}  [opts.args]
     */
    constructor({ opcode, actorId, method, args = [] }) {
        this.reqId = RpcWorkerRequest.#globalReqId++;
        this.opcode = opcode;
        this.actorId = actorId;
        this.method = method;
        this.args = Array.isArray(args) ? args : [args];

        this.#validate();
    }


    // ---------------------------------------------------------------------
    // Static Factories (clean af)
    // ---------------------------------------------------------------------

    /**
     * Create a new actor instance.
     * @param {any[]} [ctorArgs=[]]
     */
    static create(ctorArgs = []) {
        return new RpcWorkerRequest({
            opcode: RpcWorkerRequest.OPCODE_ACTOR_CREATE,
            args: ctorArgs,
        });
    }

    /**
     * Call a method on an existing actor.
     * @param {string} actorId
     * @param {string} method
     * @param {any[]} [args=[]]
     */
    static call(actorId, method, args = []) {
        return new RpcWorkerRequest({
            opcode: RpcWorkerRequest.OPCODE_ACTOR_RPC,
            actorId,
            method,
            args,
        });
    }

    /**
     * Destroy an actor instance.
     * @param {string} actorId
     */
    static destroy(actorId) {
        return new RpcWorkerRequest({
            opcode: RpcWorkerRequest.OPCODE_ACTOR_DESTROY,
            actorId,
            args: [],
        });
    }

    /**
     * Kill the worker thread.
     */
    static kill() {
        return new RpcWorkerRequest({
            opcode: RpcWorkerRequest.OPCODE_KILL,
            args: [],
        });
    }


    // ---------------------------------------------------------------------
    // Internal validation
    // ---------------------------------------------------------------------

    /** @private */
    #validate() {
        if (typeof this.opcode !== "number") {
            throw new Error(`RPCRequest: opcode must be numeric`);
        }

        const valid = [
            RpcWorkerRequest.OPCODE_ACTOR_CREATE,
            RpcWorkerRequest.OPCODE_ACTOR_CALL,
            RpcWorkerRequest.OPCODE_ACTOR_DESTROY,
            RpcWorkerRequest.OPCODE_KILL
        ];

        if (!valid.includes(this.opcode)) {
            throw new Error(`RPCRequest: invalid opcode '${this.opcode}'`);
        }

        // Actor ID required except for kill and create
        if (this.opcode === RpcWorkerRequest.OPCODE_ACTOR_DESTROY && !this.actorId)
            throw new Error(`RPCRequest: opcode=${this.opcode} requires actorId`);
        if (this.opcode === RpcWorkerRequest.OPCODE_ACTOR_RPC && !this.actorId)
            throw new Error(`RPCRequest: opcode=${this.opcode} requires actorId`);


        // Method name required for CALL
        if (this.opcode === RpcWorkerRequest.OPCODE_ACTOR_RPC &&
            (typeof this.method !== "string" || !this.method)) {
            throw new Error(`RPCRequest: CALL requests must include 'method'`);
        }
    }
}
