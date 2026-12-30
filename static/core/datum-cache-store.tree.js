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

import {KDNode, KDTree} from "../utils/kd-tree.js";
import {Datum} from "../objs/datum.js";
import {DatumCacheStoreHyperparams} from "./datum-cache-store.hyperparams.js";

/**
 * @extends {KDNode<Datum>}
 */
export class DatumCacheStoreNode extends KDNode {

    /**
     * @override
     * @type {DatumCacheStoreNode}
     */
    left;

    /**
     * @override
     * @type {DatumCacheStoreNode}
     */
    right;

    /** @type {number} */
    byteSize = 0;

    /** @type {number} */
    treeByteSize = 0;

    /** @type {string|undefined} */
    flashAddr;

    /** @type {number|undefined} */
    vestigeCarrierId;

    /** @type {boolean} */
    get isFlashNode () { return this.flashAddr != null; }

    /** @type {boolean} */
    get isVestigeCarrier () { return this.vestigeCarrierId != null; }

    /**
     * @param {Datum} datum
     * @param {KDNodeComparableType[]} pos
     */
    constructor(datum, pos) {
        super(datum, pos);
    }

    /**
     * @override
     * @returns {number}
     */
    estByteSize() {
        let byteSize = super.estByteSize();
        byteSize += 16;                             // byteSize
        byteSize += 16;                             // treeByteSize
        byteSize += this.isVestigeCarrier ? 16 : 0; // vestigeCarrierId
        return byteSize;
    }
}

/**
 * @extends {KDTree<Datum>}
 */
export class DatumCacheStoreTree extends KDTree {

    /** @type {DatumCacheStoreMemoryLifecycleHandles} */
    #memoryLifecycleHandles;

    /** @type {(subtree: KDNode, anchor: KDNode|null, taskType: 'rebalance'|'clean') => void} */
    #scheduleRequest;

    /** @type {{rebalance: boolean, clean: boolean}} */
    #maintenanceLocks;

    /** @type {{rebalance: WeakSet<KDNode>, clean: WeakSet<KDNode>}} */
    #maintenanceSchedules;

    /** @type {DatumCacheStoreNode} */
    get root() { return super.root; }

    /**
     * @protected
     * @returns {WeakMap<DatumCacheStoreNode, DatumCacheStoreNode[]>}
     */
    get duplicates() {
        return super.duplicates;
    }

    /**
     * @param {DatumCacheStoreMemoryLifecycleHandles
     *         & {scheduleMaintenance: (subtree: KDNode, anchor: KDNode|null, taskType: 'rebalance'|'clean') => void}
     *         } lifecycleHandles
     */
    constructor(lifecycleHandles) {
        super();
        const {alloc, realloc, dealloc, rezero, scheduleMaintenance} = lifecycleHandles;
        this.#memoryLifecycleHandles = {alloc, realloc, dealloc, rezero}
        this.#scheduleRequest = scheduleMaintenance;
        this.#maintenanceLocks = {rebalance: false, clean: false};
        this.#maintenanceSchedules = {rebalance: new WeakSet(), clean: new WeakSet()};
    }

    /**
     * @override
     */
    insertNode(node) {
        const res = super.insertNode(node);
        this.#maintenanceLocks.clean = false;
        this.#maintenanceLocks.rebalance = false;
        return res;
    }

    /**
     * @private
     * @override
     */
    _insertNode(node, cursorNode, depth) {
        this.#performBalanceCheckup(cursorNode);
        this.#performHealthCheckup(cursorNode);
        return super._insertNode(node, cursorNode, depth);
    }

    /**
     * @private
     * @override
     */
    _deconstructSubtree(node, includeDeletions, outNodes, ht) {
        if (!(node instanceof DatumCacheStoreNode)) return;

        const shouldDelete = includeDeletions !== true && node.deleted === true;

        // Temporarily undelete this node if it is a vestige carrier and has been soft deleted to avoid removal
        if (shouldDelete && node.isVestigeCarrier) node.deleted = false;
        else if (shouldDelete) this.#memoryLifecycleHandles.dealloc(node);

        super._deconstructSubtree(node, includeDeletions, outNodes, ht);

        // Restore vestige deletion state if needed
        if (shouldDelete && node.isVestigeCarrier) node.deleted = true;
    }

    /**
     * @override
     */
    rebalanceTree() {
        super.rebalanceTree();
        this.#maintenanceSchedules.rebalance = new WeakSet();
        this.#maintenanceSchedules.clean = new WeakSet();
    }

    /**
     * @override
     */
    rebalanceSubtree(subtreeRoot, subtreeAnchor) {
        const res = super.rebalanceSubtree(subtreeRoot, subtreeAnchor);
        this.#maintenanceSchedules.rebalance.delete(subtreeRoot);
        this.#maintenanceSchedules.clean.delete(subtreeRoot);
        return res;
    }

