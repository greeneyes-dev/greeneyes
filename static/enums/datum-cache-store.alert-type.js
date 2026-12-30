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
 * Alert types emitted by DatumCacheStore via the `onAlert` hook.
 */
export class DatumCacheStoreAlertType extends BaseEnum {
    static Value = class extends BaseEnum.Value {};

    // Axis issues
    static AXIS_NULL_ENCOUNTER = new DatumCacheStoreAlertType.Value(0);
    static AXIS_TYPE_COERCION = new DatumCacheStoreAlertType.Value(1);

    // Data issues
    static DATUM_IGNORED      = new DatumCacheStoreAlertType.Value(2);
    static NEW_AXIS_CREATED   = new DatumCacheStoreAlertType.Value(3);
    static DATA_LOSS          = new DatumCacheStoreAlertType.Value(4);

    // Internal system issues
    static MEMORY_LEAK        = new DatumCacheStoreAlertType.Value(5);
    static EMERGENCY_PURGE    = new DatumCacheStoreAlertType.Value(6);
}

DatumCacheStoreAlertType._finalize(); // @protected linter warning: OK
