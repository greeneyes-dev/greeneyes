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
 */
class BinaryTreeNode {
    /**
     * @type {BinaryTreeNode}
     */
    left;

    /**
     * @type {BinaryTreeNode}
     */
    right;

    /**
     * @type {T}
     */
    value;

    /**
     * @param {T} value
     * @constructor
     */
    constructor(value) {
        this.value = value;
        this.left = null;
        this.right = null;
    }

    /**
     *
     * @param {(curr: BinaryTreeNode<T>) => BinaryTreeNode<T> | void} visitFn
     */
    traverse(visitFn) {
        const res = visitFn(this);

        if (res == null || res === void 0)
            return;

        res.traverse(visitFn)
    }
}

/**
 * @template T
 */
class BinarySearchTree {
    // WARNING: incomplete implementation
    /**
     * @type {BinaryTreeNode}
     */
    root;

    /**
     * @constructor
     */
    constructor() {
        this.root = null;
    }

    /**
     * @param {T} value
     */
    insert(value) {

        if (!this.root) {
            this.root = new BinaryTreeNode(value);
            return;
        }

        this.root.traverse(curr => {

            if (value < curr.value) {
                curr.left = new BinaryTreeNode(value);
            }
            else {
                curr.right = new BinaryTreeNode(value)
            }
        })
    }

    /**
     * @param {BinaryTreeNode} n1
     * @param {BinaryTreeNode} n2
     */
    swap(n1, n2) {
        const temp = n1.value;
        n1.value = n2.value;
        n2.value = temp;
    }

    /**
     * @param {'pre-order'|'in-order'|'post-order'} order
     * @param {(curr: BinaryTreeNode<T>, depth: number) => void} visitFn
     * @param {BinaryTreeNode<T>} curr
     * @param {number} depth
     */
    traverse(order, visitFn, curr = this.root, depth = 0) {
        if (!curr) return;
        if (order === 'pre-order') visitFn(curr, depth);
        if (curr.left) this.traverse(order, visitFn, curr.left, depth + 1);
        if (order === 'in-order') visitFn(curr, depth);
        if (curr.right) this.traverse(order, visitFn, curr.right, depth + 1);
        if (order === 'post-order') visitFn(curr, depth);
    }
}

const bst = new BinarySearchTree();
bst.insert(3)
bst.insert(1)
bst.insert(10)
bst.insert(5)
bst.insert(6)
bst.insert(4)

bst.traverse('pre-order', (node, depth) => {
    console.log(node.value, `(${depth})`)
})