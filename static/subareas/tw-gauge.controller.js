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
import {TWGaugeView} from "./tw-gauge.view.js";
import {SvgGauge} from "../svgbin/svg-gauge.js";
import {NdArray} from "../utils/ndarray.js";

/**
 * @extends {BaseTelemetryWidgetController<TWGaugeView>}
 */
export class TWGaugeController extends BaseTelemetryWidgetController {
    /**
     * @typedef {Object} TWGaugeConfig
     * @property {number} rangeStart
     * @property {number} rangeEnd
     */

    /**
     * @type {TWGaugeConfig}
     */
    get gaugeConfig () { return this.model.settings; }

    /**
     * @param {TWGaugeConfig} newVal
     */
    set gaugeConfig (newVal) { this._stash.proxy.settings = newVal; }

    /**
     * @type {Map<string, SvgGauge>}
     */
    #gaugeMap = new Map();

    /**
     * @param {Widget} widgetModel
     * @returns TWGaugeController
     * @throws {Error}
     */
    static from (widgetModel) {

        if (widgetModel.widget_type !== Widget.WIDGET_TYPE_GAUGE)
            throw Error('Cannot construct TWGaugeController from a widget model for a different widget type');

        return new TWGaugeController(widgetModel);
    }

    /**
     * @constructor
     * @param {Widget} model
     */
    constructor(model) {
        super(model, TWGaugeView.new());

        const {rangeStart, rangeEnd} = this.gaugeConfig;

        /** @type {TWGaugeConfig} */
        const config = {rangeStart: rangeStart ?? 0, rangeEnd: rangeEnd ?? 100}
        this.model.settings = config;
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        this.view.configTab.minField.setFieldValue(`${this.gaugeConfig.rangeStart}`);
        this.view.configTab.minField.setOnValueUpdatedHandler(x =>
            this.#onRangeUpdated(this.view.configTab.minField, x));

        this.view.configTab.maxField.setFieldValue(`${this.gaugeConfig.rangeEnd}`);
        this.view.configTab.maxField.setOnValueUpdatedHandler(x =>
            this.#onRangeUpdated(this.view.configTab.maxField, x));
    }

    clearWidget() {
        super.clearWidget();
        for (const gauge of this.#gaugeMap.values()) gauge.remove()
        this.#gaugeMap.clear();
    }

    _onRcvData(data, inferenceError) {
        super._onRcvData(data, inferenceError);  // asserts data validity

        traverseRaggedTensorDF(data, (item, idx, arr) => {

            /** @type {string} */
            const metricId = data instanceof Datum ? (data.tensorName || 'scalar') : data.annotAddrForTensorAt(idx);
            const metricSh = Boolean(arr?.tensorType)
                ? arr?.tensorName || data.tensorName || "¯\\_(ツ)_/¯"
                : item.tensorName;

            /** @type {Datum} */
            const td = item;

            // TODO: flag widget with nan val
            if (Number.isNaN(td.value) || typeof td.value !== 'number')
                return;

            const gauge = this.#gaugeMap.get(metricId) ?? this.#createGauge(true);

            if (!this.#gaugeMap.has(metricId)) {
                this.#gaugeMap.set(metricId, gauge);
                gauge.setColor(this.#gaugeMap.size - 1);
            }

            gauge.setValue(td.value, 2);
            gauge.setUnit(metricSh);
        });
    }

    _onMergeConfigStash() {
        super._onMergeConfigStash();

        for (const gauge of this.#gaugeMap.values())
            gauge.setMinMax(this.gaugeConfig.rangeStart, this.gaugeConfig.rangeEnd)
    }

    /**
     * Creates and returns a new svg gauge (with optional auto append after creation)
     * @param {boolean} [autoAppend=true]
     * @returns {SvgGauge}
     */
    #createGauge(autoAppend = true) {

        const [fauxMin, fauxMax] = [3000, 6000];

        const gauge = SvgGauge.new();
        gauge.classList.add('tw-gauge-view__gauge-elem');

        if (autoAppend) {
            this.view.contentBody.appendChild(gauge);
            gauge.setMinMax(this.gaugeConfig.rangeStart, this.gaugeConfig.rangeEnd);
        }

        return gauge;
    }

    /**
     * Called when range start or range end input fields are updated in the config tab. Should return an error message
     * in the event of an invalid input
     * @param {Reusables.InputField} field
     * @param {string} value
     * @returns {string|void}
     */
    #onRangeUpdated(field, value) {
        const numVal = Number.parseFloat(value);

        if (Number.isNaN(numVal))
            return "Input must be a valid number";

        let updatedConfig = this.gaugeConfig;

        if (field === this.view.configTab.minField)
            if (numVal >= this.gaugeConfig.rangeEnd)
                return "Range start (MIN) input must be less than range end (MAX) input"
            else
                updatedConfig.rangeStart = numVal;

        if (field === this.view.configTab.maxField)
            if (numVal <= this.gaugeConfig.rangeStart)
                return "Range end (MAX) input must be greater than range start (MIN) input"
            else
                updatedConfig.rangeEnd = numVal;

        this.gaugeConfig = updatedConfig;
    }
}