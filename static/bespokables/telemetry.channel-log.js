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
import {ListSelector} from "../reusables/list-selector.js";
import * as Reusables from "../reusables/__index__.js";

export class TelemetryChannelLog extends BaseViewElement {

    /** @type {HTMLHeadingElement} */
    headingLabel = document.createElement('h4');

    /** @type {ListSelector} */
    listSelector = ListSelector.new();

    /**
     * @returns {TelemetryChannelLog}
     */
    static new() {
        const el = super.new();
        el.classList.add('telemetry__chanel-log');
        return el;
    }

    /**
     * Called only once during the element's lifetime after connecting to the DOM tree. Perform setup and layout
     * operations here.
     * @private
     */
    _setup() {
        super._setup();


        this.appendChild(this.headingLabel);
        this.headingLabel.textContent = 'AVAILABLE CHANNELS';
        Object.assign(this.headingLabel.style, {
            display: 'block',
            position: 'relative',
            margin: 'calc(var(--app-padding) * 2)',
            width: '100%',
        });

        this.appendChild(this.listSelector);
        this.listSelector.setLayoutType('grid');
        Object.assign(this.listSelector.style, {
            display: 'block',
            position: 'relative',
            margin: 'calc(var(--app-padding) * 2)',
            width: '100%',
            height: 'fit-content',
        });
    }
}