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

// @ts-check

import { MenuContainer} from "../reusables/menu-container.js";
import { Widget } from "../objs/widget.js";
import { SubscriptionAdapter } from "../core/subscription-adapter.js";
import { HTTPClientAPI } from "../api/http-client-api.js";
import * as Reusables from "../reusables/__index__.js";
import {GeelCore, GeelException} from "../core/geel-core.js";
import {SvgContainer} from "../reusables/__index__.js";
import { DeepObservableProxy } from "../utils/__index__.js";
import {BaseViewController} from "./base-view-controller.js";
import {BaseTelemetryWidgetView} from "./base-telemetry-widget.view.js";
import {BaseTelemetryWidgetViewAlertOverlay} from "../bespokables/base-telemetry-widget.view.alert-overlay.js";
import {DatumCacheStore} from "../core/datum-cache-store.__main__.js";


/**
 * @template T
 * @extends {BaseViewController<T|BaseTelemetryWidgetView>}
 */
export class BaseTelemetryWidgetController extends BaseViewController {
    /**
     * @typedef {object} TelemetryWidgetViewControllerDelegate
     * @property {(telemetryWidget: BaseTelemetryWidgetController, warning: string) => void} telemetryWidgetDidEncounterWarning
     * @property {(telemetryWidget: BaseTelemetryWidgetController, error: string) => void} telemetryWidgetDidEncounterError
     * @property {(telemetryWidget: BaseTelemetryWidgetController) => void} telemetryWidgetShouldBeSaved
     * @property {(telemetryWidget: BaseTelemetryWidgetController) => void} telemetryWidgetShouldBeDeleted
     * @property {(telemetryWidget: BaseTelemetryWidgetController, adapter: SubscriptionAdapter) => void} telemetryWidgetDidRequestSubscription
     * @property {(telemetryWidget: BaseTelemetryWidgetController) => void} telemetryWidgetDidCancelSubscriptions
     */

    /** @type {DatumCacheStore} */
    datastore;

    /**
     * @type {TelemetryWidgetViewControllerDelegate}
     */
    delegate;

    /**
     * @type {Widget}
     */
    model;

    /**
     * @type {DeepObservableProxy<Widget>}
     */
    _stash;

