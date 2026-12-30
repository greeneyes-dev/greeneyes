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

import {DatumCacheStoreNode} from "./datum-cache-store.tree.js";
import {DatumCacheStoreHyperparams} from "./datum-cache-store.hyperparams.js";


export class DatumCacheStoreFlashmap {

    /** Nominal number datum nodes to have in the flash cache when read/write pressure is balanced. */
    static FLASH_MAP_NOMINAL_SIZE = 16384;

    /** The amount of time (ms) required to pass before the flash map can reclaim ownership of its nodes (rollback) */
    static FLASH_MAP_ROLLOVER_COOLDOWN_MS = 2 * 60 * 1000

    /** Min/max clamped read/write ratios. Prevents calculations from going to infinity or zero. */
    static RW_RATIO_CLAMP = [0.001, 1000];;

    /** Computes the nominal flash map size based off the provided read/write ratio */
    static RW_RATIO_TO_FLASH_MAP_SIZE = (x, GAMMA=0.3) => this.FLASH_MAP_NOMINAL_SIZE * ((1 / x) ** GAMMA);

    /** @type {DatumCacheStoreUserMetrics} */
    #sharedUserMetrics;

    /** @type {DatumCacheStoreMemoryLifecycleHandles} */
    #memoryLifecycleHandles;

    /** @type {Map<string, DatumCacheStoreNode | WeakRef<DatumCacheStoreNode>>} */
    #map;

    /** @type {boolean} */
    #isRollingOver;

    /** @type {number|null} */
    #lastRolloverTimestamp;

