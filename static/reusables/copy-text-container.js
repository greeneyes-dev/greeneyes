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

export class CopyTextContainer extends BaseReusableElement {

    /**
     * @type {() => void}
     */
    #onClickHandler;

    /**
     * Creates and returns and instance of a CopyTextContainer
     * @returns {CopyTextContainer}
     */
    static new() {
        /** @type {CopyTextContainer} */
        const el = super.new();
        el.classList.add('copy-text-container');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.removeEventListener('click', this.#onClick.bind(this))
    }

    connectedCallback() {
        super.connectedCallback();
        this.addEventListener('click', this.#onClick.bind(this))
    }

    /**
     * @param {PointerEvent} ev
     */
    #onClick(ev) {

        const helpEl = this.querySelector('.copy-text-container__help');
        helpEl.textContent = '(copied)';

        const textEl = this.querySelector('.copy-text-container__text');
        const copyText = textEl.textContent;
        navigator.clipboard.writeText(copyText)

        if (this.#onClickHandler)
            this.#onClickHandler()
    }

    /**
     * Sets the text in the container that the user can copy
     * @param {string} text
     */
    setText(text) {

        let textEl = this.querySelector('.copy-text-container__text');
        let helpEl = this.querySelector('.copy-text-container__help');

        if (!textEl) {
            textEl = document.createElement('p');
            textEl.classList.add('copy-text-container__text');
            textEl.textContent = text;
            this.appendChild(textEl);
        }

        if (!helpEl) {
            helpEl = document.createElement('p');
            helpEl.classList.add('copy-text-container__help');
            helpEl.textContent = '(click anywhere to copy to clipboard)';
            this.appendChild(helpEl);
        }
    }

    /**
     * Sets the title in the copy text container
     * @param {string} text
     */
    setTitle(text) {

        const titleEl = document.createElement('h4');
        titleEl.classList.add('copy-text-container__title');
        titleEl.textContent = text;

        const textEl = this.querySelector('.copy-text-container__text');

        if (textEl)
            this.insertBefore(titleEl, textEl);
        else
            this.appendChild(titleEl);
    }

    /**
     * Sets an event handler callback for when this copy-text-container is clicked
     * @param {() => void} handle
     */
    setOnClickHandler(handle) {
        this.#onClickHandler = handle;
    }
}