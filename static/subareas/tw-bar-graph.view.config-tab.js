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

import {BaseTelemetryWidgetViewConfigTab} from "../bespokables/base-telemetry-widget.view.config-tab.js";
import * as Reusables from "../reusables/__index__.js";

export class TWBarGraphViewConfigTab extends BaseTelemetryWidgetViewConfigTab {

    /** @type {Reusables.DropDownSelector} */
    binningModeSelector = Reusables.DropDownSelector.new();

    /** @type {Reusables.DropDownSelector} */
    rangeScaleSelector = Reusables.DropDownSelector.new();

    /** @type {Reusables.InputField} */
    rangeStartField = Reusables.InputField.new();

    /** @type {Reusables.InputField} */
    rangeEndField = Reusables.InputField.new();

    /** @type {Reusables.DropDownSelector} */
    barLayoutSelector = Reusables.DropDownSelector.new();

    /** @type {Reusables.DropDownSelector} */
    barCompositionSelector = Reusables.DropDownSelector.new();

    /**
     * @returns {TWBarGraphViewConfigTab}
     */
    static new() {
        return super.new();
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

        const vstack = Reusables.VstackView.new();
        vstack.style.width = '100%';
        vstack.style.height = '100%';
        this.contentView.appendChild(vstack);

        vstack.addHeading("BAR GRAPH CONFIGURATION")
            .addSubHeading('Domain Settings')
            .addSubElement(this.binningModeSelector)
            .thenDo(_ => this.binningModeSelector.setTitle('BINNING MODE'))
            .addSpacing()
            .addSubHeading('Range Settings')
            .addSubElements(this.rangeScaleSelector, this.rangeStartField, this.rangeEndField)
            .thenDo(_ => this.rangeScaleSelector.setTitle('SCALE'))
            .thenDo(_ => this.rangeStartField.setTitle('START'))
            .thenDo(_ => this.rangeEndField.setTitle('END'))
            .addSpacing()
            .addSubHeading('Bar Layout')
            .addSubElement(this.barLayoutSelector)
            .thenDo(_ => this.barLayoutSelector.setTitle('LAYOUT'))
            .addSpacing()
            .addSubHeading('Bar Composition')
            .addSubElement(this.barCompositionSelector)
            .thenDo(_ => this.barCompositionSelector.setTitle('STYLE'))
            .addSpacing()
            .addCap('END CONFIG');
    }
}