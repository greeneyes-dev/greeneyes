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
 * DatumBackingStore (v3.0 — OPFS Edition)
 *
 * A singleton class managing cold storage using the Origin Private File System (OPFS)
 * and ephemeral coordination across tabs or workers. Each instance owns its own
 * backing directory identified by an auto-generated backingId.
 *
 * Data is stored as serialized blobs under /DatumBackingStore_<timestamp>/.
 * Runs a 5 s heartbeat via BroadcastChannel so peers can detect stale instances.
 */
export class DatumBackingStore {
    /** @readonly @type {string} */
    static DIR_PREFIX = 'DatumBackingStore';

    /** @readonly */
    static HEARTBEAT_BROADCAST_CHANNEL_NAME = 'DatumBackingStore_heartbeatBroadcastChannel';

    /** @readonly */
    static HEARTBEAT_INTERVAL_MS = 5000;

    /** @readonly */
    static EVICTION_TIMEOUT_MS = 10000;

    /** @readonly */
    static MEMORY_QUOTA_BYTES = 16 * 1e+9;

    /** @readonly */
    static TEMP_AVAILABILITY_STATUS_TTL_MS = 60 * 1000;

    /** @type {DatumBackingStore} */
    static #shared;

    /** @type {FileSystemDirectoryHandle|null} */
    #rootDir = null;

    /** @type {string} */
    #backingId;

    /** @type {BroadcastChannel} */
    #heartbeatChannel;

    /** @type {Set<string>} */
    #peerHeartbeats = new Set();

    /** @type {number|null} */
    #heartbeatInterval = null;

    /** @type {boolean|null} */
    #tempAvailabilityStatus = null;

