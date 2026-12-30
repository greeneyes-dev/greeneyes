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

import { WsApiResponse } from "./ws-api-response.js";
import * as SchemaObj from "../objs/__index__.js"
import { UrlHelper } from "../utils/url-helper.js";
import { SettingsManager } from "../core/settings-manager.js";


export class WSClientAPI {

    /**
     * @type {string}
     */
    static protocol = window.location.protocol === "https:"
        ? "wss"
        : "ws";

    /**
     * @type {string}
     */
    static root = __ENV_IDE_SERVER__
        ? `${this.protocol}://localhost:8000`
        : `${this.protocol}://${window.location.host}`;

    /**
     *
     * @param {string} proj
     * @param {number} inst
     * @param {number} nConns
     * @param {string} accessToken
     * @returns {WsApiResponse<SchemaObj.Datum>}
     */
    static outgoingTelemetry(proj, inst, nConns = SettingsManager.nWebsocketConns,
                             accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${inst}/telemetry/outgoing`);
        const protocols = ["json", accessToken ?? ""].filter(x => x !== '');  // if you're wondering why the access token is being smuggled in here, check SO
        const serializeFn = (obj) => SchemaObj.Datum.from(obj);
        return new WsApiResponse(url, protocols, serializeFn, nConns);
    }
}