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

import { BaseReusableElement } from "../abc/base-reusable-element.js"
import * as Extensions from "../utils/extensions.js"

export class Button extends BaseReusableElement {
    /**
     * @type {boolean}
     */
    #disabled = false;

    /**
     * @type {() => void}
     */
    #onClickHandler;

    /**
     * Creates and returns and instance of a Button
     * @param {string} text
     * @param {'destructive'|'caution'|null} [severityStyle=null]
     * @returns {Button}
     */
    static new(text, severityStyle = null) {
        /** @type {Button} */
        const el = super.new();
        el.textContent = text;
        el.classList.add('button');
        if (severityStyle) el.classList.add(`button--${severityStyle}`);
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.removeEventListener('click', this.#onClick.bounded(this));
    }

    connectedCallback() {
        super.connectedCallback();
        this.addEventListener('click', this.#onClick.bounded(this));
    }

    _setup() {
        super._setup();
    }

    /**
     *
     * @param {PointerEvent} ev
     */
    #onClick(ev) {
        if (this.disabled) return;
        if (this.#onClickHandler)
            this.#onClickHandler()
    }

    /**
     * Sets an event handler callback for when this button is pressed
     * @param {() => void} handle
     */
    setOnClickHandler(handle) {
        this.#onClickHandler = handle;
    }

    /**
     * @returns {boolean}
     */
    get disabled() {
        return this.#disabled;
    }

    /**
     * @param {boolean} newValue
     */
    set disabled(newValue) {
        if (newValue)
            this.classList.add('button--disabled');
        else
            this.classList.remove('button--disabled');
        this.#disabled = newValue;
    }

    /**
     * (override for showLoadingIndicator defined in utils/extensions.js - sorry not very elegant atm - this should
     * probably be defined in BaseReusableElement at some point)
     */
    showLoadingIndicator() {

        if (super.showLoadingIndicator) {
            this.__temp__textBeforeLoading = this.textContent;
            this.textContent = '';
            this.disabled = true;
            super.showLoadingIndicator();
        }
    }

    /**
     * (override for hideLoadingIndicator defined in utils/extensions.js - sorry not very elegant atm - this should
     * probably be defined in BaseReusableElement at some point)
     */
    hideLoadingIndicator() {

        if (super.hideLoadingIndicator) {
            this.textContent = this.__temp__textBeforeLoading;
            delete this.__temp__textBeforeLoading;
            this.disabled = false;
            super.hideLoadingIndicator();
        }
    }
}
