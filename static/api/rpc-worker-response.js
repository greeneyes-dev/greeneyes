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

// rpc-response.js

export class RpcWorkerResponse {

    // ---------------------------------------------------------------------
    // Instance fields
    // ---------------------------------------------------------------------

    /** @type {number} */ reqId;
    /** @type {any | undefined} */ result;
    /** @type {string | undefined} */ error;


    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    /**
     * @param {object} opts
     * @param {number} opts.reqId
     * @param {any}   [opts.result]
     * @param {string} [opts.error]
     */
    constructor({ reqId, result, error }) {
        this.reqId = reqId;
        this.result = result;
        this.error = error;

        this.#validate();
    }


    // ---------------------------------------------------------------------
    // Static factory helpers
    // ---------------------------------------------------------------------

    /**
     * Successful response.
     * @param {number} reqId
     * @param {any} result
     * @returns {RpcWorkerResponse}
     */
    static success(reqId, result) {
        return new RpcWorkerResponse({ reqId, result });
    }

    /**
     * Error response.
     * @param {number} reqId
     * @param {string | Error} err
     * @returns {RpcWorkerResponse}
     */
    static failure(reqId, err) {
        const msg = err instanceof Error ? (err.message || String(err)) : String(err);
        return new RpcWorkerResponse({ reqId, error: msg });
    }


    // ---------------------------------------------------------------------
    // Validation
    // ---------------------------------------------------------------------

    /** @private */
    #validate() {
        if (typeof this.reqId !== "number") {
            throw new Error(`RPCResponse: invalid reqId '${this.reqId}'`);
        }

        const hasResult = this.result !== undefined;
        const hasError = this.error !== undefined;

        if (hasResult && hasError) {
            throw new Error(`RPCResponse: cannot contain both result and error`);
        }

        if (!hasResult && !hasError) {
            throw new Error(`RPCResponse: must contain either result or error`);
        }
    }
}
