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

export { UrlHelper } from './url-helper.js';
export * as _ from './extensions.js';
export * as TensorOps from './tensor-ops.js'
export { Trie } from "./trie.js";
export { ArgParser } from "./arg-parser.js";
export { AVLTree } from "./avl-tree.js";


/**
 *
 * @param htmlString
 * @returns {NodeListOf<Node>}
 */
export function parseHTMLString (htmlString) {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = htmlString;
    return wrapper.childNodes;
}

/**
 * Uses canvas.measureText to compute and return the rel_width of the given text of given font in pixels.
 * @param {String} text The text to be rendered.
 * @param {String} font The css font descriptor that text is to be rendered with (e.g. "bold 14px verdana").
 * @see https://stackoverflow.com/questions/118241/calculate-text-width-with-javascript/21015393#21015393
 */
export function getTextWidth(text, font) {
    const canvas = getTextWidth.canvas || (getTextWidth.canvas = document.createElement("canvas"));
    const context = canvas.getContext("2d");
    context.font = font;
    const metrics = context.measureText(text);
    return metrics.width;
}

/**
 * Throttles a function from within itself by tracking state on the provided context object.
 * If called too soon, the function is delayed and will run after the throttle window.
 * @param {object} ctx
 * @param {string} key
 * @param {number} delay
 * @param {() => void} fn
 * @returns {boolean}
 * @example
 * // Inside a method
 * if (!throttleGate(this, '__myThrottle', 50, () => this.myMethod(args))) return;
 * // continue with logic
 */
export function throttleGate(ctx, key, delay, fn) {
    const now = performance.now();

    if (!ctx[key])
        ctx[key] = { lastCall: 0, timeout: null };

    const throttle = ctx[key];
    const timeSinceLast = now - throttle.lastCall;

    if (timeSinceLast < delay) {
        clearTimeout(throttle.timeout);
        throttle.timeout = setTimeout(() => fn(), delay - timeSinceLast);
        return false;
    }

    throttle.lastCall = now;
    return true;
}


/**
 * Assumes array param is sorted, ofc
 * @param {unknown[]} arr
 * @param {unknown} val
 * @param {number} [initMin]
 * @param {number} [initMax]
 * @returns {number}
 */
export function binarySearch(arr, val, initMin, initMax) {
    let min = initMin == null ? 0 : initMin;
    let max = initMax == null ? arr.length - 1 : initMax;

    while (min <= max) {
        let mid = Math.floor(min + (max - min) / 2);
        let midVal = arr[mid];

        if (midVal < val)
            min = mid + 1;
        else if (midVal > val)
            max = mid - 1;
        else
            return mid
    }

    return min
}

/**
 * Rough but V8-calibrated heap footprint estimator (±10 % typical).
 * Fast and cycle-safe. Byte size of object keys is ignored (string internment amortization assumed).
 * @param {*} item
 * @returns {number} bytes
 */
export function estByteSize(item) {
    if (item == null) return 0;

    const stack = [item];
    const seen  = new WeakSet();
    let bytes = 0;

    while (stack.length) {
        const v = stack.pop();
        if (v == null) continue;
        const t = typeof v;

        if (t === "boolean") { bytes += 4; continue; }
        if (t === "number")  { bytes += 8; continue; }
        if (t === "bigint")  { bytes += 8; continue; }
        if (t === "string")  { bytes += 24 + v.length * 2; continue; }
        if (t === "symbol" || t === "function" || t === "undefined") continue;
        if (t !== "object") continue;

        if (seen.has(v)) continue;
        seen.add(v);

        // --- object-like structures ---
        if (ArrayBuffer.isView(v)) {
            bytes += 24 + v.byteLength;
            stack.push(v.buffer);
            continue;
        }
        if (v instanceof ArrayBuffer) { bytes += 24 + v.byteLength; continue; }

        if (Array.isArray(v)) {
            bytes += 24 + v.length * 8;
            for (let i = 0; i < v.length; i++) stack.push(v[i]);
            continue;
        }

        if (v instanceof Map) {
            bytes += 40 + v.size * 16;
            for (const [k, val] of v) stack.push(k, val);
            continue;
        }

        if (v instanceof Set) {
            bytes += 40 + v.size * 8;
            for (const val of v) stack.push(val);
            continue;
        }

        // generic / class object
        bytes += 32;
        const keys = Object.keys(v);
        for (let i = 0; i < keys.length; i++) {
            bytes += 8
            const val = v[keys[i]];
            if (val && typeof val === "object" && !seen.has(val)) stack.push(val);
        }
    }

    return Math.ceil(bytes / 8) * 8;
}

/**
 * Randomizes the provided array in-place using the Durstenfeld shuffle algorithm
 * @param {Array} array
 */
