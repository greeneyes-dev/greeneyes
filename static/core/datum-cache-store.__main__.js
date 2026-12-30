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

import {Datum, DatumArray} from "../objs/datum.js";
import {KDTree, KDNode} from "../utils/kd-tree.js";
import {GeelFieldType} from "../enums/geel-field-type.js";
import {accessTensor, tensorShape, tensorShapeInfo, traverseRaggedTensorBF,
        traverseRaggedTensorDF} from "../utils/tensor-ops.js";
import {NdArray} from "../utils/ndarray.js";
import {TaskRunner} from "../utils/task-runner.js";
import {DeltaVarintArray} from "../utils/delta-varint-array.js";
import {RingBufferQueue} from "../utils/ring-buffer-queue.js";
import {IGeelTensor} from "../interfaces/i-geel-tensor.js";
import {DatumCacheStoreRetentionMode} from "../enums/datum-cache-store.retention-mode.js";
import {AxisDescriptorType} from "../enums/axis-descriptor-type.js";
import {DatumCacheStoreAxes} from "./datum-cache-store.axes.js";
import {DatumCacheStoreAxesTranslator} from "./datum-cache-store.axes.translator.js";
import {DatumCacheStoreBuffer} from "./datum-cache-store.buffer.js";
import {DatumCacheStoreFlashmap} from "./datum-cache-store.flashmap.js";
import {estByteSize, shuffleArrayInPlace} from "../utils/__index__.js";
import {DatumCacheStoreTree, DatumCacheStoreNode} from "./datum-cache-store.tree.js";
import {DatumCacheStoreVestige} from "./datum-cache-store.vestige.js";
import {DatumBackingStore} from "./datum-backing-store.js";
import {DatumCacheStoreAlertType} from "../enums/datum-cache-store.alert-type.js";
import {DatumCacheStoreEventType} from "../enums/datum-cache-store.event-type.js";


/**
 * @typedef {Object} DatumCacheStoreConfigOptions
 * @property {'breadth-first' | 'depth-first'} dimSourcingStyle
 * @property {DatumCacheStoreRetentionMode.Value} retentionMode
 * @property {boolean} recognizeNestedDims
 * @property {'ignore'|'coerce'} axisMisalignmentPolicy
 * @property {AxisDescriptorType.Value | null} defaultDescriptorForDiscreteAxes
 * @property {boolean} canShowLukewarmRegions
 */
/**
 * @typedef {Object} DatumCacheStoreDatumInfo
 * @property {number|undefined} sharedByteSize
 * @property {number|undefined} sharedByCount
 * @property {string|undefined} datumNatTensorCtxHash
 * @property {number|undefined} datumNatOffset
 * @property {boolean|undefined} _newAllocFlag
 */
/**
 * @typedef {Object} DatumCacheStoreDeallocatedRegion
 * @property {number} natByteSize
 * @property {number|null} natOffsetStart
 * @property {KDNodeComparableType[]} regionStart
 * @property {KDNodeComparableType[]} regionEnd
 * @property {number} expungedCount
 * @property {DeltaVarintArray} archivedDatumIds
 */
/**
 * @typedef {Object} DatumCacheStoreAlertHookContext
 * @property {DatumCacheStoreAlertType.Value} alertType
 * @property {string} alertMsg
 */
/**
 * @typedef {Object} DatumCacheStoreQueryResult
 * @property {{datum: Datum, pos: KDNodeComparableType[], idx: (number|undefined)[]}[]} data
 * @property {{id: number, start: KDNodeComparableType[], end: KDNodeComparableType[]}[]} coldSpots
 */
/**
 * @typedef {Object} DatumCacheStoreUserMetrics
 * @property {number} readCount
 * @property {number} lastReadTimestamp
 * @property {number} readsPerSec
 * @property {number} writeCount
 * @property {number} lastWriteTimestamp
 * @property {number} writesPerSec
 */
/**
 * @typedef {Object} DatumCacheStoreMemoryMetrics
 * @property {number} flash
 * @property {number} buffer
 * @property {number} tree
 * @property {number} overhead
 * @property {number} cold
 */
/**
 * @typedef {Object} DatumCacheStoreMemoryLifecycleHandles
 * @property {(_:DatumCacheStoreNode) => void} alloc
 * @property {(_:DatumCacheStoreNode) => void} dealloc
 * @property {(_:DatumCacheStoreNode) => void} realloc
 * @property {(transferable: boolean) => void} rezero
 */


export class DatumCacheStore {

    /** Converts an IO pressure val (reads/sec + writes/sec) to a CPU pressure tolerance val (clocktime, ms) */
    static IO_PRESSURE_TO_CPU_PRESSURE_TOLERANCE = (x, A=2, GAMMA=0.5, PHASE=1) => A * (x ** GAMMA) + PHASE;

    static DEFAULT_COMPARABLE_TYPE = "string";

    static DEFAULT_COMPARABLE_TYPE_COERCION_OP = (input) => `${input}`;

    /** @type {DatumCacheStoreConfigOptions} */
    #config;

    /** @type {Map<string, Set<string>|null>} */
    #retainFields;

    /** @type {DatumCacheStoreTree} */
    #kdtree;

    /** @type {DatumCacheStoreBuffer} */
    #ingressBuffer;

    /** @type {DatumCacheStoreFlashmap} */
    #flashmap;

    /** @type {DatumCacheStoreAxes} */
    #axes;

    /** @type {Map<number, DatumCacheStoreVestige>} */
    #vestiges;

    /** @type {WeakMap<Datum, DatumCacheStoreDatumInfo>} */
    #datumMetadataMap;

    /** @type {Map<string, number>} */
    #datumNatVecLenMap;

    /** @type {Map<string, IGeelTensorTensorInfo[]>} */
    #datumNatCtxMap;

    /** @type {DatumCacheStoreMemoryMetrics} */
    #memoryUsage;

    /** @type {DatumCacheStoreUserMetrics} */
    #userMetrics;

    /** @type {KDNodeComparableType[] | [KDNodeComparableType, KDNodeComparableType][] | null} */
    #lastQueryLocOrWin;

    /** @type {boolean} */
    #isStoreDirty;

    /** @type {(alertCtx: DatumCacheStoreAlertHookContext) => void} */
    onAlert = (alertCtx) => void 0;

    /** @type {(readout: DatumCacheStoreEventType.Value) => void} */
    onStatusReadout = (readout) => void 0;

