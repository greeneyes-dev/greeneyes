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

import {BaseTWPlot2dView} from "../abc/base-tw-plot2d.view.js";
import d3 from "../vendors/d3.bundle.js"
import {TWLineGraphViewConfigTab} from "./tw-line-graph.view.config-tab.js";
import {SvgPlot2d} from "../svgbin/svg-plot2d.js";

/**
 * @extends BaseTWPlot2dView<TWLineGraphViewConfigTab>
 */
export class TWLineGraphView extends BaseTWPlot2dView {

    /** @type {TWLineGraphViewConfigTab} */
    get configTab () { return super.configTab }

    /**
     * @returns {TWLineGraphView}
     */
    static new() {
        /** @type {TWLineGraphView} */
        const el = super.new(TWLineGraphViewConfigTab.new());
        el.classList.add('tw-line-graph-view');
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
        // this.plot.style.display = "block";
        // this.plot.style.width = "100%";
        // this.plot.style.height = "100%";
        // this.contentBody.appendChild(this.plot);
        //
        // this.plotLegend = d3.select(this.svg)
        //     .append("g")
        //     .style("font-family", "inherit")
        //     .style("font-size", "inherit");

        this._onResize(this.clientWidth, this.clientHeight);
    }

    _onResize(width, height) {
        super._onResize(width, height);
        // const legendWidth = 120;
        //
        // // Position legend in top-right corner
        // this.plotLegend
        //     .attr("transform", `translate(${width - legendWidth}, ${20})`);
    }
}