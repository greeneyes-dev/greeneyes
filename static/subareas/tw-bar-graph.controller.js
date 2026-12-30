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
import { Widget } from "../objs/widget.js";
import * as Reusables from "../reusables/__index__.js";
import {traverseRaggedTensorDF} from "../utils/tensor-ops.js";
import {Datum} from "../objs/__index__.js";
import {DatumArray} from "../objs/datum.js";
import {TWBarGraphView} from "./tw-bar-graph.view.js";
import { binarySearch } from "../utils/__index__.js";
import {GraphEnums} from "../enums/graph-enums.js";
import {NdArray} from "../utils/ndarray.js";
const {ScaleType, AxisAlignOpt, AxisType, GraphLayoutType, BinningMode, BarCompositionType} = GraphEnums

/**
 * @extends {BaseTelemetryWidgetController<TWBarGraphView>}
 */
export class TWBarGraphController extends BaseTelemetryWidgetController {
    /**
     * @typedef {Object} TWBarGraphConfig
     * @property {GraphEnums.BinningMode.Value} binningMode
     * @property {GraphEnums.ScaleType.Value} rangeScale
     * @property {number|'auto'} rangeStart
     * @property {number|'auto'} rangeEnd
     * @property {GraphEnums.GraphLayoutType.Value} barLayout
     * @property {GraphEnums.BarCompositionType.Value} barComposition
     */

    /**
     * @type {TWBarGraphConfig}
     */
    get barGraphConfig () {
        return {
            binningMode: BinningMode.from(this.model.settings.binningMode)              ?? BinningMode.REALTIME,
            rangeScale: ScaleType.from(this.model.settings.rangeScale)                  ?? ScaleType.LINEAR,
            rangeStart: this.model.settings.rangeStart                                  ?? 'auto',
            rangeEnd: this.model.settings.rangeEnd                                      ?? 'auto',
            barLayout: GraphLayoutType.from(this.model.settings.barLayout)              ?? GraphLayoutType.VERTICAL,
            barComposition: BarCompositionType.from(this.model.settings.barComposition) ?? BarCompositionType.SINGLET
        };
    }

    /**
     * @param {TWBarGraphConfig} newVal
     */
    set barGraphConfig (newVal) {
        this._stash.proxy.settings = {
            binningMode: newVal.binningMode.rawValue,
            rangeScale: newVal.rangeScale.rawValue,
            rangeStart: newVal.rangeStart,
            rangeEnd: newVal.rangeEnd,
            barLayout: newVal.barLayout.rawValue,
            barComposition: newVal.barComposition.rawValue
        };
    }

    /**
     * @type {Map<string, {data: {cat: unknown, val: number}, rect: SvgPlot2dRectHandle}>} */
    #barData = new Map();

    /**
     * (hackish, but undefined is kept as the first item in this array for padding purposes on the graph - ensure this
     * item is kept in place during usage)
     * @type {string[]}
     */
    #barCats = [undefined];

    /**
     * (used to keep track of the number of times a category has been received in the input data stream)
     * (category -> count)
     * @type {Map<string, number>}
     */
    #catCounts = new Map();

    /**
     * (used to keep track of information related to the currently visible slice of the domain axis)
     * (category index -> info)
     * @type {Map<number, {axisIndex: number, catIndex: number, isCollapsed: boolean}>}
     */
    #activeDomainInfo = new Map();

    /**
     * (used to keep track of the active range boundaries)
     * (category index -> info)
     * @type {{minVal: ?, minCatId: string, maxVal: ?, maxCatId: string}}
     */
    #activeRangeInfo = {minVal: 0, minCatId: "", maxVal: 0, maxCatId: ""};

    /**
     * (amount of padding to use when updating the range to prevent layout thrashing)
     * @type {number}
     */
    #autoRangeMarginPct = 0.5;

