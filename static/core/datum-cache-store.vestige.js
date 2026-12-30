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

import {estByteSize, uuidInt53} from "../utils/__index__.js";
import {mapTensor} from "../utils/tensor-ops.js";
import {Datum} from "../objs/datum.js";
import "../utils/__index__.js";


/**
 * @typedef {Object} DatumCacheStoreVestigeBuilder
 * @property {(_:(_:DatumCacheStoreVestige, AsyncIterable<Uint8Array>) => Promise<void>) =>
 *            DatumCacheStoreVestigeBuilder} onDehydrate
 * @property {(_:(DatumCacheStoreVestige) => AsyncIterable<Uint8Array>) =>
 *            DatumCacheStoreVestigeBuilder} onRehydrate
 * @property {(_:(_:DatumCacheStoreVestige, Datum) => DatumCacheStoreDatumInfo) =>
 *            DatumCacheStoreVestigeBuilder} onMetadataRequest
 * @property {(_:(_:DatumCacheStoreVestige, number) => Promise<void>) =>
 *            DatumCacheStoreVestigeBuilder} onResolveConflicts
 * @property {(_:(_:DatumCacheStoreVestige) => void) => DatumCacheStoreVestigeBuilder} onTeardown
 * @property {() => DatumCacheStoreVestige} finalize
 */
/**
 * @typedef {Object} DatumCacheStoreVestigeChunk
 * @property {Datum} datum
 * @property {DatumCacheStoreDatumInfo} datumMetadata
 * @property {{pos: KDNodeComparableType[], flashAddr: string|undefined}[]} nodeMetadata
 */
/**
 * @implements {IMemoryAware}
 */
export class DatumCacheStoreVestige {

    /** @type {(_:AsyncIterable<Uint8Array>) => Promise<void>} */
    #rawDehydrationPipe;

    /** @type {() => AsyncIterable<Uint8Array>} */
    #rawRehydrationPipe;

    /** @type {(DatumCacheStoreVestige) => void} */
    #onTeardown;

    /**
     * @readonly
     * @type {number}
     */
    id;

    /** @type {number} */
    natByteSize;

    /** @type {number} */
    coldByteSize;

    /** @type {KDNodeComparableType[]} */
    regionStart;

    /** @type {KDNodeComparableType[]} */
    regionEnd;

    /** @type {WeakRef<DatumCacheStoreNode>} */
    carrierNodeRef;

    /**
     * (number of nodes)
     * @type {number}
     */
    size;

    /**
     * @readonly
     * @type {Uint8Array[]}
     */
    localContainer;

    /**
     * @readonly
     * @type {{isFinalized: boolean, finalizationPromise: Promise<void>, isDataSynced: boolean,
     *         isDataSyncing: boolean, dataSyncPromise: Promise<void>|null, dataSyncError: Error|null}}
     */
    status = {
        isFinalized: false,
        finalizationPromise: undefined,
        isDataSynced: undefined,
        isDataSyncing: undefined,
        dataSyncPromise: undefined,
        dataSyncError: undefined
    }

    /**
     * @param {number} natByteSize
     * @param {number} coldByteSize
     * @param {KDNodeComparableType[]} regionStart
     * @param {KDNodeComparableType[]} regionEnd
     * @param {number} expungedCount
     */
    constructor(natByteSize, coldByteSize, regionStart, regionEnd, expungedCount) {
        this.id = uuidInt53();
        this.natByteSize = natByteSize;
        this.coldByteSize = coldByteSize;
        this.regionStart = regionStart;
        this.regionEnd = regionEnd;
        this.size = expungedCount;
        this.localContainer = new Array(0);
    }

