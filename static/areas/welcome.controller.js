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

import {WelcomeView} from "./welcome.view.js";
import {BaseViewController} from "../abc/base-view-controller.js";
import * as Utils from "../utils/__index__.js"
import {SettingsManager} from "../core/settings-manager.js";
import {TelemetryMenuController} from "../subareas/telemetry-menu.controller.js";
import {UrlHelper} from "../utils/__index__.js";
import {HTTPClientAPI} from "../api/http-client-api.js";

/**
 * @extends {BaseViewController<WelcomeView>}
 */
export class WelcomeViewController extends BaseViewController {

    /** @type {TelemetryMenuController} */
    menuController;

    /**
     * @constructor
     */
    constructor() {
        super(WelcomeView.new());

        // Apply appearance settings immediately
        SettingsManager.colorScheme = SettingsManager.colorScheme;
        SettingsManager.fontSize = SettingsManager.fontSize;
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        // Scan url for project and instance parameters
        const winUrlParser = new UrlHelper(window.location.href)
        const projName = winUrlParser.getPathVar('projects');
        const instId = winUrlParser.getPathVar('instances');

        let projCheckCompleted = projName == null;
        let instCheckCompleted = projName == null || instId == null;

        if (projName != null)
            HTTPClientAPI.getProject(projName)
                .onData(project => {
                    projCheckCompleted = true;
                    this.project = project;
                    if (instCheckCompleted) this.#setup();
                })
                .onError((msg, code) => {
                    projCheckCompleted = true;
                    if (instCheckCompleted) this.#setup();
                })

        if (projName != null && instId != null)
            HTTPClientAPI.getInstance(projName, instId)
                .onData(instance => {
                    instCheckCompleted = true;
                    this.instance = instance;
                    if (projCheckCompleted) this.#setup();
                })
                .onError((msg, code) => {
                    instCheckCompleted = true;
                    if (projCheckCompleted) this.#setup();
                })

        if (projCheckCompleted && instCheckCompleted)
            this.#setup();
    }

    #setup() {

        // Scan url for project and instance parameters
        const winUrlParser = new UrlHelper(window.location.href)
        const projName = winUrlParser.getPathVar('projects');
        const instId = winUrlParser.getPathVar('instances');

        this.menuController = new TelemetryMenuController(this.project, this.instance);
        this.view.appendChild(this.menuController.view);

        if (!this.project && projName) {
            // TODO: make better
            alert('Project not found. Returning to origin.');
            window.location.href = window.location.origin;
            return;
        }

        if (!this.instance && instId) {
            // TODO: make better
            alert('Instance not found. Returning to origin.');
            window.location.href = window.location.origin;
            return;
        }

        if (this.project && this.instance) {
            this.menuController.showDirectoryPanel();
        }
        else if (this.project) {
            this.menuController.showInstanceSelectionPanel();
        }
        else {
            this.menuController.showSelectProjectPanel();
        }
    }
}