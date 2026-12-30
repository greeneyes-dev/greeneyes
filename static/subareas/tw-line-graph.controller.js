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

import { BaseTelemetryWidgetController } from "../abc/base-telemetry-widget.controller.js";
import { BaseTWPlot2dController } from "../abc/base-tw-plot2d.controller.js";
import { Widget } from "../objs/widget.js";
import * as Reusables from "../reusables/__index__.js";
import {traverseRaggedTensorDF} from "../utils/tensor-ops.js";
import {Datum} from "../objs/__index__.js";
import {DatumArray} from "../objs/datum.js";
import {TWLineGraphView} from "./tw-line-graph.view.js";

/**
 * @extends {BaseTWPlot2dController<TWLineGraphView>}
 */
export class TWLineGraphController extends BaseTWPlot2dController {

    /**
     * @type {Map<string, {data: Array<[number, number]>, line: SvgPlot2dLineHandle}>}
     */
    #lineData = new Map();

    /** @type {Map<string, number|null>} */
    _riggedOffsetX = new Map();

    /**
     * @constructor
     * @param {Widget} model
     */
    constructor(model) {
        super(model, TWLineGraphView.new());
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        this.view.plot.setTicks(10, 10, true, true);
        this.view.plot.setShowGrid(true, true);
        this.view.plot.setShowCrosshairs(true);
        this.view.plot.setContiguousXBounds('linear', 0, 100);
        this.view.plot.setContiguousYBounds('linear', -5000, 5000);

        this.view.plot.setPanZoomHandle({
            minPan: {x: 0, y: -5000},
            maxPan: {x: 10000, y: 5000},
            minZoom: 0.01, maxZoom: 10,
            priorityZoomScale: '',
            callback: this._onPlotDidPanZoom.bind(this)
        });

        // TODO: Yeah ik, it's bad. We are waiting for resizing to complete during initial layout here
        setTimeout(() => this.view.plot.setPanZoomOffset(0, 0, 1), 200)
    }

