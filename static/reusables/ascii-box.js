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

import { BaseReusableElement } from "../abc/base-reusable-element.js";

export class AsciiBox extends BaseReusableElement {

    /** @type {HTMLPreElement} */
    #preElem = document.createElement('pre');

    /** @type {string[]} */
    #asciiLines = [];

    /** @type {number} */
    #maxLineLength = 0;

    /** @type {number} */
    #scalingFactor = 1.0;

    /** @type {number} */
    get scalingFactor () { return this.#scalingFactor }

    /** @type {number} */
    set scalingFactor (newVal) { this.#scalingFactor = newVal; this.#updateFontSize(); }

    /**
     * Creates and returns an instance of an AsciiBox
     * @returns {AsciiBox}
     */
    static new() {
        const el = super.new();
        el.classList.add('ascii-box');
        return el;
    }

    connectedCallback() {
        super.connectedCallback();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    _setup() {
        super._setup();
        this.#preElem.style.margin = '0';
        this.appendChild(this.#preElem);

        requestAnimationFrame(() => {
            this.#updateFontSize();
        });
    }

    _onResize(width, height) {
        super._onResize(width, height);
        this.#updateFontSize(width, height);
    }

    async loadFromTextFile(url) {
        try {
            const absUrl = new URL(url, window.location.origin).toString();
            const res = await fetch(absUrl);
            if (!res.ok) throw new Error(`Failed to fetch: ${res.status}`);
            const asciiText = await res.text();
            this.#asciiLines = asciiText.split('\n');
            this.#maxLineLength = Math.max(...this.#asciiLines.map(line => line.length));
            this.#preElem.textContent = asciiText;
            this.#updateFontSize();
        } catch (err) {
            this.#preElem.textContent = `\u26A0\uFE0F Failed to load ASCII art\n${err.message}`;
            this.#asciiLines = [];
        }
    }

    /**
     * @param {number|null} [width=null]
     * @param {number|null} [height=null]
     */
    #updateFontSize(width = null, height = null) {
        if (!this.#asciiLines.length) return;

        const boxWidth = width ?? this.clientWidth;
        const boxHeight = height ?? this.clientHeight;

        const numLines = this.#asciiLines.length;
        const maxLineLength = this.#maxLineLength;

        const fontSizeW = boxWidth / maxLineLength;
        const fontSizeH = boxHeight / numLines;
        const fontSize = Math.min(fontSizeW, fontSizeH) * this.scalingFactor;

        this.#preElem.style.fontSize = fontSize + 'px';
    }
}
