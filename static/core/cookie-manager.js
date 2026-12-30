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

export class CookieManager {
    /**
     * Sets a cookie with optional attributes.
     * @param {string} name - The name of the cookie.
     * @param {string} value - The value of the cookie.
     * @param {Object} options - Optional attributes for the cookie.
     * @param {number|Date} [options.expires] - Expiration time as a number of days or a Date object.
     * @param {string} [options.path] - The path where the cookie is accessible.
     * @param {string} [options.domain] - The domain where the cookie is accessible.
     * @param {boolean} [options.secure] - Whether the cookie is sent over HTTPS only.
     * @param {string} [options.sameSite] - SameSite attribute ('Strict', 'Lax', or 'None').
     */
    static setCookie(name, value, options = {}) {
        let cookieString = `${encodeURIComponent(name)}=${encodeURIComponent(value)}`;

        if (options.expires) {
            if (typeof options.expires === 'number') {
                const date = new Date();
                date.setTime(date.getTime() + options.expires * 24 * 60 * 60 * 1000); // Convert days to ms
                cookieString += `; expires=${date.toUTCString()}`;
            } else if (options.expires instanceof Date) {
                cookieString += `; expires=${options.expires.toUTCString()}`;
            }
        }

        if (options.path) {
            cookieString += `; path=${options.path}`;
        }

        if (options.domain) {
            cookieString += `; domain=${options.domain}`;
        }

        if (options.secure) {
            cookieString += '; secure';
        }

        if (options.sameSite) {
            cookieString += `; SameSite=${options.sameSite}`;
        }

        document.cookie = cookieString;
    }

    /**
     * Retrieves the value of a cookie by name.
     * @param {string} name - The name of the cookie.
     * @returns {string|null} - The value of the cookie, or null if not found.
     */
    static getCookie(name) {
        const decodedCookies = decodeURIComponent(document.cookie).split('; ');
        for (let cookie of decodedCookies) {
            const [key, value] = cookie.split('=');
            if (key === name) {
                return value;
            }
        }
        return null;
    }

    /**
     * Deletes a cookie by setting its expiration to a past date.
     * @param {string} name - The name of the cookie.
     * @param {Object} options - Optional attributes to match the original cookie.
     * @param {string} [options.path] - The path where the cookie was set.
     * @param {string} [options.domain] - The domain where the cookie was set.
     */
    static deleteCookie(name, options = {}) {
        this.setCookie(name, '', { ...options, expires: new Date(0) });
    }

    /**
     * Retrieves all cookies as an object.
     * @returns {Object} - An object containing all cookies as key-value pairs.
     */
    static getAllCookies() {
        const cookies = {};
        const decodedCookies = decodeURIComponent(document.cookie).split('; ');
        for (let cookie of decodedCookies) {
            const [key, value] = cookie.split('=');
            cookies[key] = value;
        }
        return cookies;
    }
}
