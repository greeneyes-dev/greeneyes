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

import {WsServerMessage} from "../api/ws-server-message.js";
import { SvgContainer } from "../reusables/svg-container.js";
import {TelemetryStatusBarView} from "./telemetry-status-bar.view.js";
import {BaseViewController} from "../abc/base-view-controller.js";

/**
 * @extends {BaseViewController<TelemetryStatusBarView>}
 */
export class TelemetryStatusBarController extends BaseViewController {
    /**
     * @typedef TelemetryStatusBarConnectionInfo
     * @property {string} status
     * @property {number} nActiveConns
     * @property {number} nFailedConns
     * @property {number} totalThroughputMb
     */
    /**
     * @typedef TelemetryStatusBarDelegate
     * @property {(statusBar: TelemetryStatusBarController) => Promise<WsServerMessage>|null} statusBarDidRequestPing
     * @property {(statusBar: TelemetryStatusBarController) => TelemetryStatusBarConnectionInfo|null} statusBarDidRequestConnInfo
     */

    /**
     * @type {number} - (ms)
     * @readonly
     */
    refreshRate;

    /**
     * @type {WeakRef<TelemetryStatusBarDelegate>|null}
     */
    delegate;


    /**
     * @type {number} - (interval id that can be used later to clear the interval callback)
     */
    #currIntervalId;

    /**
     * @type {Map<string | number, string>}
     */
    #errorMap;

    /**
     * @type {Map<string | number, string>}
     */
    #warningMap;

    /**
     * @type {number}
     */
    #nTotalWarnings;

    /**
     * @type {number}
     */
    #nTotalErrors;

    /**
     * @type {number}
     */
    #lastThroughputMbs;

    /**
     * @constructor
     * @param {number} refreshRate
     */
    constructor(refreshRate) {
        super(TelemetryStatusBarView.new());
        this.refreshRate = refreshRate;
        this.#errorMap = new Map();
        this.#warningMap = new Map();
        this.#nTotalWarnings = 0;
        this.#nTotalErrors = 0;
        this.#lastThroughputMbs = 0;
        this.#currIntervalId = setInterval(() => this.#onRefreshInterval(), this.refreshRate);
    }

    /**
     * Method to perform updates to the status bar view on each given time interval
     */
    #onRefreshInterval() {
        if (!this.view.isConnected) return;

        const delegate = this.delegate?.deref();
        if (!delegate) return;

        // Get conn info from delegate, and calculate active connections string
        const connInfo = delegate.statusBarDidRequestConnInfo(this);
        const activeConns = `${connInfo.nActiveConns}/${connInfo.nFailedConns + connInfo.nActiveConns}`;

