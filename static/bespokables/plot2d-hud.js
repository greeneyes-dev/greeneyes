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

import {BaseViewElement} from "../abc/base-view-element.js";
import {DropDownSelector} from "../reusables/drop-down-selector.js";
import {InputField} from "../reusables/input-field.js";
import {GraphEnums} from "../enums/graph-enums.js";

export class Plot2dHud extends BaseViewElement {

    /** @type {DropDownSelector} */
    panZoomEventsDds = DropDownSelector.new();

    /** @type {DropDownSelector} */
    autoTrackDds = DropDownSelector.new();

    /** @type {InputField} */
    zoomField = InputField.new();

    /** @type {InputField} */
    xWinField = InputField.new();

    /** @type {InputField} */
    yWinField = InputField.new();

    /** @type {InputField} */
    cxField = InputField.new();

    /** @type {InputField} */
    cyField = InputField.new();


    /**
     * @returns {Plot2dHud}
     */
    static new() {
        const el = super.new();
        el.classList.add('plot2d-hud');
        return el;
    }

    /**
     * Called only once during the element's lifetime after connecting to the DOM tree. Perform setup and layout
     * operations here.
     * @private
     */
    _setup() {
        super._setup();

        const hudElems = [this.panZoomEventsDds, this.autoTrackDds, this.zoomField, this.xWinField,
            this.yWinField, this.cxField, this.cyField];

        for (const elem of hudElems) {
            elem.classList.add('plot2d-hud__item');
            elem.setStyleType('minimal')
            this.appendChild(elem);
        }

        this.panZoomEventsDds.setTitle('PE:');
        this.panZoomEventsDds.setItems(['OFF', 'ON'])
        this.panZoomEventsDds.setListFlow('out-of-flow');

        this.autoTrackDds.setTitle('AT:');
        this.autoTrackDds.setItems(GraphEnums.AutoTrackMode.enumerated().map(x => x.displayName));
        this.autoTrackDds.setListFlow('out-of-flow');

        this.zoomField.setTitle('ZOOM:');
        this.zoomField.setFieldValue('1.0');

        this.xWinField.setTitle('XWIN:');
        this.xWinField.setFieldValue('100');

        this.yWinField.setTitle('YWIN:');
        this.yWinField.setFieldValue('100');

        this.cxField.setTitle('CX:');
        this.cxField.setFieldValue('1.0');

        this.cyField.setTitle('CY:');
        this.cyField.setFieldValue('1.0');
    }
}