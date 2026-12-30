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

import { BaseEnum } from "../abc/base-enum.js";

/**
 * Status events emitted by DatumCacheStore via the `onStatusReadout` hook.
 * These describe internal lifecycle transitions in the storage engine.
 */
export class DatumCacheStoreEventType extends BaseEnum {
    static Value = class extends BaseEnum.Value {};

    // Flashmap lifecycle
    static FLASHMAP_ROLLOVER = new DatumCacheStoreEventType.Value(0);
    static FLASHMAP_ROLLBACK   = new DatumCacheStoreEventType.Value(1);

    // Ingress buffer
    static BUFFER_FLUSH           = new DatumCacheStoreEventType.Value(2);

    // KD-tree structural changes
    static KDTREE_REBALANCE        = new DatumCacheStoreEventType.Value(3);
    static KDTREE_PRUNE_START      = new DatumCacheStoreEventType.Value(4);
    static KDTREE_PRUNE_END        = new DatumCacheStoreEventType.Value(5);
    static KDTREE_CLEAN            = new DatumCacheStoreEventType.Value(8);

    // Vestige lifecycle
    static VESTIGE_CREATED         = new DatumCacheStoreEventType.Value(6);
    static VESTIGE_SPLINTER        = new DatumCacheStoreEventType.Value(7);

    // Region promotions/demotions
    static COLD_REGION_PROMOTED    = new DatumCacheStoreEventType.Value(10);

    // Memory pressure
    static MEMORY_WARNING          = new DatumCacheStoreEventType.Value(11);

    // Cache-level transitions
    static REPARTITION             = new DatumCacheStoreEventType.Value(13);
    static REINITIALIZE            = new DatumCacheStoreEventType.Value(14);
}

DatumCacheStoreEventType._finalize(); // @protected linter warning: OK
