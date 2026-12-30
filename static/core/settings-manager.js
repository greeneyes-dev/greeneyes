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

import {DeprecatedEnum, DeprecatedEnumValue} from "../abc/base-enum.js";
import { AccessKey, Project, Instance } from "../objs/__index__.js";
import {UrlHelper} from "../utils/__index__.js";

export class SettingsManager {

    /**
     * @typedef {DeprecatedEnumValue<{bgColor: string, mainColor: string}>} ColorSchemeOption
     */
    /**
     * @type {Object<string, ColorSchemeOption|function>}
     */
    static ColorScheme = Object.freeze({
        blackGreen: new DeprecatedEnumValue({bgColor: 'black', mainColor: 'rgb(0, 204, 82)'}, 0, 'Black/Green'),  // 0.8
        blackGray: new DeprecatedEnumValue({bgColor: 'black', mainColor: 'gray'}, 1, 'Black/Gray'),
        blackLightGray: new DeprecatedEnumValue({bgColor: 'black', mainColor: 'lightgray'}, 2, 'Black/Light Gray'),
        blackWhite: new DeprecatedEnumValue({bgColor: 'black', mainColor: 'white'}, 3, 'Black/White'),
        lightGrayBlack: new DeprecatedEnumValue({bgColor: 'lightgray', mainColor: 'black'}, 4, 'Light Gray/Black'),
        whiteBlack: new DeprecatedEnumValue({bgColor: 'white', mainColor: 'black'}, 5, 'White/Black'),
        whiteDarkGray: new DeprecatedEnumValue({bgColor: 'white', mainColor: 'dimgray'}, 6, 'White/Dark Gray'),
        whiteGray: new DeprecatedEnumValue({bgColor: 'white', mainColor: 'gray'}, 7, 'White/Gray'),
        whiteGreen: new DeprecatedEnumValue({bgColor: 'white', mainColor: '#33ff33'}, 8, 'White/Green'),

        /** @returns {ColorSchemeOption[]} */
        enumerated() {
            return Object.values(this)
                .filter(val => val instanceof DeprecatedEnumValue)
                .sort((a, b) => a.order - b.order)
        },

        /** @returns {ColorSchemeOption} */
        atIndex(idx) { return this.enumerated()[idx] }
    });

    /**
     * @typedef {DeprecatedEnumValue<{size: string, padding: string}>} FontSizeOption
     */
    /**
     * @type {Object<string, FontSizeOption|function>}
     */
    static FontSize = Object.freeze({
        small: new DeprecatedEnumValue({size: '13px', padding: '9px'}, 0, 'Small'),
        medium: new DeprecatedEnumValue({size: '16px', padding: '10px'}, 1, 'Medium'),
        large: new DeprecatedEnumValue({size: '19px', padding: '11px'}, 2, 'Large'),
        extraLarge: new DeprecatedEnumValue({size: '22px', padding: '12px'}, 3, 'Extra Large'),

        /** @returns {FontSizeOption[]} */
        enumerated() {
            return Object.values(this)
                .filter(val => val instanceof DeprecatedEnumValue)
                .sort((a, b) => a.order - b.order)
        },

        /** @returns {FontSizeOption} */
        atIndex(idx) { return this.enumerated()[idx] }
    });

    /**
     * @type {Project|null}
     */
    static currProject = null;

    /**
     * @type {Instance|null}
     */
    static currInstance = null;

    /**
     * @type {string|null}
     */
    static #accessToken = null;

