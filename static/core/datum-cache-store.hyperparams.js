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
 * DatumCacheStoreHyperparams
 *
 * Immutable operational constants and adaptive scaling heuristics
 * governing cache behavior, KD-tree depth limits, and I/O pressure tuning.
 */

export const DatumCacheStoreHyperparams = Object.freeze({

    /** Max height of kdtree - a conservative estimate here to avoid reaching callstack lim w/recursion */
    MAX_TREE_HEIGHT: 2048,

    /** Max height of kdtree - a conservative estimate here to avoid reaching callstack lim w/recursion */
    MAX_CONCURRENT_REBALANCE_REQUESTS: 64,

    /** Nominal number datum nodes to have in the ingress buffer when read and write pressure is balanced. */
    INGRESS_BUFFER_NOMINAL_SIZE: 2048,

    /** Nominal number datum nodes to have in the flash cache when read/write pressure is balanced. */
    FLASH_MAP_NOMINAL_SIZE: 16384,

    /** The amount of time (ms) required to pass before the flash map can reclaim ownership of its nodes (rollback) */
    FLASH_MAP_ROLLOVER_COOLDOWN_MS: 2 * 60 * 1000,

    /** Min/max clamped read/write ratios. Prevents calculations from going to infinity or zero. */
    RW_RATIO_CLAMP: [0.001, 1000],

    /** Computes the nominal buffer size based off the provided read/write ratio */
    RW_RATIO_TO_INGRESS_BUFFER_SIZE: (x, GAMMA = 0.5) =>
        DatumCacheStoreHyperparams.INGRESS_BUFFER_NOMINAL_SIZE * ((1 / x) ** GAMMA),

    /** Computes the nominal flash map size based off the provided read/write ratio */
    RW_RATIO_TO_FLASH_MAP_SIZE: (x, GAMMA = 0.3) =>
        DatumCacheStoreHyperparams.FLASH_MAP_NOMINAL_SIZE * ((1 / x) ** GAMMA),

    /** Computes the imbalance tolerance as a smooth exponential decay func from the provided tree size */
    TREE_SIZE_TO_IMBALANCE_TOLERANCE: (x, A = 0.3, B = 0.4, K = 0.00002) => A + B * Math.exp(-K * x),

    /** Computes the probability for tree cleaning as a smooth exponential decay func from the provided tree size */
    TREE_SIZE_TO_CLEANUP_PROBABILITY: (x, B = 0.5, K = 0.0001) => B * ((2 * Math.E) ** (-K * x)),

    /** Converts an IO pressure val (reads/sec + writes/sec) to a CPU pressure tolerance val (clocktime, ms) */
    IO_PRESSURE_TO_CPU_PRESSURE_TOLERANCE: (x, A = 2, GAMMA = 0.5, PHASE = 1) => A * (x ** GAMMA) + PHASE,

    /** Default comparable type for KDTree nodes */
    DEFAULT_COMPARABLE_TYPE: 'string',

    /** Default coercion op for comparable types */
    DEFAULT_COMPARABLE_TYPE_COERCION_OP: (input) => `${input}`,
});
