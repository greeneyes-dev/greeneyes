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

export class SvgContainer extends BaseReusableElement {

    /**
     * @type {SVGElement}
     */
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

    /**
     * @type {string}
     */
    #url;

    /**
     * @returns {string | null}
     */
    get url () { return this.#url ?? null}

    /**
     * Creates and returns and instance of a SvgContainer
     * @returns {SvgContainer}
     */
    static new() {
        /** @type {SvgContainer}  */
        const el = super.new();
        el.classList.add('svg-container')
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
        this.appendChild(this.svg);
    }

    /**
     * Loads SVG from the specified path and updates the contents of this.svg
     * @param {string} url
     * @param {(svg: SVGElement) => void} onLoad
     */
    loadSvg(url, onLoad = () => void 0) {
        if (this.#url === url) return;
        this.#url = url;

        const absUrl = new URL(url, window.location.origin).toString();

        fetch(absUrl)
            .then(res => res.text())
            .then(svgText => {
                if (this.#url !== url) return;

                // Parse the loaded SVG string into a DOM node
                const parser = new DOMParser();
                const doc = parser.parseFromString(svgText, "image/svg+xml");
                const incomingSvg = doc.documentElement;

                // Clear existing contents in this.svg
                while (this.svg.firstChild) {
                    this.svg.removeChild(this.svg.firstChild);
                }

                // Move all new children into this.svg
                while (incomingSvg.firstChild) {
                    this.svg.appendChild(incomingSvg.firstChild);
                }

                // Copy any top-level attributes (like viewBox, width, height)
                for (const attr of incomingSvg.attributes) {
                    this.svg.setAttribute(attr.name, attr.value);
                }

                onLoad(this.svg);
            });
    }
}