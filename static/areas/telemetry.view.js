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
import {TelemetryStatusBarController} from "../subareas/telemetry-status-bar.controller.js";
import {CustomLayoutContainer, AsciiBox, TabView, PromptView, LogViewer} from "../reusables/__index__.js";
import {TelemetryChannelLog} from "../bespokables/telemetry.channel-log.js";

export class TelemetryView extends BaseViewElement {

    /** @type {HTMLDivElement} */
    header;

    /** @type {CustomLayoutContainer} */
    sysBoard = CustomLayoutContainer.new(312, 256, 3.0);

    /** @type {CustomLayoutContainer} */
    usrBoard = CustomLayoutContainer.new(312, 256);

    /** @type {AsciiBox} */
    icon = AsciiBox.new();

    /** @type {TelemetryChannelLog} */
    channelLog = TelemetryChannelLog.new();

    /** @type {PromptView} */
    busTerminal = PromptView.new(true);

    /** @type {LogViewer} */
    eventLog = LogViewer.new();

    /**
     * @returns {TelemetryView}
     */
    static new() {
        const el = super.new();
        el.classList.add('telemetry');
        return el;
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

        this.header = document.createElement('div');
        this.header.classList.add('telemetry__header');
        this.parentElement.insertBefore(this.header, this);

        this.sysBoard.classList.add('telemetry__board');
        this.appendChild(this.sysBoard);

        this.usrBoard.classList.add('telemetry__board');
        this.appendChild(this.usrBoard);

        this.icon.classList.add('telemetry__board-item');
        this.icon.scalingFactor = 1.6;
        this.icon.loadFromTextFile('../static/assets/ascii-logo.txt');

        this.channelLog.classList.add('telemetry__board-item');

        this.busTerminal.classList.add('telemetry__board-item')
        this.busTerminal.setTitle("BUS TERMINAL")

        this.eventLog.classList.add('telemetry__board-item');
        this.eventLog.setTitle('EVENT LOG');
    }
}