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

import {BaseTelemetryWidgetView} from "../abc/base-telemetry-widget.view.js";
import {BaseTelemetryWidgetViewConfigTab} from "../bespokables/base-telemetry-widget.view.config-tab.js";
import {SvgPlot2d} from "../svgbin/svg-plot2d.js";
import {Plot2dHud} from "../bespokables/plot2d-hud.js";

/**
 * @extends {BaseTelemetryWidgetView<BaseTelemetryWidgetViewConfigTab>}
 */
export class BaseTWPlot2dView extends BaseTelemetryWidgetView {

    /** @type {SvgPlot2d} */
    plot = SvgPlot2d.new();

    /** @type {Plot2dHud} */
    hud = Plot2dHud.new();

    /**
     * @returns {BaseTWPlot2dView}
     */
    static new() {
        /** @type {BaseTWPlot2dView} */
        const el = super.new(BaseTelemetryWidgetViewConfigTab.new());
        el.classList.add('base-tw-plot2d-view');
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
     * @protected
     */
    _setup() {
        super._setup();
        this.hud.style.position = "relative";
        this.hud.style.display = "block";
        this.hud.style.float = "right";
        this.hud.style.lineHeight = '1.2em';
        this.hud.style.marginTop = 'var(--app-padding)';
        this.hud.style.marginRight = 'calc(50px - var(--app-padding))';
        this.hud.style.padding = 'calc(var(--app-padding) / 1)';
        this.hud.style.zIndex = '2';
        this.contentBody.appendChild(this.hud);

        this.plot.style.position = "relative";
        this.plot.style.display = "block";
        this.plot.style.width = "100%";
        this.plot.style.height = "calc(100% - var(--app-padding) * 3 - 1.2em)";
        this.plot.style.float = "right";

        this.contentBody.appendChild(this.plot);
    }

    _onResize(width, height) {
        super._onResize(width, height);
    }
}