    /**
     * @returns {string|null}
     */
    static get accessToken() {
        if (this.#accessToken)
            return this.#accessToken;
        else if (!this.accessKey)
            return (new UrlHelper(window.location.origin)).getQueryVar('access_token');
        return null;
    }

    /**
     * @param {string|null} newValue
     */
    static set accessToken(newValue) {
        this.#accessToken = newValue;
    }

    /**
     * @returns {string|null}
     */
    static get refreshToken() {
        // TODO: move to cookie manager
        return this.get('refreshToken') ? this.get('refreshToken') : null;
    }

    /**
     * @param {string|null} newValue
     */
    static set refreshToken(newValue) {
        // TODO: move to cookie manager
        this.set('refreshToken', newValue ?? "");
    }

    /**
     * @returns {AccessKey|null}
     */
    static get accessKey() {
        return this.get('accessKey') ? AccessKey.from(JSON.parse(this.get('accessKey'))) : null;
    }

    /**
     * @param {AccessKey|null} newValue
     */
    static set accessKey(newValue) {
        if (newValue) {
            newValue.code = '';  // remove code hash before storing
            this.set('accessKey', JSON.stringify(newValue))
        }
        else {
            this.set('accessKey', "");
        }
    }

    /**
     * @returns {ColorSchemeOption}
     */
    static get colorScheme() {
        const colorSchemeIdx = parseInt(this.get('colorScheme') ?? this.ColorScheme.blackGreen.order);
        return this.ColorScheme.atIndex(colorSchemeIdx);
    }

    /**
     * @param {ColorSchemeOption} newValue
     */
    static set colorScheme(newValue) {
        const colorSchemeIdx = newValue.order;
        this.set('colorScheme', colorSchemeIdx)
        document.documentElement.style.setProperty('--bg-color', newValue.value.bgColor);
        document.documentElement.style.setProperty('--app-green', newValue.value.mainColor);

        if (newValue.value.bgColor === 'black') {
            document.documentElement.style.setProperty('--fg-color', 'white');
            document.documentElement.style.setProperty('--shade-color', '#181818');
        }
        else {
            document.documentElement.style.setProperty('--fg-color', 'black');
            document.documentElement.style.setProperty('--shade-color', '#E8E8E8');
        }
    }

    /**
     * @returns {FontSizeOption}
     */
    static get fontSize() {
        const fontSizeIdx = parseInt(this.get('fontSize') ?? this.FontSize.medium.order);
        return this.FontSize.atIndex(fontSizeIdx);
    }

    /**
     * @param {FontSizeOption} newValue
     */
    static set fontSize(newValue) {
        const fontSizeIdx = newValue.order;
        this.set('fontSize', fontSizeIdx);
        document.documentElement.style.setProperty('--app-font-size', newValue.value.size);
        document.documentElement.style.setProperty('--app-padding', newValue.value.padding);
    }

    /**
     * @returns {number}
     */
    static get telemetryDataBufferSize() {
        return parseFloat(this.get('telemetryDataBufferSize') ?? 1024 * 32);
    }

    /**
     * @param {number} newValue
     */
    static set telemetryDataBufferSize(newValue) {
        this.set('telemetryDataBufferSize', newValue);
    }

    /**
     * @returns {number}
     */
    static get eventLogBufferSize() {
        return parseFloat(this.get('eventLogBufferSize') ?? 1024);
    }

    /**
     * @param {number} newValue
     */
    static set eventLogBufferSize(newValue) {
        this.set('eventLogBufferSize', newValue);
    }

    /**
     * @returns {number}
     */
    static get nWebsocketConns() {
        return parseInt(this.get('nWebsocketConns') ?? 1);
    }

    /**
     * @param {number} newValue
     */
    static set nWebsocketConns(newValue) {
        this.set('nWebsocketConns', newValue);
    }

    /**
     * @returns {string[]}
     */
    static get cmdLineHistory() {
        return JSON.parse(this.get('cmdLineHistory') ?? '[]');
    }

    /**
     * @param {string[]} newValue
     */
    static set cmdLineHistory(newValue) {
        const lim = 64;
        const capped = newValue.length > lim ? newValue.slice(newValue.length - lim) : newValue;
        this.set('cmdLineHistory', JSON.stringify(newValue));
    }

    // Generic get method
    static get(key) {
        return localStorage.getItem('settings/' + key);
    }

    // Generic set method
    static set(key, value) {
        localStorage.setItem('settings/' + key, value);
    }

    // Remove key from localStorage
    static remove(key) {
        localStorage.removeItem('settings/' + key);
    }

    // Clear all settings keys in localStorage
    static clear() {
        Object.entries(Object.getOwnPropertyDescriptors(this))
            .filter(([key, descriptor]) => typeof descriptor.set === 'function') // Check for setter
            .forEach(([key]) => localStorage.removeItem('settings/' + key))
    }
}