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

// @ts-check

import {GeelException, GeelCore} from "./geel-core.js";
import {Datum} from "../objs/datum.js";
import {SubscriptionInfo} from "../api/ws-server-message.js";
import {mapTensor} from "../utils/tensor-ops.js";

export class SubscriptionAdapter {

    /** @type {number} */
    static #globalSubscriptionCount = 0;

    /** @type {SubscriptionInfo} */
    info;

    /**
     * Map for keeping track of any cache that may be needed by functions in the expression
     * @type {Map<number, unknown>}
     */
    cacheLedger;

    /** @type {string} */
    #statusReadout;

    /** @type {number} */
    #msgCount = 0;

    /** @type {(data: Datum|Datum[]) => TelemetryDataTensor} */
    #inputFn;

    /** @type {TelemetryDataTensor|null} */
    #expectedOutput;

    /** @type {(data: TelemetryDataTensor | null, inferenceError: Error | null) => void} */
    outputFn;

    /** @type {(status: string) => void} */
    onStatusReadoutUpdate;

    /** @returns {TelemetryDataTensor|null} */
    get expectedOutput() { return this.#expectedOutput; }

    /**
     * @constructor
     * @param {Array<Array<string>>} filters
     * @param {string | number} orderBy
     * @param {boolean} [descending=false]
     */
    constructor(filters, orderBy, descending=false) {
        this.info = new SubscriptionInfo(
            ++SubscriptionAdapter.#globalSubscriptionCount,
            [],
            '',
            orderBy,
            filters,
            false
        );
        this.cacheLedger = new Map();
    }

    /**
     * Builds the provided expression (in-place - modifies subscription adapter properties)
     * @param {string} expression
     * @throws {Error}
     */
    build(expression) {
        this.setStatusReadout("BUILDING...");
        this.cacheLedger = new Map();
        this.#msgCount = 0;

        try {
            const parsedExpComponents = GeelCore.runtime.evaluate(expression);

            const subChans = parsedExpComponents.resolvedVars
                .flat()
                .map(x => x instanceof Datum ? x.channel : '')
                .filter(x => x !== '');

            const buildContext = {cacheLedger: this.cacheLedger, filters: this.info.filters};
            const {inferenceFn, testOutput} = GeelCore.runtime.transpile(buildContext, parsedExpComponents);
            this.#inputFn = inferenceFn;
            this.#expectedOutput = Object.freeze(testOutput);
            this.info.channels = Array.from(new Set(subChans));
        }
        catch (e) {
            this.setStatusReadout('')
            throw e;
        }
    }

    /**
     * Pipes telemetry data input(s) through the input/process function then passes the result to the output handler
     * @param {Datum[]} data
     */
    pipeTelemetryData(data) {
        if (this.__pipeTelemetryData__idleTimeoutId != null)
            clearTimeout(this.__pipeTelemetryData__idleTimeoutId);

        this.setStatusReadout(`RECV (${++this.#msgCount})`, true);

        try {
            const output = this.#inputFn(data);
            if (this.outputFn) this.outputFn(output, null);
        }
        catch (e) {
            // An inference time error occurred. Cancel this subscription, and pass the error to the output function
            if (this.outputFn) this.outputFn(null, e);
        }

        this.__pipeTelemetryData__idleTimeoutId = setTimeout(() => {
            this.setStatusReadout("IDLE");
        }, 1000 * 32);
    }

    /**
     * Updates the status read-out of the adapter.
     * Ensures at least N ms between calls to `_onStatusReadoutUpdate` and only uses queueing and timeouts when needed
     * @param {string} status
     * @param {boolean} [force=false]
     */
    setStatusReadout(status, force= false) {
        const status_interval_ms = 200;
        const max_queue_len = 16;

        this.#statusReadout = status;

        // Initialize state (only when used)
        if (!this.__setStatus_lastUpdate) this.__setStatus_lastUpdate = 0;
        if (!this.__setStatus_queue) this.__setStatus_queue = [];

        const now = Date.now();
        const timeSinceLastUpdate = now - this.__setStatus_lastUpdate;

        // If enough time has passed, or force is enabled, fire immediately
        if (force || (timeSinceLastUpdate >= status_interval_ms && this.__setStatus_queue.length === 0)) {
            this.__setStatus_lastUpdate = now;
            if (force) this.__setStatus_queue = [];
            if (this.onStatusReadoutUpdate) this.onStatusReadoutUpdate(status);
            return;
        }

        // If queueing this item will exceed the max queue length, drop this status update
        else if (this.__setStatus_queue.length + 1 > max_queue_len)
            return;

        // Queue the status
        this.__setStatus_queue.push(status);

        // If a processor is already running, just queue and return
        if (this.__setStatus_timer) return;

        // Start the queue processor
        const processQueue = () => {
            if (this.__setStatus_queue.length === 0) {
                this.__setStatus_timer = null;
                return;
            }

            const nextStatus = this.__setStatus_queue.shift();
            this.__setStatus_lastUpdate = Date.now();

            if (this.onStatusReadoutUpdate && nextStatus != null) this.onStatusReadoutUpdate(nextStatus);

            // Schedule next if queue still has items
            if (this.__setStatus_queue.length > 0) {
                this.__setStatus_timer = setTimeout(processQueue, status_interval_ms);
            } else {
                this.__setStatus_timer = null;
            }
        };

        // Schedule first processing pass after remaining cooldown
        const wait = Math.max(0, status_interval_ms - timeSinceLastUpdate);
        this.__setStatus_timer = setTimeout(processQueue, wait);
    }

}