    /**
     * (the dim size in pixels of the bar rect along the domain dim - width for vertical bars, height for horizontal bars)
     * @type {number}
     */
    #barSpan = 25;

    /**
     * (max number of bars on the plot that can be rendered
     * @type {number}
     */
    #nVisibleBars = 8;

    /**
     * @param {Widget} widgetModel
     * @returns TWBarGraphController
     * @throws {Error}
     */
    static from (widgetModel) {

        if (widgetModel.widget_type !== Widget.WIDGET_TYPE_BAR_GRAPH)
            throw Error('Cannot construct TWBarGraphController from a widget model for a different widget type');

        return new TWBarGraphController(widgetModel);
    }

    /**
     * @constructor
     * @param {Widget} model
     */
    constructor(model) {
        super(model, TWBarGraphView.new());
        this.model.settings = this.barGraphConfig;
    }

    makeData () {
        // TODO: remove this func
        this.#barCats = []; for (let i = 0; i < 1000; i++)
            this.#barCats.push(`cat${i}`);

        for (const [i, cat] of this.#barCats.entries())
            this.#barData.set(cat, {data: {cat: cat, val: Math.max(i, 1)}, rect: this.view.plot.addRect(i)});
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        const ctab = this.view.configTab;
        const graphConfig = this.barGraphConfig;
        const updSet = this.#updateSettings.bind(this);
        const tryWrap = (exc) => { try { exc() } catch (e) { return e.message } }

        ctab.binningModeSelector.setItems(BinningMode.enumerated().map(x => x.displayName.toTitleCase()));
        ctab.binningModeSelector.setSelectedIndex(graphConfig.binningMode.rawValue);
        ctab.binningModeSelector.setSelectionHandler((_, i) =>
            updSet('binningMode', BinningMode.from(i)));

        ctab.rangeScaleSelector.setItems(ScaleType.enumerated().map(x => x.displayName.toTitleCase()));
        ctab.rangeScaleSelector.setSelectedIndex(graphConfig.rangeScale.rawValue);
        ctab.rangeScaleSelector.setSelectionHandler((_, i) =>
            updSet('rangeScale', ScaleType.from(i)));

        ctab.rangeStartField.setFieldValue(graphConfig.rangeStart);
        ctab.rangeStartField.setOnValueUpdatedHandler((s) =>
            tryWrap(() => updSet('rangeStart', s)));

        ctab.rangeEndField.setFieldValue(graphConfig.rangeEnd);
        ctab.rangeEndField.setOnValueUpdatedHandler((s) =>
            tryWrap(() => updSet('rangeEnd', s)));

        ctab.barLayoutSelector.setItems(GraphLayoutType.enumerated().map(x => x.displayName.toTitleCase()));
        ctab.barLayoutSelector.setSelectedIndex(graphConfig.barLayout.rawValue);
        ctab.barLayoutSelector.setSelectionHandler((_, i) =>
            updSet('barLayout', GraphLayoutType.from(i)));

        ctab.barCompositionSelector.setItems(BarCompositionType.enumerated().map(x => x.displayName.toTitleCase()));
        ctab.barCompositionSelector.setSelectedIndex(graphConfig.barComposition.rawValue);
        ctab.barCompositionSelector.setSelectionHandler((_, i) =>
            updSet('barComposition', BarCompositionType.from(i)));

        this.view.plot.onPlotHover = this.#onGraphDidHover.bind(this);

        if (graphConfig.barLayout.equals(GraphLayoutType.HORIZONTAL)) {
            this.view.plot.setTicks(5, this.#nVisibleBars, true, false);
            this.view.plot.setShowGrid(true, false);
            this.view.plot.setContiguousXBounds('linear', 0, 5000);
            this.view.plot.setDiscreteYBounds(0, this.#barCats.length, this.#transformDomainLabelAtIndex.bind(this));
        }
        else /* VERTICAL */ {
            this.view.plot.setTicks(this.#nVisibleBars, 5, false, true);
            this.view.plot.setShowGrid(false, true);
            this.view.plot.setDiscreteXBounds(0, this.#barCats.length, this.#transformDomainLabelAtIndex.bind(this));
            this.view.plot.setContiguousYBounds('linear', 0, 5000);
        }

        this.view.plot.setPanZoomHandle({
            minPan: {x: 0, y: 0},
            maxPan: {x: 0, y: 0},
            minZoom: 1, maxZoom: 1,
            priorityZoomScale: '',
            callback: this.#onGraphDidPanZoom.bind(this)
        });

        // TODO: Yeah ik, it's bad. We are waiting for resizing to complete during initial layout here
        setTimeout(() => this.view.plot.setPanZoomOffset(0, 0, 1), 200)
    }

    _onViewResized() {
        super._onViewResized();
        this.#updateActiveDomainInfo();
        this.#updateBarLayout();
    }

    clearWidget() {
        super.clearWidget();
        this.#barData.forEach(bar => bar.rect.detach());
        this.#barData.clear();
        this.#barCats = [undefined];
        this.#catCounts.clear();
        this.#activeDomainInfo.clear();
        this.#activeRangeInfo = {minVal: 0, minCatId: "", maxVal: 0, maxCatId: ""};
        this.#updateBarLayout()
    }

    buildWidget(silentBuild = false) {
        const res = super.buildWidget(silentBuild);
        // TODO: Yeah ik, it's bad. We are waiting for resizing to complete during initial layout here
        setTimeout(() => this.view.plot.setPanZoomOffset(0, 0, 1), 200)
        return res;
    }

    _onRcvData(data, inferenceError) {
        super._onRcvData(data, inferenceError);  // asserts data validity

        const config = this.barGraphConfig;
        const useStrictBinning = config.binningMode.equals(BinningMode.STRICT);

        /** @type {(catName: string, val: ?) => void} */
        const updateBarDataset = (catName, barVal) => {
            const catCount = this.#catCounts.get(catName) ?? 0;
            const catId = useStrictBinning ? `${catName}(${catCount})` : catName;

            // Update the number of times we have seen this category in the data
            this.#catCounts.set(catName, catCount + 1);

            // Retrieve existing bar item for this category, or create a new bar item for it
            const barItem = this.#barData.get(catId)
                ?? {data: {cat: catId, val: barVal}, rect: this.view.plot.addRect(this.#barCats.length + 5)};

            // Update the bar value
            barItem.data.val = barVal;

            // If this category id is not in the bar data map, add it, update the bar cat array, update domain, then
            // finally update the category axis information for the new data/category (this is done if needed)
            if (!this.#barData.has(catId)) {
                this.#barData.set(catId, barItem);
                this.#barCats.push(catId);
                this.#updateActiveDomainInfo(true);
                // TODO: Yeah ik, it's bad. We are waiting for resizing to complete during initial layout here
                setTimeout(() => this.view.plot.setPanZoomOffset(0, 0, 1), 200)
            }

            // Update the active range info if needed
            if (barVal < this.#activeRangeInfo.minVal || barVal > this.#activeRangeInfo.maxVal)
                this.#updateActiveRangeInfo();
            else if (catId === this.#activeRangeInfo.minCatId || catId === this.#activeRangeInfo.maxCatId)
                this.#updateActiveRangeInfo();
        }

        traverseRaggedTensorDF(data, (item, idx, arr) => {

            /** @type {string} */
            const pathId = data instanceof Datum ? (data.tensorName || 'scalar') : data.annotAddrForTensorAt(idx);
            const pathExt = arr?.tensorName || data.tensorName || pathId;

            /** @type {Datum} */
            const td = item;

            if (td.value instanceof NdArray)
                td.value.traverse((binVal, i, arr, ti) => {
                    updateBarDataset(`${pathId}${ti}`, binVal);
                });
            else
                updateBarDataset(pathId, td.value)
        });

        this.#updateBarLayout();
    }

    _onMergeConfigStash() {
        super._onMergeConfigStash();
    }

    /**
     * Call to update the bar graph config settings
     * @param {string} prop
     * @param {?} value
     * @throws {Error}
     */
    #updateSettings(prop, value) {
        const currSettings = this.barGraphConfig;
        currSettings[prop] = value;
        this.barGraphConfig = currSettings;
    }

    /**
     * Called when the user zooms or pans the graph plot area
     * @param {SVGElement} graph
     */
    #onGraphDidPanZoom(graph) {
        requestAnimationFrame(() => {

            // Peek the category indices within the current/stale active domain before refreshing
            const tempDomainCatIndices = Array.from(this.#activeDomainInfo.keys());
            this.#updateActiveDomainInfo();

            // Check if we have any new categories in the active domain after refresh
            if (!Array.equals(tempDomainCatIndices, Array.from(this.#activeDomainInfo.keys()))) {

                // Remove all bars in order to exclude bars that are no longer visible in the active domain
                // (bars that will be removed, but are still part of the active domain will be reattached
                // automatically/later)
                for (const catIdx of tempDomainCatIndices) {
                    const catId = this.#barCats[catIdx];
                    const barObj = this.#barData.get(catId);
                    barObj.rect.detach();
                }
            }

            this.#updateBarLayout();
        });
    }

    /**
     * Called when the user mouses in, over, and out of the graph plot area
     * @param {SVGElement} graph
     * @param {'enter' | 'move' | 'leave'} eventStage
     * @param {{ x: number, y: number }} domLoc
     * @param {{ x: number, y: number }} plotLoc
     */
    #onGraphDidHover(graph, eventStage, domLoc, plotLoc) {
        // TODO
    }

    /**
     * Inspects the current view state of the domain axis and uses the rendered tick intervals to extract information
     * about the active domain, and re-renders the domain shown in the plot view if updatePlotViewDomain param = true
     * @param {boolean} [updatePlotViewDomain=false]
     */
    #updateActiveDomainInfo(updatePlotViewDomain = false) {
        const config = this.barGraphConfig;

        // Update discrete axis in plot view if needed
        if (updatePlotViewDomain) {
            if (config.barLayout.equals(GraphLayoutType.VERTICAL))
                this.view.plot.setDiscreteXBounds(0, this.#barCats.length,
                    this.#transformDomainLabelAtIndex.bind(this));

            else if (config.barLayout.equals(GraphLayoutType.HORIZONTAL))
                this.view.plot.setDiscreteYBounds(0, this.#barCats.length,
                    this.#transformDomainLabelAtIndex.bind(this));
        }

        /** @type {[{axisIndex: number, catIndex: number, isCollapsed: boolean}]} */
        const updatedCatAxisInfo = [];
        const currTicks = this.view.plot.getVisibleTickIntervals();
        const currDomainTicks = config.barLayout.equals(GraphLayoutType.HORIZONTAL) ? currTicks.y : currTicks.x;
        const intervalGap = Math.abs(currDomainTicks[0] - currDomainTicks[1]);
        const isDomainLargerThanTickSet = this.#barCats.length > currDomainTicks;

        for (let i = 0; i < currDomainTicks.length; i++) {
            const currCatIdx = currDomainTicks[i];

            if (this.#barCats[currCatIdx] === undefined) continue;

            const currCatInfo = {axisIndex: i, catIndex: currCatIdx, isCollapsed: false};

            // Collapse start if there is more to show before it
            if (i === 0 && (this.#barCats[currCatIdx - 1] !== undefined)) {
                currCatInfo.isCollapsed = isDomainLargerThanTickSet;
            }

            // Collapse end if there is yet more to show after it
            if (this.#barCats[currCatIdx + 1] !== undefined
                && (this.#barCats[currCatIdx + intervalGap] === undefined || i === currDomainTicks.length - 1)) {
                currCatInfo.isCollapsed = isDomainLargerThanTickSet;
            }

            const prevCatInfo = updatedCatAxisInfo[updatedCatAxisInfo.length - 1];
            const canCurrCollapse = prevCatInfo !== undefined && prevCatInfo.isCollapsed === false;

            // Check if the current collapse weave demands we collapse this tick
            if (canCurrCollapse && intervalGap > 1) {
                currCatInfo.isCollapsed = isDomainLargerThanTickSet;
            }

            // This check here is to make sure collapse weave between bars is stable and not jittery
            if (currCatInfo.isCollapsed === false && i === 1 && currCatIdx % (intervalGap * 2) !== 0) {
                currCatInfo.isCollapsed = isDomainLargerThanTickSet;
            }

            updatedCatAxisInfo.push(currCatInfo);
        }

        this.#activeDomainInfo = new Map(updatedCatAxisInfo.map(v => [v.catIndex, v]));
    }

    /**
     * Re-evaluates the current min and max bar values by looping over all the entries in the bar data map and updates
     * the active range info, and re-renders the range showed in the plot view if necessary
     */
    #updateActiveRangeInfo() {
        const config = this.barGraphConfig;
        const isRangeStartAuto = typeof config.rangeStart === 'string' && config.rangeStart.toLowerCase() === 'auto';
        const isRangeEndAuto = typeof config.rangeEnd === 'string' && config.rangeEnd.toLowerCase() === 'auto';

        // Check if the user provided the full range and no range update is needed
        if (!isRangeStartAuto && !isRangeEndAuto)
            return;

        let minVal, minCatId, maxVal, maxCatId;

        for (const barInfo of this.#barData.values()) {
            const {val: barVal, cat: barCatId} = barInfo.data;

            if (minVal == null || minVal > barVal) {
                minVal = barVal;
                minCatId = barCatId;
            }
            if (maxVal == null || maxVal < barVal) {
                maxVal = barVal;
                maxCatId = barCatId;
            }
        }

        // Cap
        minVal = Math.min(minVal, 0);
        maxVal = Math.max(maxVal, 0);

        // Do not override range start or end if user did not select auto
        if (!isRangeStartAuto) minVal = this.#activeRangeInfo.minVal
        if (!isRangeEndAuto) maxVal = this.#activeRangeInfo.maxVal

        // Update activeRangeInfo state
        this.#activeRangeInfo = {minVal, minCatId, maxVal, maxCatId};
        const ari = this.#activeRangeInfo;
        const arm = this.#autoRangeMarginPct;

        // Get the static range currently applied to the plot view
        const plotBounds = this.view.plot.staticBounds;
        const plotRange = config.barLayout.equals(GraphLayoutType.VERTICAL) ? plotBounds.y : plotBounds.x;

        // Calculate diff percent between the range state found in the users data and that of the plot view
        const rMinDiff = Math.abs(ari.minVal - plotRange[0]) / plotRange[0];
        const rMaxDiff = Math.abs(ari.maxVal - plotRange[1]) / plotRange[1];

        // If the plot view's current range state is large enough to show all the user's data, and small enough as to
        // not make the user's data shrink to small to be of use (determined by autoRangeMarginPct), do not proceed
        // with resetting the range on the plot view in order to avoid scale thrashing
        if (ari.minVal >= plotRange[0] && (rMinDiff < arm || ari.minVal === plotRange[0]))
            if (ari.maxVal <= plotRange[1] && (rMaxDiff < arm || ari.maxVal === plotRange[1]))
                return;

        // Apply new range to plot view
        const rNewMin = ari.minVal - ari.minVal * arm;
        const rNewMax = ari.maxVal + ari.maxVal * arm;

        if (config.barLayout.equals(GraphLayoutType.VERTICAL))
            this.view.plot.setContiguousYBounds('linear', rNewMin, rNewMax);

        else if (config.barLayout.equals(GraphLayoutType.HORIZONTAL))
            this.view.plot.setContiguousXBounds('linear', rNewMin, rNewMax);
    }

    /**
     * Updates the rendered state of all bars within the active domain
     */
    #updateBarLayout() {
        const config = this.barGraphConfig;

        for (const catInfo of this.#activeDomainInfo.values()) {

            const catName = this.#barCats[catInfo.catIndex];
            const barObj = this.#barData.get(catName);

            if (catInfo.isCollapsed) {
                if (barObj.rect.node().isConnected) barObj.rect.detach();
                continue;
            }

            if (!barObj.rect.node().isConnected)
                barObj.rect.attach();

            barObj.rect.setBarFrame({
                x: config.barLayout.equals(GraphLayoutType.VERTICAL) ? catInfo.catIndex : null,
                y: config.barLayout.equals(GraphLayoutType.HORIZONTAL) ? catInfo.catIndex : null,
                value: barObj.data.val,
                span: this.#barSpan
            });
        }

        const rMin = this.#activeRangeInfo.minVal - this.#activeRangeInfo.minVal * this.#autoRangeMarginPct;
        const rMax = this.#activeRangeInfo.maxVal + this.#activeRangeInfo.maxVal * this.#autoRangeMarginPct;

        if (config.barLayout.equals(GraphLayoutType.VERTICAL))
            this.view.plot.setPanZoomHandle({
                minPan: {x: 0, y: rMin},
                maxPan: {x: this.#barCats.length, y: rMax},
                minZoom: 1.0, maxZoom: Math.max(this.#barCats.length / this.#nVisibleBars, 1),
                priorityZoomScale: 'x',
                callback: this.#onGraphDidPanZoom.bind(this)
            })
        else if (config.barLayout.equals(GraphLayoutType.HORIZONTAL)) {
            this.view.plot.setPanZoomHandle({
                minPan: {x: rMin, y: 0},
                maxPan: {x: rMax, y: this.#barCats.length},
                minZoom: 1.0, maxZoom: Math.max(this.#barCats.length / this.#nVisibleBars, 1),
                priorityZoomScale: 'y',
                callback: this.#onGraphDidPanZoom.bind(this)
            })
        }
    }

    /**
     * A function used to convert numerical ordered indices to categorical string names. This essentially allows
     * us to convert numerical ticks along the domain axis from a linear, contiguous scale into a discrete, categorical
     * scale for the domain axis to go by. Also, this is where any transformations to the tick label should be applied
     * @param {SVGTextElement} textElem
     * @param {number} index
     */
    #transformDomainLabelAtIndex (textElem, index) {
        const config = this.barGraphConfig;
        const tickInfo = this.#activeDomainInfo.get(index);
        const catName = this.#barCats[index];
        const barObj = this.#barData.get(catName);

        if (catName && tickInfo?.isCollapsed) {
            textElem.textContent = '...';
            textElem.style.opacity = '0.33';
        }
        else {
            textElem.textContent = catName;
            textElem.style.opacity = '1';
        }

        if (barObj && barObj.data.val < 0) {

            if (config.barLayout.equals(GraphLayoutType.VERTICAL))
                textElem.setAttribute('dy', '-1.71em');

            else if (config.barLayout.equals(GraphLayoutType.HORIZONTAL)) {
                textElem.setAttribute('x', '9');
                textElem.setAttribute('text-anchor', 'start');
            }

            // TODO: if cat axis = x axis...
            // textElem.setAttribute('x', '-9'); // default is often +9 or 0
            // textElem.setAttribute('text-anchor', 'end'); // default is 'start' or 'middle'

            // TODO: bonus rotating for space:
            // textElem.setAttribute('transform', 'rotate(-45)');
            // textElem.setAttribute('text-anchor', 'end');
            // textElem.setAttribute('dy', '0.35em');
        }
    }
}