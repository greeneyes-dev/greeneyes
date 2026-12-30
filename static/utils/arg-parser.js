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

export class ArgParser {
    /**
     * Parses CLI-style input with support for quotes and backticks.
     * @param {string} input
     * @returns {Object<string, string>}
     */
    static parse(input) {
        const args = {};
        const pattern = /--(\w+)(?:\s+(?:"([^"]*)"|'([^']*)'|`([^`]*)`|([^\s]+)))?/g;

        let match;
        while ((match = pattern.exec(input)) !== null) {
            const [, key, dquote, squote, bquote, plain] = match;
            args[key] = dquote ?? squote ?? bquote ?? plain ?? '';
        }

        return args;
    }
}
