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
import {TWBarGraphViewConfigTab} from "./tw-bar-graph.view.config-tab.js";
import {SvgPlot2d} from "../svgbin/svg-plot2d.js";

/**
 * @extends {BaseTelemetryWidgetView<TWBarGraphViewConfigTab>}
 */
export class TWBarGraphView extends BaseTelemetryWidgetView {

    /** @type {TWBarGraphViewConfigTab} */
    get configTab () { return super.configTab }

    /** @type {SvgPlot2d} */
    plot = SvgPlot2d.new();

    /**
     * @returns {TWBarGraphView}
     */
    static new() {
        /** @type {TWBarGraphView} */
        const el = super.new(TWBarGraphViewConfigTab.new());
        el.classList.add('tw-bar-graph-view');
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

        this.plot.style.display = "block";
        this.plot.style.width = "100%";
        this.plot.style.height = "100%";
        this.contentBody.appendChild(this.plot);
    }

    _onResize(width, height) {
        super._onResize(width, height);
    }
}