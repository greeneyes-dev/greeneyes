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

import { HttpApiResponse } from "./http-api-response.js";
import { WsApiResponse } from "./ws-api-response.js";
import * as SchemaObj from "../objs/__index__.js"
import { UrlHelper } from "../utils/url-helper.js";
import { SettingsManager } from "../core/settings-manager.js";


export class HTTPClientAPI {
    /**
     * @typedef {object} QueryOptions
     * @property {string} order_by
     * @property {boolean} descending
     * @property {number} limit
     * @property {number} offset
     */

    /**
     * @type {string}
     */
    static protocol = window.location.protocol === "https:"
        ? "https"
        : "http";

    /**
     * @type {string}
     */
    static root = __ENV_IDE_SERVER__
        ? `${this.protocol}://localhost:8000`
        : `${this.protocol}://${window.location.host}`;

    /**
     * @typedef {{access_token: string, refresh_token: string}} AuthTokens
     */
    /**
     *
     * @param {string} access_key
     * @returns {HttpApiResponse<AuthTokens|SchemaObj.AccessKey>}
     */
    static authenticate (access_key) {
        const url = new URL(`${this.root}/authenticate`);
        const headers = {'Content-Type': 'text/plain'};
        const params = {method: 'POST', headers: headers, body: access_key};
        const serializeFn = (data) => {
            try { return SchemaObj.AccessKey.from(data) }
            catch { return data }
        }
        return new HttpApiResponse(url, params, serializeFn);
    }

    /**
     *
     * @param {string} refreshToken
     * @returns {HttpApiResponse<void>}
     */
    static reauthenticate (refreshToken= SettingsManager.refreshToken ?? "") {
        const url = new URL(`${this.root}/reauthenticate`);
        const headers = {'Content-Type': 'text/plain', 'Authorization': `Bearer ${refreshToken}`};
        const params = {method: 'POST', headers: headers, body: refreshToken};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     *
     * @param {string} token
     * @returns {HttpApiResponse<string|SchemaObj.AccessKey>}
     */
    static unauthenticate (token) {
        const url = new URL(`${this.root}/unauthenticate`);
        const headers = {'Content-Type': 'text/plain'};
        const params = {method: 'POST', headers: headers, body: token};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     * @typedef {Object} JWT
     * @property {string} sub
     * @property {string} type
     * @property {{role: number, project_scope: string, kid: number}|{}} user_claims
     * @property {number} iat
     * @property {string} jti
     * @property {number} nbf
     * @property {boolean} fresh
     * @property {number} [exp]
     * @property {string} [iss]
     * @property {string} [aud]
     */
    /**
     *
     * @param {string} token
     * @returns {HttpApiResponse<JWT>}
     */
    static echoDecodedToken (token) {
        const url = new URL(`${this.root}/tokens/echo-decoded`);
        const headers = {'Content-Type': 'text/plain'};
        const params = {method: 'POST', headers: headers, body: token};
        return new HttpApiResponse(url, params, (obj) => obj);
    }

    /**
     *
     * @param {string} projScope
     * @param {string} accessToken
     * @returns {HttpApiResponse<string>}
     */
    static generateShareToken (projScope, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/tokens/generate-share-token`);
        const headers = {'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}`};
        const body = JSON.stringify({project_scope: projScope})
        const params = {method: 'POST', headers: headers, body: body};
        return new HttpApiResponse(url, params, (s) => s);
    }


    /**
     *
     * @param {string} name
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.AccessKey>}
     */
    static getAccessKey (name, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/access-keys/${name}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.AccessKey.from);
    }

    /**
     *
     * @param {object} criteria
     * @param {QueryOptions} queryOptions
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.AccessKey[]>}
     */
    static getAccessKeys (criteria = {}, queryOptions= {},
                          accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/access-keys`);
        UrlHelper.addQueryParams(url, {...criteria, ...queryOptions});
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.AccessKey.from);
    }

    /**
     *
     * @param {SchemaObj.AccessKey} key
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.AccessKey>}
     */
    static createAccessKey(key, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/access-keys`);
        const headers = {'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}`};
        const body = JSON.stringify(key);
        const params = {method: 'POST', headers: headers, body: body};
        return new HttpApiResponse(url, params, SchemaObj.AccessKey.from);
    }