    /**
     * @param {DatumCacheStoreVestige} vestige
     * @returns {Promise<void>}
     */
    async merge(vestige) {
        // 1) Ensure both vestiges are rehydrated and uncompressed so we may look at their data
        // 2) Perform merge, modifying `this` vestige and the provided vestige in place
        // 3) Return merged vestige (`this`) for convenience
        if (!this.status.isFinalized) await this.status.finalizationPromise;

        const a = this;
        const b = vestige;
        const nAxes = Math.min(a.regionStart.length, a.regionEnd.length,
                               b.regionStart.length, b.regionEnd.length); // should all be equivalent

        // Update region boundaries for `this` vestige to contain `b`'s region bounds
        for (let dim = 0; dim < nAxes; dim++) {
            a.regionStart[dim] = Math.min(a.regionStart[dim], b.regionStart[dim]);
            a.regionEnd[dim] = Math.max(a.regionEnd[dim], b.regionEnd[dim]);
        }

        for (const v of [a, b]) {
            if (v.status.isDataSyncing) await v.status.dataSyncPromise;
            if (!v.status.isDataSynced)
                return console.error("Encountered vestige data synchronization error:", v.status.dataSyncError);
        }

        a.status.isDataSyncing = true;
        a.status.isDataSynced = false;
        a.status.dataSyncError = null;
        a.status.dataSyncPromise = a.#rawDehydrationPipe(b.#rawRehydrationPipe())
            .then(() => {
                a.status.isDataSynced = true;
                a.size += b.size;
            })
            .catch((err) => {
                a.status.isDataSynced = false;
                a.status.dataSyncError = err;
            })
            .finally(() => {
                a.status.isDataSyncing = false;
                b.destroy();
            });

        return a.status.dataSyncPromise;
    }

    /**
     * @param {DatumCacheStoreNode} partitionNode
     * @param {DatumCacheStoreVestige} lhsVestige
     * @param {DatumCacheStoreVestige} rhsVestige
     * @returns {Promise<void>}
     */
    async split(partitionNode, lhsVestige, rhsVestige) {
        lhsVestige.regionStart = this.regionStart;
        lhsVestige.regionEnd = partitionNode.pos.slice();
        rhsVestige.regionStart = partitionNode.pos.slice();
        rhsVestige.regionEnd = this.regionEnd;

        const a = lhsVestige;
        const b = rhsVestige;
        const c = this;

        for (const v of [a, b, c]) {
            if (!v.status.isFinalized) await v.status.finalizationPromise;
            if (v.status.isDataSyncing) await v.status.dataSyncPromise;
            if (!v.status.isDataSynced)
                return console.error("Encountered vestige data synchronization error:", v.status.dataSyncError);
        }

        const {promise: syncPromise, resolve: resolveSync} = Promise.withResolvers();
        a.status.dataSyncPromise = b.status.dataSyncPromise = syncPromise;
        a.status.isDataSyncing = b.status.isDataSyncing = true;
        a.status.isDataSynced = b.status.isDataSynced = false;

        try {
            for await (const chunk of c.rehydrate()) {
                /** @type {{pos: KDNodeComparableType[], flashAddr: string|undefined}[]} */
                const destA = [];
                /** @type {{pos: KDNodeComparableType[], flashAddr: string|undefined}[]} */
                const destB = [];

                for (const {pos} of chunk.nodeMetadata) {
                    let insideA = true;
                    let insideB = true;
                    let dim = 0;

                    while (insideA && insideB && dim < pos.length) {
                        insideA = pos[dim] >= a.regionStart[dim] && pos[dim] <= a.regionEnd[dim];
                        insideB = pos[dim] >= b.regionStart[dim] && pos[dim] <= b.regionEnd[dim];
                        dim++;
                    }

                    if (insideA) destA.push({pos});
                    else if (insideB) destB.push({pos});
                }

                if (destA.length) await a.dehydrate([{...chunk, nodeMetadata: destA}]);
                if (destB.length) await b.dehydrate([{...chunk, nodeMetadata: destB}]);
                a.size += destA.length;
                b.size += destB.length;
            }
            a.status.isDataSynced = b.status.isDataSynced = true;
        }
        catch (err) {
            a.status.isDataSynced = b.status.isDataSynced = false;
            a.status.dataSyncError = b.status.dataSyncError = null;
        }
        finally {
            a.status.isDataSyncing = b.status.isDataSyncing = false;
            resolveSync(void 0);
            void c.destroy();
        }
    }