    /**
     * Returns the shared global instance.
     * @returns {DatumBackingStore}
     */
    static get shared() {
        if (!DatumBackingStore.#shared) DatumBackingStore.#shared = new DatumBackingStore();
        return DatumBackingStore.#shared;
    }

    /**
     * Constructor (private, use DatumBackingStore.shared)
     * @private
     */
    constructor() {
        if (DatumBackingStore.#shared) return DatumBackingStore.#shared;

        const backingIdSalt = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
        this.#backingId = `${DatumBackingStore.DIR_PREFIX}_${Date.now()}_${backingIdSalt}`;
        this.#heartbeatChannel = new BroadcastChannel(DatumBackingStore.HEARTBEAT_BROADCAST_CHANNEL_NAME);
        this.#heartbeatChannel.onmessage = (evt) => this.#onPeerHeartbeat(evt.data);

        // Schedule one-time eviction sweep
        setTimeout(() => this.#evictStalePeers(), DatumBackingStore.EVICTION_TIMEOUT_MS);
    }

    /**
     * Lazily creates the OPFS directory for this backing store on first use.
     * @returns {Promise<FileSystemDirectoryHandle>}
     */
    async #fsLazyInit() {
        if (this.#rootDir) return this.#rootDir;
        try {
            const root = await navigator.storage.getDirectory();
            this.#rootDir = await root.getDirectoryHandle(this.#backingId, { create: true });
            this.#registerLifecycleHandlers();
            this.#startHeartbeat();
            return this.#rootDir;
        } catch (err) {
            console.error('[DatumBackingStore] Failed to initialize OPFS directory:', err);
            throw err;
        }
    }

    // =========================================================================
    // 🗄️ PUBLIC API
    // =========================================================================

    /**
     * Performs a preflight check to ensure secondary storage is available to write and read from (via OPFS).
     * @returns {Promise<boolean>}
     */
    async availabilityCheck () {
        if (!navigator.storage?.getDirectory) return false;
        if (this.#tempAvailabilityStatus !== null) return this.#tempAvailabilityStatus;

        try {
            const {usage, quota} = await navigator.storage.estimate();
            console.warn('Secondary memory usage/quota', usage, quota);
            if (usage >= quota)
                throw new Error("System level quota for secondary memory usage has been met or exceeded");
            if (usage >= DatumBackingStore.MEMORY_QUOTA_BYTES)
                throw new Error("Application level quota for secondary memory usage has been met or exceeded");

            const dir = await this.#fsLazyInit();
            const testName = '._opfs_test';
            const testBytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);

            // --- write phase ---
            const handle = await dir.getFileHandle(testName, { create: true });
            const writable = await handle.createWritable();
            await writable.write(testBytes);
            await writable.close();

            // --- read phase ---
            const file = await handle.getFile();
            const buf = new Uint8Array(await file.arrayBuffer());

            const ok =
                buf.length === testBytes.length &&
                testBytes.every((b, i) => b === buf[i]);

            // --- cleanup ---
            await dir.removeEntry(testName);
            this.#tempAvailabilityStatus = ok;
        }
        catch (err) {
            console.warn('DatumBackingStore unavailable. Reason:', err);
            this.#tempAvailabilityStatus = false;
        }

        // Invalidate availability status check result after a while so we keep rechecking availability
        // periodically, lazily
        setTimeout(() => {
            this.#tempAvailabilityStatus = null
        }, DatumBackingStore.TEMP_AVAILABILITY_STATUS_TTL_MS);

        return this.#tempAvailabilityStatus;
    }

    /**
     * Writes a sequence of Uint8Array chunks to disk at the end of the specified record. If noe record
     * exists at the provided `fileId`, a new record will be created.
     * Returns the file byte size when complete
     * @param {number} fileId
     * @param {AsyncIterable<Uint8Array>} byteStream
     * @returns {Promise<number>}
     * @throws {Error}
     */
    async write(fileId, byteStream) {
        const dir = await this.#fsLazyInit();
        const handle = await dir.getFileHandle(`${fileId}.bin`, { create: true });
        const writable = await handle.createWritable({ keepExistingData: true });
        await writable.seek((await handle.getFile()).size);

        try {
            let nBytes = 0;
            for await (const chunk of byteStream) {
                await writable.write(chunk);
                nBytes += chunk.byteLength;
            }
            await writable.close();
            return nBytes;
        } catch (err) {
            await writable.abort();
            throw err;
        }
    }

    /**
     * Deletes the record at the specified `fileId`.
     * @param {number} fileId
     * @returns {Promise<void>}
     * @throws {Error}
     */
    async delete(fileId) {
        const dir = await this.#fsLazyInit();
        return dir.removeEntry(`${fileId}.bin`);
    }

    /**
     * Returns an async generator yielding Uint8Array chunks from a stored record.
     * @param {number} fileId
     * @param {number} [chunkSize]
     * @returns {AsyncGenerator<Uint8Array, void, void>}
     * @throws {Error}
     */
    async *read(fileId, chunkSize = 256 * 1024) {
        const dir = await this.#fsLazyInit();
        const handle = await dir.getFileHandle(`${fileId}.bin`);
        const file = await handle.getFile();

        let offset = 0;

        while (offset < file.size) {
            const end = Math.min(offset + chunkSize, file.size);
            const slice = file.slice(offset, end);   // ← stable API
            const buf = new Uint8Array(await slice.arrayBuffer());

            yield buf;
            offset = end;
        }
    }


    // ========================================================================
    // 🕊️ HEARTBEAT / EVICTION LOGIC
    // ========================================================================

    /**
     * Starts the heartbeat sequence to let other tabs/peers know that this datum backing is in use
     */
    #startHeartbeat() {
        this.#heartbeatInterval = setInterval(() => {
            this.#heartbeatChannel.postMessage({
                type: 'heartbeat',
                backingId: this.#backingId,
                ts: Date.now()
            });
        }, DatumBackingStore.HEARTBEAT_INTERVAL_MS);
    }

    /**
     * Called when another peer sends a heartbeat.
     * @param {{type:string, backingId:string, ts?:number}} msg
     */
    #onPeerHeartbeat(msg) {
        if (!msg || !msg.backingId || msg.type !== 'heartbeat') return;
        this.#peerHeartbeats.add(msg.backingId);
    }

    /**
     * Runs once after startup to evict inactive peers (directories with no recent heartbeat).
     * Deletes any OPFS directories that match our prefix but are not present in the alive set.
     * This is simply a precaution in case there was a session that created a OPFS directory,
     * but did not get a chance to call 'beforeunload' to clean up it.
     */
    async #evictStalePeers() {
        try {
            const root = await navigator.storage.getDirectory();
            for await (const [name, handle] of root.entries()) {
                if (!name.startsWith(DatumBackingStore.DIR_PREFIX)) continue;
                if (name === this.#backingId) continue;
                if (this.#peerHeartbeats.has(name)) continue;

                console.warn(`[DatumBackingStore] Removing orphaned directory: ${name} (OK)`);
                await root.removeEntry(name, { recursive: true });
            }

            this.#peerHeartbeats.clear(); // forget this whole mess ever happened
        } catch (err) {
            console.error(`[DatumBackingStore] Error during peer eviction:`, err);
        }
    }

    // =========================================================================
    // 🔒 LIFECYCLE HANDLERS
    // =========================================================================

    #registerLifecycleHandlers() {
        if (typeof window !== 'undefined')
            window.addEventListener('beforeunload', () => this.#onBeforeUnload());
        else if (typeof self !== 'undefined')
            self.addEventListener('close', () => this.#onBeforeUnload());
    }

    /**
     * Handles cleanup on page/worker unload.
     * @private
     */
    async #onBeforeUnload() {
        clearInterval(this.#heartbeatInterval);
        this.#heartbeatChannel.close();

        try {
            const root = await navigator.storage.getDirectory();
            await root.removeEntry(this.#backingId, { recursive: true });
        } catch (err) {
            console.warn(`[DatumBackingStore] Failed to clean up directory ${this.#backingId}:`, err);
        }
    }

    // =========================================================================
    // STATIC API
    // =========================================================================

    /**
     * Sets the maximum amount of memory (bytes) that the `DatumBackingStore` is allowed to use
     * at the origin level
     * @param {number} quotaBytes
     */
    static async setMemoryQuota(quotaBytes) {
        DatumBackingStore.MEMORY_QUOTA_BYTES = quotaBytes;

        try {
            const secondaryMemory = await navigator.storage.estimate();
            if (secondaryMemory.usage < quotaBytes) return;

            console.warn(`[DatumBackingStore] Unofficial memory quota exceeded. Clearing all active dirs`);

            const root = await navigator.storage.getDirectory();
            for await (const [name, handle] of root.entries())
                await root.removeEntry(name, { recursive: true });

            if (DatumBackingStore.#shared)
                DatumBackingStore.#shared.#rootDir = null;
        }
        catch (err) {
            console.error(`[DatumBackingStore] Error encountered while enforcing unofficial memory quota:`, err);
        }
    }
}
