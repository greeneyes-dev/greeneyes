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

import { SvgContainer } from "../reusables/svg-container.js";
import d3 from '../vendors/d3.bundle.js';
import {uuidInt53} from "../utils/__index__.js";

export class SvgPlot2d extends SvgContainer {
    /**
     * @typedef {Object} SvgPlot2dLineHandle
     * @property {() => SVGGElement} node - Returns the container group for the line
     * @property {() => void} attach - Appends the line to the svg plot
     * @property {() => void} detach - Removes the line from the svg plot
     * @property {(path: [unknown, unknown][], options?: { showPoints?: boolean, showArea?: boolean }) => void} setPath - Sets the line path with optional points/area
     * @property {(color: string) => void} setColor - Sets stroke/fill color of the line group
     * @property {() => string} getColor - Gets current stroke/fill color
     */
    /**
     * @typedef {Object} SvgPlot2dRectHandle
     * @property {() => SVGGElement} node - Returns the container group for the rect
     * @property {() => void} attach - Appends the rect to the svg plot
     * @property {() => void} detach - Removes the rect from the svg plot
     * @property {(rect: { x: number, y: number, width: number, height: number }) => void} setFrame - Sets the rect in screen-space
     * @property {(data:{ x: string|number|Date|null, y: string|number|Date|null, value: number, span?: number }) => void} setBarFrame
     *           - Sets the bar position and size based on domain-space data, and whether x or y is provided (use x param
     *           to specify vertical based bars, and y param for horizontal based bars - only one should be provided)
     * @property {(color: string) => void} setColor - Sets fill color
     * @property {() => string} getColor - Gets fill color
     */

    /**
     * @callback SvgPlot2dCustomScaleValueTransformFn
     * @param {SVGTextElement} elem
     * @param {number | string} datum
     * @returns {void}
     */
    /**
     * @typedef {Object} SvgPlot2dPanZoomSettings
     * @property {{x: number, y: number}} minPan - Top-left pan boundary in pixels (SVG coordinate space)
     * @property {{x: number, y: number}} maxPan - Bottom-right pan boundary in pixels
     * @property {number} minZoom - Minimum zoom scale (e.g. 0.5 = zoomed out)
     * @property {number} maxZoom - Maximum zoom scale (e.g. 5 = zoomed in 5×)
     * @property {'x'|'y'|''|null} priorityZoomScale - When set, will cause zoom events to only effect one axis until max zoom is reached
     * @property {(plot: SvgPlot2d, transform: {tx: number, ty: number, zx: number, zy: number}) => void} callback
     */

    /** @type {number} */
    #viewBoxWd = 0;

    /** @type {number} */
    #viewBoxHt = 0;

    /** @type {[number|string|Date]} */
    #staticXBounds = [0, 0];

    /** @type {[number|string|Date]} */
    #staticYBounds = [0, 0];

    /** @type {[number|string|Date]} */
    #activeXBounds = [0, 0];

    /** @type {[number|string|Date]} */
    #activeYBounds = [0, 0];

    /** @type {unknown} */
    #xScale = d3.scaleLinear();

    /** @type {unknown} */
    #yScale = d3.scaleLinear();

    /** @type {'linear' | 'log' | 'time' | 'discrete'} */
    #xScaleType = 'linear';

    /** @type {'linear' | 'log' | 'time' | 'discrete'} */
    #yScaleType = 'linear';

    /** @type {number} */
    #xTickCount = 0;

    /** @type {number} */
    #yTickCount = 0;

    /** @type {boolean} */
    #xTicksVisible = true;

    /** @type {boolean} */
    #yTicksVisible = true;

    /** @type {SvgPlot2dCustomScaleValueTransformFn} */
    #customXAxisValueTransformFn;

    /** @type {SvgPlot2dCustomScaleValueTransformFn} */
    #customYAxisValueTransformFn;

    /** @type {unknown} */
    #panZoomBehavior;

    /** @type {SvgPlot2dPanZoomSettings} */
    #panZoomSettings;

    /** @type {{tx: number, ty: number, zx: number, zy: number}} */
    #internalPanZoomState = {tx: 0, ty: 0, zx: 0, zy: 0};

    // ───── Margins ─────
    #margin = { top: 10, right: 50, bottom: 50, left: 50 };

    // ───── Internal SVG Groups & Elems ─────
    #xGridG;
    #yGridG;
    #xAxisG;
    #yAxisG;
    #plotAreaG;
    #plotAreaHitLayer;
    #plotAreaClip;
    #userDataG;
    #crosshairsG;