    /**
     * Removes all handler references and destroys any data stored in the local container
     */
    async destroy() {
        await this.#onTeardown?.(this);
        this.dehydrate = this.rehydrate = () => void 0;
        this.localContainer = undefined;
    }

    /**
     * Expands this vestige's region bounds to include the given position if needed.
     * @param {KDNodeComparableType[]} pos
     */
    updateBoundsForPos(pos) {
        const { regionStart, regionEnd } = this;

        for (let dim = 0; dim < pos.length; dim++) {
            const p = pos[dim];

            // Initialize if needed
            if (regionStart[dim] == null) regionStart[dim] = p;
            if (regionEnd[dim]   == null) regionEnd[dim]   = p;

            // Expand bounds if needed
            if (p < regionStart[dim]) regionStart[dim] = p;
            if (p > regionEnd[dim])   regionEnd[dim]   = p;
        }
    }

    /**
     * @param {Iterable<DatumCacheStoreVestigeChunk> | AsyncIterable<DatumCacheStoreVestigeChunk>} chunks
     * @returns {Promise<void>} Resolves once dehydration is complete.
     */
    async dehydrate(chunks) {
        return this.#rawDehydrationPipe(DatumCacheStoreVestige.#deflateStream(chunks))
    }

    /**
     * @returns {AsyncGenerator<DatumCacheStoreVestigeChunk, void, void>}
     */
    async *rehydrate() {
        yield* DatumCacheStoreVestige.#inflateStream(await this.#rawRehydrationPipe())
    }

