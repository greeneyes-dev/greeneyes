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
import {decodeRawImage} from "../utils/encode-decode-ops.js";
import {TWStackView} from "./tw-stack.view.js";
import {NdArray} from "../utils/ndarray.js";

/**
 * @extends {BaseTelemetryWidgetController<TWStackView>}
 */
export class TWStackController extends BaseTelemetryWidgetController {

    /**
     * @type {Map<string, HTMLElement>}
     */
    #panelMap = new Map();

    /**
     * @constructor
     * @param {Widget} model
     */
    constructor(model) {
        super(model, TWStackView.new());
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();
    }

    clearWidget() {
        super.clearWidget();
        for (const panel of this.#panelMap.values()) panel.remove()
        this.#panelMap.clear();
    }

    _onRcvData(data, inferenceError) {
        super._onRcvData(data, inferenceError);  // asserts data validity

        traverseRaggedTensorDF(data, (item, idx, arr) => {

            /** @type {string} */
            const metricId = data instanceof Datum ? (data.tensorName || 'scalar') : data.annotAddrForTensorAt(idx);

            if (!this.#panelMap.has(metricId))
                this.#addNewPanel(metricId);

            this.#updatePanel(this.#panelMap.get(metricId), item)
        });
    }

    /**
     * Adds a new panel to the view and stores it in the panel map for tracking
     * @param {string} panelName
     */
    #addNewPanel(panelName) {
        const panel = document.createElement('div');
        panel.classList.add('tw-stack__panel');
        this.view.contentBody.appendChild(panel);

        const panelContent = document.createElement('div');
        panelContent.classList.add('tw-stack__panel-content');
        panel.appendChild(panelContent);

        const panelLabel = document.createElement('span');
        panelLabel.classList.add('tw-stack__panel-label');
        panelLabel.textContent = panelName;
        panel.appendChild(panelLabel);

        this.#panelMap.set(panelName, panel);
    }

    /**
     * Updates the display value of the provided panel
     * @param {HTMLElement} panel
     * @param {Datum} displayData
     */
    #updatePanel(panel, displayData) {
        const panelContent = panel.getElementsByClassName('tw-stack__panel-content')[0];
        while (panelContent.firstChild) panelContent.removeChild(panelContent.lastChild);

        switch (displayData.value_type) {
            case Datum.VALUE_TYPE_BYTES_IMG_MONO:
            case Datum.VALUE_TYPE_BYTES_IMG_RGB:
            case Datum.VALUE_TYPE_BYTES_IMG_RGBA:

                if (displayData.value instanceof NdArray) {
                    const [h, w, c] = displayData.value.shape;
                    const mode = c == null ? 'L' : c === 3 ? 'RGB' : 'RGBA';
                    const imageCanvas = decodeRawImage(displayData.value.data, w, h, mode);
                    panelContent.style.aspectRatio = `${w} / ${h}`;
                    panelContent.appendChild(imageCanvas);
                }
                break;

            default: panelContent.innerHTML = displayData.value;
        }
    }

    /**
     * @param {Widget} widgetModel
     * @returns TWStackController
     * @throws {Error}
     */
    static from (widgetModel) {

        if (widgetModel.widget_type !== Widget.WIDGET_TYPE_STACK)
            throw Error('Cannot construct TWStackController from a widget model for a different widget type');

        return new TWStackController(widgetModel);
    }
}