    /**
     *
     * @param {string} key_name
     * @param {string} accessToken
     * @returns {HttpApiResponse<void>}
     */
    static deleteAccessKey(key_name, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/access-keys/${key_name}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'DELETE', headers: headers};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     *
     * @param {string} name
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Project>}
     */
    static getProject (name, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${name}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.Project.from);
    }

    /**
     *
     * @param {object} criteria
     * @param {QueryOptions} queryOptions
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Project[]>}
     */
    static getProjects (criteria = {}, queryOptions= {}, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects`);
        UrlHelper.addQueryParams(url, {...criteria, ...queryOptions});
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.Project.from);
    }

    /**
     *
     * @param {SchemaObj.Project} proj
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Project>}
     */
    static createProject(proj, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects`);
        const headers = {'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}`};
        const body = JSON.stringify(proj);
        const params = {method: 'POST', headers: headers, body: body};
        return new HttpApiResponse(url, params, SchemaObj.Project.from);
    }

    /**
     *
     * @param {string} proj
     * @param {string} accessToken
     * @returns {HttpApiResponse<void>}
     */
    static deleteProject(proj, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'DELETE', headers: headers};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     *
     * @param {string} proj
     * @param {number} id
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Instance>}
     */
    static getInstance (proj, id, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${id}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.Instance.from);
    }

    /**
     *
     * @param {string} proj
     * @param {object} criteria
     * @param {QueryOptions} queryOptions
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Instance[]>}
     */
    static getInstances (proj, criteria = {}, queryOptions= {},
                         accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances`);
        UrlHelper.addQueryParams(url, {...criteria, ...queryOptions});
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.Instance.from);
    }

    /**
     *
     * @param {string} proj
     * @param {SchemaObj.Instance} inst
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Instance>}
     */
    static createInstance(proj, inst, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances`);
        const headers = {'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}`};
        const body = JSON.stringify(inst);
        const params = {method: 'POST', headers: headers, body: body};
        return new HttpApiResponse(url, params, SchemaObj.Instance.from);
    }

    /**
     *
     * @param {string} proj
     * @param {number} inst
     * @param {string} accessToken
     * @returns {HttpApiResponse<void>}
     */
    static deleteInstance(proj, inst, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${inst}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'DELETE', headers: headers};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     *
     * @param {string} proj
     * @param {number} inst
     * @param {number} id
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Widget>}
     */
    static getWidget (proj, inst, id, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${inst}/widgets/${id}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.Widget.from);
    }

    /**
     *
     * @param {string} proj
     * @param {number} inst
     * @param {object} criteria
     * @param {QueryOptions} queryOptions
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Widget[]>}
     */
    static getWidgets (proj, inst, criteria = {}, queryOptions= {},
        accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${inst}/widgets`);
        UrlHelper.addQueryParams(url, {...criteria, ...queryOptions});
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, SchemaObj.Widget.from);
    }

    /**
     *
     * @param {string} proj
     * @param {number} inst
     * @param {SchemaObj.Widget} widget
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Widget>}
     */
    static createWidget(proj, inst, widget, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${inst}/widgets`);
        const headers = {'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}`};
        const body = JSON.stringify(inst);
        const params = {method: 'POST', headers: headers, body: body};
        return new HttpApiResponse(url, params, SchemaObj.Widget.from);
    }

    /**
     *
     * @param {string} proj
     * @param {number} inst
     * @param {SchemaObj.Widget} widget
     * @param {string} accessToken
     * @returns {HttpApiResponse<SchemaObj.Widget>}
     */
    static updateWidget(proj, inst, widget, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${inst}/widgets`);
        const headers = {'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}`};
        const body = JSON.stringify(widget);
        const params = {method: 'PUT', headers: headers, body: body};
        return new HttpApiResponse(url, params, SchemaObj.Widget.from);
    }

    /**
     *
     * @param {string} proj
     * @param {number} inst
     * @param {number} widget
     * @param {string} accessToken
     * @returns {HttpApiResponse<void>}
     */
    static deleteWidget(proj, inst, widget, accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/projects/${proj}/instances/${inst}/widgets/${widget}`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'DELETE', headers: headers};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     * @typedef {{aggregate: {project_count: number, instances_count: number, db_size_bytes: number},
     *            projects: {project: string, instances: number, size_bytes: number}[],
     *            instances: {instance_id: string, instance_name: string, size_bytes: number}[]}} DiskUsageData
     */
    /**
     *
     * @param {object} criteria
     * @param {QueryOptions} queryOptions
     * @param {string} accessToken
     * @returns {HttpApiResponse<DiskUsageData>}
     */
    static getDiskUsage (criteria = {}, queryOptions= {},
                         accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/admin/disk-usage`);
        UrlHelper.addQueryParams(url, {...criteria, ...queryOptions});
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        const serializeSugarFn = (obj) => obj;
        return new HttpApiResponse(url, params, serializeSugarFn);
    }

    /**
     *
     * @param {string} accessToken
     * @returns {HttpApiResponse<void>}
     */
    static restoreDatabase (accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/admin/restore`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     *
     * @param {string} accessToken
     * @returns {HttpApiResponse<void>}
     */
    static vacuumDatabase (accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/admin/vacuum`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     *
     * @param {string} accessToken
     * @returns {HttpApiResponse<string>}
     */
    static killServer (accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/admin/sigterm`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        return new HttpApiResponse(url, params, () => void 0);
    }

    /**
     * @typedef {{web_server: string | null, visibility: 'public' | 'private', authorization_required: boolean,
     *            bind_ip_address: string, bind_port: number, private_ip_address: string,
     *            public_ip_address: string | null, python_version: string, sqlite_version: string,
     *            disk_storage_location: string}} ServerInfo
     */
    /**
     *
     * @param {string} accessToken
     * @returns {HttpApiResponse<ServerInfo>}
     */
    static getServerInfo (accessToken = SettingsManager.accessToken) {
        const url = new URL(`${this.root}/admin/info`);
        const headers = {'Authorization': `Bearer ${accessToken}`};
        const params = {method: 'GET', headers: headers};
        const serializeSugarFn = (obj) => obj;
        return new HttpApiResponse(url, params, serializeSugarFn);
    }
}