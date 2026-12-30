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

/** @template T */
export class AVLNode {
    /**
     * @typedef {number|string|Date} AVLNodeComparableType
     */
    /** @type {number} */
    value;
    /** @type {AVLNode} */
    left;
    /** @type {AVLNode} */
    right;
    /** @type {number} */
    height;
    /** @type {number} */
    size;
    /** @type {T} */
    data;

    /**
     * (`value` is used for comparison, `data` is used for payload)
     * @param {AVLNodeComparableType} value
     * @param {T} [data]
     */
    constructor(value, data) {
        this.value = value;
        this.left = null;
        this.right = null;
        this.height = 1;
        this.size = 1;
        this.data = data;
    }
}

/**
 * AVLTree implementation that handles duplicate inserts by always inserting to the left branch
 * @template T
 */
export class AVLTree {

    /** @type {AVLNode<T>} */
    #root;

    constructor() {
        this.#root = null;
    }

    /** @returns {AVLNode<T>} */
    get root() {
        return this.#root;
    }

    /** @returns {number} */
    get size() {
        return this.#size(this.#root)
    }

    /**
     * Inserts the provided data as a node into the AVL tree (`value` is used for comparison, `data` is used for payload)
     * @param {AVLNodeComparableType} value
     * @param {T} [data]
     */
    insert(value, data) {
        if (this.#root != null && typeof value !== typeof this.#root.value)
            throw Error(`Cannot compare ${typeof value} type with ${typeof this.#root.value} type`);

        this.#root = this.#insert(this.#root, new AVLNode(value, data));
    }

    /**
     * Helper for public `insert()`
     * @param {AVLNode<T>} currNode
     * @param {AVLNode<T>} newNode
     * @returns {AVLNode<T>} (root)
     */
    #insert(currNode, newNode) {
        if (!currNode) return newNode;

        if (newNode.value <= currNode.value)
            currNode.left = this.#insert(currNode.left, newNode);
        else if (newNode.value > currNode.value)
            currNode.right = this.#insert(currNode.right, newNode);

        this.#updateTreeInfo(currNode);
        return this.#balance(currNode);
    }

    /**
     * Removes all nodes from the AVL tree with the provided value
     * @param {AVLNodeComparableType} value
     */
    delete(value) {
        this.#root = this.#delete(this.#root, value);
    }

    /**
     * Helper for public `delete()`
     * @param {AVLNode<T>} currNode
     * @param {AVLNodeComparableType} value
     * @returns {AVLNode<T>} (root)
     */
    #delete(currNode, value) {
        if (!currNode) return null;

        if (value < currNode.value)
            currNode.left = this.#delete(currNode.left, value);
        else if (value > currNode.value)
            currNode.right = this.#delete(currNode.right, value);
        else {
            while (currNode && currNode.value === value) {
                if (!currNode.left || !currNode.right)
                    currNode = currNode.left ?? currNode.right;
                else {
                    const successor = this.#minValueNode(currNode.right);
                    currNode.value = successor.value;
                    currNode.right = this.#delete(currNode.right, successor.value);
                }
            }

            if (currNode) {
                currNode.left  = this.#delete(currNode.left, value);
                currNode.right = this.#delete(currNode.right, value);
            }
        }

