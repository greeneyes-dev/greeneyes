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

export class TextBox extends BaseReusableElement {

    /** @type {(text: string) => void} */
    onTextInput;

    /**
     * Creates and returns and instance of a TextBox
     * @returns {TextBox}
     */
    static new() {
        /** @type {TextBox} */
        const el = super.new();
        el.classList.add('text-box');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.removeEventListener('input', this.#onInput.bounded(this));
    }

    connectedCallback() {
        super.connectedCallback();
        this.addEventListener('input', this.#onInput.bounded(this));
    }

    _setup() {
        super._setup();
        this.contentEditable = 'true';
    }

    /**
     * Called when the code text box is edited
     * @param {Event | null} event
     */
    #onInput(event) {
        this.#updateHeightIfNeeded();
        if (this.onTextInput) this.onTextInput(this.textContent);
    }

    /**
     * Automatically adjusts the height of the text box to match the height of the inner text
     */
    #updateHeightIfNeeded() {
        this.style.height = 'auto';
        this.style.height = `max(${this.scrollHeight + 'px'}, 1.2em)`;
    }

    /**
     * Sets the inner text of the text box
     * @param {string} text
     */
    setText(text) {
        this.innerText = text;
        this.#updateHeightIfNeeded();
    }
}
