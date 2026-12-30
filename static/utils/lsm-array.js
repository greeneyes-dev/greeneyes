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

import {binarySearch} from "./__index__.js";

/**
 * LogStructuredMergeArray
 *
 * A hybrid array designed for ultra-fast append performance (O(1) inserts)
 * and efficient lookups after deferred merging (O(log n) reads).
 *
 * Conceptually similar to an LSM-tree, but flattened into two tiers:
 *   - writeBuffer[] : unsorted append-only array for inserts
 *   - readBuffer[]  : always-sorted array for reads
 *
 * The write buffer is only sorted and merged into the read buffer when
 * queries require a consistent view, amortizing sort costs across batches.
 *
 * @template T
 */
export class LSMArray {

    /** @type {T[]} */
    #readBuffer;
    /** @type {T[]} */
    #writeBuffer;
    /** @type {boolean} */
    #dirty;
    /** @type {boolean} */
    #allowDuplicates;
    /** @type {(a: T, b: T) => number} */
    #comparator;

    /**
     * Returns the total number of unique (or total if duplicates allowed) items.
     * @returns {number}
     */
    get size() { return this.#readBuffer.length + this.#writeBuffer.length; }

    /**
     * @param {object} [opts]
     * @param {boolean} [opts.allowDuplicates=false]
     * @param {(a: T, b: T) => number} [opts.compareFn]
     */
    constructor({ allowDuplicates = false, compareFn = LSMArray.defaultCompare } = {}) {
        this.#readBuffer = [];
        this.#writeBuffer = [];
        this.#dirty = false;
        this.#allowDuplicates = allowDuplicates;
        this.#comparator = compareFn;
    }

    /**
     * Appends an item to the write buffer (O(1))
     * @param {T} value
     */
    insert(value) {
        this.#writeBuffer.push(value);
        this.#dirty = true;
    }

    /**
     * Removes the provided values from the LSMArray
     * @param {Array<T>} values
     */
    remove(values) {
        if (!Array.isArray(values) || values.length === 0) return;
        this.mergeBuffers();

        const rb = this.#readBuffer;
        const blacklist = values.toSorted(this.#comparator);
        const out = [];
        let i = 0; let j = 0;

        while (i < rb.length && j < blacklist.length) {
            const cmp = this.#comparator(rb[i], blacklist[j]);

            // Keep, rb advance
            if (cmp < 0) out.push(rb[i++]);
            // Blacklist advance
            else if (cmp > 0) j++;
            // Discard, rb advance, blacklist advance
            else { i++; j++; }
        }

        // Append remaining values not in removal list
        while (i < rb.length) out.push(rb[i++]);

        // Update read buffer
        this.#readBuffer = out;
    }


    /**
     * Merges write buffer into read buffer if dirty (O(n + m log m))
     */
    mergeBuffers() {
        if (!this.#dirty || this.#writeBuffer.length === 0) return;

        // Sort write buffer
        const wb = this.#writeBuffer;
        wb.sort(this.#comparator);

        // Merge (and optionally dedupe) into read buffer
        const rb = this.#readBuffer;
        const merged = [];
        let i = 0, j = 0;
        let prev = undefined;

        while (i < rb.length || j < wb.length) {
            const a = rb[i];
            const b = wb[j];
            let next;

            if (i >= rb.length) next = wb[j++];
            else if (j >= wb.length) next = rb[i++];
            else if (this.#comparator(a, b) <= 0) next = rb[i++];
            else next = wb[j++];

            if (this.#allowDuplicates || next !== prev) {
                merged.push(next);
                prev = next;
            }
        }

        this.#readBuffer = merged;
        this.#writeBuffer = [];
        this.#dirty = false;
    }


    /**
     * Returns the rank (sorted index) of a value, or -1 if not found.
     * @param {T} value
     * @returns {number}
     */
    rankOf(value) {
        this.mergeBuffers();
        const rank = binarySearch(this.#readBuffer, value);
        return this.#readBuffer[rank] === value ? rank : -1;
    }

    /**
     * Returns the value at the specified rank index.
     * @param {number} index
     * @returns {T|undefined}
     */
    valueAt(index) {
        this.mergeBuffers();
        return this.#readBuffer[index];
    }

    /**
     * Returns a sorted snapshot of all elements (forces merge).
     * @returns {T[]}
     */
    toArray() {
        this.mergeBuffers();
        return [...this.#readBuffer];
    }

    /**
     * Clears all stored values.
     */
    clear() {
        this.#readBuffer = [];
        this.#writeBuffer = [];
        this.#dirty = false;
    }

    /**
     * Default comparator supporting numbers, strings, and dates.
     * @template T
     * @param {T} a
     * @param {T} b
     * @returns {number}
     */
    static defaultCompare(a, b) {
        if (a === b) return 0;
        if (typeof a === "string" && typeof b === "string") return a.localeCompare(b);
        return a < b ? -1 : 1;
    }
}



import {AVLTree} from './avl-tree.js'; // adjust path

/**
 * Utility to format bytes nicely.
 */
function fmtBytes(bytes) {
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (bytes >= 1024 && i < units.length - 1) {
        bytes /= 1024;
        ++i;
    }
    return `${bytes.toFixed(2)} ${units[i]}`;
}

/**
 * Measure memory usage snapshot.
 */
function getMem() {
    const { rss, heapTotal, heapUsed, external, arrayBuffers } = process.memoryUsage();
    return { rss, heapTotal, heapUsed, external, arrayBuffers };
}

/**
 * Print memory diff between two snapshots.
 */
function printMemDiff(before, after, label) {
    console.log(`\n--- ${label} ---`);
    for (const k in before) {
        const diff = after[k] - before[k];
        console.log(`${k.padEnd(14)} ${fmtBytes(after[k])}  Δ${diff >= 0 ? '+' : ''}${fmtBytes(diff)}`);
    }
}

/**
 * Simple timing helper.
 */
function time(label, fn) {
    const t0 = performance.now();
    const result = fn();
    const t1 = performance.now();
    console.log(`${label} took ${(t1 - t0).toFixed(2)} ms`);
    return result;
}