    /**
     * Creates a new vestige from the provided list of nodes.
     * Automatically ignores deleted nodes if encountered.
     * Assumes the provided `subtreeRoot` may be a node inside the provided `subtreeNodes` array
     * @param {DatumCacheStoreNode[]} nodes
     * @returns {DatumCacheStoreVestigeBuilder}
     */
    static from(nodes) {
        const vestige = new DatumCacheStoreVestige(0, 0, [],
            [], 0);

        // Make finalization promise
        const {promise: finalizationPromise, resolve: resolveFinalization} = Promise.withResolvers();
        vestige.status.finalizationPromise = finalizationPromise;

        /** @type {(Datum) => DatumCacheStoreDatumInfo} */
        let datumMetadataProvider;
        /** @type {(number) => Promise<void>} */
        let conflictResolver;

        /** @type {DatumCacheStoreVestigeBuilder} */
        const builder = {
            onDehydrate: (handler) => {
                vestige.#rawDehydrationPipe = (stream) => handler(vestige, stream);
                return builder;
            },
            onRehydrate: (handler) => {
                vestige.#rawRehydrationPipe = () => handler(vestige);
                return builder;
            },
            onMetadataRequest: (handler) => {
                datumMetadataProvider = (datum) => handler(vestige, datum);
                return builder;
            },
            onResolveConflicts: (handler) => {
                conflictResolver = (conflictingVestigeId) => handler(vestige, conflictingVestigeId);
                return builder;
            },
            onTeardown: (handler) => {
                vestige.#onTeardown = () => handler(vestige);
                return builder;
            },
            finalize: () => {
                // Clean up builder handles just as a precaution to prevent memory leaks
                builder.onDehydrate = builder.onRehydrate = builder.onMetadataRequest =
                    builder.onResolveConflicts = builder.onTeardown = null;

                // Point the dehydrate and rehydrate data sources to the vestige's internal data container
                // if the handlers were not provided during the build
                if (!vestige.#rawDehydrationPipe || !vestige.#rawRehydrationPipe) {
                    vestige.#rawDehydrationPipe = async (chunkedBytes) => {
                        for await (const bytes of chunkedBytes) vestige.localContainer.push(bytes);
                    }
                    vestige.#rawRehydrationPipe = async function* () {
                        for (const bytes of vestige.localContainer) yield bytes;
                    };
                }

                // Round up the datum nodes and their metadata that are contained within the provided
                // subtree, resolving any sub vestiges (conflicts) that we encounter
                /** @type {Map<Datum, DatumCacheStoreVestigeChunk>} */
                const datumChunkMap = new Map(); // needs strong refs

                for (let i = 0; i < nodes.length; i++) {
                    const node = nodes[i];
                    if (node.deleted === true) continue;
                    if (node.isVestigeCarrier) void conflictResolver?.(node.vestigeCarrierId);
                    if (!node.data) continue;

                    vestige.size++;
                    vestige.updateBoundsForPos(node.pos);

                    const datumMetadata = datumMetadataProvider?.(node.data);
                    if (!datumMetadata) continue;

                    const datumChunk = datumChunkMap.get(node.data)
                        ?? {datum: node.data, datumMetadata, nodeMetadata: []};

                    datumChunk.nodeMetadata.push({pos: node.pos, flashAddr: node.flashAddr});
                    datumChunkMap.set(node.data, datumChunk);
                }

                // Perform the initial dehydration of this vestige
                // Track the status of the data being dehydrated
                const {promise: syncPromise, resolve: syncResolve} = Promise.withResolvers();
                vestige.status.dataSyncPromise = syncPromise;
                vestige.status.isDataSyncing = true;

                // Perform initial dehydration of data
                vestige.dehydrate(datumChunkMap.values())
                    .then(() => vestige.status.isDataSynced = true)
                    .catch((err) => {
                        vestige.status.isDataSynced = false;
                        vestige.status.dataSyncError = err;
                    })
                    .finally(() => {
                        datumChunkMap.clear();
                        vestige.status.isDataSyncing = false;
                        syncResolve(void 0);
                    })

                // Resolve finalization promise
                resolveFinalization(void 0);
                vestige.status.isFinalized = true;
                return vestige;
            }
        }
        return builder;
    }

    /**
     * Compresses marshalled vestige chunks in grouped batches (deflate-raw).
     * Each header precedes one compressed batch:  [header][payload].
     * @param {Iterable<DatumCacheStoreVestigeChunk>} chunks
     * @param {number} [batchByteSoftLimit]
     * @returns {AsyncGenerator<Uint8Array, void, void>}
     */
    static async *#deflateStream(chunks, batchByteSoftLimit = 256 * 1024) {
        const encoder = new TextEncoder();

        /** @type {Object[]} */
        let batch = [];
        let batchBytes = 0;

        const flushBatch = async function* () {
            if (batch.length === 0) return;

            // Combine batch datums into one big JSON string
            const byteEncodedBatch = encoder.encode(JSON.stringify(batch));

            // Compress with deflate-raw
            const cs = new CompressionStream("deflate-raw");
            const writer = cs.writable.getWriter();
            const reader = cs.readable.getReader();

            // Write *and close* while the pump drains in parallel
            const drained = DatumCacheStoreVestige.#streamDrainPump(reader);
            await writer.write(byteEncodedBatch);
            await writer.close();
            const compressed = await drained; // wait until reader fully drained

            // Add 4byte header for a Uint32 to represent the number of bytes needed for the compressed batch
            const header = new Uint8Array(4);
            const len = compressed.length >>> 0; // ensure unsigned 32-bit
            header[0] = (len >>> 24) & 0xFF;
            header[1] = (len >>> 16) & 0xFF;
            header[2] = (len >>> 8) & 0xFF;
            header[3] = len & 0xFF;

            batch = [];
            batchBytes = 0;
            yield header;
            yield compressed;
        };

        for (const chunk of chunks) {
            const hydratedByteSize = chunk.datum.estByteSize()
                + estByteSize(chunk.datumMetadata)
                + estByteSize(chunk.nodeMetadata);
            if (batchBytes + hydratedByteSize > batchByteSoftLimit) yield* flushBatch();
            const rawEncoded = {
                d: chunk.datum.marshal(),
                m: {o: chunk.datumMetadata.datumNatOffset, h: chunk.datumMetadata.datumNatTensorCtxHash},
                n: chunk.nodeMetadata.map(x => ({ p: x.pos, f: x.flashAddr }))
            };
            batch.push(rawEncoded);
            batchBytes += hydratedByteSize;
        }

        yield* flushBatch();
    }

    /**
     * Decompresses deflate-raw batches produced by #deflateStream().
     * Each batch frame: [4-byte header][deflated payload].
     * @param {AsyncIterable<Uint8Array>} chunks
     * @returns {AsyncGenerator<DatumCacheStoreVestigeChunk, void, void>}
     */
    static async *#inflateStream(chunks) {
        const decoder = new TextDecoder();
        const headerSize = 4;
        const readUint32Header = (buf) => ((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]) >>> 0;

        let buffer = new Uint8Array(256 * 1024)
        let bitHead = 0;

        /** @param {Uint8Array} src */
        const appendToBuffer = (src) => {
            if (bitHead + src.length > buffer.length) {
                let cap = buffer.length;
                while (cap < bitHead + src.length) cap <<= 1;
                const b = new Uint8Array(cap);
                b.set(buffer.subarray(0, bitHead));
                buffer = b;
            }
            buffer.set(src, bitHead);
            bitHead += src.length;
        };

        for await (const chunk of chunks) {
            appendToBuffer(chunk);

            // While we have a full header + payload in the buffer
            while (bitHead >= headerSize) {
                const payloadLen = readUint32Header(buffer);
                const totalLen = headerSize + payloadLen;

                // Not enough data yet — wait for more chunks
                if (bitHead < totalLen) break;

                // Slice out the deflated payload
                const deflated = buffer.subarray(headerSize, totalLen);

                // --- DECOMPRESS ---
                const ds = new DecompressionStream("deflate-raw");
                const writer = ds.writable.getWriter();
                const reader = ds.readable.getReader();
                const drained = DatumCacheStoreVestige.#streamDrainPump(reader);
                await writer.write(deflated);
                await writer.close();
                const inflated = await drained;
                const jstr = decoder.decode(inflated);

                /** @type {{d:*,m:{o:*,h:*},n:{p:*,f:*}[]}[]} */
                const batch = JSON.parse(jstr);

                for (const item of batch) {
                    yield {
                        datum: Datum.unmarshal(item.d),
                        datumMetadata: {
                            datumNatOffset: item.m.o,
                            datumNatTensorCtxHash: item.m.h
                        },
                        nodeMetadata: item.n.map(x => ({
                            pos: x.p,
                            flashAddr: x.f
                        }))
                    };
                }

                // Carryover logic
                const remaining = bitHead - totalLen;
                if (remaining > 0) {
                    // Move leftover bytes down to buffer[0..remaining)
                    buffer.copyWithin(0, totalLen, bitHead);
                }
                bitHead = remaining;
            }

        }
    }

    /**
     * Drains all Uint8Array chunks from a ReadableStream into one buffer and returns it as a promise.
     * Prevents TransformStream deadlocks by reading concurrently during writes.
     * Logs and rethrows any stream errors.
     * @param {ReadableStreamDefaultReader<Uint8Array>} reader
     * @returns {Promise<Uint8Array>}
     */
    static async #streamDrainPump(reader) {
        try {
            let total = 0;
            const chunks = [];
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                chunks.push(value);
                total += value.length;
            }

            // Merge chunks into a single Uint8Array
            const out = new Uint8Array(total);
            let offset = 0;
            for (const chunk of chunks) {
                out.set(chunk, offset);
                offset += chunk.length;
            }
            return out;
        } catch (err) {
            console.error("[Vestige] Stream read failed:", err);
            throw err;
        }
    }

    //region IMemoryAware
    estByteSize() {
        let bytes = 32;
        bytes += 16                                                      // id (number)
        bytes += 16                                                      // natByteSize (number)
        bytes += 16                                                      // coldByteSize (number)
        bytes += 8 + estByteSize(this.regionStart)                       // regionStart (array)
        bytes += 8 + estByteSize(this.regionEnd)                         // regionEnd (array)
        bytes += 16                                                      // size (number)
        bytes += this.localContainer.length ? 8 + this.coldByteSize : 32; // localContainer (byte sequence array)
        return bytes;
    }
    //endregion
}



