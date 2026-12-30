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

import {AVLTree} from "./avl-tree.js";

/**
 * @template T
 * SortedList facade that uses an AVL tree under the hood. In this context, `value` refers to the value that nodes
 * in the list are sorted/compared on
 */
export class SortedList {
    /**
     * @typedef {AVLNodeComparableType} SortedListComparableType
     */

    /** @type {AVLTree<T>} */
    #tree;

    get length() {
        return this.#tree.size;
    }

    constructor() {
        this.#tree = new AVLTree();
    }

    /**
     * Finds the first value in the list matching the provided `value`
     * @param {SortedListComparableType} value
     * @returns {T|null}
     */
    getFirst(value) {
        return this.#tree.findFirst(value)?.data;
    }

    /**
     * Finds the last value in the list matching the provided `value`
     * @param {SortedListComparableType} value
     * @returns {T|null}
     */
    getLast(value) {
        return this.#tree.findLast(value)?.data;
    }

    /**
     * Returns all items in the list with the provided `value`
     * @param {SortedListComparableType} value
     * @returns {Array<T>}
     */
    getAll(value) {
        return this.slice(value, value);
    }

    /**
     * Gets an item from the list at the provided index
     * @param {number} index
     * @returns {T}
     */
    getAt(index) {
        this.#validateIndex(index);
        return this.#nodeAtIndex(this.#tree.root, index)?.data;
    }

    /**
     * Inserts an item into the sorted list (sorted on `value`)
     * @param {SortedListComparableType} value
     * @param {T|?} data
     */
    insert(value, data) {
        this.#tree.insert(value, data);
    }

    /**
     * Deletes the first item found with the provided `value` and provided `data` (`data` optional - if not provided,
     * multiple items could be deleted)
     * @param {SortedListComparableType} value
     * @param {T|?} [data]
     */
    delete(value, data) {
        if (data !== undefined)
            return this.#tree.delete(value);

        this.#tree.traverseRange(value, value, (node) => {
            if (node.data === data) {
                this.#tree.deleteNode(node);
                return false;
            }
        });
    }

    /**
     * Deletes an item from the list at the provided index
     * @param {number} index
     */
    deleteAt(index) {
        this.#validateIndex(index);
        const node = this.#nodeAtIndex(this.#tree.root, index);
        this.#tree.deleteNode(node);
    }

    /**
     * Returns an array of elements at and/or between `start` and `end`
     * @param {SortedListComparableType} start
     * @param {SortedListComparableType} end
     * @returns {Array<T>}
     */
    slice(start, end) {
        const results = [];

        this.#tree.traverseRange(start, end,(currNode) => {
            results.push(currNode.value)
        });

        return results;
    }

    /**
     * Traverses the list from start to end and calls the provided `visitFn` at each element
     * @param {(T) => void} visitFn
     */
    traverse(visitFn) {
        this.#tree.traverse((x) => visitFn(x.data))
    }

    /**
     * Returns the node in the list at the provided index
     * @param {AVLNode<T>} node
     * @param {number} index
     * @returns {AVLNode<T>}
     */
    #nodeAtIndex(node, index) {
        const leftSize = node.left?.size ?? 0;
        if (index < leftSize)
            return this.#nodeAtIndex(node.left, index);
        else if (index === leftSize)
            return node;
        else
            return this.#nodeAtIndex(node.right, index - leftSize - 1);
    }

    /**
     * Helper function to validate a provided index into the list
     * @param {number} index
     * @throws
     */
    #validateIndex(index) {
        if (index < 0 || index >= this.length) throw new RangeError('Index out of bounds');
    }
}