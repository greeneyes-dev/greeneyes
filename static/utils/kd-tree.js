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

// kd-tree.js
import {IMemoryAware} from "../interfaces/i-memory-aware.js";
import {estByteSize, shuffleArrayInPlace} from "./__index__.js";

/**
 * @template K
 * @implements {IMemoryAware}
 */
export class KDNode {
    /** @typedef {number|string|Date|boolean} KDNodeComparableType */

    /** @type {K} */
    data;
    /** @type {KDNodeComparableType[]} */
    pos;
    /** @type {number} */
    axis;
    /** @type {KDNode | null} */
    left;
    /** @type {KDNode | null} */
    right;
    /** @type {boolean} */
    deleted = false;
    /** @type {number} */
    height = 1;
    /** @type {number} */
    size = 1;

    /**
     * @param {K} data
     * @param {KDNodeComparableType[]} pos
     * @param {number} [axis]
     */
    constructor(data, pos, axis) {
        this.data = data;
        this.pos = pos;
        if (axis) this.axis = axis;
    }

    estByteSize() {
        let byteSize = 32;
        byteSize += 16;                     // axis
        byteSize += this.left ? 16 : 0;     // left
        byteSize += this.right ? 16 : 0;    // right
        byteSize += this.deleted ? 12 : 0;  // deleted
        byteSize += 16;                     // height
        byteSize += 16;                     // size
        byteSize += 8 + (this.data instanceof IMemoryAware ? this.data.estByteSize() : estByteSize(this.data));
        byteSize += 8 + estByteSize(this.pos);
        return byteSize;
    }
}

/**
 * @template T
 */
export class KDTree {

    /** @type {number} */
    #k;
    /** @type {KDNode<T> | null} */
    #root;
    /** @type {WeakMap<KDNode, KDNode[]>} */
    #duplicates;

