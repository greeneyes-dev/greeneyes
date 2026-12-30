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

import { BaseTelemetryWidgetController } from "./base-telemetry-widget.controller.js";
import { BaseTWPlot2dView } from "./base-tw-plot2d.view.js";
import { Widget } from "../objs/widget.js";

/**
 * @template T
 * @extends {BaseTelemetryWidgetController<T|BaseTWPlot2dView>}
 */
export class BaseTWPlot2dController extends BaseTelemetryWidgetController {
    /**
     * @typedef {Object} AxisInfo
     * @property {unknown[]} scope
     * @property {unknown[]} activeScope
     * @property {Map<unknown, {axisIndex: number, isCollapsed: boolean}> | null} activeScopeInfo
     * @property {boolean} isDiscrete
     */

    /** @type {AxisInfo} */
    #xAxisInfo = { scope: [], activeScope: [], activeScopeInfo: null, isDiscrete: false };

    /** @type {AxisInfo} */
    #yAxisInfo = { scope: [], activeScope: [], activeScopeInfo: null, isDiscrete: false };

    /**
     * @constructor
     * @param {Widget} model
     */
    constructor(model) {
        super(model, BaseTWPlot2dView.new());
    }


    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();
    }

    /**
     * Called when the user zooms or pans the plot area
     * @param {SvgPlot2d} plot
     * @param {{tx: number, ty: number, zx: number, zy: number}} panZoomState
     */
    _onPlotDidPanZoom(plot, panZoomState) {
        const round = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

        const {zx, zy} = panZoomState;
        const {width: plotWd, height: plotHt} = plot.innerSize;
        const {x: cx, y: cy} = plot.hitTest(plotWd / 2, plotHt / 2);
        const xWin = Math.abs(plot.xBounds[0] - plot.xBounds[1]);
        const yWin = Math.abs(plot.yBounds[0] - plot.yBounds[1]);

        this.view.hud.zoomField.setFieldValue(zx === zy ? `${round(zx)}` : `${round(zx)}/${round(zy)}`);
        this.view.hud.xWinField.setFieldValue(`${round(xWin)}`);
        this.view.hud.yWinField.setFieldValue(`${round(yWin)}`);
        this.view.hud.cxField.setFieldValue(`${round(cx)}`);
        this.view.hud.cyField.setFieldValue(`${round(cy)}`);
    }

    /**
     * Inspects the current view state of the specified axis in the provided plot and uses the rendered tick intervals
     * to extract information about the active scope
     * @param {'x'|'y'} axis
     * @param {import('static/svgbin/svg-plot2d').SvgPlot2d} plot
     */
    _refreshActiveScopeForAxisFromPlot(axis, plot) {
        const axisInfo = axis === 'x' ? this.#xAxisInfo : this.#yAxisInfo;
        if (axisInfo.isDiscrete) this.#refreshActiveScopeForDiscreteAxisFromPlot(axis, plot);
        else this.#refreshActiveScopeForContiguousAxisFromPlot(axis, plot);
    }

    /**
     * _refreshActiveScopeForAxis for discrete axes
     * @param {'x'|'y'} axis
     * @param {import('static/svgbin/svg-plot2d').SvgPlot2d} plot
     */
    #refreshActiveScopeForDiscreteAxisFromPlot(axis, plot) {
        const axisInfo = axis === 'x' ? this.#xAxisInfo : this.#yAxisInfo;

        /** @type {[{axisIndex: number, isCollapsed: boolean}]} */
        const updatedScopeInfo = [];
        const currTicks = plot.getVisibleTickIntervals();
        const currAxisTicks = axis === 'y' ? currTicks.y : currTicks.x;
        const intervalGap = Math.abs(currAxisTicks[0] - currAxisTicks[1]);
        const isScopeLargerThanTickSet = axisInfo.scope.length > currAxisTicks;

        for (let i = 0; i < currAxisTicks.length; i++) {
            const currCatIdx = currAxisTicks[i];
            const currCatInfo = {axisIndex: i, catIndex: currCatIdx, isCollapsed: false};

            if (axisInfo.scope[currCatIdx] === undefined) continue;

            // Collapse start if there is more to show before it
            if (i === 0 && (axisInfo.scope[currCatIdx - 1] !== undefined)) {
                currCatInfo.isCollapsed = isScopeLargerThanTickSet;
            }

            // Collapse end if there is yet more to show after it
            if (axisInfo.scope[currCatIdx + 1] !== undefined
                && (axisInfo.scope[currCatIdx + intervalGap] === undefined || i === currAxisTicks.length - 1)) {
                currCatInfo.isCollapsed = isScopeLargerThanTickSet;
            }

            const prevCatInfo = updatedScopeInfo[updatedScopeInfo.length - 1];
            const canCurrCollapse = prevCatInfo !== undefined && prevCatInfo.isCollapsed === false;

            // Check if the current collapse weave demands we collapse this tick
            if (canCurrCollapse && intervalGap > 1) {
                currCatInfo.isCollapsed = isScopeLargerThanTickSet;
            }

            // This check here is to make sure collapse weave between bars is stable and not jittery
            if (currCatInfo.isCollapsed === false && i === 1 && currCatIdx % (intervalGap * 2) !== 0) {
                currCatInfo.isCollapsed = isScopeLargerThanTickSet;
            }

            updatedScopeInfo.push(currCatInfo);
        }

        axisInfo.activeScopeInfo = new Map(updatedScopeInfo.map(v => [v.catIndex, v]));
    }

    /**
     * _refreshActiveScopeForAxis for discrete axes
     * @param {'x'|'y'} axis
     * @param {import('static/svgbin/svg-plot2d').SvgPlot2d} plot
     */
    #refreshActiveScopeForContiguousAxisFromPlot(axis, plot) {


    }

    _updateAxisScope(axis,) {

    }
}