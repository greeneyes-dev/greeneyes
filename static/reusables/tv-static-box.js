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

export class TvStaticBox extends BaseReusableElement {

    /** @type {HTMLDivElement} */
    #msgBox = document.createElement('div');

    /**
     * Creates and returns an instance of TvStaticBox
     * @returns {TvStaticBox}
     */
    static new() {
        const el = super.new();
        el.classList.add('tv-static-box');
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

        this.appendChild(this.#msgBox);
        this.#msgBox.innerText = "EVICTED MEMORY REGION\n (click to restore)"
    }

    _onResize(width, height) {
        super._onResize(width, height);
    }
}
