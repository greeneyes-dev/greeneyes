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
 * Adds support for `instanceof` usage for concrete interfaces
 *
 * @example
 * // @interface
 * class IExample extends BaseInterface { }
 *
 * // @implements {IExample}
 * class Example {}
 *
 * // Usage:
 * const e = new Example();
 * e instanceof IExample  // true
 */
export class BaseInterface {

    static [Symbol.hasInstance](obj) {
        if (obj == null || typeof obj !== "object")
            return false;

        const proto = this.prototype;
        const props = Object.getOwnPropertyNames(proto).filter((name) => name !== "constructor");

        for (const key of props) {
            const desc = Object.getOwnPropertyDescriptor(proto, key);

            if (typeof desc.value === "function") {
                if (typeof obj[key] !== "function") return false;
            }
            else {
                if (!(key in obj)) return false;
            }
        }

        return true;
    }
}