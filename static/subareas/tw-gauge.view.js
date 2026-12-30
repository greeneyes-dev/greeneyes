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

import {BaseTelemetryWidgetView} from "../abc/base-telemetry-widget.view.js";
import {SvgGauge} from "../svgbin/svg-gauge.js";
import {TWGaugeViewConfigTab} from "./tw-gauge.view.config-tab.js";

/**
 * @extends {BaseTelemetryWidgetView<TWGaugeViewConfigTab>}
 */
export class TWGaugeView extends BaseTelemetryWidgetView {

    /** @type {TWGaugeViewConfigTab} */
    get configTab () { return super.configTab }

    /**
     * @returns {TWGaugeView}
     */
    static new() {
        /** @type {TWGaugeView} */
        const el = super.new(TWGaugeViewConfigTab.new());
        el.classList.add('tw-gauge-view');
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
     * @protected
     */
    _setup() {
        super._setup();
    }

    _onResize(width, height) {
        super._onResize(width, height);

        if (width < height * 0.5)
            this.contentBody.classList.add('tall')
        else
            this.contentBody.classList.remove('tall')
    }
}