    clearWidget() {
        super.clearWidget();
        for (const lineItem of this.#lineData.values()) lineItem.line.detach();
        this.#lineData.clear();
        this._riggedOffsetX = new Map();
    }

    buildWidget(silentBuild = false) {
        const res = super.buildWidget(silentBuild);
        for (const lineItem of this.#lineData.values()) lineItem.line.detach();
        this.#lineData.clear();
        // TODO: Yeah ik, it's bad. We are waiting for resizing to complete during initial layout here
        setTimeout(() => this.view.plot.setPanZoomOffset(0, 0, 1), 200)
        return res;
    }

    _onRcvData(data, inferenceError) {
        super._onRcvData(data, inferenceError);  // asserts data validity

        traverseRaggedTensorDF(data, (_, idx, arr) => {
            arr = arr == null ? DatumArray.from([data], '', '', '') : arr;

            for (let i = 0; i < arr.length; i++) {

                /** @type {DatumArray} */
                const tda = arr;

                /** @type {string} */
                const pathId = data instanceof Datum ? (data.tensorName || 'scalar') : data.annotAddrForTensorAt(idx);
                const pathExt = arr?.tensorName || data.tensorName || pathId;

                /** @type {Datum} */
                const dp = tda[i];
                if (!this._riggedOffsetX.has(pathId)) this._riggedOffsetX.set(pathId, dp.channel_msg_no);
                const rigged = this._riggedOffsetX.get(pathId);
                const dpX = dp.channel_msg_no - rigged;
                const dpY = dp.value;

                // TODO: flag widget with nan val
                if (Number.isNaN(dpY) || Number.isNaN(dpX) || typeof dpY !== 'number' || typeof dpX !== 'number')
                    continue;

                // Retrieve existing line item for this vector, or create a new line item for it
                const lineItem = this.#lineData.get(pathId)
                    ?? {data: [], line: this.view.plot.addLine(this.#lineData.size)};

                // Push the new data to the line path
                lineItem.data.push([dpX, dpY]);

                // Check if this is a new line item
                if (!this.#lineData.has(pathId)) {
                    lineItem.line.attach();
                    this.#lineData.set(pathId, lineItem)
                    setTimeout(() => this.view.plot.setPanZoomOffset(0, 0, 1), 200)
                }

                // Update the line path on the plot
                lineItem.line.setPath(lineItem.data, {showPoints: true, showArea: false});
            }

            return -1;
        });

    }

    _onViewResized() {
        super._onViewResized();

        for (const lineItem of this.#lineData.values()) {
            lineItem.line.setPath(lineItem.data, {showPoints: true, showArea: false})
        }
    }

    /**
     * Updates the plot legend with dynamic background and layout
     */
    // #updatePlotLegend() {
    //     const legendItems = [...this.#lineColorMap.entries()];
    //
    //     // Clear old legend
    //     this.view.plotLegend.selectAll("*").remove();
    //
    //     // Determine dynamic layout values
    //     const emHeight = 1.2; // line spacing in em
    //     const emBox = 0.9;    // height of color box in em
    //     const emXPadding = 0.5;
    //     const emYPadding = 0.5;
    //
    //     // Calculate dynamic height
    //     const legendHeightEm = legendItems.length * emHeight + emYPadding * 2;
    //
    //     // Estimate max width based on longest label (in characters)
    //     const maxLabelLength = legendItems.reduce((max, [lineId]) =>
    //         Math.max(max, lineId.length), 0);
    //
    //     // Approximate: 1 character ≈ 0.6em
    //     const textWidthEm = maxLabelLength * 0.6;
    //     const legendWidthEm = 1.2 + textWidthEm + emXPadding * 2;
    //
    //     // Add background rectangle first (will sit behind all children)
    //     this.view.plotLegend
    //         .append("rect")
    //         .attr("x", `-${emXPadding}em`)
    //         .attr("y", `-${emYPadding}em`)
    //         .attr("width", `${legendWidthEm}em`)
    //         .attr("height", `${legendHeightEm}em`)
    //         .attr("fill", "var(--bg-color)")
    //         .attr("stroke", "var(--app-green)");
    //
    //     // Add each legend item
    //     legendItems.forEach(([lineId, color], i) => {
    //         const yEm = i * emHeight;
    //
    //         // Color box
    //         this.view.plotLegend
    //             .append("rect")
    //             .attr("x", 0)
    //             .attr("y", `${yEm + (emHeight - emBox) / 2}em`)
    //             .attr("width", `${emBox}em`)
    //             .attr("height", `${emBox}em`)
    //             .attr("fill", color);
    //
    //         // Label text
    //         this.view.plotLegend
    //             .append("text")
    //             .attr("x", `1.2em`)
    //             .attr("y", `${yEm + emBox}em`)
    //             .attr("font-size", "inherit")
    //             .attr("fill", "var(--app-green)")
    //             .text(lineId);
    //     });
    // }

    /**
     * Called when the user zooms or pans the plot area
     * @param {SvgPlot2d} plot
     * @param {{tx: number, ty: number, zx: number, zy: number}} panZoomState
     */
    _onPlotDidPanZoom(plot, panZoomState) {
        super._onPlotDidPanZoom(plot, panZoomState);

        requestAnimationFrame(() => {

            for (const lineItem of this.#lineData.values()) {
                lineItem.line.setPath(lineItem.data, {showPoints: true, showArea: false})
            }
        });
    }


    /**
     * @param {Widget} widgetModel
     * @returns TWLineGraphController
     * @throws {Error}
     */
    static from (widgetModel) {

        if (widgetModel.widget_type !== Widget.WIDGET_TYPE_LINE_GRAPH)
            throw Error('Cannot construct TWLineGraphController from a widget model for a different widget type');

        return new TWLineGraphController(widgetModel);
    }
}