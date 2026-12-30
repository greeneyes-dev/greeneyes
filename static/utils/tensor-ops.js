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
 * @template T
 * @typedef {Array<T|Tensor> | T} Tensor
 */

import {RingBufferQueue} from "./ring-buffer-queue.js";

/**
 * Accesses the element in the provided tensor at the provided index
 * @param {Tensor} tensor
 * @param {number[]} idx
 * @param {unknown} defaultIfNotFound
 * @returns {Tensor}
 */
export function accessTensor(tensor, idx, defaultIfNotFound = undefined) {
    let curr = tensor;

    for (let i = 0; i < idx.length; i++) {
        if (curr == null || curr.length === 0) return defaultIfNotFound;
        const iIdx = idx[i] < 0 ? curr.length + idx[i] : idx[i];
        if (iIdx >= curr.length || iIdx < 0) return defaultIfNotFound;
        curr = curr[iIdx];
    }

    return curr;
}

/**
 * Replaces the element in the provided tensor at the provided index with the provided value (this is an in-place
 * operation if the tensor being replaced is not the #root tensor - in any case, the updated tensor after the
 * replacement is returned). If the provided index does not exist, but has an offset of only 1, an insert operation is
 * performed else no operation is performed. Also there is an option that is false by default to delete elements if the
 * replacement value is nullish
 * @param {Tensor} tensor
 * @param {number[]} idx
 * @param {Tensor} replacement
 * @param {boolean} deleteIfNullish
 * @returns {Tensor}
 */
export function updateTensor(tensor, idx, replacement, deleteIfNullish = false) {
    if (idx == null || idx.length === 0) {
        return replacement;
    }

    const parentIdx = idx.slice(0, -1);
    const parentEl = accessTensor(tensor, parentIdx);
    const lastDimBin = idx[idx.length - 1];

    if (parentEl != null && Array.isArray(parentEl)) {
        if (replacement == null && deleteIfNullish) {
            if (parentEl.length === 0)
                return updateTensor(tensor, parentIdx, undefined, true)

            parentEl.splice(lastDimBin, 1);
        }
        else
            parentEl[lastDimBin] = replacement;
    }
    else if (replacement != null || deleteIfNullish === false)
        return updateTensor(tensor, parentIdx, [replacement]);

    return tensor
}

/**
 * Traces an imaginary tensor from the provided shape. As implemented, this is a breadth-first traversal function
 * (outermost dimensions are traversed before innermost)
 * @param {number[]} shape
 * @param {(idx: number[]) => boolean | void} visitFn - (return false to stop tracing)
 */
export function traceTensorShape(shape, visitFn) {

    if (shape.length === 0) {
        return visitFn([]);
    }

    let lastNonZeroDim = [...shape].reverse().findIndex(x => x !== 0);
    lastNonZeroDim = lastNonZeroDim === -1 ? shape.length - 1 : shape.length - (lastNonZeroDim + 1);
    const traceableShape = shape.slice(0, lastNonZeroDim + 1);
    const discardDims = shape.slice(lastNonZeroDim + 1, shape.length);
    const currIdx = new Array(traceableShape.length).fill(0);

    while (currIdx[currIdx.length - 1] < shape[currIdx.length - 1]) {

        if (visitFn([...currIdx, ...discardDims]) === false)
            break;

        let counterIdx = 0;

        while (currIdx[counterIdx] === traceableShape[counterIdx] - 1) {
            counterIdx += 1;
        }

        currIdx[counterIdx] += 1;

        if (counterIdx > 0)
            for (let j = counterIdx - 1; j >= 0 ; j--)
                currIdx[j] = 0;
    }
}


/**
 * Traverses the innermost elements within a provided ragged (or dense) tensor. As implemented, this is a breadth-first
 * traversal function (outermost dimensions are traversed before innermost)
 * @param {Tensor} tensor
 * @param {(element: unknown, idx: number[], parentRef: unknown[] | null) => number | void} visitFn -
 *        (return -1 to stop traversing current innermost array, return 0 to stop traversing entire tensor)
 */