    /** @type {number} */
    get itemCount() { return this.#kdtree.size + this.#ingressBuffer.length + this.#flashmap.size; }

    /** @type {DatumCacheStoreMemoryMetrics} */
    get memoryUsage () { return this.#memoryUsage; };

    /** @type {DatumCacheStoreUserMetrics} */
    get userMetrics () { return this.#userMetrics; };

    /** @type {number[]} */
    get vestigeBinFileIds () { return Array.from(this.#vestiges.values().map(x => x.id))}

    /**
     * @param {DatumCacheStoreConfigOptions} [config]
     */
    constructor(config) {
        this.#config = {
            dimSourcingStyle: 'depth-first',
            retentionMode: DatumCacheStoreRetentionMode.ROBUST,
            recognizeNestedDims: true,
            axisMisalignmentPolicy: 'coerce',
            defaultDescriptorForDiscreteAxes: AxisDescriptorType.RANK_ORDER,
            canShowLukewarmRegions: true,
            ...(config ?? {})
        };
        this.#retainFields = new Set();
        this.#reinitialize();
    }

    /**
     * Helper function for setting all properties to initial/default values
     */
    #reinitialize() {
        this.onStatusReadout(DatumCacheStoreEventType.REINITIALIZE);

        this.#axes = new DatumCacheStoreAxes(this.#config);
        this.#vestiges = new Map();
        this.#lastQueryLocOrWin = null;
        this.#datumMetadataMap = new WeakMap();
        this.#datumNatVecLenMap = new Map();
        this.#datumNatCtxMap = new Map();
        this.#memoryUsage = {flash: 0, buffer: 0, tree: 0, overhead: 0, cold: 0};
        this.#userMetrics = {readCount: 0, lastReadTimestamp: Date.now(), readsPerSec: 0,
            writeCount: 0, lastWriteTimestamp: Date.now(), writesPerSec: 0};

        this.#flashmap = new DatumCacheStoreFlashmap(this.#userMetrics, {
            alloc: (node) => this.#allocNode(node, 'flash'),
            realloc: (node) => {
                this.#reallocNode(node, 'flash', 'buffer');
                this.#ingressBuffer.push(node);
            },
            dealloc: (node) => {
                const isNodeWeak = node instanceof WeakRef;
                node = isNodeWeak ? node.deref() : node;
                if (node && isNodeWeak) node.deleted = this.#isStoreDirty = true;
                else if (node) this.#deallocNode(node, 'flash');
            },
            rezero: (transferable) => {
                if (transferable) {
                    this.#memoryUsage.buffer += this.#memoryUsage.flash;
                    const isRollingOver = this.#flashmap.isRollingOver;
                    if (isRollingOver) this.onStatusReadout(DatumCacheStoreEventType.FLASHMAP_ROLLOVER);
                    else this.onStatusReadout(DatumCacheStoreEventType.FLASHMAP_ROLLBACK);
                }
                this.#memoryUsage.flash = 0;
            }
        });

        this.#ingressBuffer = new DatumCacheStoreBuffer(this.#userMetrics, {
            alloc: (node) => this.#allocNode(node, 'buffer'),
            realloc: (node) => {
                this.#reallocNode(node, 'buffer', 'tree');
                this.#kdtree.insertNode(node);
            },
            dealloc: (node) => this.#deallocNode(node, 'buffer'),
            rezero: (transferable) => {
                if (transferable) {
                    this.#memoryUsage.tree += this.#memoryUsage.buffer;
                    this.onStatusReadout(DatumCacheStoreEventType.BUFFER_FLUSH);
                }
                this.#memoryUsage.buffer = 0;
            }
        });

        this.#kdtree = new DatumCacheStoreTree({
            alloc: (node) => void 0,
            realloc: (node) => void 0,
            dealloc: (node) => this.#deallocNode(node, 'tree'),
            rezero: (transferable) => this.#memoryUsage.tree = 0,
            scheduleMaintenance: (subtree, anchor, taskType) =>
                this.#scheduleTreeMaintenance(subtree, taskType, anchor)
        });
    }

    /**
     * Destroys existing cache data (if any) and rebuilds a new partition from the provided sample data
     * @param {Datum | DatumArray} sampleData
     * @param {{nAxes?: number, axisOverrides?: Array<GeelFieldType.Value|null>,
     *          axisDescriptors?: Array<AxisDescriptorType.Value|null>}} axisSettings
     * @throws {Error}
     */
    rebuild(sampleData, axisSettings) {
        const {nAxes, axisOverrides, axisDescriptors} = axisSettings;
        this.#reinitialize();

        /** @type {string[]} */
        let axisDtypes;
        let nAxesTarg = nAxes ?? axisOverrides?.length;

        traverseRaggedTensorDF(sampleData, (elem, elemIdx) => {
            if (!(elem instanceof Datum)) return;

            const tensorPathInfo = sampleData.tensorPathInfo(elemIdx);
            const axisInfo = this.#parseAxisInfo(elem, elemIdx, tensorPathInfo, axisOverrides);

            nAxesTarg = nAxes ?? Math.max(nAxesTarg ?? 0, axisInfo.axisDtypes.length);

            const templateAxes = new DatumCacheStoreAxes(this.#config);
            axisDtypes = axisDtypes ?? axisInfo.axisDtypes;
            axisDtypes.forEach((dtype, i) => templateAxes.addAxis(dtype, axisOverrides?.[i], null));

            templateAxes.synchronizeWith(axisInfo, nAxesTarg);
            axisDtypes = templateAxes.dtypes;
        });

        if (!nAxesTarg || !axisDtypes || nAxesTarg !== axisDtypes.length) {
            throw new Error('Could not derive axis data types from sample data')
        }

        for (let i = 0; i < nAxesTarg; i++) {
            const dtype = axisDtypes[i];
            const override = axisOverrides ? axisOverrides[i] : null;
            const descriptor = axisDescriptors && axisDescriptors[i] ? axisDescriptors[i] : null;
            const translator = descriptor ? DatumCacheStoreAxesTranslator.from(descriptor) : null;
            this.#axes.addAxis(dtype, override, translator);
        }
    }

    /**
     * Applies a new partition to all items in the cache according to the provided axes. This destroys
     * the old partition, if any. If axis settings are not provided, this method will assume the existing
     * axis settings are to be reused when performing repartition
     * @param {{nAxes?: number, axisOverrides?: Array<GeelFieldType.Value|null>,
     *          axisDescriptors?: Array<AxisDescriptorType.Value|null>} | null} [axisSettings]
     * @throws {Error}
     */
    repartition(axisSettings) {
        this.onStatusReadout(DatumCacheStoreEventType.REPARTITION);

        if (!this.#config.retentionMode.equals(DatumCacheStoreRetentionMode.ROBUST))
            throw new Error('Cannot apply repartition to existing data due to insufficient metadata');

        if (this.#vestiges.size)
            throw new Error('Repartition blocked. Cold memory regions detected. Repartitioning datasets'
                + ' that live partially in cold storage segments is currently not supported');

        let nAxesTarg = this.#axes.count;
        let axisOverrides = this.#axes.overrides;

        if (axisSettings) {
            const axisDescriptors = axisSettings.axisDescriptors;
            axisOverrides = axisSettings.axisOverrides;
            nAxesTarg = Math.max(axisSettings.nAxes ?? 0, axisOverrides?.length ?? 0);

            if (nAxesTarg < 0)
                throw Error('Could not resolve any axes to repartition upon from provided input');

            this.#axes.reconfigure(nAxesTarg, axisOverrides, axisDescriptors);
        }

        // Reset axis translators if any
        this.#axes.translators.forEach(t => t?.clear());

        // Collect all nodes from all cache regions
        /** @type {[DatumCacheStoreNode, string, string|undefined][]} [node, cacheRegion, flashAddrIfNeeded][] */
        const nodeInfoList = this.#kdtree
            .deconstructTree(true, true)
            .map(x => [x, 'tree']);
        for (const nodeNRegion of this.#transientCacheIterator(true))
            nodeInfoList.push(nodeNRegion);

        // Clear all cache regions
        this.#flashmap.clear();
        this.#ingressBuffer.clear();
        this.#kdtree.destroy();

        /** @type {[DatumCacheStoreNode, string, string|undefined][]} [node, cacheRegion, flashAddrIfNeeded][] */
        let overflow = [];
        let seen = new WeakSet();
        let i = 0;

        // Begin looping through all nodes and adjusting their positions by replacing them wholesale.
        // Nodes must be recreated because the new-ly selected axes may require a different number of
        // nodes than the prior axes
        while (i < nodeInfoList.length) {
            if (nodeInfoList[i] == null) { i++; continue; }
            const [node, cacheRegion] = nodeInfoList[i];
            const datum = node.data;

            if (node.deleted || seen.has(datum) || !datum) {
                this.#deallocNode(node, cacheRegion); nodeInfoList[i] = null; i++; continue;
            } else
                seen.add(datum);

            const datumMetadata = this.#datumMetadataMap.get(datum);
            const ogTensorPathInfo = this.#datumNatCtxMap.get(datumMetadata.datumNatTensorCtxHash);
            const datumLowIdx = Array(Math.max(ogTensorPathInfo.length - 1, 0)).fill(0);
            const datumNatIdx = [...datumLowIdx, datumMetadata.datumNatOffset ?? 0];
            const datumCoordInfo = this.#parseAxisInfo(datum, datumNatIdx, ogTensorPathInfo, axisOverrides);

            nAxesTarg = Math.max(nAxesTarg, datumCoordInfo.axisDtypes.length);

            for (const conflict of this.#axes.synchronizeWith(datumCoordInfo, nAxesTarg)) {
                this.onAlert(conflict.misalignmentInfo);
                if (conflict.requiresRepartition) i = -1;
                if (conflict.irreconcilable) node.deleted = true;
            }

            if (i === -1) { seen = new WeakSet(); overflow = []; i++; continue; }
            if (node.deleted) { i++; continue; }

            this.#deallocNode(node, cacheRegion);
            this.#registerDatum(datum, datumMetadata);

            const newNodeOrNodes = this.#createNodeOrNodes(datum, datumCoordInfo.axisValues);
            const isMultiNodal = Array.isArray(newNodeOrNodes);

            for (let j = 0; j < (isMultiNodal ? newNodeOrNodes.length : 1); j++) {
                const newNode = isMultiNodal ? newNodeOrNodes[j] : newNodeOrNodes;
                const nodeInfo = [newNode, cacheRegion];

                if (cacheRegion === 'flash' || node.isFlashNode) {
                    const datumTensorCtx = {tensorPathInfo: ogTensorPathInfo}
                    const datumAnnotAddr = IGeelTensor.prototype.annotAddrForTensorAt(datumLowIdx, datumTensorCtx);
                    const flashAddr = isMultiNodal ? `${datumAnnotAddr}/${j}` : datumAnnotAddr;
                    nodeInfo.push(flashAddr);
                }

                if (j === 0) nodeInfoList[i] = nodeInfo;
                else overflow.push(nodeInfo);
            }
            i++;
        }

        // Shuffle the new nodes in an effort to create a more balanced partition
        shuffleArrayInPlace(nodeInfoList);
        shuffleArrayInPlace(overflow);

        // Rehydrate cache regions with newly partitioned nodes
        for (let i = overflow.length + nodeInfoList.length - 1; i >= 0; i--) {
            const srcArr = i < overflow.length ? overflow : nodeInfoList;
            const nodeInfo = srcArr.pop();
            if (!nodeInfo) continue;

            const [node, cacheRegion, flashAddrIfNeeded] = nodeInfo;
            this.#insertNodeOrNodes(node, flashAddrIfNeeded);
        }
    }

    /**
     * Specifies any datum level fields (stored properties) that need to be retained in the event
     * that `config.cacheRetentionMode` is set to `STRICT` and would otherwise be discarded in such
     * a case/configuration. There are no downsides to specifying these fields here in any case
     * @param {...GeelFieldType.Value} fields
     */
    setRetainFields(...fields) {
        this.#retainFields = new Map();

        for (const field of fields) {
            const name = field.fieldName;
            const sub  = field.subfieldName;

            const prev = this.#retainFields.get(name);
            if (prev === null) continue;

            if (prev instanceof Set && sub) {
                prev.add(sub);
                continue;
            }
            if (sub && !this.#retainFields.has(name)) {
                this.#retainFields.set(name, new Set([sub]));
                continue;
            }
            this.#retainFields.set(name, null);
        }
    }

    /**
     * Searches the entire cache for datums in the provided window. Optionally, an auto-downsample factor
     * (`adsFactor`) can be provided in which case the query result will be downsampled using
     * 'sliding-window median downsampling' which also effects the time and space complexity of the query
     * @param {[KDNodeComparableType, KDNodeComparableType][]} win - [[dimMin, dimMax], ...kDims]
     * @param {number} [maxFidelity]
     * @returns {DatumCacheStoreQueryResult}
     */
    windowQuery(win, maxFidelity) {
        this.#updateUserMetrics('read');
        this.#lastQueryLocOrWin = win;

        // Apply axis translations if needed and calculate working size
        win.forEach((x, i) => x.forEach((y, j) => win[i][j] = this.#axes.translators[i]?.coordAt(y) ?? y));
        const workingSize = this.#kdtree.size + this.#ingressBuffer.length + this.#flashmap.size;

        if (maxFidelity && workingSize > maxFidelity) {
            // Move all transient datum nodes into the kd tree to accurately calculate window population
            this.#flashmap.rolloverIfNeeded(true);
            this.#ingressBuffer.flushIfNeeded(true);
            const winSize = this.#kdtree.windowSize(win);

            if (winSize > maxFidelity) {
                const balanceFactor = Math.ceil(Math.max(winSize / maxFidelity - 1, 1) / 2)
                const results = this.#kdtree.downsampledWindowSearch(win, balanceFactor);
                return this.#queryResultZipper(results);
            }
        }

        const results = this.#kdtree.windowSearch(win);

        for (const node of this.#transientCacheIterator())
            if (node.deleted !== true && KDTree.isNodeInWindow(node, win))
                results.push(node);

        return this.#queryResultZipper(results);
    }

    /**
     * (Nearest Neighbor Query) Searches the entire cache for the nearest neighbor from the provided position
     * @param {KDNodeComparableType[]} targPos
     * @returns {DatumCacheStoreQueryResult}
     */
    nnQuery(targPos) {
        this.#updateUserMetrics('read');
        this.#lastQueryLocOrWin = targPos;

        // Apply axis translations if needed
        targPos.forEach((x, i) => targPos[i] = this.#axes.translators[i]?.coordAt(x) ?? x);
        let nn = this.#kdtree.nearestNeighborSearch(targPos);

        for (const node of this.#transientCacheIterator())
            if (node.deleted !== true)
                nn = KDTree.compareFn(targPos, node, nn ?? node).node;

        return this.#queryResultZipper([nn]);
    }

    /**
     * Adds a datum to the store cache
     * @param {Datum | DatumArray} data
     */
    insert(data) {
        traverseRaggedTensorBF(data, (datum, datumIdx, datumArr) => {
            this.#updateUserMetrics('write');

            // Parse datum context
            const isFlashDatum = (datumArr instanceof DatumArray && datumArr.tensorType != null) === false;
            const datumPathInfo = data.tensorPathInfo(datumIdx);
            const datumAddrContext = {tensorPathInfo: datumPathInfo, baseDatum: datum};
            const datumAnnotAddr = data.annotAddrForTensorAt(datumIdx, datumAddrContext);
            const datumNatVecPos = this.#datumNatVecLenMap.get(datumAnnotAddr) ?? datumIdx[datumIdx.length - 1] ?? 0;
            const datumNatIdx = datumIdx.length > 0 ? [...datumIdx.slice(0, -1), datumNatVecPos] : [];
            const datumCoordInfo = this.#parseAxisInfo(datum, datumNatIdx, datumPathInfo, this.#axes.overrides);

            for (const conflict of this.#axes.synchronizeWith(datumCoordInfo, this.#axes.count)) {
                this.onAlert(conflict.misalignmentInfo);
                if (conflict.irreconcilable) return;
                if (conflict.requiresRepartition) {
                    try { this.repartition(); }
                    catch (e) {
                        return this.onAlert({
                            alertMsg: e.message,
                            alertType: DatumCacheStoreAlertType.DATUM_IGNORED
                        });
                    }
                }
            }

            /** @type {DatumCacheStoreDatumInfo} */
            const datumMetadata = this.#registerDatum(datum);
            const nodeOrNodes = this.#createNodeOrNodes(datum, datumCoordInfo.axisValues);

            if (!isFlashDatum) {
                datumMetadata.datumNatOffset = datumNatVecPos;
                this.#datumNatVecLenMap.set(datumAnnotAddr, datumNatVecPos + 1);
            }

            switch (true) {
                case this.#config.retentionMode.equals(DatumCacheStoreRetentionMode.ROBUST):
                    const datumCtxHash = data.tensorCtxHash(datumIdx, datumAddrContext);
                    const isDatumCtxNew = !this.#datumNatCtxMap.has(datumCtxHash);

                    if (isDatumCtxNew) {
                        for (const x of datumPathInfo) delete x.tensorName; // should no longer be used
                        this.#datumNatCtxMap.set(datumCtxHash, datumPathInfo);
                    }
                    datumMetadata.datumNatTensorCtxHash = datumCtxHash;
                    break;

                case this.#config.retentionMode.equals(DatumCacheStoreRetentionMode.STRICT):
                    // Empty the datum, but keep the datum object alive for max compatability and to later use
                    // the pointer to the datum as an identifier for map operations. Also keep retain fields
                    datum.minimize(this.#retainFields);
                    break;

                case this.#config.retentionMode.equals(DatumCacheStoreRetentionMode.EPHEMERAL):
                    // TODO: ...
                    const nodes = Array.isArray(nodeOrNodes) ? nodeOrNodes : [nodeOrNodes];
                    for (const n of nodes) n.pos.forEach((x, i) => this.#axes.translators[i]?.insert(x));
                    return this.#queryResultZipper(nodes);
            }

            this.#insertNodeOrNodes(nodeOrNodes, isFlashDatum ? datumAnnotAddr : null);
        });
    }

    /**
     * Takes a node or nodes for a datum and inserts them into the node ingress buffer, or inserts
     * them into the flash node map instead if a flash address is provided.
     * @param {DatumCacheStoreNode|DatumCacheStoreNode[]} nodeOrNodes
     * @param {string|null} flashAddrIfFlashNode
     */
    #insertNodeOrNodes(nodeOrNodes, flashAddrIfFlashNode) {
        const isMultiNodal = Array.isArray(nodeOrNodes);
        const nodes = isMultiNodal ? nodeOrNodes : [nodeOrNodes];
        const isFlashInsert = Boolean(flashAddrIfFlashNode);

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];

            // Update and apply axis translators if needed
            node.pos = node.pos.map((x, i) => {
                this.#axes.translators[i]?.insert(x);
                return this.#axes.translators[i]?.coordOf(x) ?? x
            });

            if (isFlashInsert) {
                const flashAddr = isMultiNodal ? `${flashAddrIfFlashNode}/${i}` : flashAddrIfFlashNode;
                this.#flashmap.set(flashAddr, node);
            } else
                this.#ingressBuffer.push(node);
        }

        this.#flashmap.rollIfNeeded();
        this.#ingressBuffer.flushIfNeeded();
    }

    /**
     * Releases unused nodes from memory
     */
    cleanStoreIfNeeded() {
        if (!this.#isStoreDirty) return;
        this.#kdtree.cleanTree();
        this.#ingressBuffer.clean();
        this.#isStoreDirty = false;
    }

    /**
     * Attempts to reduce this cache's memory footprint to the specified budget.
     * This method is intended to be invoked externally during global memory pressure
     * events (e.g., "low-memory" warnings). The cache decides which entries to evict.
     * @param {number} [budgetByteSize]
     * @param {number} [defaultReduceByPct]
     */
    async triggerMemoryWarning(budgetByteSize, defaultReduceByPct = 0.25) {
        this.onStatusReadout(DatumCacheStoreEventType.MEMORY_WARNING);

        const lastQuery = this.#lastQueryLocOrWin;
        const mu = this.#memoryUsage;
        const activeByteSize = mu.flash + mu.buffer + mu.tree + mu.overhead;
        budgetByteSize = budgetByteSize ?? (activeByteSize - activeByteSize * defaultReduceByPct)

        if (budgetByteSize >= activeByteSize)
            return;

        let deltaByteSize = activeByteSize - budgetByteSize;

        // (FYI `mu.tree` is updated with flushes and rollovers)
        this.cleanStoreIfNeeded();
        if (deltaByteSize > mu.tree) this.#ingressBuffer.flushIfNeeded(true);
        if (deltaByteSize > mu.tree) this.#flashmap.rolloverIfNeeded(true);
        if (deltaByteSize > mu.tree) this.#ingressBuffer.flushIfNeeded(true);

        /** @type {DatumCacheStoreNode[]} */
        let nodeStack = [];
        let cursorNode = this.#kdtree.root;

        /**
         * Helper function that makes an array of and for two nodes, ordering them such that
         * the first node in the returned array is the furthest from the users last query.
         * This helps prevent purging data that the user is actively looking at or near
         * @type {(a: DatumCacheStoreNode|null, b: DatumCacheStoreNode|null) => DatumCacheStoreNode[]}
         */
        const preferredVisitSequence = (a, b) => {
            const win = Array.isArray(lastQuery) && Array.isArray(lastQuery[0]) ? lastQuery : null;
            const pos = Array.isArray(lastQuery) && !win ? lastQuery : null;
            let first = a;
            if (win) first = KDTree.isNodeInWindow(a, win) ? b : a;
            if (pos) first = KDTree.compareFn(pos, a, b).node;
            return [first, first === a ? b : a];
        }

        while (cursorNode && deltaByteSize > 0) {
            let continueSearchForIdealSubtree = false;

            for (const node of preferredVisitSequence(cursorNode.left, cursorNode.right)) {
                if (node && node.treeByteSize > deltaByteSize) {
                    nodeStack.push(cursorNode);
                    cursorNode = node;
                    continueSearchForIdealSubtree = true;
                    break;
                }
            }

            if (continueSearchForIdealSubtree)
                continue;

            // Found ideal subtree. Prune it
            const reclaimedBytes = await this.#pruneTree(cursorNode);

            for (let i = nodeStack.length - 1; i >= 0; i--)
                this.#kdtree.refreshSubtreeInfo(nodeStack[i]);

            cursorNode = this.#kdtree.root;
            deltaByteSize -= reclaimedBytes;
        }

        // Restore original flash cache rollover status if needed
        this.#flashmap.rollbackIfNeeded();

        // If the delta byte size is still greater than zero we have no choice but to wipe all data
        // and reinitialize
        if (deltaByteSize > 0) {
            this.#reinitialize();
            this.onAlert({
                alertType: DatumCacheStoreAlertType.EMERGENCY_PURGE,
                alertMsg: "System out of memory. Performed an emergency purge sequence. All data has been lost."
            })
        }
    }

    /**
     * Promotes a region of memory from cold storage (which may or may not be in secondary memory) back
     * into hot storage (primary memory, uncompressed). This makes any data within the provided region
     * and region bounds available and ready to read from again
     * @param {number} regionId
     * @param {KDNodeComparableType[]} [regionStart]
     * @param {KDNodeComparableType[]} [regionEnd]
     * @throws {Error}
     */
    async promoteColdRegion(regionId, regionStart, regionEnd) {
        const vestige = this.#vestiges.get(regionId);
        if (!vestige) return;

        console.log('VESTIGE', vestige.natByteSize, vestige.coldByteSize, vestige.size)

        /** @type {DatumCacheStoreVestige | null} */
        let vestigeSplinter;
        const bounds = {start: regionStart ?? vestige.regionStart, end: regionEnd ?? vestige.regionEnd};

        try {
            for await (const chunk of vestige.rehydrate()) {
                /** @type {{pos: KDNodeComparableType[], flashAddr: string|undefined}[]} */
                const insideNodeRecords = [];
                /** @type {{pos: KDNodeComparableType[], flashAddr: string|undefined}[]} */
                const outsideNodeRecords = [];

                // Find out which node records in this chunk are inside/outside the provided region
                for (const nodeInfo of chunk.nodeMetadata) {
                    const pos = nodeInfo.pos;
                    const isNodeInsidePromoRegion = DatumCacheStore.#pointBoundsCheck(pos, bounds, true);
                    if (isNodeInsidePromoRegion) insideNodeRecords.push(nodeInfo);
                    else outsideNodeRecords.push(nodeInfo);
                }

                // Reconstruct the nodes from the node records that are inside the promo region,
                // and move them into the primary storage data structures
                if (insideNodeRecords.length) {
                    this.#registerDatum(chunk.datum, chunk.datumMetadata);
                    for (const nodeInfo of insideNodeRecords) {
                        const node = new DatumCacheStoreNode(chunk.datum, nodeInfo.pos);
                        this.#insertNodeOrNodes(node, nodeInfo.flashAddr);
                    }
                }

                // Node records that are outside the promo region should be re-dehydrated into a
                // splinter vestige that will go back in cold storage
                if (outsideNodeRecords.length) {
                    vestigeSplinter = vestigeSplinter ?? this.#buildVestige([]);

                    for (const {pos} of outsideNodeRecords) {
                        vestigeSplinter.updateBoundsForPos(pos)
                        vestigeSplinter.size++;
                    }
                    await vestigeSplinter.dehydrate([{...chunk, nodeMetadata: outsideNodeRecords}]);
                }
            }
            this.onStatusReadout(DatumCacheStoreEventType.COLD_REGION_PROMOTED);
        }
        catch (e) {
            throw new Error("Rehydration failure. This cold memory region was" +
                " found to be inaccessible or unreadable. Data was lost.")
        }
        finally {
            // TODO: clean up node vestige carrier (need to add weak ref to node on vestige)
            // Delete the vestige associated with the provided region id and install new splinter vestige
            // if needed
            if (vestigeSplinter) {
                this.onStatusReadout(DatumCacheStoreEventType.VESTIGE_SPLINTER);

                // (very rough calculation of natural byte size for vestige splinter - but it's prolly fine)
                vestigeSplinter.natByteSize = vestige.natByteSize * (vestigeSplinter.size / vestige.size);
                this.#vestiges.set(vestigeSplinter.id, vestigeSplinter);
            }
            this.#vestiges.delete(vestige.id);
            await vestige.destroy();
        }
    }

    /**
     * Detaches all children of the provided subtree, hollows out the subtree root
     * by discarding its datum and leaving a vestige in its place (on the node metadata that is),
     * and then sequesters the subtree data into cold storage (compressed, relocated to secondary
     * memory if possible)
     * @param {DatumCacheStoreNode} subtreeRoot
     * @returns {Promise<number>} reclaimedBytes
     */
    async #pruneTree(subtreeRoot) {
        const prunedNodes = this.#kdtree
            .deconstructSubtree(subtreeRoot, null, true, true);

        if (!prunedNodes.length) return 0;

        this.onStatusReadout(DatumCacheStoreEventType.VESTIGE_CREATED);

        const vestige = this.#buildVestige(prunedNodes);
        vestige.carrierNodeRef = new WeakRef(subtreeRoot);
        this.#vestiges.set(vestige.id, vestige);

        const reclaimedBytes = prunedNodes.reduce((pv, cv) => pv + this.#deallocNode(cv, 'tree'), 0);
        vestige.natByteSize = reclaimedBytes;
        subtreeRoot.data = null;

        if (vestige.status.isDataSyncing)
            await vestige.status.dataSyncPromise;

        // If the data for this vestige is to be kept in primary memory, it will be accounted for here
        const mu = this.#memoryUsage;
        const retainedBytes = vestige.estByteSize()
        mu.overhead += retainedBytes - (vestige.localContainer.length ? vestige.coldByteSize : 0) + 8;
        return reclaimedBytes - retainedBytes - 8;
    }

    /**
     * Builds and returns a vestige from a provided list of nodes
     * @param {DatumCacheStoreNode[]} nodes
     * @returns {DatumCacheStoreVestige}
     */
    #buildVestige(nodes) {
        const mu = this.#memoryUsage;
        const backingCheck = DatumBackingStore.shared.availabilityCheck();

        const dataLossErrMsg =
            "Encountered an inaccessible or corrupt cold-memory region. Data was lost. " +
            "Verify volatile and persistent memory settings to preserve future data integrity.";

        const memoryLeakErrMsg =
            "Failed to deallocate a region of cold-memory. Data may have been leaked. " +
            "Manual cleanup may be needed to prevent runaway memory allocations if future attempts continue to fail.";

        return DatumCacheStoreVestige.from(nodes)
            .onDehydrate(async (vestige, chunkStream) => {
                try {
                    if (await backingCheck) {
                        const fileSize = await DatumBackingStore.shared.write(vestige.id, chunkStream);
                        vestige.coldByteSize = fileSize;
                        mu.cold += fileSize;
                    } else
                        for await (const bytes of chunkStream) {
                            vestige.localContainer.push(bytes);
                            vestige.coldByteSize += bytes.byteLength;
                            mu.cold += bytes.byteLength;
                        }
                } catch (e) {
                    this.onAlert({alertType: DatumCacheStoreAlertType.DATA_LOSS, alertMsg: dataLossErrMsg});
                }
            })
            .onRehydrate(async (vestige) => {
                try {
                    if (await backingCheck) return DatumBackingStore.shared.read(vestige.id);
                    return vestige.localContainer.values();
                } catch (e) {
                    this.onAlert({alertType: DatumCacheStoreAlertType.DATA_LOSS, alertMsg: dataLossErrMsg});
                }
            })
            .onMetadataRequest((vestige, datum) => {
                return this.#datumMetadataMap.get(datum);
            })
            .onResolveConflicts((vestige, conflictingVestigeId) => {
                const conflictingVestige = this.#vestiges.get(conflictingVestigeId);
                if (!conflictingVestige) return;
                return vestige.merge(conflictingVestige)
            })
            .onTeardown(async (vestige) => {
                try {
                    if (await backingCheck) await DatumBackingStore.shared.delete(vestige.id);
                    else vestige.localContainer.length = 0;

                    mu.cold -= Math.min(vestige.coldByteSize, mu.cold);
                    mu.overhead -= Math.min(vestige.estByteSize() + 8, mu.overhead);
                    mu.overhead = Math.max(mu.overhead, 0);

                    /** @type {DatumCacheStoreNode|undefined} */
                    const carrierNode = vestige.carrierNodeRef?.deref();
                    if (carrierNode) {
                        carrierNode.deleted = true;
                        carrierNode.vestigeCarrierId = undefined;
                        vestige.carrierNodeRef = undefined;
                        this.#scheduleTreeMaintenance(carrierNode, 'clean');
                    }

                } catch (e) {
                    this.onAlert({alertType: DatumCacheStoreAlertType.MEMORY_LEAK,
                                          alertMsg: memoryLeakErrMsg});
                }
            })
            .finalize();
    }

    /**
     * Schedules a task to rebalance or clean the provided subtree based on system pressures
     * @param {DatumCacheStoreNode} subtree
     * @param {'rebalance'|'clean'} taskType
     * @param {DatumCacheStoreNode} [anchor]
     */
    #scheduleTreeMaintenance(subtree, taskType, anchor = null) {
        const ioPressure = this.#userMetrics.readsPerSec + this.#userMetrics.writesPerSec;
        const cpuPressureTolerance = DatumCacheStore.IO_PRESSURE_TO_CPU_PRESSURE_TOLERANCE(ioPressure);

        // Use these pointers to verify subtree structure didn't mutate while queued
        const rootCheck = this.#kdtree.root;
        const lhsCheck = subtree.left;
        const rhsCheck = subtree.right;

        /** @type {() => void} */
        let task;
        let priority;

        switch (taskType) {
            case "rebalance":
                priority = ioPressure;
                task = () => {
                    this.#kdtree.rebalanceSubtree(subtree, anchor);
                    this.onStatusReadout(DatumCacheStoreEventType.KDTREE_REBALANCE);
                };
                break;
            case "clean":
                priority = 0;
                task = () => {
                    this.#kdtree.cleanSubtree(subtree, anchor);
                    this.onStatusReadout(DatumCacheStoreEventType.KDTREE_CLEAN);
                };
                break;
        }

        // Use microtasks to perform this task at the most opportunistic moment
        TaskRunner.runWhenThreadNotCooked({
            task,
            condition: () => (rootCheck === this.#kdtree.root)
                             && (lhsCheck === subtree.left || !lhsCheck)
                             && (rhsCheck === subtree.right || !rhsCheck),
            priority,
            idleToleranceMs: cpuPressureTolerance
        })
    }

    /**
     * Extracts axis values and types from the provided datum/tensor information and desired dimension types
     * @param {Datum} datum
     * @param {number[]} datumNatIdx
     * @param {IGeelTensorTensorInfo[] | IGeelTensorTensorInfo} datumTensorPathInfo
     * @param {Array<GeelFieldType.Value> | null} axisOverrides
     * @returns {{axisDtypes: string[], axisValues: KDNodeComparableType[] | KDNodeComparableType[][]}}
     */
    #parseAxisInfo(datum, datumNatIdx, datumTensorPathInfo, axisOverrides) {
        const axisDtypes = [];
        const axisValues = [];

        /** @type {IGeelTensorTensorInfo[]} */
        datumTensorPathInfo = Array.isArray(datumTensorPathInfo) ? datumTensorPathInfo : [datumTensorPathInfo];

        const useNestedDims = this.#config.recognizeNestedDims === true
            && datum.value instanceof NdArray
            && axisOverrides != null
            && axisOverrides.includes(GeelFieldType.$VALUE)

        const nAxes = axisOverrides?.length ?? datumTensorPathInfo.length;
        const nNestedDims = useNestedDims ? datum.value.shape.length : 0;
        const nDatumDims = datumNatIdx.length;
        const nTotalDims = nNestedDims + nDatumDims;

        for (let axisNo = 0; axisNo < nAxes; axisNo++) {
            let selDim = axisNo;
            let {tensorType: nextTensorType} = datumTensorPathInfo[axisNo + 1] ?? {};
            let {dimType} = datumTensorPathInfo[axisNo] ?? {};

            dimType = axisOverrides?.[axisNo] ?? dimType;

            if (dimType instanceof GeelFieldType.$DIM) {
                const [ki, kf] = dimType.dimRangeIn(nTotalDims);
                const isSingleDim = ki === kf;
                const needsUnsqueeze = ki < 0;
                const touchesNestedDims = kf >= nDatumDims;
                const touchesDatumDims = ki < nDatumDims;

                if (isSingleDim && needsUnsqueeze) {
                    selDim = 0;
                    nextTensorType = (datumTensorPathInfo[0] ?? {}).tensorType;
                    dimType = null;
                }
                else if (isSingleDim && touchesDatumDims) {
                    selDim = Math.min(ki, datumNatIdx.length - 1);
                    dimType = (datumTensorPathInfo[selDim] ?? {}).dimType;
                    nextTensorType = (datumTensorPathInfo[selDim + 1] ?? {}).tensorType
                }
                else if (isSingleDim && touchesNestedDims) {
                    axisValues[axisNo] = datum.value.mapToArray((v, i, a, ndIdx) => ndIdx[ki - nDatumDims]);
                    axisDtypes[axisNo] = "number";
                    continue;
                }
                else {
                    // Multi-dim selection. Make str path
                    if (touchesDatumDims || ki === 0) {
                        const datumIdxSlice = datumNatIdx.slice(ki, kf + 1 - Math.min(kf, nNestedDims));
                        const tensorContext = {baseDatum: datum, tensorPathInfo: datumTensorPathInfo}
                        axisValues[axisNo] = IGeelTensor.prototype.realAddrForTensorAt(datumIdxSlice, tensorContext);
                    }

                    if (touchesNestedDims)
                        axisValues[axisNo] = datum.value
                            .mapToArray((_,__,___, ndIdx) =>
                                (axisValues[axisNo] ?? "") + '\u29F8'
                                + `\u27E8${ndIdx.slice(ki, kf + 1 - nDatumDims).join('\u00B7')}\u27E9`);

                    axisDtypes[axisNo] = "string";
                    continue;
                }
            }

            if (dimType && !dimType.isVirtual)
                [axisValues[axisNo], axisDtypes[axisNo]] = this.#toComparable(datum.geelFieldValue(dimType));
            else if (nextTensorType && !nextTensorType.isVirtual)
                [axisValues[axisNo], axisDtypes[axisNo]] = this.#toComparable(datum.geelFieldValue(nextTensorType));
            else /* Natural sequential ordering */ {
                [axisValues[axisNo], axisDtypes[axisNo]] = this.#toComparable(datumNatIdx[selDim]);
            }
        }

        return {axisValues, axisDtypes}
    }

    /**
     * Creates a new node to wrap the provided datum in with the provided position. Based on the provided
     * position, multiple nodes may be returned instead of just one
     * @param {Datum} datum
     * @param {KDNodeComparableType[] & KDNodeComparableType[][]} pos
     * @returns {DatumCacheStoreNode|DatumCacheStoreNode[]}
     */
    #createNodeOrNodes(datum, pos) {
        const isMultiNodal = !pos.every(x => !Array.isArray(x));

        if (!isMultiNodal)
            return new DatumCacheStoreNode(datum, pos);

        /** @type {DatumCacheStoreNode[]} */
        const nodes = [];

        /** @type {RingBufferQueue<{posIdx: number[], posOffset: number}>} */
        const queue = new RingBufferQueue();
        queue.push({posIdx: pos.map(x => 0), posOffset: 0});

        while (queue.size > 0) {
            const {posIdx, posOffset} = queue.shift();
            const nodePos = new Array(posIdx.length);

            for (let i = 0; i < pos.length; i++) {
                const datumSubPos = pos[i];
                const subPosIdx = posIdx[i];

                if (Array.isArray(datumSubPos)) {
                    nodePos[i] = datumSubPos[subPosIdx];
                    if (posOffset <= i && subPosIdx + 1 < datumSubPos.length) {
                        const nextPosIdx = posIdx.slice();
                        nextPosIdx[i] = subPosIdx + 1;
                        queue.push({posIdx: nextPosIdx, posOffset: i});
                    }
                } else {
                    nodePos[i] = datumSubPos;
                }
            }
            nodes.push(new DatumCacheStoreNode(datum, nodePos));
        }

        return nodes;
    }

    /**
     * Creates and stores a metadata record for the provided datum. If a metadata already exists for the
     * provided datum, it will be softly overwritten - overwritten where needed
     * @param {Datum} datum
     * @param {DatumCacheStoreDatumInfo} [metadataOverrides]
     * @returns {DatumCacheStoreDatumInfo}
     */
    #registerDatum(datum, metadataOverrides = {}) {
        /** @type {DatumCacheStoreDatumInfo} */
        const newRecord = {_newAllocFlag: true};
        const prevRecord = this.#datumMetadataMap.get(datum);
        let {datumNatOffset, datumNatTensorCtxHash} = metadataOverrides;
        datumNatOffset = datumNatOffset ?? prevRecord?.datumNatOffset;
        datumNatTensorCtxHash = datumNatTensorCtxHash ?? prevRecord?.datumNatTensorCtxHash;
        if (datumNatOffset != null) newRecord.datumNatOffset = datumNatOffset;
        if (datumNatTensorCtxHash != null) newRecord.datumNatTensorCtxHash = datumNatTensorCtxHash;
        this.#datumMetadataMap.set(datum, newRecord);
        return newRecord;
    }

    /**
     * Updates memory usage metrics
     * @param {DatumCacheStoreNode} node
     * @param {'flash'|'buffer'|'tree'} cacheRegion
     * @returns {number} occupiedByteSize
     */
    #allocNode(node, cacheRegion) {
        const datumMetadata = this.#datumMetadataMap.get(node.data);
        if (!datumMetadata) return 0;

        const mu = this.#memoryUsage;
        const isDatumShared = datumMetadata._newAllocFlag !== true;
        const isDatumShareConfigured = isDatumShared && datumMetadata.sharedByteSize !== undefined;
        delete datumMetadata._newAllocFlag;

        let occupiedByteSize = node.estByteSize();
        let metadataOverhead = 0

        if (isDatumShared) {
            datumMetadata.sharedByteSize = datumMetadata.sharedByteSize ?? node.data.estByteSize();
            datumMetadata.sharedByCount = (datumMetadata.sharedByCount ?? 1) + 1;
            occupiedByteSize -= datumMetadata.sharedByteSize - 8;
            metadataOverhead += !isDatumShareConfigured ? 32 : 0;
        }
        else {
            metadataOverhead += estByteSize(datumMetadata) + 8;
        }

        switch (cacheRegion) {
            case "flash": mu.flash += occupiedByteSize; break;
            case "buffer": mu.buffer += occupiedByteSize; break;
            case "tree": mu.tree += occupiedByteSize; break;
        }

        mu.overhead += metadataOverhead;
        node.byteSize = occupiedByteSize;
        return occupiedByteSize + metadataOverhead;
    }

    /**
     * Updates memory usage metric
     * @param {DatumCacheStoreNode} node
     * @param {'flash'|'buffer'|'tree'} fromRegion
     * @param {'flash'|'buffer'|'tree'} toRegion
     */
    #reallocNode(node, fromRegion, toRegion) {
        const mu = this.#memoryUsage;
        const nodeByteSize = node.byteSize;

        switch (fromRegion) {
            case "flash": mu.flash -= (mu.flash < nodeByteSize ? mu.flash : nodeByteSize); break;
            case "buffer": mu.buffer -= (mu.buffer < nodeByteSize ? mu.buffer : nodeByteSize); break;
            case "tree": mu.tree -= (mu.tree < nodeByteSize ? mu.tree : nodeByteSize); break;
        }
        switch (toRegion) {
            case "flash": mu.flash += nodeByteSize; break;
            case "buffer": mu.buffer += nodeByteSize; break;
            case "tree": mu.tree += nodeByteSize; break;
        }
    }

    /**
     * Updates memory usage metrics
     * @param {DatumCacheStoreNode} node
     * @param {'flash'|'buffer'|'tree'} cacheRegion
     * @returns {number} reclaimedByteSize
     */
    #deallocNode(node, cacheRegion) {
        const datumMetadata = this.#datumMetadataMap.get(node.data);
        if (!datumMetadata) return 0;

        const mu = this.#memoryUsage;
        const isDatumShared = datumMetadata.sharedByCount != null;

        let reclaimByteSize = node.byteSize;

        if (isDatumShared) {
            datumMetadata.sharedByCount--;
            if (datumMetadata.sharedByCount < 1) reclaimByteSize += datumMetadata.sharedByteSize;
        }

        switch (cacheRegion) {
            case "flash": mu.flash -= (mu.flash < reclaimByteSize ? mu.flash : reclaimByteSize); break;
            case "buffer": mu.buffer -= (mu.buffer < reclaimByteSize ? mu.buffer : reclaimByteSize); break;
            case "tree": mu.tree -= (mu.tree < reclaimByteSize ? mu.tree : reclaimByteSize); break;
        }

        if (!isDatumShared || datumMetadata.sharedByCount < 1) {
            const datumMetadataOverhead = estByteSize(datumMetadata) + 8;
            mu.overhead -= datumMetadataOverhead
            this.#datumMetadataMap.delete(node.data);
            reclaimByteSize += datumMetadataOverhead;
        }

        return reclaimByteSize;
    }

    /**
     * Updates the current user metrics based on the provided operational event
     * @param {'read'|'write'} operationalEvent
     */
    #updateUserMetrics(operationalEvent) {
        const um = this.#userMetrics;
        const tNow = Date.now();

        switch (operationalEvent) {
            case "read":
                const tLastRead = um.lastReadTimestamp;
                um.readCount++;
                um.lastReadTimestamp = tNow;
                um.readsPerSec = ((1000 / (tNow - tLastRead)) + um.readsPerSec) / 2;
                break;
            case "write":
                const tLastWrite = um.lastWriteTimestamp;
                um.writeCount++;
                um.lastWriteTimestamp = tNow;
                um.writesPerSec = ((1000 / (tNow - tLastWrite)) + um.writesPerSec) / 2;
                break;
        }
    }

    /**
     * Creates and returns an iterator that will iterate over all the elements currently
     * inside the transient cache structures (flash map & node ingress buffer). If flash cache
     * is in rollover mode, the values in the flash node map are ignored in this iterator. Optionally
     * provide `showRegion` to return an iterator that provides the cache region in addition to the node
     * @param {boolean} [showRegion]
     * @returns {Iterator<DatumCacheStoreNode|[DatumCacheStoreNode, 'buffer'|'flash']>}
     */
    #transientCacheIterator(showRegion=false) {
        const flashIter = this.#flashmap.isRollingOver ? [][Symbol.iterator]() : this.#flashmap.values();
        const bufferIter = this.#ingressBuffer.iterator();

        return {
            next() {
                const nextBuf = bufferIter.next();
                if (!nextBuf.done) {
                    return {
                        done: false,
                        value: showRegion ? [nextBuf.value, 'buffer'] : nextBuf.value
                    };
                }

                // Skip over WeakRefs in flash iterator
                let nextFlash = flashIter.next();
                while (!nextFlash.done && nextFlash.value instanceof WeakRef)
                    nextFlash = flashIter.next();

                if (!nextFlash.done) {
                    return {
                        done: false,
                        value: showRegion ? [nextFlash.value, 'flash'] : nextFlash.value
                    };
                }

                return { done: true, value: undefined };
            },
            [Symbol.iterator]() { return this; }
        };
    }

    /**
     * Shapes the provided nodes into a more regular query result, and applies axis translations
     * as needed. This method modifies the provided array in-place FYI.
     * @param {DatumCacheStoreNode[]} nodes
     * @returns {DatumCacheStoreQueryResult}
     */
    #queryResultZipper(nodes) {
        /** @type {DatumCacheStoreQueryResult} */
        const out = {data: [], coldSpots: []};

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];

            if (node.isVestigeCarrier) {
                const vestige = this.#vestiges.get(node.vestigeCarrierId);
                if (vestige)
                    out.coldSpots.push({id: vestige.id, start: vestige.regionStart, end: vestige.regionEnd});
            }

            const datum = node.data;
            if (!datum || node.deleted === true)
                continue;

            const idx = node.pos.map((x, i) => this.#axes.translators[i]?.indexOfCoord(x));
            const pos = idx.map((x, i) => this.#axes.translators[i]?.valueAt(x) ?? node.pos[i]);
            out.data.push({datum, pos, idx});
        }

        // If we don't need to split cold and hot regions, we are done
        if (this.#config.canShowLukewarmRegions || !out.coldSpots.length) return out;

        // Split cold and hot regions.
        // This is done in O(n * m) time, but don't worry, if we need to split cold and hot regions,
        // this almost certainly means the result set size will be relatively small to begin with
        for (const {pos: hotPos} of out.data) {
            for (const coldSpot of out.coldSpots) {
                const isHotPosContained = DatumCacheStore.#pointBoundsCheck(hotPos, coldSpot, false);

                if (isHotPosContained) {
                    // Split cold spot
                    out.coldSpots.push({id: coldSpot.id, start: hotPos, end: coldSpot.end});
                    coldSpot.end = hotPos;
                }
            }
        }
        return out;
    }

    /**
     * Takes any input data and returns the data as a comparable type along with the name of the data type (coercion
     * takes place only when necessary - see `DatumCacheStore.#defaultComparableType` for default coercion type)
     * @param {?} data
     * @returns {[KDNodeComparableType | KDNodeComparableType[], 'number'|'string'|'date'|'boolean']}
     *          [comparableData, comparableDataType]
     */
    #toComparable(data) {
        switch (true) {
            case data == null:              return [null,                                  null];
            case typeof data === "number":  return [data,                              "number"];
            case typeof data === "string":  return [data,                              "string"];
            case data instanceof Date:      return [data,                                "date"];
            case typeof data === "boolean": return [data,                             "boolean"];
            case data instanceof NdArray:   return [data.mapToArray((value) => value), "number"];
            default:                        return [DatumCacheStore.DEFAULT_COMPARABLE_TYPE_COERCION_OP(data),
                                                    DatumCacheStore.DEFAULT_COMPARABLE_TYPE];
        }
    }

    /**
     * Checks if the provided point is inside the provided bounds. If `inclusive` is set to true,
     * points that are on the border of `bounds.start or `bounds.end` will be considered inside (`true`)
     * @param {KDNodeComparableType[]} point
     * @param {{start: KDNodeComparableType[], end: KDNodeComparableType[]}} bounds
     * @param {boolean} inclusive
     */
    static #pointBoundsCheck(point, bounds, inclusive) {
        let dim = 0;
        if (inclusive) {
            while (dim < point.length) {
                if (point[dim] < bounds.start[dim] || point[dim] > bounds.end[dim]) return false;
                dim++;
            }
        } else {
            while (dim < point.length) {
                if (point[dim] <= bounds.start[dim] || point[dim] >= bounds.end[dim]) return false;
                dim++;
            }
        }
        return true;
    }
}

