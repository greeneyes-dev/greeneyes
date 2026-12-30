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
import {BaseTelemetryWidgetViewConfigTab} from "../bespokables/base-telemetry-widget.view.config-tab.js";
import {BaseTelemetryWidgetViewRawTab} from "../bespokables/base-telemetry-widget.view.raw-tab.js";
import {BaseTelemetryWidgetViewAlertOverlay} from "../bespokables/base-telemetry-widget.view.alert-overlay.js";
import {MenuContainer} from "../reusables/menu-container.js";
import * as Reusables from "../reusables/__index__.js";

/**
 * @template {BaseTelemetryWidgetViewConfigTab} CT
 */
export class BaseTelemetryWidgetView extends MenuContainer {

    /**
     * @type {BaseTelemetryWidgetViewConfigTab}
     */
    #configTab;

    /**
     * @type {BaseTelemetryWidgetViewRawTab}
     */
    viewRawTab;

    /**
     * @type {HTMLDivElement}
     */
    contentHeader;

    /**
     * @type {HTMLDivElement}
     */
    contentBody;

    /**
     * @type {HTMLHeadingElement}
     */
    titleElem;

    /**
     * @type {HTMLSpanElement}
     */
    statusReadout;

    /**
     * @type {BaseTelemetryWidgetViewAlertOverlay}
     */
    alertOverlay;

    /** @type {CT|BaseTelemetryWidgetViewConfigTab} */
    get configTab () { return this.#configTab; }

    /**
     * @param {CT:BaseTelemetryWidgetViewConfigTab} configTab
     * @returns {BaseTelemetryWidgetView}
     */
    static new(configTab) {
        /** @type {BaseTelemetryWidgetView} */
        const el = super.new();
        el.#configTab = configTab;
        el.classList.add('base-telemetry-widget');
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

        const configTabDisplay = this.#configTab.style.display;
        this.#configTab.style.display = 'none';
        this.appendChild(this.#configTab);
        this.#configTab.remove();
        this.#configTab.style.display = configTabDisplay;
        this.#configTab.setTitle("CONFIG");
        this.addTab('Config', this.#configTab);

        this.viewRawTab = BaseTelemetryWidgetViewRawTab.new();
        const viewRawTabDisplay = this.viewRawTab.style.display;
        this.viewRawTab.style.display = 'none';
        this.appendChild(this.viewRawTab);
        this.viewRawTab.remove();
        this.viewRawTab.style.display = viewRawTabDisplay;
        this.viewRawTab.setTitle("VIEW RAW");
        this.addTab('View Raw', this.viewRawTab);

        this.contentHeader = document.createElement('div');
        this.contentHeader.classList.add('base-telemetry-widget__content-header');
        this.contentView.appendChild(this.contentHeader);

        this.titleElem = document.createElement('span');
        this.titleElem.classList.add('base-telemetry-widget__title-elem');
        this.contentHeader.appendChild(this.titleElem);

        this.statusReadout = document.createElement('span');
        this.statusReadout.classList.add('base-telemetry-widget__status-readout');
        this.contentHeader.appendChild(this.statusReadout);

        this.contentBody = document.createElement('div');
        this.contentBody.classList.add('base-telemetry-widget__content-body');
        this.contentView.appendChild(this.contentBody);
    }
}