export function bfTraverseRaggedTensor(tensor, visitFn) {

    const visitStack = [[]];

    while (visitStack.length > 0) {
        let currIdx = visitStack.pop();
        let curr = tensor;

        for (let i = 0; i < currIdx.length; i++)
            curr = curr == null ? null : curr[currIdx[i]];

        if (Array.isArray(curr)) {

            let continueStatus;
            const noPushMap = new Map();

            for (let i = 0; i < curr.length; i++) {
                const ri = curr.length - 1 - i;
                if (Array.isArray(curr[ri]) && !noPushMap.has(ri)) {
                    visitStack.push([...currIdx, ri]);
                }
                if (!Array.isArray(curr[i])) {
                    noPushMap.set(i, true)
                    continueStatus = visitFn(curr[i], [...currIdx, i], curr)
                    if (continueStatus === 0 || continueStatus === -1) break;
                }
            }

            if (continueStatus === 0) break;
        }
        else if (curr === tensor) {
            visitFn(curr, [], null)
            break;
        }
    }
}

/**
 * Calculates the exaggerated shape of a tensor, along with which dimensions are ragged.
 * @param {Tensor} tensor
 * @returns {[number[], boolean[]]} dimSizes, raggedDims
 */
export function tensorShapeInfo (tensor) {

    let stack = [[tensor, 0]];
    let dimSizes = [];
    let raggedDims = [];
    let scalarDepth;

    while (stack.length > 0) {
        let [currEl, currDepth] = stack.pop();

        raggedDims[currDepth] = raggedDims[currDepth] === true
            ? true
            : currEl?.length !== (dimSizes[currDepth] ?? currEl?.length)

        dimSizes[currDepth] = dimSizes[currDepth] == null
            ? currEl?.length
            : Math.max(currEl?.length, dimSizes[currDepth])

        if (Array.isArray(currEl)) {

            for (const item of currEl) {

                if (Array.isArray(item)) {
                    stack.push([item, currDepth + 1]);
                }
                else {
                    scalarDepth = scalarDepth ?? currDepth;
                    if (scalarDepth !== currDepth)
                        for (let i = Math.min(scalarDepth, currDepth); i <= Math.max(scalarDepth, currDepth); i++)
                            raggedDims[i] = true;
                }
            }
        }
    }

    return [dimSizes.filter(x => x != null), raggedDims];
}

/**
 * Traverses the innermost elements within a provided ragged (or dense) tensor. As implemented, this is a depth-first
 * traversal function (innermost dimensions are traversed before outermost)
 * @template T
 * @param {Tensor<T>} tensor
 * @param {(element: T, idx: number[], elementArray: Array<T> | null) => number | void} visitFn -
 *        (return -1 to stop traversing current innermost array, return 0 to stop traversing entire tensor)
 * @param {number[]} idx - internal
 */
export function traverseRaggedTensorDF (tensor, visitFn, idx = []) {

    if (!Array.isArray(tensor)) {
        visitFn(tensor, idx, null);
    }

    for (let i = 0; i < tensor.length; i++) {
        if (!Array.isArray(tensor[i])) {
            const continueStatus = visitFn(tensor[i], [...idx, i], tensor);
            if (continueStatus === -1) break;
            if (continueStatus === 0) return 0;
        }
        else {
            const continueStatus = traverseRaggedTensorDF(tensor[i], visitFn, [...idx, i]);
            if (continueStatus === 0) return 0;
        }
    }
}

/**
 * Traverses the innermost elements within a provided ragged (or dense) tensor. As implemented, this is
 * a breadth-first traversal function (outermost dimensions are traversed before innermost). CALLBACK IDX
 * PARAM SHOULD NOT BE MODIFIED DURING TRAVERSAL
 * @template T
 * @param {Tensor<T>} tensor
 * @param {(element: T, idx: number[], elementArray: Array<T> | null) => number | void} visitFn -
 *        (return -1 to stop traversing current array, return 0 to stop traversing entire tensor)
 */
export function traverseRaggedTensorBF (tensor, visitFn) {

    /** @type {RingBufferQueue<{t: Tensor, idx: number[], parr: Array<T|Tensor<T>>|null}>} */
    const visitQueue = new RingBufferQueue();
    visitQueue.push({t: tensor, idx: [], parr: null})

    while (visitQueue.size > 0) {
        const curr = visitQueue.shift();
        const {t, idx, parr} = curr;

        if (!Array.isArray(t))
            switch (visitFn(t, idx, parr)) {
                case -1: continue;
                case 0: break;
            }

        if (Array.isArray(t) && t.length > 0) {
            visitQueue.push({t: t[0], idx: [...idx, 0], parr: t});
        }
        else if (parr) {
            const pi = idx[idx.length - 1];

            if (pi + 1 >= parr.length)
                continue;

            idx[idx.length - 1] = pi + 1;
            visitQueue.push({t: parr[pi + 1], idx: idx, parr: parr});
        }
    }
}

