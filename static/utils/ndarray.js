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

import {base64ToUint8Array, decodeTypedArray, encodeTypedArray, uint8ArrayToBase64} from "./encode-decode-ops.js";
import {ISerializable} from "../interfaces/i-serializable.js";

/**
 * @implements {ISerializable}
 */
export class NdArray {
    /**
     * @typedef {Int8Array|Uint8Array|Uint8ClampedArray|Int16Array|Uint16Array|Int32Array|
     *           Uint32Array|Float32Array|BigInt64Array|BigUint64Array|Float64Array} TypedArray
     */

    static defaultDType = Float64Array;

    /**
     * @readonly
     * @type {TypedArray}
     */
    data;

    /**
     * @readonly
     * @type {number[]}
     */
    shape;

    /** @type {number[]} */
    #strides;

    /** @returns {number} */
    get length() { return this.shape[0] }

    /**
     * (shape derived element count)
     * @returns {number}
     */
    get elementCount() {
        return this.data.length;
    }

    /**
     * @param {TypedArray} data
     * @param {number[]} shape
     */
    constructor(data, shape) {
        if (!(ArrayBuffer.isView(data))) {
            throw new Error("Data must be a typed array.");
        }

        const total = shape.reduce((a, b) => a * b, 1);
        if (total !== data.length) {
            console.log(total, data.length, data)
            throw new Error("Shape does not match data length.");
        }

        this.data = data;
        this.shape = shape;
        this.#strides = NdArray.#computeStrides(shape);
    }

    /**
     * Calculates the flat index in the buffer for the given multi-dimensional indices. For unspecified dimensions,
     * positions in unspecified dimensions will always be equal to zero
     * @param {number[]} dimIndices (d1, d2, d3... dn)
     * @returns {number}
     */
    #flatIndex(dimIndices) {

