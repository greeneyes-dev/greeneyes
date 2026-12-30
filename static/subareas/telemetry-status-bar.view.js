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

// telemetry-status-bar.view.js
import {BaseViewElement} from "../abc/base-view-element.js";
import {SvgContainer} from "../reusables/svg-container.js";

export class TelemetryStatusBarView extends BaseViewElement {
    /**
     * @typedef {object} TelemetryStatusBarUiItem
     * @property {HTMLElement} container
     * @property {SvgContainer} icon
     * @property {HTMLElement} text
     * @property {HTMLElement | null} panel
     */

    /** @type {TelemetryStatusBarUiItem} */
    conn;

    /** @type {TelemetryStatusBarUiItem} */
    ping

    /** @type {TelemetryStatusBarUiItem} */
    throughput;

    /** @type {TelemetryStatusBarUiItem} */
    warnings;

    /** @type {TelemetryStatusBarUiItem} */
    errors;


    /**
     * @returns {TelemetryStatusBarView}
     */
    static new() {
        return super.new();
    }

    connectedCallback() {
        super.connectedCallback();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    /**
     * Called only once during the element's lifetime after connecting to the DOM tree.
     * Perform setup and layout operations here.
     * @protected
     */
    _setup() {
        super._setup();
        this.classList.add('telemetry-status-bar');

        ['conn', 'ping', 'throughput', 'warnings', 'errors'].forEach((k, i) => {
            const container = document.createElement('div');
            container.classList.add('telemetry-status-bar__item');
            if (i === 0) container.style.paddingLeft = '0';
            this.appendChild(container);

            const icon = SvgContainer.new();
            icon.classList.add('telemetry-status-bar__item__icon');
            container.appendChild(icon);

            switch (k) {
                case 'conn': icon.loadSvg('../static/assets/connected-icon.svg'); break;
                case 'ping': icon.loadSvg('../static/assets/ping-icon.svg'); break;
                case 'throughput': icon.loadSvg('../static/assets/gauge-icon.svg'); break;
                case 'warnings': icon.loadSvg('../static/assets/warning-icon-off.svg'); break;
                case 'errors': icon.loadSvg('../static/assets/error-icon-off.svg'); break;
            }

            const text = document.createElement('span');
            text.classList.add('telemetry-status-bar__item__text');
            text.textContent = 'N/A';
            container.appendChild(text);

            this[k] = {container, icon, text, panel: null};
        });
    }
}