/**
 * Convenience function for tensorShapeInfo
 * @param {Tensor} tensor
 * @returns {number[]}
 */
export function tensorShape(tensor) {
    const [shape, _] = tensorShapeInfo(tensor);
    return shape;
}

/**
 * Applies an element-wise function to the provided tensor (this is an in-place op)
 * @param {Tensor} tensor
 * @param {(element: Tensor, idx: number[], parentRef: unknown[] | null) => Tensor} mapFn
 * @returns {Tensor}
 */
export function mapTensor (tensor, mapFn) {

    traverseRaggedTensorDF(tensor, (ele, idx, parentRef) => {
        tensor = updateTensor(tensor, idx, mapFn(ele, idx, parentRef));
    });

    return tensor;
}

/**
 * Applies a reduce function to a tensor; one dimension reduction per call (operates on last dimCol)
 * @param {Tensor} tensor
 * @param {(pv: Tensor, cv: Tensor, ci: number, arr: Tensor, ti: number[]) => Tensor} reduceFn
 * @returns {Tensor}
 */
export function reduceTensor (tensor, reduceFn) {

    const shape = tensorShape(tensor);

    if (shape.length === 0)
        return tensor;

    // Traverse over all elements except for in the last dimension which will be squashed
    traverseRaggedTensorDF(tensor, (ele, idx, parentRef) => {
        tensor = updateTensor(tensor, idx.slice(0, -1), parentRef.reduce((pv, cv, ci, arr) => {
            return reduceFn(pv, cv, ci, arr, [...idx.slice(0, -1), ci])
        }));
        return -1;
    });

    return tensor;
}


/**
 * Transposes the provided tensor (works with dense tensors - mixed results with ragged tensors depending on how
 * initial shape is calculated). This is an in-place operation, but the transposed tensor is returned anyway
 * @param {Tensor} tensor
 * @param {number} d1
 * @param {number} d2
 * @param {number[]} shape
 * @returns {Tensor}
 * @throws {Error}
 */
export function transposeTensor (tensor, d1, d2, shape = null) {

    shape = shape ?? tensorShape(tensor);

    if (shape.length < 2)
        throw Error('Cannot transpose a tensor with less than 2 dimensions');

    d1 = d1 < 0 ? shape.length - d1 : d1;
    d2 = d2 < 0 ? shape.length - d2 : d2;
    const [s1, s2] = [shape[d1], shape[d2]];
    const m1 = s1 >= s2 ? d1 : d2;
    const m2 = s1 >= s2 ? d2 : d1;

    traceTensorShape(shape, (idx) => {

        // Prevent swapping of elements that have already been swapped
        const p1 = idx[m1];
        const p2 = idx[m2];
        if (p1 < p2)
            return true;

        // Perform index swap
        const swapIdx = [...idx];
        swapIdx[d1] = idx[d2];
        swapIdx[d2] = idx[d1];

        // Perform element swap
        const ele = accessTensor(tensor, idx);
        const swapEle = accessTensor(tensor, swapIdx);
        tensor = updateTensor(tensor, swapIdx, ele, false);
        tensor = updateTensor(tensor, idx, swapEle, false);

    })

    // Clean up undefined elements
    traverseRaggedTensorDF(tensor, (el, idx, parentRef) => {

        if (el !== undefined)
            return true;

        while (accessTensor(tensor, idx, null) === undefined) {
            tensor = updateTensor(tensor, idx, null, true);
        }
    })

    return tensor;
}



/**
 * Accepts two tensors as arguments and broadcasts the smaller of the two to match the shape of the larger of the two if
 * possible - throws if shapes are incompatible
 * @param {Tensor} t1
 * @param {Tensor} t2
 * @returns {[Tensor, Tensor]}
 * @throws
 */
export function broadcastTensors (t1, t2) {

    const [s1, s2] = [tensorShape(t1), tensorShape(t2)];

    for (let i = 0; i < Math.max(s1.length, s2.length); i++) {
        if (s1[i] === undefined)
            t1 = mapTensor(t1, x => new Array(s2[i]).fill(typeof x === 'object' ? {...x} : x));
        else if (s2[i] === undefined)
            t2 = mapTensor(t2, x => new Array(s1[i]).fill(typeof x === 'object' ? {...x} : x));
        else if (s1[i] !== s2[i])
            throw Error(`Cannot apply broadcasting between two tensors of shapes [${s1}] and [${s2}]`)
    }

    return [t1, t2];
}