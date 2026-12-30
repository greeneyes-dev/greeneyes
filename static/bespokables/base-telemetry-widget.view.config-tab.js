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
import {TabView} from "../reusables/tab-view.js";
import {Button} from "../reusables/button.js";
import {CodeBox} from "../reusables/code-box.js";
import * as Reusables from "../reusables/__index__.js";
import {TeletypeController} from "../coordinators/teletype-controller.js";

export class BaseTelemetryWidgetViewConfigTab extends TabView {

    /** @type {Reusables.InputField} */
    titleField = Reusables.InputField.new();

    /** @type {Reusables.TextBox} */
    descTextBox = Reusables.TextBox.new();

    /** @type {CodeBox} */
    inputExpEditor = Reusables.CodeBox.new('geel');

    /** @type {Button} */
    discardChangesButton = Button.new('DISCARD CHANGES');

    /** @type {Button} */
    applyChangesButton = Button.new('APPLY CHANGES');

    /**
     * @returns {BaseTelemetryWidgetViewConfigTab}
     */
    static new() {
        const el = super.new();
        el.classList.add('base-telemetry-widget__config-tab');
        return el;
    }

    connectedCallback() {
        super.connectedCallback();
        TeletypeController.shared.connectTo(this.descTextBox, 'geel', {})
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
        const sectHeadClsName = 'base-telemetry-widget__config-tab__sect-heading';
        const sectMemClsName = 'base-telemetry-widget__config-tab__sect-member';

        const vstack = Reusables.VstackView.new();
        vstack.style.width = '100%';
        vstack.style.height = '100%';
        this.contentView.appendChild(vstack);

        vstack.addHeading("GENERAL CONFIGURATION")
            .addSubHeading('Input Expression')
            .addSubElement(this.inputExpEditor)
            .thenFillWidth()
            .addSpacing()
            .addSubHeading('Name/Title')
            .addSubElement(this.titleField)
            .thenFillWidth()
            .thenDo(_ => this.titleField.setTitle('$'))
            .addSpacing()
            .addSubHeading('Description')
            .addSubElement(this.descTextBox)
            .thenFillWidth()
            .addSpacing()
            .addSeparator();

        const discardConfigChangesButton = Reusables.Button.new('DISCARD CHANGES');
        discardConfigChangesButton.classList.add('base-telemetry-widget__config-tab__discard-config-changes-button');
        this.appendChild(discardConfigChangesButton);
        this.discardChangesButton = discardConfigChangesButton;

        const applyConfigChangesButton = Reusables.Button.new('APPLY CHANGES');
        applyConfigChangesButton.classList.add('base-telemetry-widget__config-tab__apply-config-changes-button');
        this.appendChild(applyConfigChangesButton);
        this.applyChangesButton = applyConfigChangesButton;
    }
}