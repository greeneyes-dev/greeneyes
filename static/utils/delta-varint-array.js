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

export class DeltaVarintArray {

    /** @type {Uint8Array} */
    #bytes;

    /** @type {number} */
    #count;

    /**
     * Construct a DeltaVarintArray from an array of numbers (ints)
     * @param {Array<number|bigint>} values
     */
    constructor(values = []) {
        this.#count = values.length;

        if (values.length === 0) {
            this.#bytes = new Uint8Array(0);
            return;
        }

        // Convert to 64-bit ints (support >2^32 IDs)
        const sorted = new BigUint64Array(values.map(BigInt));
        DeltaVarintArray.#sortU64(sorted);

        // Compute deltas
        for (let i = sorted.length - 1; i > 0; i--) {
            sorted[i] -= sorted[i - 1];
        }

        // Encode to varints
        const encoded = [];
        for (let i = 0; i < sorted.length; i++) {
            DeltaVarintArray.#encodeVarint(sorted[i], encoded);
        }

        this.#bytes = Uint8Array.from(encoded);
    }

    /** @returns {number} */
    get count () { return this.#count; }

    /** @returns {Uint8Array} */
    get bytes() { return this.#bytes; }

    /** @returns {number} */
    get byteLength() { return this.#bytes.length; }

    /**
     * Converts the delta-varint encoded array into a base64 string
     * @returns {string}
     */
    toBase64() {
        if (this.#bytes.length === 0) return "";
        let bin = "";
        for (let i = 0; i < this.#bytes.length; i++)
            bin += String.fromCharCode(this.#bytes[i]);
        return btoa(bin);
    }

    /**
     * Returns a decoded copy of the delta-varint array as a BigInt array
     * @returns {BigInt[]}
     */
    decode() {
        return DeltaVarintArray.#decode(this.#bytes);
    }

    /**
     * In-place sort for u64 int arrays
     * @param {BigUint64Array} arr
     * @returns {BigUint64Array}
     */
    static #sortU64(arr) {
        // IDEA: Radix sort if JS wasn't so slow with 64bit shifts?
        arr.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        return arr;
    }

    /**
     * Takes the provided integer value, applies varint encoding, and pushes it to the provided output array
     * @param {BigInt} value
     * @param {Array} out
     */
    static #encodeVarint(value, out) {
        let v = value;
        while (v >= 0x80n) {
            out.push(Number((v & 0x7Fn) | 0x80n));
            v >>= 7n;
        }
        out.push(Number(v));
    }

    /**
     * Takes the provided delta-varint encoded bytes and returns a decoded copy as a BigInt array
     * @param {Uint8Array} bytes
     * @return {BigInt[]}
     */
    static #decode(bytes) {
        const out = [];
        let shift = 0n, result = 0n, value = 0n;

        for (let i = 0; i < bytes.length; i++) {
            const byte = BigInt(bytes[i]);
            result |= (byte & 0x7Fn) << shift;

            if ((byte & 0x80n) === 0n) {
                // end of varint
                value += result;
                out.push(value);
                result = 0n;
                shift = 0n;
            }
            else {
                shift += 7n;
            }
        }
        return out;
    }

    /**
     * Converts a base64 encoded string into a delta-varint array instance
     * @param {string} b64
     * @returns {DeltaVarintArray}
     */
    static fromBase64(b64) {
        if (!b64) return new DeltaVarintArray([]);
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const values = DeltaVarintArray.#decode(bytes);
        return new DeltaVarintArray(values);
    }
}