        return dimIndices.reduce((acc, idx, dim) => {
            if (idx < 0 || idx >= this.shape[dim])
                throw new Error(`Index ${idx} out of bounds for axis ${dim} with size ${this.shape[dim]}`);

            return acc + idx * this.#strides[dim];
        }, 0);
    }

    /**
     * Converts a flat index into the underlying array to the corresponding multi-dimensional index into the ndarray
     * @param {number} flatIndex
     * @returns {number[]}
     */
    #ndIndex(flatIndex) {
        let index = new Array(this.shape.length);
        let dim = 0;
        let accounted = 0;

        while (dim < this.shape.length) {
            const dimIdx = Math.floor((flatIndex - accounted) / this.#strides[dim]);
            index[dim] = dimIdx;
            accounted += dimIdx * this.#strides[dim];
            dim++;
        }

        return index;
    }

    /**
     * Returns a view (new NdArray) or value (number) based on provided indices
     * @param {...number} indices
     * @returns {NdArray|number}
     */
    get(...indices) {
        if (indices.length > this.shape.length)
            throw new Error(`Too many indices for shape ${this.shape}`);

        const offset = this.#flatIndex(indices);
        const newShape = this.shape.slice(indices.length);

        if (newShape.length === 0)
            return this.data[offset];  // scalar

        const bpe = this.data.BYTES_PER_ELEMENT;
        const subArrLen = newShape.reduce((a, b) => a * b, 1);

        const newData = new this.data.constructor(
            this.data.buffer,
            this.data.byteOffset + offset * bpe,
            subArrLen
        );

        return new NdArray(newData, newShape);
    }

    /**
     * Sets an array or scalar value at given indices
     * @param {...unknown} args - indices followed by value
     */
    set(...args) {
        const value = args.pop();
        const indices = args;

        if (indices.length > this.shape.length)
            throw new Error(`Too many indices for shape ${this.shape}`);

        const offset = this.#flatIndex(indices);

        if (value instanceof NdArray) {
            const targetShape = this.shape.slice(indices.length);

            if (!value.shape.every((x, i) => x === targetShape[i]))
                throw new Error(`Shape mismatch in set(): expected ${targetShape}, got ${value.shape}`);

            // Copy value.data into this.data
            this.data.set(value.data, offset);
        } else if (typeof value === "number" || typeof value === "boolean") {
            if (indices.length !== this.shape.length)
                throw new Error(`Must fully index all dimensions to assign a scalar.`);

            this.data[offset] = value;
        } else {
            throw new Error(`Unsupported value type for set(): ${typeof value}`);
        }
    }

    /**
     * Iterates over NdArray and calls the provided callback at each element
     * @param {(value: number, index: number, array: TypedArray, ndIndex: number[]) => void} traverseFn
     */
    traverse(traverseFn) {
        for (let i = 0; i < this.data.length; i++)
            traverseFn(this.data[i], i, this.data, this.#ndIndex(i));
    }

    /**
     * Maps each element to a new value using the provided function and returns a new NdArray
     * @param {(value: number, index: number, array: TypedArray, ndIndex: number[]) => number} mapFn
     * @returns {NdArray}
     */
    map(mapFn) {
        const out = new this.data.constructor(this.data.length);
        for (let i = 0; i < this.data.length; i++)
            out[i] = mapFn(this.data[i], i, this.data, this.#ndIndex(i));
        return new NdArray(out, this.shape.slice());
    }

    /**
     * Maps each element to a new value using the provided function and returns a flat native array
     * @param {(value: number, index: number, array: TypedArray, ndIndex: number[]) => unknown} mapFn
     * @returns {unknown[]}
     */
    mapToArray(mapFn) {
        const out = new Array(this.data.length);
        for (let i = 0; i < this.data.length; i++)
            out[i] = mapFn(this.data[i], i, this.data, this.#ndIndex(i));
        return out;
    }

    /**
     * Reduces the tensor depth-first across dimensions
     * @param {(acc: number, currentValue: number, index: number, array: TypedArray, ndIndex: number[]) => number} reduceFn
     * @param {number} [initial=undefined]
     * @returns {number|NdArray}
     */
    reduce(reduceFn, initial = undefined) {
        if (this.shape.length === 1)
            return this.data.reduce(reduceFn, initial);

        const stride = this.#strides[this.#strides.length - 2];
        const outerSize = this.data.length / this.shape[this.shape.length - 1];
        const out = new this.data.constructor(outerSize);

        for (let i = 0; i < outerSize; i++) {
            const offset = i * stride;
            const subarray = this.data.subarray(offset, offset + this.shape[this.shape.length - 1]);

            if (initial !== undefined)
                out[i] = subarray.reduce((acc, cv, i, arr) =>
                    reduceFn(acc, cv, i, arr, this.#ndIndex(offset + i)), initial);
            else
                out[i] = subarray.reduce((acc, cv, i, arr) =>
                    reduceFn(acc, cv, i, arr, this.#ndIndex(offset + i)));

        }

        const newShape = this.shape.slice(0, -1);
        return new NdArray(out, newShape);
    }

    /**
     * Reshapes tensor to new shape without copying
     * @param {number[]} newShape
     * @returns {NdArray}
     */
    reshape(newShape) {
        const total = newShape.reduce((a, b) => a * b, 1);

        if (total !== this.data.length)
            throw new Error(`Cannot reshape: total size mismatch.`)

        const view = new NdArray(this.data, newShape);

        view.#strides = NdArray.#computeStrides(newShape)
        return view;
    }

    /**
     * Instance method for fluent broadcast
     * @param {NdArray|number} other
     * @param {(x: number, y: number) => number} opFn
     * @returns {NdArray}
     */
    broadcast(other, opFn) {
        if (typeof other === "number") other = new NdArray(new NdArray.defaultDType([other]), [1]);

        if (!(other instanceof NdArray))
            throw new Error(`Broadcast requires two NdArrays or scalars.`);

        const maxDims = Math.max(this.shape.length, other.shape.length);

        const shapeA = Array(maxDims - this.shape.length).fill(1).concat(this.shape);
        const shapeB = Array(maxDims - other.shape.length).fill(1).concat(other.shape);
        const outShape = [];

        for (let i = 0; i < maxDims; i++) {
            if (shapeA[i] === shapeB[i]) outShape.push(shapeA[i])
            else if (shapeA[i] === 1) outShape.push(shapeB[i]);
            else if (shapeB[i] === 1) outShape.push(shapeA[i]);
            else throw new Error(`Cannot broadcast tensors of shapes ${shapeA} and ${shapeB}`)
        }

        const outElementCount = outShape.reduce((pv, cv) => pv * cv, Math.min(outShape.length, 1));
        const out = new NdArray.defaultDType(outElementCount);

        const outStrides = NdArray.#computeStrides(outShape)
        const aStrides = NdArray.#computeStrides(shapeA)
        const bStrides = NdArray.#computeStrides(shapeB)

        for (let i = 0; i < outElementCount; i++) {
            let index = i;
            let flatAIdx = 0;
            let flatBIdx = 0;

            for (let d = 0; d < maxDims; d++) {
                const stride = outStrides[d];
                const dimSize = outShape[d];
                const idxInDim = Math.floor(index / stride) % dimSize;
                const ia = shapeA[d] === 1 ? 0 : idxInDim;
                const ib = shapeB[d] === 1 ? 0 : idxInDim;
                flatAIdx += ia * aStrides[d];
                flatBIdx += ib * bStrides[d];
                index %= stride;
            }

            out[i] = opFn(this.data[flatAIdx], other.data[flatBIdx]);
        }

        return new NdArray(out, outShape);
    }

    /**
     * Computes the strides needed to walk the flat tensor from a multi-dim view
     * @param {number[]} shape
     * @returns {number[]}
     */
    static #computeStrides(shape) {
        return ((acc) => {
            return Array(shape.length)
                .fill(undefined)
                .map((_, i) => {
                    acc = Math.max(acc * (shape[shape.length - i] ?? 0), 1);
                    return acc
                })
                .reverse()
        })(0)
    }

    /**
     * Broadcasts two tensors (or scalars) to a common shape and performs an element wise operation on between them
     * @param {NdArray|number} a
     * @param {NdArray|number} b
     * @param {(x: number, y: number) => number} opFn
     * @throws {Error}
     * @returns {NdArray|number}
     */
    static broadcast(a, b, opFn) {
        if (typeof a === "number" && typeof b === "number")
            return opFn(a, b);

        if (a instanceof NdArray)
            return a.broadcast(b, opFn);

        if (b instanceof NdArray)
            return b.broadcast(a, opFn);

        throw new Error(`Broadcast requires two NdArrays or scalars.`);
    }

    /**
     * Convenience function that checks if a provided value is an instance of this NdArray class type
     * @param {unknown} val
     * @returns {boolean}
     */
    static isArray(val) {
        return val instanceof this;
    }

    /**
     * Trys to decode a tensor from the provided data
     * @param {string | object | NdArray} data
     * @throws {Error}
     * @returns {NdArray}
     */
    static from(data) {
        if (data instanceof NdArray)
            return new NdArray(data.data.slice(), data.shape);

        if (typeof data === "string") {
            try {
                data = JSON.parse(data);
            } catch (e) {
                throw Error(`Could not decode tensor from invalid JSON string`)
            }
        }

        if (typeof data !== "object" || data === null)
            throw Error(`Could not decode tensor from provided type '${typeof data}')`);

        if (ArrayBuffer.isView(data.data)) {
            const typedArray = new data.data.constructor(data.data);
            return new NdArray(typedArray, data.shape ?? [typedArray.length])
        }

        const {array, shape, dtype} = data;

        if (!array || !shape || !dtype)
            throw Error(`Could not decode tensor from provided JSON object (expects: 
            {array: string/base64encoded, shape: number[], dtype: string}`);

        // Convert base64 encoded string to Uint8Array
        let byteArray;
        try {
            byteArray = base64ToUint8Array(array);
        } catch (e) {
            throw new Error(`Could not decode tensor data due to the array not being a valid Base64 encoded string`);
        }

        // Convert to Uint8Array to a TypedArray based on dtype
        const typedArray = decodeTypedArray(byteArray, dtype);
        const totalSize = shape.reduce((a, b) => a * b, 1);

        if (typedArray.length !== totalSize)
            throw new Error("Could not decode tensor due to a mismatch between array size and shape");

        return new NdArray(typedArray, shape);
    }

    //region ISerializable Interface
    serialized() {
        const {byteArray, dtype} = encodeTypedArray(this.data);
        return {array: uint8ArrayToBase64(byteArray), shape: this.shape, dtype}
    }
    //endregion
}