    /**
     * @override
     */
    cleanTree() {
        super.cleanTree();
        this.#maintenanceSchedules.clean = new WeakSet();
    }

    /**
     * @override
     */
    cleanSubtree(subtreeRoot, subtreeAnchor) {
        const res = super.cleanSubtree(subtreeRoot, subtreeAnchor);
        this.#maintenanceSchedules.clean.delete(subtreeRoot);
        return res;
    }

    /**
     * @override
     * @param {DatumCacheStoreNode} node
     */
    refreshSubtreeInfo(node) {
        super.refreshSubtreeInfo(node);
        let totalByteSize = node.byteSize ?? 0;
        if (node.left) totalByteSize += node.left.treeByteSize ?? node.left.byteSize ?? 0;
        if (node.right) totalByteSize += node.right.treeByteSize ?? node.right.byteSize ?? 0;

        if (this.duplicates.has(node))
            for (const dupe of this.duplicates.get(node)) totalByteSize += dupe.byteSize ?? 0;

        node.treeByteSize = totalByteSize;
    }

    /**
     * Inspects the balance of the provided subtree to see if the subtree needs to be rebalanced
     * @param {DatumCacheStoreNode} subtree
     */
    #performBalanceCheckup(subtree) {
        if (!subtree) return;

        // Check maintenance schedule to see if we need to temporarily lock ourselves out of
        // scheduling rebalance tasks
        if (this.#maintenanceSchedules.rebalance.has(subtree)) this.#maintenanceLocks.rebalance = true;

        // We'll want to rebalance this subtree IMMEDIATELY if its height exceeds the set max tree height
        // in order to avoid exceeding the maximum call stack depth when scanning this subtree
        if (subtree.height > DatumCacheStoreHyperparams.MAX_TREE_HEIGHT) {
            this.rebalanceSubtree(subtree, null);
            return;
        }

        // Check if we've been temporarily locked out from rebalance scheduling
        if (this.#maintenanceLocks.rebalance === true) return;

        const left = subtree.left;
        const right = subtree.right;
        const lhsSize = left ? left.size : 0;
        const rhsSize = right ? right.size : 0;
        const lhsHeight = left ? left.height : 0;
        const rhsHeight = right ? right.height : 0;
        if ((lhsSize | rhsSize) === 0) return;

        // Use heuristics to determine if we ought to schedule a rebalance task
        /*
         * We only rebalance a subtree when two things are true:
         * (1) heightSim < imbalanceTolerance → the subtree is structurally skewed,
         * and (2) sizeSim > sizeLimit → the child subtrees are similar enough in size
         * that rebalancing would actually *fix* the skew. This second check prevents
         * pointless rebalances in situations where one side is permanently larger
         * (e.g., 100k vs 10k elements), where a local rebuild wouldn’t meaningfully
         * improve search performance. In short: heightSim detects imbalance,
         * sizeSim ensures it’s *worth* fixing, and together they avoid costly
         * unnecessary O(n k log n) rebalances while still keeping the tree healthy.
         */
        const sizeSim = lhsSize < rhsSize ? lhsSize / rhsSize : rhsSize / lhsSize;
        const heightSim = lhsHeight < rhsHeight ? lhsHeight / rhsHeight : rhsHeight / lhsHeight;
        const imbalanceTolerance = DatumCacheStoreHyperparams.TREE_SIZE_TO_IMBALANCE_TOLERANCE(subtree.size);
        const sizeLimit = 1 - imbalanceTolerance;
        const needsRebalance = (heightSim < imbalanceTolerance) && (sizeSim > sizeLimit);

        if (needsRebalance) {
            this.#maintenanceSchedules.rebalance.add(subtree);
            this.#scheduleRequest(subtree, null, 'rebalance');
        }
    }

    /**
     * Inspects the deletion status the provided subtree to see if it should be cleaned up
     * and removed from tree
     * @param {DatumCacheStoreNode} subtree
     */
    #performHealthCheckup(subtree) {
        if (!subtree) return;
        if (subtree.deleted !== true) return;

        // Check all maintenance schedules to see if we need to temporarily lock ourselves out of
        // scheduling cleanup tasks
        if (this.#maintenanceSchedules.clean.has(subtree)) this.#maintenanceLocks.clean = true;
        else if (this.#maintenanceSchedules.rebalance.has(subtree)) this.#maintenanceLocks.clean = true

        // Check if we've been temporarily locked out from cleanup scheduling
        if (this.#maintenanceLocks.clean === true) return;

        // Use heuristics to determine if we ought to schedule a cleanup task
        const randFraction = Math.random();
        const cleanupProb = DatumCacheStoreHyperparams.TREE_SIZE_TO_CLEANUP_PROBABILITY(subtree.size);
        const shouldClean = randFraction <= cleanupProb;

        if (shouldClean) {
            this.#maintenanceSchedules.clean.add(subtree);
            this.#scheduleRequest(subtree, null, 'clean');
        }
    }
}