    /** @type {number} */
    get k() { return this.#k }

    /** @type {KDNode<T>|null} */
    get root() { return this.#root; }

    /** @type {number} */
    get size() { return this.#root?.size ?? 0}

    /** @type {number} */
    get height() { return this.#root?.height ?? 0}

    /**
     * @protected
     * @returns {WeakMap<KDNode, KDNode[]>}
     */
    get duplicates() { return this.#duplicates }

    /**
     * @constructor
     * @param {number} [k]
     */
    constructor(k=0) {
        this.#k = k;
        this.#root = null;
        this.#duplicates = new WeakMap();
    }

    /**
     * Removes the root of the kd-tree, thus removing all nodes (destroying the tree).
     * Also resets `k` to zero
     */
    destroy() {
        this.#root = null;
        this.#k = 0;
        this.#duplicates = new WeakMap();
    }

    /**
     * Traces a path to the provided target node from the tree root, providing each node used as a
     * stepping stone at each depth. This function works the same regardless if the provided target
     * node exists or not.
     * @param {KDNode<T>} targNode
     * @param {'pre-order'|'post-order'} order
     * @param {(cursorNode: KDNode<T>) => void} visitFn
     */
    pathToNode(targNode, order, visitFn) {
        this._pathToNode(this.#root, targNode, order, visitFn, 0);
    }

    /**
     * (private helper function for public `pathToNode()` method)
     * @private
     * @param {KDNode<T>} cursorNode
     * @param {KDNode<T>} targNode
     * @param {'pre-order'|'post-order'} order
     * @param {(cursorNode: KDNode<T>) => void} visitFn
     * @param {number} depth
     */
    _pathToNode(cursorNode, targNode, order, visitFn, depth) {
        if (!cursorNode) return;
        if (cursorNode === targNode) return;
        if (KDTree.#testPosEquality(cursorNode.pos, targNode.pos)) return;
        if (order === 'pre-order') visitFn(cursorNode);

        const axis = depth % this.#k;

        if (targNode.pos[axis] <= cursorNode.pos[axis] && cursorNode.left)
            this._pathToNode(cursorNode.left, targNode, order, visitFn, depth + 1);
        else if (cursorNode.right)
            this._pathToNode(cursorNode.right, targNode, order, visitFn, depth + 1);

        if (order === 'post-order') visitFn(cursorNode);
    }

    /**
     * Inserts the provided data at the provided position into the tree
     * @param {KDNode<T>} node
     * @throws {Error}
     * @returns {KDNode<T>}
     */
    insertNode(node) {
        if (!node) return null;
        this.refreshSubtreeInfo(node);

        if (!this.#k)
            this.#k = node.pos.length;

        if (node.pos.length !== this.#k)
            throw new Error('Provided position does not have exactly k dimensions. This is illegal');

        for (let i = 0; i < this.#k; i++)
            if (this.#root && (typeof node.pos[i]) !== (typeof this.#root.pos[i]))
                throw new Error(
                    'One or more axes in the provided position has a data ' +
                    'type that does not match the rest of the tree'
                );

        return this._insertNode(node, this.#root, 0);
    }

    /**
     * (private helper function for public `insertNode()` method)
     * @private
     * @param {KDNode<T>} node
     * @param {KDNode<T>} cursorNode
     * @param {number} depth
     * @returns {KDNode<T>}
     */
    _insertNode(node, cursorNode, depth) {
        if (!this.#root) {
            node.axis = depth % this.#k;
            this.#root = node;
            return node;
        }

        if (!cursorNode) {
            return null;
        }
        if (KDTree.#testPosEquality(cursorNode.pos, node.pos)) {
            this.#addDuplicate(cursorNode, node);
            return node;
        }

        const axis = depth % this.#k;
        if (node.pos[axis] <= cursorNode.pos[axis]) {
            if (cursorNode.left) this._insertNode(node, cursorNode.left, depth + 1);
            else {
                node.axis = (depth + 1) % this.#k;
                cursorNode.left = node;
            }
        }
        else {
            if (cursorNode.right) this._insertNode(node, cursorNode.right, depth + 1);
            else {
                node.axis = (depth + 1) % this.#k;
                cursorNode.right = node;
            }
        }
        this.refreshSubtreeInfo(cursorNode);
        return node;
    }

    /**
     * (NN search) Searches the tree and returns the nearest neighbor from the provided position
     * @param {KDNodeComparableType[]} targPos
     * @returns {KDNode<T> | null}
     */
    nearestNeighborSearch(targPos) {
        return this._nearestNeighborSearch(targPos, this.#root, 0)
    }

    /**
     * (private helper function for public `nearestNeighborSearch()` method)
     * @private
     * @param {KDNodeComparableType[]} targPos
     * @param {KDNode<T>} cursorNode
     * @param {number} depth
     * @returns {KDNode<T> | null}
     */
    _nearestNeighborSearch(targPos, cursorNode, depth) {
        if (!cursorNode) return null;

        const axis = depth % this.#k;

        /** @type {KDNode | null} */
        let nextNode;
        /** @type {KDNode | null} */
        let otherNode;

        if (targPos[axis] < cursorNode.pos[axis]) {
            nextNode = cursorNode.left;
            otherNode = cursorNode.right;
        } else {
            nextNode = cursorNode.right;
            otherNode = cursorNode.left;
        }

        let temp = this._nearestNeighborSearch(targPos, nextNode, depth + 1);
        let best = KDTree.compareFn(targPos, temp, cursorNode.deleted === true ? null : cursorNode);

        if (best.dist >= Math.abs(targPos[axis] - cursorNode.pos[axis])) {
            temp = this._nearestNeighborSearch(targPos, otherNode, depth + 1);
            best = KDTree.compareFn(targPos, temp, best.node);
        }

        return best.node;
    }

    /**
     * Searches the tree for data points within the provided window and returns the result
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win - [[dimMin, dimMax], ...kDims]
     * @returns {KDNode<T>[]}
     */
    windowSearch(win) {
        return this._windowSearch(win, this.#root, 0, [])
    }

    /**
     * (private helper function for public `windowSearch()` method)
     * @private
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win
     * @param {KDNode<T>} cursorNode
     * @param {number} depth
     * @param {KDNode<T>[]} results
     * @returns {KDNode<T>[]}
     */
    _windowSearch(win, cursorNode, depth, results) {
        if (!cursorNode) return results;

        const axis = depth % this.#k;
        const [dMin, dMax] = win[axis];

        if (cursorNode.deleted !== true && KDTree.isNodeInWindow(cursorNode, win)) {
            results.push(cursorNode);
            // Add nodes with identical positions to the cursor node to the results here if needed
            if (this.#duplicates.has(cursorNode))
                for (const dupe of this.#duplicates.get(cursorNode)) results.push(dupe);
        }

        // Recurse left or right if range overlaps
        if ((dMin === undefined || dMin <= cursorNode.pos[axis]) && cursorNode.left)
            this._windowSearch(win, cursorNode.left, depth + 1, results);
        if ((dMax === undefined || dMax >= cursorNode.pos[axis]) && cursorNode.right)
            this._windowSearch(win, cursorNode.right, depth + 1, results);

        return results;
    }

    /**
     * Calculates the number of nodes in the provided window query
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win - [[dimMin, dimMax], ...kDims]
     * @returns {number}
     */
    windowSize(win) {
        return this._windowSize(win, this.#root, 0, "n".repeat(this.#k), "c".repeat(this.#k))
    }

    /**
     * (private helper function for public `windowSize()` method)
     * @private
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win
     * @param {KDNode<T>} cursorNode
     * @param {number} depth
     * @param {string} boundsSequence (1 char = 1 axis,
     *                                'n' = not bounded,
     *                                'c' = completely bounded,
     *                                'u' = upper bounded
     *                                'l' = lower bounded)
     * @param {string} completeSequence
     * @returns {number}
     */
    _windowSize(win, cursorNode, depth, boundsSequence, completeSequence) {
        let result = 0;

        if (!cursorNode) return result;
        if (boundsSequence === completeSequence) return cursorNode.size;

        const axis = depth % this.#k;
        const [dMin, dMax] = win[axis];
        const axisBounding = boundsSequence[axis];

        if (cursorNode.deleted !== true && KDTree.isNodeInWindow(cursorNode, win)) {
            result++;
            result += this.#duplicates.get(cursorNode)?.length ?? 0; // include dupes as part of win size
        }

        // Recurse left or right if range overlaps and update the bounds sequence while doing so
        if ((dMin === undefined || dMin <= cursorNode.pos[axis]) && cursorNode.left) {
            let newBs = boundsSequence;
            if (axisBounding === 'n') newBs = newBs.slice(0, axis) + 'u' + newBs.slice(axis + 1);
            if (axisBounding === 'l') newBs = newBs.slice(0, axis) + 'c' + newBs.slice(axis + 1);
            result += this._windowSize(win, cursorNode.left, depth + 1, newBs, completeSequence);
        }
        if ((dMax === undefined || dMax >= cursorNode.pos[axis]) && cursorNode.right) {
            let newBs = boundsSequence;
            if (axisBounding === 'n') newBs = newBs.slice(0, axis) + 'l' + newBs.slice(axis + 1);
            if (axisBounding === 'u') newBs = newBs.slice(0, axis) + 'c' + newBs.slice(axis + 1);
            result += this._windowSize(win, cursorNode.right, depth + 1, newBs, completeSequence);
        }

        return result;
    }

    /**
     * Searches the tree for data points within the provided window and uses hierarchical median
     * downsampling (HMD) to optimize the runtime complexity at the price of fidelity
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win - [[dimMin, dimMax], ...kDims]
     * @param {number} balanceFactor
     * @returns {KDNode<T>[]}
     */
    downsampledWindowSearch(win, balanceFactor) {
        return this
            ._downsampledWindowSearch(win, this.#root, 0, balanceFactor,0, 0, []);
    }

    /**
     * (private helper function for public `downsampledWindowSearch()` method)
     * @private
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win
     * @param {KDNode<T>} cursorNode
     * @param {number} depth
     * @param {number} balanceFactor
     * @param {number} lhsCarry
     * @param {number} rhsCarry
     * @param {KDNode<T>[]} results
     * @returns {KDNode<T>[]}
     */
    _downsampledWindowSearch(win, cursorNode, depth, balanceFactor, lhsCarry, rhsCarry, results) {
        if (!cursorNode) return results;

        const axis = depth % this.#k;
        const [dMin, dMax] = win[axis];

        const lhsSize = cursorNode.left?.size ?? 0;
        const rhsSize = cursorNode.right?.size ?? 0;
        const isSelfBalanced = lhsSize >= balanceFactor && rhsSize >= balanceFactor;
        const isCarryBalanced = lhsSize + lhsCarry >= balanceFactor && rhsSize + rhsCarry >= balanceFactor;
        const isInsideWindow = cursorNode.deleted !== true && KDTree.isNodeInWindow(cursorNode, win)

        if (isSelfBalanced && isInsideWindow) {
            results.push(cursorNode);
        }
        else if (isCarryBalanced && isInsideWindow) {
            lhsCarry = Math.max(0, lhsCarry - Math.max(0, balanceFactor - lhsSize));
            rhsCarry = Math.max(0, rhsCarry - Math.max(0, balanceFactor - rhsSize));
            results.push(cursorNode);
        }
        else if (isInsideWindow) {
            if (lhsSize < balanceFactor) lhsCarry += lhsSize + 1;
            if (rhsSize < balanceFactor) rhsCarry += rhsSize + 1;
            lhsCarry = Math.min(lhsCarry, balanceFactor);
            rhsCarry = Math.min(rhsCarry, balanceFactor);
        }

        // Recurse left or right if range overlaps and where the balance factor can be satisfied
        const isLowerBounded = dMin === undefined || dMin <= cursorNode.pos[axis];
        const isUpperBounded = dMax === undefined || dMax >= cursorNode.pos[axis];

        if (cursorNode.left && isLowerBounded && (lhsSize + rhsCarry) >= balanceFactor * 2) {
            this._downsampledWindowSearch
                (win, cursorNode.left, depth + 1, balanceFactor, 0, rhsCarry, results);
        }
        if (cursorNode.right && isUpperBounded && (rhsSize + lhsCarry) >= balanceFactor * 2) {
            this._downsampledWindowSearch
                (win, cursorNode.right, depth + 1, balanceFactor, lhsCarry, 0, results);
        }

        return results;
    }

    /**
     * Convenience function for `deconstructSubtree(this.#root)` - deconstructs the entire tree
     * @returns {KDNode<T>[]}
     * @param {boolean} [includeDeletions]
     * @param {boolean} [includeDuplicates]
     */
    deconstructTree(includeDeletions = false, includeDuplicates = false) {
        return this.deconstructSubtree(this.#root, this.#root, includeDeletions, includeDuplicates);
    }

    /**
     * Deconstructs the subtree from the provided root and returns all the nodes that were in the
     * subtree in/as an array. The super tree of the subtree (`subtreeAnchor`) can optionally be provided to
     * handle unlinking. If both the provided root and anchor are the main tree root (`this.#root`),
     * the main tree root will be nullified automatically. This function will also remove/ignore any
     * nodes marked as deleted and same goes for duplicate nodes unless otherwise specified.
     * Also note that this method will return the subtree root as part of its result set.
     * @param {KDNode<T>} subtreeRoot
     * @param {KDNode<T>} [subtreeAnchor]
     * @param {boolean} [includeDeletions]
     * @param {boolean} [includeDuplicates]
     * @returns {KDNode<T>[]}
     */
    deconstructSubtree(subtreeRoot, subtreeAnchor, includeDeletions = false, includeDuplicates = false) {
        /** @type {KDNode<T>[]} */
        const nodes = [];
        if (subtreeRoot == null) return nodes;

        this._deconstructSubtree(subtreeRoot, includeDeletions, includeDuplicates, nodes);

        if (subtreeAnchor && subtreeAnchor !== subtreeRoot) {
            if (subtreeAnchor.left === subtreeRoot) subtreeAnchor.left = null;
            if (subtreeAnchor.right === subtreeRoot) subtreeAnchor.right = null;
        } else if (subtreeRoot === this.#root && subtreeAnchor === this.#root)
            this.#root = null;

        return nodes;
    }

    /**
     * (private helper function for public `deconstructSubtree()` method)
     * @private
     * @param {KDNode<T>} node
     * @param {boolean} includeDeletions
     * @param {boolean} includeDuplicates
     * @param {KDNode<T>[]} outNodes
     */
    _deconstructSubtree(node, includeDeletions, includeDuplicates, outNodes) {
        if (!node) return;

        const left = node.left;
        if (left) this._deconstructSubtree(left, includeDeletions, includeDuplicates, outNodes);

        if (node.deleted !== true || includeDeletions) {
            outNodes.push(node);

            // Add nodes with identical positions to the cursor node to the results here if needed
            if (includeDuplicates && this.#duplicates.has(node))
                for (const dupe of this.#duplicates.get(node)) outNodes.push(dupe);
        }

        const right = node.right;
        if (right) this._deconstructSubtree(right, includeDeletions, includeDuplicates, outNodes);

        node.left = null;
        node.right = null;
        this.refreshSubtreeInfo(node);
    }

    /**
     * Constructs a freshly, kd-balanced subtree from the provided list of nodes. Either an anchor
     * (super tree) or a starting axis must also be provided for the root of the newly constructed.
     * If an anchor for the new subtree root is provided, linking will also be handled by calling this
     * method if there aren't any conflicts. If the main tree root (`this.#root`) is not currently set,
     * the main tree root will be assigned to the new subtree root automatically. FYI duplicates
     * have not been considered in this function
     * @param {KDNode<T>[]} subtreeNodes
     * @param {KDNode<T>|number} anchorOrStartAxis
     * @param {'median'|'random'|'none'} partitionStyle
     * @returns {KDNode<T>} subtreeRoot
     */
    reconstructSubtree(subtreeNodes, anchorOrStartAxis, partitionStyle) {
        /** @type {KDNode<T> | number} */
        let subtreeAnchor, startingAxis;

        if (anchorOrStartAxis instanceof KDNode) {
            subtreeAnchor = anchorOrStartAxis;
            startingAxis = subtreeAnchor.axis + 1;
        }
        else if (typeof anchorOrStartAxis === 'number')
            startingAxis = anchorOrStartAxis;

        if (startingAxis == null)
            throw new Error("Could not determine starting axis from provided arguments");

        const subtreeRoot = this
            ._reconstructSubtree(subtreeNodes, startingAxis, partitionStyle, 0, subtreeNodes.length - 1);

        if (subtreeAnchor && subtreeAnchor !== subtreeRoot) {
            if (subtreeAnchor.left == null) subtreeAnchor.left = subtreeRoot;
            else if (subtreeAnchor.right == null) subtreeAnchor.right = subtreeRoot;
        }
        else if (this.#root == null)
            this.#root = subtreeRoot;

        return subtreeRoot;
    }

    /**
     * (private helper function for public `reconstructSubtree()` method)
     * @private
     * @param {KDNode<T>[]} nodes
     * @param {number} axis
     * @param {'median'|'random'|'none'} partitionStyle
     * @param {number} lo
     * @param {number} hi
     * @returns {null|KDNode<T>}
     * IDEA: you may consider random sampling instead of exact median partitioning
     */
    _reconstructSubtree(nodes, axis, partitionStyle, lo, hi) {
        if (lo > hi) return null;
        axis = axis >= this.#k ? 0 : axis;

        const mid = Math.floor((lo + hi) / 2);

        switch (partitionStyle) {
            case "median":
                KDTree.quickSelect(nodes, mid, lo, hi, (a, b) => {
                    const va = a.pos[axis];
                    const vb = b.pos[axis];
                    if (typeof va === "string" || typeof vb === "string") return va.localeCompare(vb);
                    return va - vb;
                });
                break;
            case "random":
                if (lo === 0 && hi >= nodes.length - 1)
                    shuffleArrayInPlace(nodes);
                break;
            case "none":
                void 0;
        }

        const medNode = nodes[mid];
        medNode.axis = axis;

        medNode.left = this._reconstructSubtree(nodes, axis + 1, partitionStyle, lo, mid - 1);
        this.refreshSubtreeInfo(medNode);

        medNode.right = this._reconstructSubtree(nodes, axis + 1, partitionStyle, mid + 1, hi);
        this.refreshSubtreeInfo(medNode);

        return medNode;
    }

    /**
     * Fully rebuilds the KD-tree into a balanced state. This deconstructs the entire
     * tree, removes nodes marked as deleted, and reconstructs it using median
     * partitioning to restore ideal KD-tree balance.
     */
    rebalanceTree() {
        const nodes = this.deconstructSubtree(this.#root, this.#root);
        this.reconstructSubtree(nodes, 0, 'median')
    }

    /**
     * Rebalances a specific subtree by deconstructing it, removing deleted nodes,
     * and rebuilding it with median partitioning. The rebuilt subtree is reattached
     * to its original parent (or treated as a root if no anchor is provided).
     * @param {KDNode<T>} subtreeRoot
     * @param {KDNode<T>|null} [subtreeAnchor]
     * @returns {KDNode<T>} newSubtreeRoot
     */
    rebalanceSubtree(subtreeRoot, subtreeAnchor) {
        if (!subtreeAnchor)
            this.pathToNode(subtreeRoot, 'pre-order', (node) => subtreeAnchor = node);

        const subtreeNodes = this.deconstructSubtree(subtreeRoot);
        const anchorOrStartAxis = subtreeAnchor ?? 0;
        const newSubtreeRoot = this.reconstructSubtree(subtreeNodes, anchorOrStartAxis, 'median');
        this.pathToNode(subtreeRoot, 'post-order', (node) => this.refreshSubtreeInfo(node));
        return newSubtreeRoot;
    }

    /**
     * Cleans the entire tree by removing all deleted nodes and reconstructing it
     * without rebalancing. Preserves original ordering while eliminating dead nodes.
     */
    cleanTree() {
        const nodes = this.deconstructSubtree(this.#root, this.#root);
        this.reconstructSubtree(nodes, 0, 'none')
    }

    /**
     * Cleans the provided subtree by removing deleted nodes and reconstructing it
     * without rebalancing. The cleaned subtree is reattached to its original parent.
     * @param {KDNode<T>} subtreeRoot
     * @param {KDNode<T>|null} [subtreeAnchor]
     * @returns {KDNode<T>} newSubtreeRoot
     */
    cleanSubtree(subtreeRoot, subtreeAnchor) {
        if (!subtreeAnchor)
            this.pathToNode(subtreeRoot, 'pre-order', (node) => subtreeAnchor = node);

        const subtreeNodes = this.deconstructSubtree(subtreeRoot);
        const anchorOrStartAxis = subtreeAnchor ?? 0;
        const newSubtreeRoot = this.reconstructSubtree(subtreeNodes, anchorOrStartAxis, 'none');
        this.pathToNode(subtreeRoot, 'post-order', (node) => this.refreshSubtreeInfo(node));
        return newSubtreeRoot;
    }

    /**
     * Helper function to update the tree/node info at the provided node
     * @param {KDNode<T>} node
     */
    refreshSubtreeInfo(node) {
        const lhs = node.left;
        const rhs = node.right;
        node.height = 1 + Math.max(lhs?.height ?? 0, rhs?.height ?? 0);
        node.size = 1 + (lhs?.size ?? 0) + (rhs?.size ?? 0);
        if (this.#duplicates.has(node)) node.size += this.#duplicates.get(node).length;
    }

    /**
     * Adds a duplicate entry in the duplicates map under the provided `owner`. If `owner` does not yet
     * have an entry in the duplicates map, one will be created with this method
     * @param {KDNode<T>} owner
     * @param {KDNode<T>} renter
     */
    #addDuplicate(owner, renter) {
        /** @type {KDNode<T>[]} */
        let renters = [];
        if (this.#duplicates.has(owner)) renters = this.#duplicates.get(owner) ?? [];
        renters.push(renter);
        this.#duplicates.set(owner, renters)
    }

    /**
     * QuickSelect helper (in-place median selection)
     * @template T
     * @param {T[]} arr
     * @param {number} k
     * @param {number} lo
     * @param {number} hi
     * @param {(a: T, b: T) => number} compareFn
     */
    static quickSelect(arr, k, lo, hi, compareFn) {
        while (lo < hi) {
            const pivotIdx = lo + Math.floor(Math.random() * (hi - lo + 1));
            const pivotVal = arr[pivotIdx];
            [arr[pivotIdx], arr[hi]] = [arr[hi], arr[pivotIdx]];

            let storeIdx = lo;
            for (let i = lo; i < hi; i++) {
                if (compareFn(arr[i], pivotVal) < 0) {
                    [arr[i], arr[storeIdx]] = [arr[storeIdx], arr[i]];
                    storeIdx++;
                }
            }
            [arr[storeIdx], arr[hi]] = [arr[hi], arr[storeIdx]];

            if (storeIdx === k) return;
            if (storeIdx > k) hi = storeIdx - 1;
            else lo = storeIdx + 1;
        }
    }

    /**
     * Helper function to check if the provided position of a node is inside the provided window
     * @param {KDNode<T>} node
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win - [[dimMin, dimMax], ...kDims]
     */
    static isNodeInWindow(node, win) {
        if (!node || !win) return false;
        let inside = true;

        for (let dim = 0; dim < win.length; dim++) {
            if (dim >= node.pos.length) {
                inside = false;
                break;
            }

            const isLowerBounded = win[dim][0] === undefined || node.pos[dim] >= win[dim][0];
            const isUpperBounded = win[dim][1] === undefined || node.pos[dim] <= win[dim][1];

            if (!isLowerBounded || !isUpperBounded) {
                inside = false;
                break;
            }
        }

        return inside
    }

    /**
     * Helper function to return the node (between `a` and `b`) that is closest, distance-wise, to the `ref` node
     * @param {KDNodeComparableType[]} ref
     * @param {KDNode<T>} a
     * @param {KDNode<T>} b
     * @returns {{node: KDNode<T>, dist: number}}
     */
    static compareFn(ref, a, b) {
        if (!a && !b) return {node: null, dist: Infinity};
        if (!a)       return {node: b,   dist: this.#l1(ref, b.pos)};
        if (!b)       return {node: a,   dist: this.#l1(ref, a.pos)};

        const aDist = this.#l1(ref, a.pos);
        const bDist = this.#l1(ref, b.pos);

        return aDist <= bDist ? {node: a, dist: aDist} : {node: b, dist: bDist};
    }

    /**
     * L1 (Manhattan) distance:
     * @param {KDNodeComparableType[]} ref
     * @param {KDNodeComparableType[]} pos
     * @returns {number}
     */
    static #l1(ref, pos) {
        let d = 0;

        for (let i = 0; i < ref.length; i++) {
            const r = ref[i];
            const p = pos[i];

            if (typeof r === "string" && typeof p === "string") {
                // simple char-wise L1 for now
                const len = Math.min(r.length, p.length);
                for (let j = 0; j < len; j++)
                    d += Math.abs(r.charCodeAt(j) - p.charCodeAt(j));
                d += Math.abs(r.length - p.length) * 255; // penalty for different lengths
            }
            else {
                d += Math.abs(r - p);
            }
        }
        return d;
    }

    /**
     * Axis-Dominance "distance":
     * @param {KDNodeComparableType[]} ref
     * @param {KDNodeComparableType[]} pos
     * @returns {number}  // 0 = perfect match, ref.length = worst
     */
    static #axisDominance(ref, pos) {
        let score = 0;

        for (let axis = 0; axis < ref.length; axis++) {
            const r = ref[axis];
            const p = pos[axis];

            let diff = 0;

            if (typeof r === "string" && typeof p === "string") {
                const len = Math.min(r.length, p.length);
                for (let i = 0; i < len; i++)
                    diff += Math.abs(r.charCodeAt(i) - p.charCodeAt(i));

                // penalty for unequal lengths (very important, otherwise "a" and "abcde" look identical)
                diff += Math.abs(r.length - p.length) * 255;
            }
            else {
                diff = Math.abs(r - p);
            }

            // A winner/loser axis:
            //   If diff != 0, we consider this axis "lost" (score += 1)
            //   If diff == 0, perfect alignment on this axis (score += 0)
            //
            // NOTE: You *could* normalize like your old version:
            // score += diff / (maxDiff || 1)
            // But here we isolate it so compareFn can use both aVal / bVal.
            if (diff > 0) score += 1;
        }

        return score;
    }

    /**
     * Checks for equality between two positions. Returns true if they are equivalent
     * @param {KDNodeComparableType[]} a
     * @param {KDNodeComparableType[]} b
     * @returns {boolean}
     */
    static #testPosEquality(a, b) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
    }
}
