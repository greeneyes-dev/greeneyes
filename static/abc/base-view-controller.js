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

import {BaseViewElement} from "./base-view-element.js";

/**
 * @template {BaseViewElement} T
 */
export class BaseViewController {
    /**
     * @type {BaseViewElement}
     */
    #view;

    /**
     * @type {T}
     */
    get view () { return this.#view; }

    /**
     * @type {boolean}
     */
    #didCallViewDidFinishSetup = false;

    /**
     * @constructor
     * @param {BaseViewElement} view
     */
    constructor(view) {
        this.#view = view;

        // (dependency in base-view-element)
        view.addEventListener("connected", this._onViewConnected.bind(this));
        view.addEventListener("disconnected", this._onViewDisconnected.bind(this));

        // (dependency in base-view-element)
        view.addEventListener("resized", this._onViewResized.bind(this));
    }

    /**
     * Called only on the first time the view connects to the DOM tree
     * (be sure to always call super method when overwriting this method)
     * @protected
     */
    _onViewDidFinishSetup() {
        this.#didCallViewDidFinishSetup = true;
    }

    /**
     * Called everytime the view connects to the DOM tree
     * (be sure to always call super method when overwriting this method)
     * @protected
     */
    _onViewConnected() {
        if (!this.#didCallViewDidFinishSetup) this._onViewDidFinishSetup();
    }

    /**
     * Called everytime the view disconnects from the DOM tree
     * (be sure to always call super method when overwriting this method)
     * @protected
     */
    _onViewDisconnected() {
        void 0;
    }

    /**
     * Called everytime the view is resized, but only if the view overrides _onResize
     * @protected
     */
    _onViewResized() {
        void 0;
    }
}