// import {GeelCore} from "./geel-core.js";
// import {SpatialNdArray} from "../utils/spatial-ndarray.js";
// import {LSMArray} from "../utils/lsm-array.js";
//
// // fox channel dummy data
// const fox = new Datum(0, 'fox', 10, Datum.VALUE_TYPE_NUMBER,
//     'cat1', Datum.VALUE_TYPE_STRING, 0, 0, Date.now(), false, null,
//     'svr')
//
// // dog channel dummy data
// const dog = new Datum(0, 'dog', 2, Datum.VALUE_TYPE_NUMBER,
//     'cat2', Datum.VALUE_TYPE_STRING, 0, 1, Date.now(), false, null,
//     'svr')
//
// // bird channel dummy data
// const ndarr = new NdArray(Uint8Array.from([100, 101, 102, 104, 111, 115]), [6]);
// const bird = new Datum(0, 'bird',
//     ndarr,
//     Datum.VALUE_TYPE_NDARRAY,
//     12, Datum.VALUE_TYPE_NUMBER, 0, 1, Date.now(), false, null,
//     'svr')
//
// GeelCore.runtime.scopeRuntimeVariable(fox);
// GeelCore.runtime.scopeRuntimeVariable(dog);
// GeelCore.runtime.scopeRuntimeVariable(bird);
//
// const context = { filters: [[]], cacheLedger: new Map() }
// const dataExpression = 'SRCVARS(dog)'//'TAGVARS(XY(bird, 3))'
// const {inferenceFn, testOutput} = GeelCore.runtime.transpile(context,dataExpression);
//
//
//
// console.log('Test Output:')
// traverseRaggedTensorDF(testOutput, (t, idx) => {
//     console.log('    Pathname:', testOutput.annotAddrForTensorAt(idx), idx);
//     console.log('    TensorPInfo:', testOutput.tensorPathInfo(idx));
// })
//
// console.log("")
// const store = new DatumCacheStore();
// store.rebuild(testOutput, [new GeelFieldType.$DIM("", -1), GeelFieldType.$VALUE]);
// console.log("")
//
//
//
// try {
//     console.log('Inference Output:')
//     const out = inferenceFn([bird, fox, Datum.from(dog), Datum.from(dog)]);
//     store.insert(out)
//
//     traverseRaggedTensorDF(out, (t, idx) => {
//         //console.log('    Pathname:', out.mockAddrForTensorAt(idx), '---', idx)
//     })
//     console.log("==========================")
// }
// catch (e) {
//     console.warn(e)
// }
