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

import {AxisDescriptorType} from "../enums/axis-descriptor-type.js";
import {LSMArray} from "../utils/lsm-array.js";

/**
 * DatumCacheStoreAxesTranslator
 *
 * Builds translators that define how raw axis values are mapped to coordinate-space
 * values and internal indices (for KD-trees, FlashMaps, etc.).
 *
 * Each translator encapsulates its own data structures and semantics.
 * @abstract
 */
export class DatumCacheStoreAxesTranslator {
    /**
     * Builds and returns a translator based on an axis descriptor.
     * @param {AxisDescriptorType.Value} descriptor
     * @returns {DatumCacheStoreAxesTranslator}
     */
    static from(descriptor) {
        switch (true) {
            case descriptor.equals(AxisDescriptorType.RANK_ORDER): return new RankOrderTranslator();
            case descriptor.equals(AxisDescriptorType.INSERT_ORDER): return new InsertOrderTranslator();
            default: return undefined;
        }
    }

    /**
     * Returns the coordinate-space value corresponding to a given raw value.
     * @abstract
     * @param {KDNodeComparableType} value
     * @returns {KDNodeComparableType}
     * @throws {Error}
     */
    coordOf(value) {
        throw new Error('coordOf() must be implemented by subclass');
    }

    /**
     * Returns the coordinate-space value at a given index.
     * @abstract
     * @param {number} index
     * @returns {KDNodeComparableType}
     * @throws {Error}
     */
    coordAt(index) {
        throw new Error('coordAt() must be implemented by subclass');
    }

    /**
     * Returns the raw value stored at the given index.
     * @abstract
     * @param {number} index
     * @returns {KDNodeComparableType}
     * @throws {Error}
     */
    valueAt(index) {
        throw new Error('valueAt() must be implemented by subclass');
    }

    /**
     * Returns the index corresponding to the given raw value.
     * @abstract
     * @param {KDNodeComparableType} value
     * @returns {number}
     * @throws {Error}
     */
    indexOfValue(value) {
        throw new Error('indexOfValue() must be implemented by subclass');
    }

    /**
     * Returns the index corresponding to the given coordinate-space value.
     * @abstract
     * @param {KDNodeComparableType} coord
     * @returns {number}
     * @throws {Error}
     */
    indexOfCoord(coord) {
        throw new Error('indexOfCoord() must be implemented by subclass');
    }

    /**
     * Inserts a raw value into the translator’s underlying mapping.
     * @abstract
     * @param {KDNodeComparableType} value
     * @returns {void}
     * @throws {Error}
     */
    insert(value) {
        throw new Error('insert() must be implemented by subclass');
    }

    /**
     * Deletes a set of coordinates from the translator’s underlying mapping.
     * @abstract
     * @param {KDNodeComparableType[]} coords
     * @returns {void}
     * @throws {Error}
     */
    delete(coords) {
        throw new Error('delete() must be implemented by subclass');
    }

    /**
     * Clears all internal data structures maintained by the translator.
     * @abstract
     * @throws {Error}
     */
    clear() {
        throw new Error('clear() must be implemented by subclass');
    }
}

/**
 * RankOrderTranslator
 *
 * Provides rank-based mapping of values via a lightweight LSMArray.
 */
class RankOrderTranslator extends DatumCacheStoreAxesTranslator {
    constructor() {
        super();
        this._lsmArr = new LSMArray();
    }

    coordOf(value) { return value; }
    coordAt(index) { return this._lsmArr.valueAt(index); }
    valueAt(index) { return this._lsmArr.valueAt(index); }

    indexOfValue(value) {
        const rank = this._lsmArr.rankOf(value);
        return rank > -1 ? rank : undefined;
    }

    indexOfCoord(coord) {
        const rank = this._lsmArr.rankOf(coord);
        return rank > -1 ? rank : undefined;
    }

    insert(value) { this._lsmArr.insert(value); }
    delete(coords) { this._lsmArr.remove(coords); }
    clear() { this._lsmArr.clear(); }
}

/**
 * InsertOrderTranslator
 *
 * Provides sequential index assignment for each inserted value,
 * preserving the order in which values were inserted.
 */
class InsertOrderTranslator extends DatumCacheStoreAxesTranslator {
    constructor() {
        super();
        this._kvMap = new Map(); // index → value
        this._vkMap = new Map(); // value → index
    }

    coordOf(value) { return this._vkMap.get(value); }
    coordAt(index) { return this._vkMap.get(this._kvMap.get(index)); }
    valueAt(index) { return this._kvMap.get(index); }
    indexOfValue(value) { return this._vkMap.get(value); }
    indexOfCoord(coord) { return this._vkMap.get(this._kvMap.get(coord)); }

    insert(value) {
        const i = this._vkMap.has(value) ? this._vkMap.get(value) : this._vkMap.size;
        this._vkMap.set(value, i);
        this._kvMap.set(i, value);
    }

    delete(coords) { void 0; /* intentionally no-op — cannot delete insert-order mappings */ }

    clear() {
        this._kvMap.clear();
        this._vkMap.clear();
    }
}