    /** @returns {number} */
    get size() { return this.#map.size; }

    /** @type {boolean} */
    get isRollingOver() { return this.#isRollingOver; }

    /**
     * @param {DatumCacheStoreUserMetrics} sharedUserMetrics
     * @param {DatumCacheStoreMemoryLifecycleHandles} memoryLifecycleHandles
     */
    constructor(sharedUserMetrics, memoryLifecycleHandles) {
        this.#sharedUserMetrics = sharedUserMetrics;
        this.#memoryLifecycleHandles = memoryLifecycleHandles;
        this.#map = new Map();
        this.#isRollingOver = false;
    }

    /**
     * Checks if a datum node exists for the given datum annotation address.
     * @param {string} datumAnnotAddr
     * @returns {boolean}
     */
    has(datumAnnotAddr) { return this.#map.has(datumAnnotAddr); }

    /**
     * Returns the datum node stored at the given datum annotation address.
     * @param {string} datumAnnotAddr
     * @returns {DatumCacheStoreNode|undefined}
     */
    get(datumAnnotAddr) {
        const val = this.#map.get(datumAnnotAddr);
        if (val instanceof WeakRef) return val.deref();
        return val;
    }

    /**
     * Inserts or updates a datum node at the given datum annotation address.
     * @param {string} datumAnnotAddr
     * @param {DatumCacheStoreNode} datumNode
     * @param {boolean} [isMultiNodal]
     */
    set(datumAnnotAddr, datumNode, isMultiNodal = false) {
        const {alloc, realloc} = this.#memoryLifecycleHandles;
        this.delete(datumAnnotAddr);

        if (this.#isRollingOver) {
            this.#map.set(datumAnnotAddr, new WeakRef(datumNode));
            datumNode.flashAddr = datumAnnotAddr;
            realloc(datumNode);
        } else {
            this.#map.set(datumAnnotAddr, datumNode);
            alloc(datumNode);
        }
    }

    /**
     * Deletes the datum node at the given datum annotation address.
     * @param {string} datumAnnotAddr
     */
    delete(datumAnnotAddr) {
        if (!this.#map.has(datumAnnotAddr)) return;
        const prevRaw = this.#map.get(datumAnnotAddr);
        this.#memoryLifecycleHandles.dealloc(prevRaw)
        this.#map.delete(datumAnnotAddr);
    }

    /** Removes all datum nodes from the flashmap. */
    clear() {
        this.#map.clear();
        this.#memoryLifecycleHandles.rezero(false);
    }

    /**
     * Returns an iterator of [datumAnnotationAddress, datumNode] pairs.
     * @returns {Iterator<[string, DatumCacheStoreNode|WeakRef<DatumCacheStoreNode>]>}
     */
    entries() { return this.#map.entries(); }

    /**
     * Returns an iterator of datum annotation addresses.
     * @returns {Iterator<string>}
     */
    keys() { return this.#map.keys(); }

    /**
     * Returns an iterator of datum nodes.
     * @returns {Iterator<DatumCacheStoreNode|WeakRef<DatumCacheStoreNode>>}
     */
    values() { return this.#map.values(); }

    /**
     * Convenience function for `rollIfNeeded()` that only rolls the cache over (not back)
     * @param {boolean} [force]
     */
    rolloverIfNeeded(force=false) {
        if (this.#isRollingOver) return;
        this.rollIfNeeded(force);
    }

    /**
     * Convenience function for `rollIfNeeded()` that only rolls the cache back (not over)
     * @param {boolean} [force]
     */
    rollbackIfNeeded(force=false) {
        if (!this.#isRollingOver) return;
        this.rollIfNeeded(force);
    }

    /**
     * Checks whether this flashmap should roll over (hand off the ownership of its data/contents)
     * or roll back (resume normal use, retain sole ownership of its data/contents)
     * based on current read/write pressure and cooldown state.
     *
     * - **Rollover:** Happens when write pressure is high or forced. Moves all datum nodes from
     *   the flash map into the node ingress buffer, replaces strong refs with weak refs, and
     *   gives ownership to the KD tree.
     * - **Rollback:** Happens once things calm down and the cooldown has passed. Restores
     *   normal flash behavior so new nodes are stored directly again.
     *
     * A forced call skips all checks and flips the current mode immediately.
     * @param {boolean} [force]
     */
    rollIfNeeded(force=false) {
        if (!this.#map.size) return;

        const um = this.#sharedUserMetrics;
        const {realloc, rezero} = this.#memoryLifecycleHandles;

        if (!force) {
            const [rwrMin, rwrMax] = DatumCacheStoreFlashmap.RW_RATIO_CLAMP;
            const rps = um.readsPerSec
            const wps = um.writesPerSec;
            const rwrClamped = Math.min(Math.max(rps / wps, rwrMin), rwrMax);
            const mapSizePref = DatumCacheStoreFlashmap.RW_RATIO_TO_FLASH_MAP_SIZE(rwrClamped);
            let shouldRoll;

            if (!this.#isRollingOver) {
                // ROLLOVER CHECK
                shouldRoll = this.#map.size > mapSizePref;
            } else {
                // ROLLBACK CHECK
                const cooldownDuration = DatumCacheStoreFlashmap.FLASH_MAP_ROLLOVER_COOLDOWN_MS;
                const isCoolingDown = performance.now() - this.#lastRolloverTimestamp < cooldownDuration
                shouldRoll = this.#map.size <= mapSizePref && !isCoolingDown;
            }

            if (!shouldRoll)
                return; // rollover or rollback not needed at this time
        }

        if (!this.#isRollingOver) {
            // ROLLOVER
            for (const [k, v] of this.#map.entries()) {
                if (v instanceof WeakRef) continue;
                v.flashAddr = k;
                realloc(v);
                this.#map.set(k, new WeakRef(v));
            }
            this.#lastRolloverTimestamp = performance.now();
            this.#isRollingOver = true;
        }
        else {
            // ROLLBACK
            this.#lastRolloverTimestamp -= DatumCacheStoreHyperparams.FLASH_MAP_ROLLOVER_COOLDOWN_MS;
            this.#isRollingOver = false;
        }
        rezero(true);
    }
}
