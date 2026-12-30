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

import {BaseViewElement} from "../abc/base-view-element.js";
import {TabView} from "../reusables/tab-view.js";
import {SvgContainer} from "../reusables/svg-container.js";

export class BaseTelemetryWidgetViewAlertOverlay extends BaseViewElement {

    /**
     * @type {SvgContainer}
     */
    icon;

    /**
     * @type {HTMLParagraphElement}
     */
    title;

    /**
     * @type {HTMLParagraphElement}
     */
    message;

    /**
     * @type {HTMLParagraphElement}
     */
    help;

    /**
     * @returns {BaseTelemetryWidgetViewAlertOverlay}
     */
    static new() {
        const el = super.new();
        el.classList.add('base-telemetry-widget__alert-overlay');
        return el;
    }

    connectedCallback() {
        super.connectedCallback();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    /**
     * Called only once during the element's lifetime after connecting to the DOM tree. Perform setup and layout
     * operations here.
     * @private
     */
    _setup() {
        super._setup();

        this.icon = SvgContainer.new();
        this.icon.classList.add('base-telemetry-widget__alert-overlay__icon');
        this.appendChild(this.icon);

        this.title = document.createElement('p');
        this.title.classList.add('base-telemetry-widget__alert-overlay__title');
        this.appendChild(this.title);

        this.message = document.createElement('p');
        this.message.classList.add('base-telemetry-widget__alert-overlay__message');
        this.appendChild(this.message);

        this.help = document.createElement('p');
        this.help.classList.add('base-telemetry-widget__alert-overlay__help');
        this.appendChild(this.help);
    }
}