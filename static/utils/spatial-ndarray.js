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

import {NdArray} from "./ndarray.js";

/**
 * SpatialNdArray
 *
 * A spatially-aware extension of NdArray that treats the last coordinate in each tuple
 * as the data value and the preceding coordinates as spatial indices. The array remains
 * flat-backed and efficient, but exposes spatial semantics during iteration — allowing
 * get()/set() access by spatial coordinates when traversing.
 *
 * Designed for use in contexts like XY or XYZ coordinate tensors where data points
 * represent values in continuous or sparse spatial domains, without introducing new
 * data structures or breaking NdArray compatibility.
 */
export class SpatialNdArray extends NdArray {

    /**
     * @readonly
     * @type {number}
     */
    nDims;

    /**
     * @readonly
     * @type {TypedArray}
     */
    indices;

    /** @type {{key: number[], offset: number} | null} */
    #flashSpatialIdxSlot;

    /**
     * @param {TypedArray} data
     * @param {TypedArray} indices
     * @param {number} nDims
     * @throws {RangeError}
     */
    constructor(data, indices, nDims) {
        if (indices.length !== data.length * (nDims - 1))
            throw new RangeError("Provided spatial indices do not align with provided spatial data");

        super(data, [data.length, ...Array(Math.max(nDims - 2, 0)).fill(1)]);
        this.nDims = nDims;
        this.indices = indices;
    }

