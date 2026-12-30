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
 * RingBufferQueue
 *
 * A high-performance circular buffer queue with O(1) enqueue/dequeue.
 * Backed by a single power-of-two-sized array; capacity doubles as needed.
 *
 * @template T
 */
export class RingBufferQueue {
    /** @type {Array<T|undefined>} */
    #arr;
    /** @type {number} */
    #mask;
    /** @type {number} */
    #head = 0;
    /** @type {number} */
    #tail = 0;

    /**
     * @param {number} [initialPow2=10]
     */
    constructor(initialPow2 = 10) {
        this.#arr = new Array(1 << initialPow2);
        this.#mask = this.#arr.length - 1;
    }

    /**
     * Enqueues an element
     * @param {T} x
     * @returns {void}
     */
    push(x) {
        this.#arr[this.#tail & this.#mask] = x;
        this.#tail++;
        if (this.#tail - this.#head > this.#arr.length) this.#grow();
    }

    /**
     * Dequeues the next element
     * @returns {T|undefined}
     */
    shift() {
        if (this.#tail === this.#head) return undefined;
        const val = this.#arr[this.#head & this.#mask];
        this.#head++;
        return val;
    }

    /**
     * Current queue size
     * @returns {number}
     */
    get size() {
        return this.#tail - this.#head;
    }

    /**
     * Doubles buffer capacity
     * @private
     * @returns {void}
     */
    #grow() {
        const old = this.#arr;
        const newLen = old.length * 2;
        /** @type {Array<T|undefined>} */
        const newArr = new Array(newLen);
        for (let i = 0; i < old.length; i++)
            newArr[i] = old[(this.#head + i) & this.#mask];
        this.#arr = newArr;
        this.#mask = newLen - 1;
        this.#tail = old.length;
        this.#head = 0;
    }
}