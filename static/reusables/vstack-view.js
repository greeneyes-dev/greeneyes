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

export class VstackView extends BaseReusableElement {
    /**
     * @type {boolean}
     */
    #disabled = false;

    /**
     * @type {() => void}
     */
    #onClickHandler;

    /**
     * Creates and returns and instance of a VstackView
     * @returns {VstackView}
     */
    static new() {
        /** @type {VstackView} */
        const el = super.new();
        el.classList.add('vstack-view');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    connectedCallback() {
        super.connectedCallback();
    }

    _setup() {
        super._setup();
    }

    /**
     * Takes the last element that was appended to the vstack view and exposes it in a callback
     * @param {(elem: HTMLElement | null) => void} callback
     * @returns {VstackView}
     */
    thenDo (callback) {
        callback(this.lastElementChild);
        return this;
    }

    /**
     * Takes the last element that was appended to the vstack view and makes its width fill the allowed container width
     * @returns {VstackView}
     */
    thenFillWidth () {
        if (!this.lastElementChild) return;
        this.lastElementChild.style.width = getComputedStyle(this.lastElementChild).getPropertyValue('max-width');
        return this;
    }

    /**
     * Adds a heading/label to the vstack view
     * @param {string} text
     * @returns {VstackView}
     */
    addHeading(text) {
        const h = document.createElement('h4');
        h.classList.add('vstack-view__heading');
        h.innerText = text;
        this.appendChild(h);
        return this;
    }

    /**
     * Adds any provided html element to the vstack view
     * @param {Element} elem
     * @returns {VstackView}
     */
    addElement(elem) {
        elem.classList.add('vstack-view__element');
        this.appendChild(elem);
        return this;
    }

    /**
     * Similar to `addElement`, except it displays the provided elements in an inline manner
     * @param {...Element} elems
     * @returns {VstackView}
     */
    addElements(...elems) {

        const row = document.createElement('div');
        row.classList.add('vstack-view__row');

        for (const el of elems) {
            el.classList.add('vstack-view__row-element');
            row.appendChild(el);
        }

        this.appendChild(row);
        return this;
    }

    /**
     * Adds a text block to the vstack view
     * @param {string} text
     * @returns {VstackView}
     */
    addText(text) {
        const p = document.createElement('p');
        p.classList.add('vstack-view__text');
        p.innerText = text;
        this.appendChild(p);
        return this;
    }

    /**
     * Adds a sub-heading/label to the vstack view (with sub-level indentation)
     * @param {string} text
     * @returns {VstackView}
     */
    addSubHeading(text) {
        const h = document.createElement('h4');
        h.classList.add('vstack-view__heading', 'vstack-view__heading--sub');
        h.innerText = text;
        this.appendChild(h);
        return this;
    }

    /**
     * Adds any provided html element to the vstack view (with sub-level indentation)
     * @param {Element} subelem
     * @returns {VstackView}
     */
    addSubElement(subelem) {
        subelem.classList.add('vstack-view__element', 'vstack-view__element--sub');
        this.appendChild(subelem);
        return this;
    }

    /**
     * Similar to `addElement`, except it displays the provided elements in an inline manner
     * @param {...Element} elems
     * @returns {VstackView}
     */
    addSubElements(...elems) {

        const row = document.createElement('div');
        row.classList.add('vstack-view__row', 'vstack-view__row--sub');

        for (const el of elems) {
            el.classList.add('vstack-view__row-element', 'vstack-view__row-element--sub');
            row.appendChild(el);
        }

        this.appendChild(row);
        return this;
    }

    /**
     * Adds a text block to the vstack view (with sub-level indentation)
     * @param {string} text
     * @returns {VstackView}
     */
    addSubtext(text) {
        const p = document.createElement('p');
        p.classList.add('vstack-view__text', 'vstack-view__text--sub');
        p.innerText = text;
        this.appendChild(p);
        return this;
    }

    /**
     * Adds spacing between the latest child and the next child or bottom of the vstack view
     * (spacing percent is applied to the app padding standard and is not cumulative)
     * @param {number} [spacingPct=2.5]
     */
    addSpacing(spacingPct = 2.5) {
        if (!this.lastElementChild) return this;
        this.lastElementChild.style.marginBottom = `calc(var(--app-padding) * ${spacingPct}`;
        return this;
    }

    /**
     * Adds a visible separator to the vstack view
     */
    addSeparator() {
        const hr = document.createElement('hr');
        this.appendChild(hr);
        return this;
    }

    /**
     * Adds an end cap to the vstack
     * @param {string} text
     */
    addCap(text) {
        const h = document.createElement('h4');
        h.classList.add('vstack-view__cap');
        h.innerText = `*** ${text} ***`;
        this.appendChild(h);
    }
}
