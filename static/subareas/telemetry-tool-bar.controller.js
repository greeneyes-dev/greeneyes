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

import {DropDownSelector} from "../reusables/drop-down-selector.js";
import {Widget} from "../objs/widget.js";
import {TelemetryToolBarView} from "./telemetry-tool-bar.view.js"
import {BaseViewController} from "../abc/base-view-controller.js";

export class TelemetryToolBarController extends BaseViewController {
    /**
     * @typedef TelemetryToolBarDelegate
     * @property {(toolBar: TelemetryToolBarController, projName: string) => void} toolBarDidChangeProject
     * @property {(toolBar: TelemetryToolBarController, instName: string) => void} toolBarDidChangeInstance
     * @property {(toolBar: TelemetryToolBarController, widgetType: number) => void} toolBarDidSelectNewWidget
     */

    /**
     * @type {WeakRef<TelemetryToolBarDelegate>|null}
     */
    delegate;

    /**
     * @constructor
     */
    constructor() {
        super(TelemetryToolBarView.new());
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        this.view.newWidgetSelector.setItems([
            'CREATE WIDGET',
            ...new Array(12).fill(null).map((_, i) => {
                // TODO: Remove includes check
                if ([0, 3, 4, 10].includes(i) === false)
                    return `<span style="opacity: 0.33">${Widget.getFriendlyWidgetType(i)}</span>`
                return Widget.getFriendlyWidgetType(i)
            })
        ]);

        this.view.newWidgetSelector.setSelectionHandler((name, idx) => {
            this.view.newWidgetSelector.setSelectedIndex(0);
            this.delegate?.deref()?.toolBarDidSelectNewWidget(this, idx - 1);
            if (this.view.newWidgetSelector.isListVisible()) this.view.newWidgetSelector.toggleShowList();
        })
    }
}