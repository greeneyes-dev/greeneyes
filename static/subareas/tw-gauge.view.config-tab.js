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

export class TWGaugeViewConfigTab extends BaseTelemetryWidgetViewConfigTab {

    /** @type {Reusables.InputField} */
    minField = Reusables.InputField.new();

    /** @type {Reusables.InputField} */
    maxField = Reusables.InputField.new();

    /**
     * @returns {TWGaugeViewConfigTab}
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

        vstack.addHeading("GAUGE CONFIGURATION")
            .addSpacing()
            .addSubHeading('Range Start')
            .addSubElement(this.minField)
            .thenFillWidth()
            .thenDo(_ => this.minField.setTitle('MIN'))
            .addSpacing()
            .addSubHeading('Range End')
            .addSubElement(this.maxField)
            .thenFillWidth()
            .thenDo(_ => this.maxField.setTitle('MAX'))
            .addSpacing()
            .addCap('END CONFIG');
    }
}