export function shuffleArrayInPlace(array) {
    for (let i = array.length - 1; i > 0; i--) {
        let j = Math.floor(Math.random() * (i + 1));
        let temp = array[i];
        array[i] = array[j];
        array[j] = temp;
    }
}

/**
 * Generates a 53-bit globally unique numeric identifier that is JSON-safe.
 *
 * Bit layout:
 * ```
 * [ 36 bits: elapsed milliseconds since thread start (wraps ~every 2 years) ]
 * [ 17 bits: XOR of per-thread salt and local counter (wraps at 131,072)     ]
 * ```
 *
 * - Thread-local: each thread has its own salt, counter, and clock.
 * - Monotonic within the thread and sortable by creation order.
 * - Both `now` and `localCounter` wrap back to zero when they overflow.
 * - Uses only IEEE-754 safe integer space (≤ 53 bits).
 *
 * @returns {number} A unique 53-bit integer ID.
 */
export function uuidInt53() {
    // Initialize thread-local state lazily
    if (uuidInt53.__salt == null) {
        uuidInt53.__salt = Math.floor(Math.random() * 0x1FFFF); // 17-bit salt
        uuidInt53.__counter = 0;
    }

    // 36-bit ms since thread start (~2.18 years range)
    const now = Math.floor(performance.now()) & 0xFFFFFFFFF; // mask 36 bits

    // 17-bit counter (wraps at 131,072)
    uuidInt53.__counter = (uuidInt53.__counter + 1) & 0x1FFFF;

    // Compose 53-bit ID: [time << 17] | (salt ⊕ counter)
    return (now * 0x20000) + ((uuidInt53.__salt ^ uuidInt53.__counter) & 0x1FFFF);
}



/**
 * TODO: Move this
 * @template {object} T
 * (note: 'deep' is only deep for plain objects and arrays)
 */
export class DeepObservableProxy {
    /**
     * @callback DeepObservableProxyMutationCallback
     * @param {string} propKey
     * @param {unknown} newVal
     * @param {unknown} oldVal
     * @param {string[]} propKeyPath
     * @returns {void}
     */

    /**
     * @type {boolean}
     */
    #isActive;

    /**
     * @type {DeepObservableProxyMutationCallback}
     */
    #onMutation;

    /**
     * @type {WeakMap}
     */
    #wrappedObjs;

    /**
     * @type {T}
     */
    proxy;

    /**
     * @constructor
     * @param {T} target
     * @param {DeepObservableProxyMutationCallback} onMutation
     */
    constructor(target, onMutation) {
        this.#isActive = true;
        this.#onMutation = onMutation;
        this.#wrappedObjs = new WeakMap(); // avoid re-wrapping
        this.proxy = this.#wrap(target);
    }

    #wrap(obj, path = []) {
        // If already wrapped, return the stored version
        if (this.#wrappedObjs.has(obj)) {
            return this.#wrappedObjs.get(obj);
        }

        const handler = {
            get: (target, key) => {
                const val = target[key];
                const proto = val == null ? null : Object.getPrototypeOf(val);
                const isValPlain = proto === Object.prototype || proto === Array.prototype || proto === null;

                if (isValPlain && val != null) {
                    return this.#wrap(val, [...path, key]);
                }
                return val;
            },

            set: (target, key, value) => {
                const oldValue = target[key];
                const fullPath = [...path, key];

                if (oldValue !== value) {
                    const proto = value == null ? null : Object.getPrototypeOf(value);
                    const isValPlain = proto === Object.prototype || proto === Array.prototype || proto === null;

                    if (isValPlain && value != null) {
                        value = this.#wrap(value, fullPath);
                    }

                    target[key] = value;

                    if (this.#isActive) {
                        this.#onMutation?.(key, value, oldValue, fullPath);
                    }
                }

                return true;
            },

            delete: (target, key) => {
                const oldValue = target[key];
                const fullPath = [...path, key];
                const success = delete target[key];

                if (success && this.#isActive) {
                    this.#onMutation?.(key, undefined, oldValue, fullPath);
                }

                return success;
            }
        };

        const proxy = new Proxy(obj, handler);
        this.#wrappedObjs.set(obj, proxy);
        return proxy;
    }

    /**
     * Stops observing and clears internal references to avoid leaks
     */
    teardown() {
        this.#isActive = false;
        this.#onMutation = null;
        this.#wrappedObjs = null;
    }

    /**
     * Returns the raw target. Note: this function is not safe if you want to preserve custom classes and functions
     * @returns {*|*[]}
     */
    getRawTarget() {
        return JSON.parse(JSON.stringify(this.proxy))
    }
}