        if (!currNode) return null;
        this.#updateTreeInfo(currNode);
        return this.#balance(currNode);
    }

    /**
     * Removes the specified node from the AVL tree
     * @param {AVLNode<T>} node
     */
    deleteNode(node) {
        this.#root = this.#deleteNode(this.#root, node);
    }

    /**
     * Helper function for `deleteNode()`
     * @param {AVLNode<T>} currNode
     * @param {AVLNode<T>} targNode
     */
    #deleteNode(currNode, targNode) {
        if (!currNode) return null;

        if (currNode === targNode) {
            if (!currNode.left || !currNode.right) {
                return currNode.left ?? currNode.right;
            }

            const successor = this.#minValueNode(currNode.right);
            const newNode = new AVLNode(successor.value);
            newNode.left = currNode.left;
            newNode.right = this.#deleteNode(currNode.right, successor);
            this.#updateTreeInfo(newNode);
            return this.#balance(newNode);
        }

        if (targNode.value < currNode.value)
            currNode.left = this.#deleteNode(currNode.left, targNode);
        else if (targNode.value > currNode.value)
            currNode.right = this.#deleteNode(currNode.right, targNode);
        else {
            currNode.left = this.#deleteNode(currNode.left, targNode);
            currNode.right = this.#deleteNode(currNode.right, targNode);
        }

        this.#updateTreeInfo(currNode);
        return this.#balance(currNode);
    }


    /**
     * Returns the first node found with the specified value. Returns null if not found.
     * @param {AVLNodeComparableType} value
     * @returns {AVLNode<T>|null}
     */
    findFirst(value) {
        return this.#findFirst(this.#root, value);
    }

    /**
     * Helper for public `findFirst()` function
     * @param {AVLNode<T>} node
     * @param {AVLNodeComparableType} value
     * @returns {AVLNode<T>|null}
     */
    #findFirst(node, value) {
        if (!node) return null;
        if (value === node.value) return node;
        if (value < node.value) return this.#findFirst(node.left, value);
        return this.#findFirst(node.right, value);
    }

    /**
     * Returns the last node found with the specified value. Returns null if not found.
     * @param {AVLNodeComparableType} value
     * @returns {AVLNode<T>|null}
     */
    findLast(value) {
        const first = this.findFirst(value);
        return this.#findLast(first, value);
    }

    /**
     * Helper for public `findLast()` function
     * @param {AVLNode<T>} node
     * @param {AVLNodeComparableType} value
     * @returns {AVLNode<T>|null}
     */
    #findLast(node, value) {
        if (!node) return null;
        if (node.left && node.left.value === value) return this.#findLast(node.left, value);
        else if (node.value === value) return node;
        return null;
    }

    /**
     * Traverse the AVL tree and call `visit(node)` for each node.
     * @param {(node: AVLNode<T>) => boolean|void} visitFn
     * @param {'in-order'|'pre-order'|'post-order'} [order]
     */
    traverse(visitFn, order = 'in-order') {
        if (order === 'pre-order' || order === 'in-order' || order === 'post-order') try {
            this.#traverse(this.#root, visitFn, order);
        }
        catch (e) {
            void 0;
        }
    }

    /**
     * Traverses the AVL tree in-order from `start` to `end` (`start` and `end` do not need to be in the tree)
     * @param {AVLNodeComparableType} start
     * @param {AVLNodeComparableType} end
     * @param {(node: AVLNode<T>) => boolean|void} visitFn (return false to stop traversing)
     */
    traverseRange(start, end, visitFn) {
        const reversed = start > end;
        const valueRange = [reversed ? end : start, reversed ? start : end];
        this.#traverse(this.#root, visitFn, 'in-order', reversed, valueRange);
    }

    /**
     * Helper for public `traverse()` and `traverseRange()` functions
     * @param {AVLNode<T>} curr
     * @param {(node: AVLNode<T>) => boolean|void} visitFn
     * @param {'in-order'|'pre-order'|'post-order'} order
     * @param {boolean} [reversed]
     * @param {[AVLNodeComparableType, AVLNodeComparableType]} [valueRange]
     */
    #traverse(curr, visitFn, order, reversed=false, valueRange=null) {
        if (!curr) return;

        const cn1 = reversed ? curr.right : curr.left;
        const cn2 = reversed ? curr.left : curr.right;
        const checkVr = valueRange?.[0] != null && valueRange?.[1] != null;
        const vrMin = checkVr ? valueRange[0] : null;
        const vrMax = checkVr ? valueRange[1] : null;
        const shouldVisitCurr = checkVr ? vrMin <= curr.value && vrMax >= curr.value : true;
        const shouldTravelCn1 = checkVr ? (reversed ? vrMax >= curr.value : vrMin <= curr.value) : true;
        const shouldTravelCn2 = checkVr ? (reversed ? vrMin <= curr.value : vrMax >= curr.value) : true;

        if (order === 'pre-order')  if (shouldVisitCurr && visitFn(curr) === false) throw new Error("EARLY-EXIT");
        if (shouldTravelCn1)        this.#traverse(cn1, visitFn, order, reversed, valueRange);
        if (order === 'in-order')   if (shouldVisitCurr && visitFn(curr) === false) throw new Error("EARLY-EXIT");
        if (shouldTravelCn2)        this.#traverse(cn2, visitFn, order, reversed, valueRange);
        if (order === 'post-order') if (shouldVisitCurr && visitFn(curr) === false) throw new Error("EARLY-EXIT");
    }


    /**
     * Helper function to get the balance height diff at a given node in the tree
     * @param {AVLNode<T>} node
     * @returns {number}
     */
    #getBalance(node) {
        return node ? this.#height(node.left) - this.#height(node.right) : 0;
    }

    /**
     * Helper function to ensure the branches of the provided node are height balanced
     * @param {AVLNode<T>} node
     * @returns {number}
     */
    #balance(node) {
        const balance = this.#getBalance(node);

        if (balance > 1) {
            if (this.#getBalance(node.left) < 0) node.left = this.#rotateLeft(node.left);
            return this.#rotateRight(node);
        }
        if (balance < -1) {
            if (this.#getBalance(node.right) > 0) node.right = this.#rotateRight(node.right);
            return this.#rotateLeft(node);
        }
        return node;
    }

    /**
     * Helper function to perform left tree rotations
     * @param {AVLNode<T>} z
     * @returns {AVLNode<T>}
     */
    #rotateLeft(z) {
        const y = z.right;
        const T2 = y.left;
        y.left = z;
        z.right = T2;
        this.#updateTreeInfo(z);
        this.#updateTreeInfo(y);
        return y;
    }

    /**
     * Helper function to perform right tree rotations
     * @param {AVLNode<T>} z
     * @returns {AVLNode<T>}
     */
    #rotateRight(z) {
        const y = z.left;
        const T3 = y.right;
        y.right = z;
        z.left = T3;
        this.#updateTreeInfo(z);
        this.#updateTreeInfo(y);
        return y;
    }

    /**
     * Helper function to update the tree/node info at the provided node
     * @param {AVLNode<T>} node
     */
    #updateTreeInfo(node) {
        node.height = 1 + Math.max(this.#height(node.left), this.#height(node.right));
        node.size = 1 + this.#size(node.left) + this.#size(node.right);
    }

    /**
     * Helper function to return the minimum value found in the provided branch
     * @param {AVLNode<T>} node
     * @returns {AVLNode<T>}
     */
    #minValueNode(node) {
        while (node.left) node = node.left;
        return node;
    }

    /**
     * Helper function to get the height of the provided node (or height = 0 if node = null)
     * @param {AVLNode<T>} node
     */
    #height(node) {
        return node ? node.height : 0;
    }

    /**
     * Helper function to get the size (number of children) of the provided node (or size = 0 if node = null)
     * @param {AVLNode<T>} node
     */
    #size(node) {
        return node ? node.size : 0;
    }
}
