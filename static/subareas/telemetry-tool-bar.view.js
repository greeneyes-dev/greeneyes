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

export class TelemetryToolBarView extends BaseViewElement {
    /**
     * @type {DropDownSelector}
     */
    projectSelector;

    /**
     * @type {DropDownSelector}
     */
    instanceSelector;

    /**
     * @type {DropDownSelector}
     */
    newWidgetSelector;

    /**
     * @returns {TelemetryToolBarView}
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
     * @private
     */
    _setup() {
        super._setup();
        this.classList.add('telemetry-tool-bar');

        this.projectSelector = DropDownSelector.new();
        this.projectSelector.classList.add('telemetry-tool-bar__left-item')
        this.appendChild(this.projectSelector);

        this.instanceSelector = DropDownSelector.new();
        this.instanceSelector.classList.add('telemetry-tool-bar__left-item')
        this.appendChild(this.instanceSelector);

        this.newWidgetSelector = DropDownSelector.new();
        this.newWidgetSelector.classList.add('telemetry-tool-bar__right-item');
        this.appendChild(this.newWidgetSelector);
    }
}