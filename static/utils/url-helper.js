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

export class UrlHelper {
    constructor(url) {
        this.url = new URL(url);
    }

    /**
     * Extracts the value that follows the specified path variable in the URL path.
     * Example: For the URL '/projects/big_project/items/financials', calling getPathVar('projects') returns 'big_project'.
     */
    getPathVar(varName) {
        const pathParts = this.url.pathname.split('/').filter(Boolean);
        const index = pathParts.indexOf(varName);

        if (index !== -1 && index + 1 < pathParts.length)
            return decodeURIComponent(pathParts[index + 1]);
        return null;
    }

    /**
     * Extracts a query parameter value based on its name.
     * Example: For `?userId=123&active=true`, calling getQueryVar('userId') returns '123'.
     */
    getQueryVar(varName) {
        const val = this.url.searchParams.get(varName);
        return val ? decodeURIComponent(this.url.searchParams.get(varName)) : null;
    }

    /**
     * Adds key-value pairs from an object as query parameters to the URL.
     * Example: For `url = 'https://example.com'` and params `{ userId: 123, active: true }`,
     * calling addQueryParams(params) results in `https://example.com/?userId=123&active=true`.
     *
     * @param {URL} url
     * @param {Object} params - The object containing key-value pairs to add as query parameters.
     */
    static addQueryParams(url, params) {

        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
                url.searchParams.set(key, value.toString());
            }
        });
    }
}