    /** @type {(targPlot: SVGElement, eventStage: 'enter'|'move'|'leave', domLoc: {x: number, y: number},
     *          plotLoc: {x: number|null, y: number|null}) => void} */
    onPlotHover = (_, __, ___, ____) => void 0;

    /**
     * @return {{x: (number|string|Date)[], y: (number|string|Date)[]}}
     * @readonly
     */
    get staticBounds () { return {x: this.#staticXBounds, y: this.#staticYBounds} }

    /**
     * @return {{x: (number|string|Date)[], y: (number|string|Date)[]}}
     * @readonly
     */
    get activeBounds () { return {x: this.#activeXBounds, y: this.#activeYBounds} }

    /**
     * @return {{width: number, height: number}}
     */
    get innerSize() {
        const { top, right, bottom, left } = this.#margin;
        const width = this.#viewBoxWd - left - right;
        const height = this.#viewBoxHt - top - bottom;
        return {width, height}
    }

    /** @returns {[number|Date]} active x bounds */
    get xBounds() { return this.#activeXBounds; }

    /** @returns {[number|Date]} active y bounds */
    get yBounds() { return this.#activeYBounds; }

    /**
     * @returns {SvgPlot2d}
     */
    static new() {
        const el = super.new();
        el.classList.add("svg-plot2d");
        return el;
    }

    connectedCallback() {
        super.connectedCallback();
    }

    disconnectedCallback() {
        super.disconnectedCallback();

        // Remove zoom/pan event listeners
        this.#plotAreaHitLayer.on(".zoom", null);

        // Remove hover event listeners
        this.#plotAreaHitLayer
            .on("mouseenter", null)
            .on("mousemove", null)
            .on("mouseleave", null);

        // Remove mouse press event listeners
        this.#plotAreaHitLayer
            .on("mousedown", null)
            .on("mouseup", null);
    }

    _setup() {
        super._setup();
        this.svg.style.width = "100%";
        this.svg.style.height = "100%";

        this.#xAxisG = d3.select(this.svg)
            .append('g')
            .attr("class", "svg-plot2d__axis")

        this.#yAxisG = d3.select(this.svg)
            .append('g')
            .attr("class", "svg-plot2d__axis")
            .lower();

        this.#plotAreaG = d3.select(this.svg)
            .append('g')
            .attr('class', 'svg-plot2d__plot')
            .attr("clip-path", "url(#plot-area-clip)");

        this.#plotAreaHitLayer = this.#plotAreaG
            .append("rect")
            .style("fill", "none")
            .style("pointer-events", "all");

        this.#plotAreaClip = d3.select(this.svg)
            .append("defs")
            .append("clipPath")
            .attr("id", `plot-area-clip${uuidInt53()}`)
            .append("rect");

        this.#xGridG = this.#plotAreaG
            .append("g")
            .attr("class", "svg-plot2d__grid");

        this.#yGridG = this.#plotAreaG
            .append("g")
            .attr("class", "svg-plot2d__grid");

        this.#userDataG = this.#plotAreaG
            .append("g")
            .attr("class", "svg-plot2d__user-data");

        // Attach mouse hover listeners
        this.#plotAreaHitLayer
            .on("mouseenter", (event) => this.#onPlotHover('enter', event))
            .on("mousemove", (event) => this.#onPlotHover('move', event))
            .on("mouseleave", (event) => this.#onPlotHover('leave', event));

        this.#plotAreaHitLayer
            .on("mousedown", (event) => this.#onPlotMouseDown(event))
            .on("mouseup", (event) => this.#onPlotMouseUp(event));

        this.#updateLayoutIfNeeded();
    }

    _onResize(width, height) {
        super._onResize(width, height);

        d3.select(this.svg)
            .attr("viewBox", `0 0 ${width} ${height}`);

        this.#viewBoxWd = width;
        this.#viewBoxHt = height;

        this.#updateLayoutIfNeeded();
    }

    /**
     * Renders the plot based on the plot config variables
     * @param {boolean} [force=false]
     */
    #updateLayoutIfNeeded(force = false) {
        if (!force)
            if (this.__updateLayoutIfNeeded_lastViewBoxSize === `${this.#viewBoxWd},${this.#viewBoxHt}`) return;
            else this.__updateLayoutIfNeeded_lastViewBoxSize = `${this.#viewBoxWd},${this.#viewBoxHt}`;

        const customXAxisTransformFn = this.#customXAxisValueTransformFn;
        const customYAxisTransformFn = this.#customYAxisValueTransformFn;
        const xTickLinesDisplay = this.#xTicksVisible ? '' : 'none';
        const yTickLinesDisplay = this.#yTicksVisible ? '' : 'none';

        const { top, right, bottom, left } = this.#margin;
        const innerWidth = this.#viewBoxWd - left - right;
        const innerHeight = this.#viewBoxHt - top - bottom;

        if (innerWidth <= 0 || innerHeight <= 0) return;

        this.#xScale = this.#createScale(this.#xScaleType, this.#activeXBounds, [0, innerWidth]);
        this.#yScale = this.#createScale(this.#yScaleType, this.#activeYBounds, [innerHeight, 0]);

        const xAxis = d3.axisBottom(this.#xScale)
            .ticks(this.#xTickCount);

        const xAxisXPos = 0 >= this.#activeXBounds[0] && 0 <= this.#activeXBounds[1]
            ? this.#xScale(0) + left
            : 0 < this.#activeXBounds[0]
                ? left
                : innerWidth + left;

        const yAxis = d3.axisLeft(this.#yScale)
            .ticks(this.#yTickCount);

        const yAxisYPos = 0 >= this.#activeYBounds[0] && 0 <= this.#activeYBounds[1]
            ? this.#yScale(0) + top
            : 0 < this.#activeYBounds[0]
                ? innerHeight + top
                : top;

        this.#xAxisG
            .call(xAxis)
            .attr('transform', `translate(${left}, ${yAxisYPos})`)
            .selectAll(".tick")
            .each((d, i, nodes) => {
                d3.select(nodes[i]).select('line').attr('display', xTickLinesDisplay);
                d3.select(nodes[i]).select('text').style('');
                customXAxisTransformFn?.(d3.select(nodes[i]).select('text').node(), d);
            });

        this.#yAxisG
            .call(yAxis)
            .attr('transform', `translate(${xAxisXPos}, ${top})`)
            .selectAll(".tick")
            .each((d, i, nodes) => {
                d3.select(nodes[i]).select('line').attr('display', yTickLinesDisplay);
                customYAxisTransformFn?.(d3.select(nodes[i]).select('text').node(), d);
            });

        this.#plotAreaG
            .attr('transform', `translate(${left}, ${top})`);

        this.#plotAreaHitLayer
            .attr("x", left)
            .attr("y", top)
            .attr("width", innerWidth)
            .attr("height", innerHeight)

        this.#plotAreaClip
            .attr("x", 0)
            .attr("y", 0)
            .attr("width", innerWidth)
            .attr("height", innerHeight);

        if (typeof this.#xScale.ticks === 'function')
            this.#xGridG
                .selectAll("line")
                .data(this.#xScale.ticks(this.#xTickCount))
                .join("line")
                .attr("x1", d => this.#xScale(d))
                .attr("x2", d => this.#xScale(d))
                .attr("y1", 0)
                .attr("y2", innerHeight)

        if (typeof this.#yScale.ticks === 'function')
            this.#yGridG
                .selectAll("line")
                .data(this.#yScale.ticks(this.#yTickCount))
                .join("line")
                .attr("x1", 0)
                .attr("x2", innerWidth)
                .attr("y1", d => this.#yScale(d))
                .attr("y2", d => this.#yScale(d))

        if (this.#panZoomSettings)
            this.setPanZoomHandle(this.#panZoomSettings);
    }

    /**
     * @param {number|undefined} x
     * @param {number|undefined} y
     * @param {boolean} [shouldHide=false]
     */
    #updateCrosshairsIfNeeded(x, y, shouldHide = false) {
        if (!this.#crosshairsG) return;

        if (shouldHide)
            this.#crosshairsG.style('display', 'none');
        else
            this.#crosshairsG.style('display', '')

        const { top, right, bottom, left } = this.#margin;
        const innerWidth = this.#viewBoxWd - left - right;
        const innerHeight = this.#viewBoxHt - top - bottom;
        const pad = 5;

        this.#crosshairsG.select(".svg-plot2d__plot__crosshairs__line-x")
            .attr("x1", 0)
            .attr("x2", innerWidth);
        this.#crosshairsG.select(".svg-plot2d__plot__crosshairs__line-y")
            .attr("y1", 0)
            .attr("y2", innerHeight);

        if (y != null && typeof this.#yScale.invert === 'function') {
            const yVal = this.#yScale.invert(y);
            const dominateBaseline = y > (innerHeight / 2) ? 'baseline' : 'hanging'

            this.#crosshairsG.select(".svg-plot2d__plot__crosshairs__line-x")
                .attr("y1", y)
                .attr("y2", y);
            this.#crosshairsG.select(".svg-plot2d__plot__crosshairs__text-x")
                .attr('text-anchor', 'end')
                .attr('dominant-baseline', dominateBaseline)
                .attr('x', innerWidth)
                .attr("y", dominateBaseline === 'baseline' ? y - pad : y + pad)
                .text(yVal);
        }

        if (x != null && typeof this.#xScale.invert === 'function') {
            const xVal = this.#xScale.invert(x);
            const textAnchor = x > (innerWidth / 2) ? 'end' : 'start'

            this.#crosshairsG.select(".svg-plot2d__plot__crosshairs__line-y")
                .attr("x1", x)
                .attr("x2", x);
            this.#crosshairsG.select(".svg-plot2d__plot__crosshairs__text-y")
                .attr('text-anchor', textAnchor)
                .attr('dominant-baseline', 'hanging')
                .attr('x', textAnchor === 'end' ? x - pad : x + pad )
                .attr("y", 0)
                .text(xVal);
        }
    }

    /**
     * @param {unknown} event
     */
    #onPlotPanZoom(event) {
        const {minZoom, maxZoom, priorityZoomScale} = this.#panZoomSettings;

        const et = event.transform;
        const pt = this.__onPlotPanZoom_prevTransform ?? {k: 0, x: 0, y: 0}
        const dt = {k: et.k - pt.k, x: et.x - pt.x, y: et.y - pt.y}

        const {top, right, bottom, left} = this.#margin;
        const innerWidth = this.#viewBoxWd - left - right;
        const innerHeight = this.#viewBoxHt - top - bottom;

        const baseXScale = this.#createScale(this.#xScaleType, this.#staticXBounds, [0, innerWidth]);
        const baseYScale = this.#createScale(this.#yScaleType, this.#staticYBounds, [innerHeight, 0]);

        let {tx, ty, zx, zy} = this.#internalPanZoomState;

        // Axis-prioritized zoom/pan logic
        if (priorityZoomScale === 'x') {
            if (et.k <= maxZoom) {
                zx = et.k;
                zy = 1;
                tx = et.x;
                ty = 0;
            } else {
                zx = maxZoom;
                zy = zy + dt.k;
                tx = et.x * (zx / et.k);
                ty += dt.k !== 0 ? -Math.ceil(innerHeight * dt.k) : dt.y;
            }
        } else if (priorityZoomScale === 'y') {
            if (et.k <= maxZoom) {
                zy += dt.k;
                zx = 1;
                ty += dt.y;
                tx = 0;
            } else {
                zy = maxZoom;
                zx = zx + dt.k;
                ty = et.y * (zy / et.k);
                tx += dt.k !== 0 ? Math.ceil(innerWidth * dt.k) : dt.x;
            }
        } else {
            // Default uniform zoom
            zx = zy = et.k;
            tx = et.x;
            ty = et.y;
        }

        // Update internal state
        this.#internalPanZoomState = {tx, ty, zx, zy};

        // Apply separate zoom transforms
        const xTransform = d3.zoomIdentity.translate(tx, 0).scale(zx);
        const yTransform = d3.zoomIdentity.translate(0, ty).scale(zy);

        const newXScale = xTransform.rescaleX(baseXScale);
        const newYScale = yTransform.rescaleY(baseYScale);

        this.#activeXBounds = newXScale.domain();
        this.#activeYBounds = newYScale.domain();

        this.#updateLayoutIfNeeded(true);
        this.#updateCrosshairsIfNeeded(void 0, void 0, true);

        this.__onPlotPanZoom_prevTransform = {k: et.k, x: et.x, y: et.y}
    }


    /**
     * @param {'enter'|'move'|'leave'} stage
     * @param {MouseEvent} event
     */
    #onPlotHover(stage, event) {
        const [x, y] = d3.pointer(event);

        // (band scales do not have an invert function, hence the check, and we report null)
        const xVal = typeof this.#xScale.invert === 'function' ? this.#xScale.invert(x) : null;
        const yVal = typeof this.#xScale.invert === 'function' ? this.#xScale.invert(x) : null;

        this.onPlotHover(this.svg, stage, {x, y}, {x: xVal, y: yVal});

        this.#updateCrosshairsIfNeeded(x, y, stage === 'leave')
    }

    /**
     * Handles mouse down event inside the plot area
     * @param {MouseEvent} event
     */
    #onPlotMouseDown(event) {
        void 0;
    }

    /**
     * Handles mouse up event inside the plot area
     * @param {MouseEvent} event
     */
    #onPlotMouseUp(event) {
       void 0;
    }

    // ------- Scale Creation -----------
    /**
     * Creates a D3 scale of the given type, with optional domain and range
     * @param {'linear' | 'log' | 'time' | 'discrete'} type
     * @param {[number|string|Date]} domain
     * @param {[number]} range
     * @returns {unknown}
     */
    #createScale(type, domain, range) {
        let scale;

        switch (type) {
            case "linear": scale = d3.scaleLinear(); break;
            case "log": scale = d3.scaleLog(); break;
            case "time": scale = d3.scaleTime(); break;
            case "discrete": scale = d3.scaleLinear(); break;
            default:
                throw new Error(`Unsupported scale type: ${type}`);
        }

        if (domain) scale.domain(domain);
        if (range) scale.range(range);

        return scale;
    }


    // ───── Public API ─────
    /**
     * Sets the active (visible) X bounds of the plot. If lower or upper bound not provided, uses static X bounds
     * @param {number|Date} [lowerBound=undefined]
     * @param {number|Date} [upperBound=undefined]
     */
    updateActiveXBounds(lowerBound, upperBound) {
        if (lowerBound === undefined || upperBound === undefined)
            this.#activeXBounds = this.#staticXBounds;
        else
            this.#activeXBounds = [lowerBound, upperBound];

        this.#updateLayoutIfNeeded(true);
    }

    /**
     * Sets the active (visible) Y bounds of the plot. If lower or upper bound not provided, uses static Y bounds
     * @param {number|Date} [lowerBound=undefined]
     * @param {number|Date} [upperBound=undefined]
     */
    updateActiveYBounds(lowerBound, upperBound) {
        if (lowerBound === undefined || upperBound === undefined)
            this.#activeYBounds = this.#staticYBounds;
        else
            this.#activeYBounds = [lowerBound, upperBound];

        this.#updateLayoutIfNeeded(true);
    }

    /**
     * Sets a contiguous bounds (data space) for the X scale.
     * @param {'linear' | 'log' | 'time'} scale
     * @param {number|Date} lowerBound
     * @param {number|Date} upperBound
     * @param {boolean} [flushLayout=true]
     */
    setContiguousXBounds(scale, lowerBound, upperBound, flushLayout = true) {
        this.#xScaleType = scale;
        this.#staticXBounds = [lowerBound, upperBound];

        if (lowerBound > this.#activeXBounds[0]) { this.#activeXBounds[0] = lowerBound; flushLayout = true; }
        if (upperBound < this.#activeXBounds[1]) { this.#activeXBounds[1] = upperBound; flushLayout = true; }

        this.#customXAxisValueTransformFn = null;
        this.#updateLayoutIfNeeded(flushLayout);
    }

    /**
     * Sets a discrete bounds (data space) for the X scale.
     * @param {number} lowerBound
     * @param {number} upperBound
     * @param {SvgPlot2dCustomScaleValueTransformFn} valueMapFn
     * @param {boolean} [flushLayout=true]
     */
    setDiscreteXBounds(lowerBound, upperBound, valueMapFn, flushLayout = true) {
        this.#xScaleType = 'discrete';
        this.#staticXBounds = [lowerBound, upperBound];

        if (lowerBound > this.#activeXBounds[0]) { this.#activeXBounds[0] = lowerBound; flushLayout = true; }
        if (upperBound < this.#activeXBounds[1]) { this.#activeXBounds[1] = upperBound; flushLayout = true; }

        this.#customXAxisValueTransformFn = valueMapFn;
        this.#updateLayoutIfNeeded(flushLayout);
    }

    /**
     * Sets a contiguous bounds (data space) for the Y scale.
     * @param {'linear' | 'log' | 'time'} scale
     * @param {number|Date} lowerBound
     * @param {number|Date} upperBound
     * @param {boolean} [flushLayout=true]
     */
    setContiguousYBounds(scale, lowerBound, upperBound, flushLayout = true) {
        this.#yScaleType = scale;
        this.#staticYBounds = [lowerBound, upperBound];

        if (lowerBound > this.#activeYBounds[0]) { this.#activeYBounds[0] = lowerBound; flushLayout = true; }
        if (upperBound < this.#activeYBounds[1]) { this.#activeYBounds[1] = upperBound; flushLayout = true; }

        this.#customYAxisValueTransformFn = null;
        this.#updateLayoutIfNeeded(flushLayout);
    }

    /**
     * Sets a discrete bounds (data space) for the Y scale.
     * @param {number} lowerBound
     * @param {number} upperBound
     * @param {SvgPlot2dCustomScaleValueTransformFn} valueMapFn
     * @param {boolean} [flushLayout=true]
     */
    setDiscreteYBounds(lowerBound, upperBound, valueMapFn, flushLayout = true) {
        this.#yScaleType = 'discrete';
        this.#staticYBounds = [lowerBound, upperBound];

        if (lowerBound > this.#activeYBounds[0]) { this.#activeYBounds[0] = lowerBound; flushLayout = true; }
        if (upperBound < this.#activeYBounds[1]) { this.#activeYBounds[1] = upperBound; flushLayout = true; }

        this.#customYAxisValueTransformFn = valueMapFn;
        this.#updateLayoutIfNeeded(flushLayout);
    }

    /**
     * Sets number of ticks for each axis.
     * @param {number} xTickCount
     * @param {number} yTickCount
     * @param {boolean} [xTicksVisible=true]
     * @param {boolean} [yTicksVisible=true]
     * @param {boolean} [flushLayout=true]
     */
    setTicks(xTickCount, yTickCount, xTicksVisible = true,
             yTicksVisible = true, flushLayout = true) {
        this.#xTickCount = xTickCount;
        this.#yTickCount = yTickCount;
        this.#xTicksVisible = xTicksVisible;
        this.#yTicksVisible = yTicksVisible;
        this.#updateLayoutIfNeeded(flushLayout);
    }

    /**
     * Sets the margin used to offset the grid inside the SVG.
     * @param {{top: number, right: number, bottom: number, left: number}} margin
     * @param {boolean} [flushLayout=true]
     */
    setMargins(margin, flushLayout = true) {
        this.#margin = margin;
        this.#updateLayoutIfNeeded(flushLayout);
    }

    /**
     * Sets whether grid lines or visible (vertical or horizontal)
     * @param {boolean} verticalLines
     * @param {boolean} horizontalLines
     */
    setShowGrid(verticalLines, horizontalLines) {
        this.#xGridG.style('display', verticalLines ? '' : 'none');
        this.#yGridG.style('display', horizontalLines ? '' : 'none');
    }


    /**
     * Returns the xy plot coordinate from the provided and corresponding xy pixel coordinate relative to the plot's
     * pixel coordinate system
     * @param {number} xPxPos
     * @param {number} yPxPos
     * @returns {{x: ?, y: ?}}
     */
    hitTest(xPxPos, yPxPos) {
        const x = this.#xScale.invert(xPxPos);
        const y = this.#yScale.invert(yPxPos);
        return {x, y}
    }

    /**
     * Sets whether crosshairs are displayed when user is hovering over the plot
     * @param {boolean} show
     */
    setShowCrosshairs(show) {
        if (!show) {
            this.#crosshairsG?.remove();
            this.#crosshairsG = null;
            return;
        }

        if (this.#crosshairsG)
            return;

        this.#crosshairsG = this.#plotAreaG.append("g")
            .attr("class", "svg-plot2d__plot__crosshairs");

        this.#crosshairsG.append("line").attr('class', 'svg-plot2d__plot__crosshairs__line-x');
        this.#crosshairsG.append("text").attr('class', 'svg-plot2d__plot__crosshairs__text-x');
        this.#crosshairsG.append("line").attr('class', 'svg-plot2d__plot__crosshairs__line-y');
        this.#crosshairsG.append("text").attr('class', 'svg-plot2d__plot__crosshairs__text-y');
    }

    /**
     * @param {SvgPlot2dPanZoomSettings}
     */
    setPanZoomHandle({minPan, maxPan, minZoom, maxZoom, priorityZoomScale, callback}) {
        this.#panZoomSettings = {minPan, maxPan, minZoom, maxZoom, priorityZoomScale, callback};

        const { top, right, bottom, left } = this.#margin;
        const innerWidth = this.#viewBoxWd - left - right;
        const innerHeight = this.#viewBoxHt - top - bottom;
        const baseX = this.#createScale(this.#xScaleType, this.#staticXBounds, [0, innerWidth]);
        const baseY = this.#createScale(this.#yScaleType, this.#staticYBounds, [innerHeight, 0]);
        const padX = innerWidth * 0.75;
        const padY = innerHeight * 0.75;

        const panZoom = d3.zoom()
            .translateExtent([
                [baseX(minPan.x) - padX, baseY(maxPan.y) - padY],
                [baseX(maxPan.x) + padX, baseY(minPan.y) + padY]
            ])
            .scaleExtent([minZoom, maxZoom * (priorityZoomScale ? 2 : 1)])
            .on("zoom", (event) => {
                this.#onPlotPanZoom(event);
                //callback?.(this.svg, event.transform);
                callback?.(this, {...this.#internalPanZoomState});
            });

        this.#panZoomBehavior = panZoom;

        // Detach old zoom handler (if any), attach new zoom handler
        this.#plotAreaHitLayer.on(".zoom", null).call(panZoom);
    }

    /**
     * Programmatically sets the pan and zoom level of the plot (must call setPanZoomHandle before using)
     * @param {number} xPanGraph
     * @param {number} yPanGraph
     * @param {number} zoomFactor
     */
    setPanZoomOffset(xPanGraph, yPanGraph, zoomFactor) {
        const plot = this.#plotAreaHitLayer;
        const { top, right, bottom, left } = this.#margin;
        const innerWidth = this.#viewBoxWd - left - right;
        const innerHeight = this.#viewBoxHt - top - bottom;

        const baseX = this.#createScale(this.#xScaleType, this.#staticXBounds, [0, innerWidth]);
        const baseY = this.#createScale(this.#yScaleType, this.#staticYBounds, [innerHeight, 0]);

        // Compute how many pixels to shift to align (xPanGraph, yPanGraph) with bottom-left
        const xOffset = -baseX(xPanGraph) * zoomFactor + left;
        const yOffset = -baseY(yPanGraph) * zoomFactor + innerHeight;

        const transform = d3.zoomIdentity
            .translate(xOffset, yOffset)
            .scale(zoomFactor);

        plot.call(this.#panZoomBehavior.transform, transform);

        // Update internal pan zoom state to match newly set pan zoom state
        d3.select(this.#plotAreaHitLayer).property("__zoom", transform);
    }



    /**
     * Returns the tick intervals currently rendered by the view
     * @returns {{x: [string|number], y: [string|number]}}
     */
    getVisibleTickIntervals() {
        if (this.__getVisibleTickIntervals_cachedXScale === this.#xScale)
            if (this.__getVisibleTickIntervals_cachedYScale === this.#yScale)
                return this.__getVisibleTickIntervals_cachedXyTicks;

        const x = this.#xAxisG.selectAll('.tick').data();
        const y = this.#yAxisG.selectAll('.tick').data();

        this.__getVisibleTickIntervals_cachedXScale = this.#xScale;
        this.__getVisibleTickIntervals_cachedYScale = this.#yScale;
        this.__getVisibleTickIntervals_cachedXyTicks = {x, y}
        return {x, y};
    }

    /**
     * Adds a single line to the plot (color can be optionally provided as an index to create random color)
     * @param {number|string} color
     * @returns {SvgPlot2dLineHandle}
     */
    addLine(color) {
        const svgPlot2d = this;
        const lineColor = Number.isInteger(color) ? d3.schemeCategory10[color % 10] : color;

        const containerSel = d3
            .select(document.createElementNS('http://www.w3.org/2000/svg', 'g'))
            .attr('class', 'svg-plot2d__plot__line')
            .attr('fill', 'none')
            .attr('pointer-events', 'none');

        const areaSel = containerSel.append('path')
            .attr('class', 'svg-plot2d__plot__line__area')
            .attr('fill-opacity', 0.2)
            .attr('fill', lineColor);

        const lineSel = containerSel.append('path')
            .attr('class', 'svg-plot2d__plot__line__path')
            .attr('stroke-width', 2)
            .attr('stroke', lineColor);

        const pointSetSel = containerSel.append('g')
            .attr('class', 'svg-plot2d__plot__line__points')
            .attr('fill', lineColor);

        return {
            /**
             * Returns the underlying container group element
             * @returns {SVGGElement}
             */
            node() { return containerSel.node(); },

            /** Appends the rect to the svg plot */
            attach() { svgPlot2d.#userDataG.node().appendChild(this.node()); },

            /** Removes the rect from the svg plot */
            detach() { this.node().remove(); },

            /**
             * Updates the line path, points, and optional area fill
             * @param {[unknown, unknown][]} path
             * @param {{ showPoints?: boolean, showArea?: boolean }} [pathOptions = {}]
             */
            setPath(path, pathOptions = {}) {
                const { showPoints = false, showArea = false } = pathOptions;

                const xScale = svgPlot2d.#xScale;
                const yScale = svgPlot2d.#yScale;

                const lineGen = d3.line()
                    .x(d => xScale(d[0]))
                    .y(d => yScale(d[1]));

                lineSel.attr('d', lineGen(path));

                if (showArea) {
                    const areaGen = d3.area()
                        .x(d => xScale(d[0]))
                        .y0(yScale(0))
                        .y1(d => yScale(d[1]));

                    areaSel
                        .attr('d', areaGen(path))
                        .attr('fill', this.getColor());
                }
                else {
                    areaSel.attr('d', null);
                }

                if (showPoints) {
                    const circles = pointSetSel
                        .selectAll('circle')
                        .data(path, (_, i) => i);

                    circles.enter()
                        .append('circle')
                        .attr('r', 5)
                        .merge(circles)
                        .attr('cx', d => xScale(d[0]))
                        .attr('cy', d => yScale(d[1]));

                    circles.exit().remove();
                }
                else {
                    pointSetSel.selectAll('circle').remove();
                }
            },

            /**
             * Sets the line group color
             * @param color
             */
            setColor(color) {
                containerSel
                    .attr('stroke', color)
                    .attr('fill', color);
                lineSel
                    .attr('stroke', color)
                areaSel
                    .attr('fill', color);
                pointSetSel
                    .attr('fill', color);
            },

            /**
             * Gets the line group color
             * @returns {string}
             */
            getColor() {
                return lineSel.attr('stroke');
            },
        };
    }

    /**
     * Adds a single rect to the plot (color can be optionally provided as an index to create random color)
     * @param {number|string} color
     * @returns {SvgPlot2dRectHandle}
     */
    addRect(color) {
        const svgPlot2d = this;
        const rectColor = Number.isInteger(color) ? d3.schemeCategory10[color % 10] : color;

        const containerSel = d3
            .select(document.createElementNS('http://www.w3.org/2000/svg', 'g'))
            .attr('class', 'svg-plot2d__plot__rect')
            .attr('fill', rectColor)
            .style('pointer-events', 'none');


        const rectSel = containerSel.append('rect')
            .attr('class', 'svg-plot2d__plot__rect__bar');

        return {
            /**
             * Returns the underlying container group element
             * @returns {SVGGElement}
             */
            node() { return containerSel.node(); },

            /** Appends the rect to the svg plot */
            attach() { svgPlot2d.#userDataG.node().appendChild(this.node()); },

            /** Removes the rect from the svg plot */
            detach() { this.node().remove(); },

            /**
             * Updates the position and size of the rect
             * @param {{ x: number, y: number, width: number, height: number }} rect
             */
            setFrame({ x, y, width, height }) {
                rectSel
                    .attr('x', x)
                    .attr('y', y)
                    .attr('width', width)
                    .attr('height', height);
            },

            /**
             * Sets the bar position and size based on domain-space data, and whether x or y is provided (use x param
             * to specify vertical based bars, and y param for horizontal based bars - only one should be provided)
             * @param {{ x: string|number|Date|null, y: string|number|Date|null, value: number, span?: number }} data
             */
            setBarFrame({x, y, value, span }) {
                const xScale = svgPlot2d.#xScale;
                const yScale = svgPlot2d.#yScale;
                const dScale = x != null ? xScale : yScale;
                const rScale = x != null ? yScale : xScale;

                const rZeroPx = rScale(0);
                const rValPx = rScale(value);
                const barValPx = Math.abs(rValPx - rZeroPx);
                const rPosPx = Math.min(rZeroPx, rValPx);
                const dPosPx = dScale(x ?? y) - span / 2;

                this.setFrame({
                    x:      xScale === dScale ? dPosPx : rPosPx,
                    y:      xScale === dScale ? rPosPx : dPosPx,
                    width:  xScale === dScale ? span : barValPx,
                    height: xScale === dScale ? barValPx : span
                });
            },

            /**
             * Sets the rect fill color
             * @param {string} color
             */
            setColor(color) {
                containerSel.attr('fill', color);
            },

            /**
             * Gets the rect fill color
             * @returns {string}
             */
            getColor() {
                return containerSel.attr('fill');
            },
        };
    }



}