    /**
     * Convert a logical flat index (row position) to a spatial coordinate.
     * @param {number} i
     * @returns {number[]} spatialIndex
     */
    #logicalToSpatial(i) {
        const stride = this.nDims - 1;
        return Array.from(this.indices.subarray(i * stride, (i + 1) * stride));
    }

    /**
     * Returns a view (new NdArray) or value (number) based on provided indices. Works with
     * spatial/coordinate indices, but only while being iterated via API
     * @param {...number} indices
     * @returns {SpatialNdArray|number}
     */
    get(...indices) {
        if (indices.length === 0)
            return new SpatialNdArray(this.data, this.indices, this.nDims);

        /** @type {NdArray|number} */
        let slice;

        if (this.#flashSpatialIdxSlot) {
            const { key, offset } = this.#flashSpatialIdxSlot;

            if (indices.every((c, i) => c === key[i])) {
                const squeezePadding = Array(this.nDims - indices.length).fill(0);
                slice = super.get(offset, ...squeezePadding);
            }
        }

        if (slice === undefined)
            slice = super.get(...indices);

        if (typeof slice === 'number')
            return slice;

        return SpatialNdArray.fromNdArray(slice, this.nDims - indices.length);
    }

    /**
     * Sets an array or scalar value at given indices. Works with spatial/coordinate indices,
     * but only while being iterated via API
     * @param {...unknown} args - indices followed by value
     */
    set(...args) {
        const value = args.pop();
        const indices = args;

        if (this.#flashSpatialIdxSlot) {
            const { key, offset } = this.#flashSpatialIdxSlot;

            if (indices.every((c, i) => c === key[i])) {
                const squeezePadding = Array(this.nDims - indices.length).fill(0);
                super.set(offset, ...squeezePadding, value);
                return;
            }
        }

        super.set(...args);
    }

    traverse(traverseFn) {
        super.traverse((val, i, arr, ndIndex) => {
            const coord = this.#logicalToSpatial(i);
            this.#flashSpatialIdxSlot = { key: coord, offset: i };
            traverseFn(val, i, arr, coord);
            this.#flashSpatialIdxSlot = null;
        });
    }

    map(mapFn) {
        return new SpatialNdArray(
            super.map((val, i, arr, ndi) => {
                const coord = this.#logicalToSpatial(i);
                this.#flashSpatialIdxSlot = { key: coord, offset: i };
                const res = mapFn(val, i, arr, coord);
                this.#flashSpatialIdxSlot = null;
                return res;
            }).data,
            this.indices,
            this.nDims
        );
    }

    mapToArray(mapFn) {
        return super.mapToArray((val, i, arr, ndi) => {
            const coord = this.#logicalToSpatial(i);
            this.#flashSpatialIdxSlot = { key: coord, offset: i };
            const res = mapFn(val, i, arr, coord);
            this.#flashSpatialIdxSlot = null;
            return res;
        });
    }

    reduce(reduceFn, initial = undefined) {
        const out = super.reduce((pv, cv, i, arr, ndIndex) => {
            const coord = this.#logicalToSpatial(i);
            this.#flashSpatialIdxSlot = { key: coord, offset: i };
            const res = reduceFn(pv, cv, i, arr, coord);
            this.#flashSpatialIdxSlot = null;
            return res;
        }, initial);

        if (typeof out === 'number')
            return out;

        const [remainingIndices, discardedIndices] = SpatialNdArray.#linearStridePartition(
            this.indices, Math.max(this.nDims - 2, 0), 1);

        return new SpatialNdArray(out.data, remainingIndices, this.nDims - 1);
    }

    broadcast(other, opFn) {
        const result = super.broadcast(other, opFn);
        return new SpatialNdArray(result.data, this.indices.slice(), this.nDims);
    }

    reshape(newShape) {
        const reshaped = super.reshape(newShape);
        return new SpatialNdArray(reshaped.data, this.indices.slice(), this.nDims);
    }

    /**
     * Performs an element-wise partition over the provided source array where the stride is `aSize` + `bSize`
     * and during each stride, `aSize` elements are allocated to the first partition, and `bSize` elements are
     * allocated to the second partition. The two partitions are returned as the result
     * @param {TypedArray} source
     * @param {number} aSize
     * @param {number} bSize
     * @throws {RangeError}
     * @returns {[TypedArray, TypedArray]} [partitionA, partitionB]
     */
    static #linearStridePartition(source, aSize, bSize) {
        const stride = aSize + bSize;

        if (stride <= 0)
            throw new RangeError('Computed stride cannot be less than or equal to zero');

        const n = source.length;
        const fullStrides = Math.floor(n / stride);
        const rem = n % stride;
        const aCount = fullStrides * aSize + Math.min(rem, aSize);
        const bCount = fullStrides * bSize + Math.max(0, rem - aSize);
        const A = new source.constructor(aCount);
        const B = new source.constructor(bCount);

        let aPos = 0, bPos = 0;

        for (let i = 0; i < n; i += stride) {
            const aEnd = Math.min(i + aSize, n);
            const bEnd = Math.min(aEnd + bSize, n);

            A.set(source.subarray(i, aEnd), aPos);
            aPos += (aEnd - i);

            if (bEnd > aEnd) {
                B.set(source.subarray(aEnd, bEnd), bPos);
                bPos += (bEnd - aEnd);
            }
        }

        return [A, B];
    }


    /**
     * Trys to decode a spatial ndarray from the provided data
     * @param {string | object | NdArray | SpatialNdArray} data
     * @throws {Error}
     * @returns {SpatialNdArray}
     */
    static from(data) {
        if (data instanceof SpatialNdArray)
            return new SpatialNdArray(data.data.slice(), data.indices.slice(), data.nDims);

        const ndarray = data instanceof NdArray ? data : super.from(data);

        if (ndarray.shape.length <= 1)
            throw new Error("Number of dimensions to source from ndarray is ambiguous inside a flat shape");

        const nDims = ndarray.shape[ndarray.shape.length - 1];
        return SpatialNdArray.fromNdArray(ndarray, nDims);
    }

    /**
     * Copies a regular ndarray into a spatial ndarray and returns the spatial ndarray
     * @param {NdArray} ndarray
     * @param {number} nDims
     * @throws {Error}
     * @returns {SpatialNdArray}
     */
    static fromNdArray(ndarray, nDims) {
        const [indices, values] = SpatialNdArray.#linearStridePartition(ndarray.data, nDims - 1, 1);
        return new SpatialNdArray(values, indices, nDims);
    }
}

