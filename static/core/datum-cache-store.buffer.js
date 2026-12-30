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

import {DatumCacheStoreHyperparams} from "./datum-cache-store.hyperparams.js";
import {shuffleArrayInPlace} from "../utils/__index__.js";

export class DatumCacheStoreBuffer {

    /** @type {DatumCacheStoreUserMetrics} */
    #sharedUserMetrics;

    /** @type {DatumCacheStoreMemoryLifecycleHandles} */
    #memoryLifecycleHandles;

    /** @type {DatumCacheStoreNode[]} */
    #data;

    /** @type {number} */
    get length() { return this.#data.length; }

    /**
     * @param {DatumCacheStoreUserMetrics} sharedUserMetrics
     * @param {DatumCacheStoreMemoryLifecycleHandles} memoryLifecycleHandles
     */
    constructor(sharedUserMetrics, memoryLifecycleHandles) {
        this.#sharedUserMetrics = sharedUserMetrics;
        this.#memoryLifecycleHandles = memoryLifecycleHandles;
        this.#data = [];
    }

    /**
     * Appends the provided node to the buffer
     * @param {KDNode<Datum>} node
     */
    push(node) {
        this.#data.push(node);
        this.#memoryLifecycleHandles.alloc(node);
    }

    /**
     * Flushes the datum nodes in the buffer into the reallocation target or the deallocation target,
     * then calls the finalize target to perform any cleanup or finalization logic.
     * This logic only happens if needed or forced
     * @param {boolean} [force]
     */
    flushIfNeeded(force=false) {
        const um = this.#sharedUserMetrics;
        const {realloc, dealloc, rezero} = this.#memoryLifecycleHandles;

        if (!force) {
            const [rwrMin, rwrMax] = DatumCacheStoreHyperparams.RW_RATIO_CLAMP;
            const rps = um.readsPerSec
            const wps = um.writesPerSec;
            const rwrClamped = Math.min(Math.max(rps / wps, rwrMin), rwrMax);
            const bufSizePref = DatumCacheStoreHyperparams.RW_RATIO_TO_INGRESS_BUFFER_SIZE(rwrClamped);
            const shouldFlush = this.#data.length > bufSizePref;

            if (!shouldFlush)
                return; // flush not needed at this time
        }

        // Shuffle the nodes in the buffer to try and achieve a more tree friendly insert order
        shuffleArrayInPlace(this.#data);

        for (const node of this.#data) {
            if (node.deleted !== true) realloc(node);
            else dealloc(node);
        }

        // Use io pressure to check if it is worth keeping the capacity of this buffer when clearing
        const ioPressure = um.readsPerSec + um.writesPerSec;
        if (ioPressure >= 1) this.#data.length = 0;
        else this.#data = [];

        rezero(true);
    }

    /**
     * Removes nodes marked as deleted from the buffer and deallocates them
     */
    clean() {
        /** @type {DatumCacheStoreNode[]} */
        const temp = [];
        while (this.#data.length > 0) {
            const node = this.#data[this.#data.length - 1];
            if (node.deleted === true) this.#memoryLifecycleHandles.dealloc(node);
            else temp.push(node);
            this.#data.pop();
        }
        this.#data = temp;
    }

    /**
     * Returns an iterator over the nodes currently stored in the buffer
     * @returns {Iterator<DatumCacheStoreNode>}
     */
    iterator() {
        return this.#data[Symbol.iterator]();
    }

    /**
     * Clears all datum nodes from the buffer
     */
    clear() {
        this.#data = [];
        this.#memoryLifecycleHandles.rezero(false);
    }

}