        // Calculate friendly throughput
        const throughput = (() => {
            const raw = Math.max(0, connInfo.totalThroughputMb - (this.#onRefreshInterval.lastThroughputMbs ?? 0));
            const scaled = raw * (1000 / this.refreshRate);
            const converted = scaled < 0.01 ? scaled * 1000 : scaled;
            const convertedUnits = scaled < 0.01 ? 'kbps' : 'mbps';
            const friendly = converted.toFixed(2) + convertedUnits;
            const superFriendly = converted !== 0 && converted < 0.01 ? '<' + '0.01' + convertedUnits : friendly
            return superFriendly
        })()

        // Update connection status icon if needed
        if (connInfo.status.toLowerCase() !== this.#onRefreshInterval.lastConnStatus?.toLowerCase()) {
            if (connInfo.status.toLowerCase() === "connected")
                this.view.conn.icon.loadSvg('../static/assets/connected-icon.svg');

            else if (connInfo.status.toLowerCase() === "disconnected")
                this.view.conn.icon.loadSvg('../static/assets/disconnected-icon.svg');
        }

        // Update text items
        this.view.conn.text.innerHTML = `<i>${activeConns}</i>`;
        this.view.throughput.text.innerHTML = `<i>${throughput}</i>`;
        if (this.view.errors.text.textContent === 'N/A')
            this.view.errors.text.innerHTML = `<i>${this.#nTotalErrors} errors</i>`;
        if (this.view.warnings.text.textContent === 'N/A')
            this.view.warnings.text.innerHTML = `<i>${this.#nTotalWarnings} warnings</i>`;

        // Store current values as previous values for the next interval under this function
        this.#onRefreshInterval.lastConnStatus = connInfo.status;
        this.#onRefreshInterval.lastThroughputMbs = connInfo.totalThroughputMb;

        // Calculate ping value
        const pingRes = delegate.statusBarDidRequestPing(this);
        if (!pingRes) {
            this.view.ping.text.innerHTML = `<i>N/A</i>`;
            return;
        }

        const t1 = new Date();
        pingRes
            .then(wsMsg => {
                const t2 = new Date();
                this.view.ping.text.innerHTML = `<i>${t1.timeDiff(t2, true)}</i>`;
            })
            .catch(error => {
                this.view.ping.text.innerHTML = `<i>\> ${this.refreshRate}ms</i>`;
            })
    }


    /**
     * Increments error counter and adds the error message to the error list
     * @param {string} errMsg
     * @param {string | number} id
     */
    addError(errMsg, id) {
        if (this.#nTotalErrors === 0) {
            this.view.errors.icon.loadSvg('../static/assets/error-icon-on.svg');
            this.view.errors.text.style.color = 'var(--destructive-color)';
        }

        this.#nTotalErrors += this.#errorMap.has(id) ? 0 : 1;
        this.#errorMap.set(id, errMsg);
        const labelDesc = this.#nTotalErrors === 1 ? 'error' : 'errors';
        this.view.errors.text.innerHTML = `<i>${this.#nTotalErrors} ${labelDesc}</i>`;

        // Remove warning for this id if one exists
        this.removeWarning(id);
    }

    /**
     * Decrements error counter and removes the error from the error list
     * @param {string | number} id
     * @returns {string | null}
     */
    removeError(id) {
        let errorRemoved = this.#errorMap.get(id);

        if (this.#errorMap.has(id)) {
            this.#nTotalErrors -= 1;
            this.#errorMap.delete(id);
            const labelDesc = this.#nTotalErrors === 1 ? 'error' : 'errors';
            this.view.errors.text.innerHTML = `<i>${this.#nTotalErrors} ${labelDesc}</i>`;
        }

        if (this.#nTotalErrors === 0) {
            this.view.errors.icon.loadSvg('../static/assets/error-icon-off.svg');
            this.view.errors.text.style.color = '';
        }

        return errorRemoved
    }

    /**
     * Increments warning counter and adds the warning message to the warning list
     * @param {string} warnMsg
     * @param {string | number} id
     */
    addWarning(warnMsg, id) {
        if (this.#nTotalWarnings === 0) {
            this.view.warnings.icon.loadSvg('../static/assets/warning-icon-on.svg');
            this.view.warnings.text.style.color = 'var(--warning-color)';
        }

        this.#nTotalWarnings += this.#warningMap.has(id) ? 0 : 1;
        this.#warningMap.set(id, warnMsg);
        const labelDesc = this.#nTotalWarnings === 1 ? 'warning' : 'warnings';
        this.view.warnings.text.innerHTML = `<i>${this.#nTotalWarnings} ${labelDesc}</i>`;

        // Remove error for this id if one exists
        this.removeError(id);
    }

    /**
     * Decrements warning counter and removes the warning from the warning list
     * @param {string | number} id
     */
    removeWarning(id) {
        const warningRemoved = this.#warningMap.get(id);

        if (this.#warningMap.has(id)) {
            this.#nTotalWarnings -= 1;
            this.#warningMap.delete(id);
            const labelDesc = this.#nTotalWarnings === 1 ? 'warning' : 'warnings';
            this.view.warnings.text.innerHTML = `<i>${this.#nTotalWarnings} ${labelDesc}</i>`;
        }

        if (this.#nTotalWarnings === 0) {
            this.view.warnings.icon.loadSvg('../static/assets/warning-icon-off.svg');
            this.view.warnings.text.style.color = '';
        }

        return warningRemoved;
    }
}