    /**
     * @type {{linter: {isThrottling: boolean, timeoutMs: number}, lexer: {timeoutId: number, timeoutMs: number}}}
     */
    #evalInputExpThrottle = {
        lexer: {isThrottling: false, timeoutMs: 500},
        linter: {timeoutId: 0, timeoutMs: 2000}
    };

    /**
     * @returns {number}
     */
    get id () { return this.model.id }

    /**
     * @constructor
     * @param {Widget} model
     * @param {BaseTelemetryWidgetView} view
     */
    constructor(model, view) {
        super(view);
        this.model = model;
        this._stash = new DeepObservableProxy(Widget.from({...model, id: -1}), this._onUpdateConfigStash.bounded(this));
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        this.view.setOnCloseHandler(this.deleteWidget.bounded(this));
        this.view.onDidOpenTab = this.#onDidOpenMenuTab.bind(this);
        this.view.onDidCloseTab = this.#onDidCloseMenuTab.bind(this);

        const widgetName = `${Widget.getFriendlyWidgetType(this.model.widget_type)} (${this.model.id})`;
        this.view.setTitle(widgetName);

        this.view.configTab.titleField.setFieldValue(widgetName);
        // TODO: this.view.configTab.titleField.setOnValueUpdatedHandler(x => this.model.title = x);

        this.view.configTab.descTextBox.onTextInput = (text) => this.model.description = text;

        this.view.configTab.inputExpEditor.onDidMakeEdits = this.#onInputExpressionUpdated.bind(this);
        this.view.configTab.inputExpEditor.codeText = this.model.input_exp;

        this.view.configTab.discardChangesButton.setOnClickHandler(this._onDiscardConfigStash.bind(this));
        this.view.configTab.applyChangesButton.setOnClickHandler(this._onMergeConfigStash.bind(this));

        [this.view.configTab.applyChangesButton, this.view.configTab.discardChangesButton]
            .forEach(x => x.style.display = 'none');
    }

    /**
     * Called when a menu tab has been opened
     * @param {HTMLElement} tabEl
     * @param {string} tabName
     * @param {number} tabIdx
     */
    #onDidOpenMenuTab (tabEl, tabName, tabIdx) {

        // If the config tab is being opened, we can remove the build exception (if one exists) from this widget
        if (tabEl === this.view.configTab) {
            this.setBuildAlert(null);

            // Refresh lint hints and lexer highlights in the input expression code editor
            this.#onInputExpressionUpdated(this.view.configTab.inputExpEditor, this.view.configTab.inputExpEditor.codeText)
        }
    }

    /**
     * Called when a menu tab is about to be closed
     * @param {HTMLElement} tabEl
     * @param {string} tabName
     * @param {number} tabIdx
     */
    #onDidCloseMenuTab (tabEl, tabName, tabIdx) {

        // If the config tab is being closed, we should cancel any throttles/timeouts related to the code editor
        if (tabEl === this.view.configTab) {
            if (this.#evalInputExpThrottle.linter.timeoutId) clearTimeout(this.#evalInputExpThrottle.linter.timeoutId);
        }
    }

    /**
     * Called when the input expression in the config tab is modified
     * @param {Reusables.CodeBox} codeBox
     * @param {string} newExp
     */
    #onInputExpressionUpdated (codeBox, newExp) {
        // Stash changes if needed
        if (this._stash.proxy.input_exp !== newExp)
            this._stash.proxy.input_exp = newExp;

        const lexThrottle = this.#evalInputExpThrottle.lexer;
        const lintThrottle = this.#evalInputExpThrottle.linter;

        // Throttle lexer highlights in the code editor
        if (!lexThrottle.isThrottling) {

            const applyHighlights = () => {
                try {
                    const parsedInfo = GeelCore.runtime.evaluate(codeBox.codeText);
                    codeBox.applyLexerHighlights(parsedInfo.resolvedTypes, parsedInfo.resolvedPositions);
                }
                catch (e) {
                    void 0;
                }
            }

            setTimeout(() => { lexThrottle.isThrottling = false; applyHighlights(); }, lexThrottle.timeoutMs);
            applyHighlights();
            lexThrottle.isThrottling = true;
        }

        // Clear old linter checkup timeout
        clearTimeout(lintThrottle.timeoutId);

        // Creat new linter checkup timeout
        lintThrottle.timeoutId = setTimeout(() => {
            try {
                const tempContext = {cacheLedger: new Map(), filters: this.model.filters};
                GeelCore.runtime.transpile(tempContext, codeBox.codeText);
                codeBox.setLinterHints([], [], []);
            }
            catch (e) {
                let severity = 'error';
                let range = [0, codeBox.codeText.length];

                if (e instanceof GeelException) {
                    if (e.severity === GeelException.SEVERITY_TYPE_WARNING) severity = 'warning';
                    range = e.locale ?? range;
                }

                codeBox.setLinterHints([range], [e.message], [severity])
            }
            lintThrottle.timeoutId = null;
        }, lintThrottle.timeoutMs);

        codeBox.setLinterHints([], [], []);
    }

    /**
     * Makes an attempt to build this widget in the background if needed, and in a non-forceful way that doesn't
     * complain about build issues if the build fails
     */
    softStartWidgetIfNeeded() {
        if (!this.model.input_exp) return;
        this.buildWidget(true);
    }

    /**
     * Performs any actions needed to build the widget including transpiling the input expression and preparing the
     * subscription adapter
     * @param {boolean} [silentBuild=false]
     */
    buildWidget(silentBuild = false) {

        // Setup new subscription adapter
        const adapter = new SubscriptionAdapter(this.model.filters, '');
        adapter.onStatusReadoutUpdate = this._onStatusReadoutUpdate.bounded(this);
        adapter.outputFn = this._onRcvData.bounded(this);

        // Try building the input expression and binding the resulting inference function to this widget. If
        // successful, start the subscription for this widget; else set a build exception
        try {
            adapter.build(this.model.input_exp);
        }
        catch (e) {
            if (silentBuild) return;

            // Determine alert type (error or warning)
            if (!(e instanceof GeelException))
                this.delegate?.telemetryWidgetDidEncounterError(this, 'An unknown build error has occurred');

            else if (e.severity === GeelException.SEVERITY_TYPE_WARNING)
                this.delegate?.telemetryWidgetDidEncounterWarning(this, e.message);

            else if (e.severity === GeelException.SEVERITY_TYPE_ERROR)
                this.delegate?.telemetryWidgetDidEncounterError(this, e.message);

            if (!(e instanceof GeelException)) e = new GeelException(e.message);
            e.help = '(see input expression)'
            this.setBuildAlert(e);

            return;
        }

        // Build successful
        // Clear any stale build alerts, errors, and/or warnings
        this.setBuildAlert(null);
        this.delegate?.telemetryWidgetDidEncounterError(this, '');
        this.delegate?.telemetryWidgetDidEncounterWarning(this, '');
        this.delegate?.telemetryWidgetDidRequestSubscription(this, adapter);

        // Create
    }

    /**
     * @param widgetModel
     */
    saveWidget() {
        this.delegate?.telemetryWidgetShouldBeSaved(this);
    }

    /**
     * Called when widget configuration is updated and should teardown the widget display and clear any data that was
     * needed for the display
     */
    clearWidget() {
        // Note: most logic for cleaning up (clearing) a widget should be handled in a concrete subclass
        // Clear view raw tab data
        this.view.viewRawTab.contentView.childNodes.forEach(x => x.remove())
    }

    /**
     * Called when the user wants to delete this widget
     */
    deleteWidget() {
        this.delegate?.telemetryWidgetDidCancelSubscriptions(this);
        this.clearWidget();
        this.delegate?.telemetryWidgetShouldBeDeleted(this);
        this._stash.teardown();
    }

    /**
     * Called when user wants to apply configuration changes
     */
    _onMergeConfigStash() {
        this.view.closeCurrTabView();

        // Merge previously stashed changes with actual model
        const modelId = this.model.id;  // preserve id
        this.model = Widget.from(this._stash.getRawTarget());
        this.model.id = modelId;  // preserve id

        this.clearWidget();

        if (this.model.input_exp.trim() !== '')
            this.buildWidget();
        else {
            // Input expression is empty. Clear any build alerts, and call on the adapter to cancel any
            // subscription that might be in place
            this.setBuildAlert(null);
            this.delegate?.telemetryWidgetDidCancelSubscriptions(this);
        }

        // Save changes
        this.saveWidget();

        // Hide stash control options
        [this.view.configTab.applyChangesButton, this.view.configTab.discardChangesButton]
            .forEach(x => x.style.display = 'none');
    }

    /**
     * Called when changes are made to the config/model stash
     */
    _onUpdateConfigStash(propKey, newVal, oldVal, propKeyPath) {
        console.log('UPDATE C STASH')


        // Show stash control options if needed
        if (newVal !== oldVal)
            [this.view.configTab.applyChangesButton, this.view.configTab.discardChangesButton]
                .forEach(x =>  x.style.display = '');
    }

    /**
     * Called when user discards previously stashed configuration changes
     */
    _onDiscardConfigStash() {
        this.view.closeCurrTabView();

        // Restore view components with data from actual model
        this.view.configTab.inputExpEditor.codeText = this.model.input_exp;

        // Restore the stash from the actual model
        this._stash.teardown();
        this._stash = new DeepObservableProxy(Widget.from({...this.model, id: 0}), this._onUpdateConfigStash.bounded(this));

        // Hide stash control options
        [this.view.configTab.applyChangesButton, this.view.configTab.discardChangesButton].forEach(x => x.style.display = 'none');
    }

    /**
     * Called when telemetry data hits this widget via the subscription adapter
     * @param {TelemetryDataTensor | null} data
     * @param {Error | null} inferenceError
     */
    _onRcvData(data, inferenceError) {

        // Check for any inference errors and rethrow/throw the error if present to prevent any override implementations
        // of this function from continuing
        if (inferenceError != null) {
            const e = (inferenceError instanceof GeelException) ? inferenceError : new GeelException(inferenceError.message);

            if (e.severity === GeelException.SEVERITY_TYPE_WARNING)
                this.delegate?.telemetryWidgetDidEncounterWarning(this, e.message);

            else if (e.severity === GeelException.SEVERITY_TYPE_ERROR) {
                this.delegate?.telemetryWidgetDidEncounterError(this, e.message);
                this.delegate?.telemetryWidgetDidCancelSubscriptions(this)
            }

            this.setBuildAlert(e);
            throw e;
        }

        // Pipe telemetry data to the view raw tab if it is currently opened
        if (this.view.currOpenedTab === this.view.viewRawTab) {
            const telChunkEl = document.createElement('p');
            telChunkEl.innerHTML = data.toString().replace('\n', '<br>');
            this.view.viewRawTab.contentView.appendChild(telChunkEl);
        }
    }

    /**
     * Called when the status of the subscription adapter changes
     * @param {string} status
     */
    _onStatusReadoutUpdate(status) {
        this.view.statusReadout.textContent = status.toUpperCase();
    }

    /**
     * Sets (or removes) an exception that is either preventing this widget from being built and ready to receive
     * data, or any other issue that may compromise data integrity
     * @param {GeelException | null} exception
     */
    setBuildAlert(exception) {

        if (!this.view.alertOverlay && exception == null) {
            return
        }

        let colorScheme = '';
        let alertIconPath, alertType;

        if (exception?.severity === GeelException.SEVERITY_TYPE_ERROR) {
            colorScheme = 'bad';
            alertIconPath = '../static/assets/error-icon-on.svg';
            alertType = 'ERROR';
        }
        else if (exception?.severity === GeelException.SEVERITY_TYPE_WARNING) {
            colorScheme = 'caution';
            alertIconPath = '../static/assets/warning-icon-on.svg';
            alertType = 'WARNING';
        }

        this.view.setColorScheme(colorScheme);

        if (this.view.alertOverlay) {
            this.view.alertOverlay.remove();
            this.view.alertOverlay = null;
        }

        if (exception == null) {
            this.view.contentView.style.display = 'block';
            return;
        }

        this.view.contentView.style.display = 'none';

        this.view.alertOverlay = BaseTelemetryWidgetViewAlertOverlay.new();
        this.view.contentView.parentElement.appendChild(this.view.alertOverlay);
        this.view.alertOverlay.icon.loadSvg(alertIconPath);
        this.view.alertOverlay.title.textContent = alertType;
        this.view.alertOverlay.message.textContent = exception.message;
        this.view.alertOverlay.help.textContent = exception.help;
    }
}