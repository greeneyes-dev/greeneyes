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

export class SvgGauge extends SvgContainer {

    /**
     * @returns {SvgGauge}
     */
    static new() {
        const el = super.new();
        el.classList.add("svg-gauge");
        return el;
    }

    // ───── Configurable state ─────
    #value = 0;
    #unit = "";
    #min = 0;
    #max = 100;

    // ───── SVG elements ─────
    #outerArcGroup;
    #innerArcGroup;
    #labelGroup;
    #centerValueText;
    #centerUnitText;
    #minLabel;
    #maxLabel;

    // ───── Gauge geometry ─────
    #wedgeCount = 32;
    #startAngleDeg = -120;
    #sweepAngleDeg = 240;
    #radius = 100;

    connectedCallback() {
        super.connectedCallback();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    _setup() {
        super._setup();

        this.svg.style.width = "100%";
        this.svg.style.height = "100%";

        this.#outerArcGroup = d3.select(this.svg)
            .append("g")
            .attr("class", "gauge__outer-arc-group");

        this.#innerArcGroup = d3.select(this.svg)
            .append("g")
            .attr("class", "gauge__inner-arc-group");

        this.#labelGroup = d3.select(this.svg)
            .append("g")
            .attr("class", "gauge__label-group");

        this.#renderStatic();
    }

    _onResize(width, height) {
        super._onResize(width, height);

        d3.select(this.svg).attr("viewBox", `0 0 ${width} ${height}`);
        this.#radius = Math.min(width, height) / 2.2;

        const cx = width / 2;
        const cy = height / 2;

        this.#outerArcGroup
            .attr("transform", `translate(${cx}, ${cy})`);

        this.#innerArcGroup
            .attr("transform", `translate(${cx}, ${cy})`);

        this.#labelGroup
            .attr("transform", `translate(${cx}, ${cy})`);

        this.#renderWedges();
        this.#positionLabels();
    }

    // ───── Static visual setup ─────
    #renderStatic() {
        this.#centerValueText = this.#labelGroup.append("text")
            .attr("text-anchor", "middle")
            .attr("dominant-baseline", "middle")
            .attr("fill", "var(--app-green)")
            .text(this.#value);

        this.#centerUnitText = this.#labelGroup.append("text")
            .attr("text-anchor", "middle")
            .attr("fill", "var(--app-green)")
            .text(this.#unit);

        this.#minLabel = this.#labelGroup.append("text")
            .attr("text-anchor", "middle")
            .attr("fill", "var(--app-green)")
            .text(this.#min);

        this.#maxLabel = this.#labelGroup.append("text")
            .attr("text-anchor", "middle")
            .attr("fill", "var(--app-green)")
            .text(this.#max);

        for (let i = 0; i < this.#wedgeCount; i++)
            this.#outerArcGroup
                .append("path")
                .attr("fill", "var(--app-green")
                .attr("fill-opacity", 0.2);

        for (let i = 0; i < 2; i++)
            this.#innerArcGroup
                .append("path")
                .attr("fill", "var(--warning-color)")
                .attr("fill-opacity", 0.0);
    }

    // ───── Draw the arc wedges ─────
    #renderWedges() {

        const outerArc = d3.arc()
            .innerRadius(this.#radius * 0.85)
            .outerRadius(this.#radius)
            .cornerRadius(1);

        const outerWedgeData = d3.range(this.#wedgeCount).map(i => {
            const wedgeAngle = this.#sweepAngleDeg / this.#wedgeCount;
            const padRad = wedgeAngle * 0.15;
            const startRad = ((this.#startAngleDeg + i * wedgeAngle) + padRad) * (Math.PI / 180);
            const endRad = ((this.#startAngleDeg + (i + 1) * wedgeAngle) - padRad) * (Math.PI / 180);
            return { startAngle: startRad, endAngle: endRad };
        });

        this.#outerArcGroup
            .selectAll("path")
            .data(outerWedgeData)
            .join("path")
            .attr("d", outerArc);

        const innerArc = d3.arc()
            .innerRadius(this.#radius * 0.80)
            .outerRadius(this.#radius * 0.825)
            .cornerRadius(1);

        const innerWedgeData = d3.range(2).map(i => {
            const wedgeAngle = this.#sweepAngleDeg / 2;
            const startPadRad = i * wedgeAngle * 0.175;
            const endPadRad = (i === 0 ? 1 : 0) * wedgeAngle * 0.175;
            const startRad = ((this.#startAngleDeg + i * wedgeAngle) + startPadRad) * (Math.PI / 180);
            const endRad = ((this.#startAngleDeg + (i + 1) * wedgeAngle) - endPadRad) * (Math.PI / 180);
            return { startAngle: startRad, endAngle: endRad };
        });

        this.#innerArcGroup
            .selectAll("path")
            .data(innerWedgeData)
            .join("path")
            .attr("d", innerArc);
    }

    // ───── Scale-positioned text labels ─────
    #positionLabels() {
        const r = this.#radius;

        const valueFontSize = r * 0.3;
        const unitFontSize = r * 0.13;
        const labelFontSize = r * 0.11;
        const labelOffset = r + r * 0.13;
        const labelInset = r * 0.75;

        this.#centerValueText
            .attr("x", 0)
            .attr("y", 0)
            .attr("font-size", `${valueFontSize}px`);

        this.#centerUnitText
            .attr("x", 0)
            .attr("y", valueFontSize)
            .attr("font-size", `${unitFontSize}px`);

        const minAngleRad = this.#startAngleDeg * (Math.PI / 180);
        const maxAngleRad = (this.#startAngleDeg + this.#sweepAngleDeg) * (Math.PI / 180);

        this.#minLabel
            .attr("x", Math.sin(minAngleRad) * labelInset)
            .attr("y", labelOffset + Math.cos(minAngleRad) * r)
            .attr("font-size", `${labelFontSize}px`);

        this.#maxLabel
            .attr("x", Math.sin(maxAngleRad) * labelInset)
            .attr("y", labelOffset + Math.cos(maxAngleRad) * r)
            .attr("font-size", `${labelFontSize}px`);
    }


    #oobFlashIfNeeded () {

        let flashWedge;
        let flashLabel;
        if (this.#value < this.#min) flashWedge = this.#innerArcGroup.select(":first-child");
        if (this.#value < this.#min) flashLabel = this.#minLabel;
        if (this.#value > this.#max) flashWedge = this.#innerArcGroup.select(":last-child");
        if (this.#value > this.#max) flashLabel = this.#maxLabel;

        if (!flashWedge || !flashLabel) return;

        if (this.#value < this.#min) {
            flashWedge = this.#innerArcGroup.select(":first-child");
            flashLabel = this.#minLabel;
        } else if (this.#value > this.#max) {
            flashWedge = this.#innerArcGroup.select(":last-child");
            flashLabel = this.#maxLabel;
        }

        if (!flashWedge || !flashLabel || flashWedge.empty()) return;

        const wedgeNode = flashWedge.node();
        const labelNode = flashLabel.node();

        wedgeNode.classList.remove("oob-flash");
        labelNode.classList.remove("oob-flash");

        void wedgeNode.getBoundingClientRect();  // force reflow - bust style cache

        wedgeNode.classList.add("oob-flash");
        labelNode.classList.add("oob-flash");
    }


    // ───── Public API ─────
    setValue(v) {
        this.#value = v;
        if (this.#centerValueText) this.#centerValueText.text(parseFloat(v).toFixed(2));

        // Update arc wedges
        const wedges = this.#outerArcGroup.selectAll("path");
        const nOn = Math.floor((v - this.#min) / (this.#max - this.#min) * this.#wedgeCount);

        wedges
            .filter((d, i) => i <= nOn) // on
            .attr("fill-opacity", 1);

        wedges
            .filter((d, i) => i > nOn) // off
            .attr("fill-opacity", 0.2);

        this.#oobFlashIfNeeded();
    }

    setUnit(u) {
        this.#unit = u;
        if (this.#centerUnitText) this.#centerUnitText.text(u);
    }

    setMinMax(min, max) {
        this.#min = min;
        this.#max = max;
        if (this.#minLabel) this.#minLabel.text(min);
        if (this.#maxLabel) this.#maxLabel.text(max);
    }

    setColor(color) {
        const arcColor = Number.isInteger(color) ? d3.schemeCategory10[color % 10] : color;

        this.#outerArcGroup
            .selectAll("path")
            .attr('fill', arcColor)
    }
}
