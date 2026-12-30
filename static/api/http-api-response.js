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

import { SettingsManager } from "../core/settings-manager.js";
import { HttpServerResponse } from "./http-server-response.js";


/**
 * @template T
 */
export class HttpApiResponse {

    /**
     * @type {'error'|'success'|null}
     */
    #status;

    /**
     * @type {string|null}
     */
    #msg;

    /**
     * @type {T|null}
     */
    #data;

    /**
     * @type {number|null}
     */
    #httpStatus;

    /**
     * @type {Response|null}
     */
    #rawResponse;

    /**
     * @type {((data: T, rawResponse: Response) => void)|null}
     */
    #onDataCallback;

    /**
     * @type {((text: string, code: number|null, rawResponse: Response|null) => void)|null}
     */
    #onErrorCallback;

    /**
     *
     * @constructor
     * @param {URL} reqUrl
     * @param {object} reqParams
     * @param {(obj: any) => T} serializeFn
     * @param {string} refreshToken
     */
    constructor(reqUrl, reqParams, serializeFn, refreshToken = SettingsManager.refreshToken) {
        this.#makeRequest(reqUrl, reqParams, serializeFn, refreshToken);
    }

    /**
     * @param {URL} reqUrl
     * @param {object} reqParams
     * @param {(obj: any) => T} serializeFn
     * @param {string} refreshToken
     */
    #makeRequest(reqUrl, reqParams, serializeFn, refreshToken) {

        fetch(reqUrl, reqParams)
            .then((response) => {
                this.#httpStatus = response.status;

                // Check response to see if request was unauthorized. If so, and the client posses a refresh token,
                // try to obtain a new access token
                if (response.status === 401 && refreshToken) {

                    // Make a re-authentication request
                    return this.#makeReauthRequest(reqUrl.origin, refreshToken)
                        .then(newAccessToken => {

                            // Update settings with new access token
                            SettingsManager.accessToken = newAccessToken;

                            // Replace old access token with new one in the original request header, then make the
                            // request again (pull the refresh token from the makeRequest call to avoid potential
                            // infinite loop of re-authentication)
                            reqParams.headers['Authorization'] = `Bearer ${newAccessToken}`;
                            return this.#makeRequest(reqUrl, reqParams, serializeFn, null)
                        })
                        .catch(err => {

                            // Could not reauthenticate with server
                            // Clear refresh token
                            SettingsManager.refreshToken = '';
                            throw err;
                        })
                }

                // Parse the response so we may return an API appropriate response
                return this.#parseResponse(response, serializeFn);
            })
            .catch((err) => {
                this.#status = 'error';
                this.#msg = err;
                if (this.#onErrorCallback)
                    this.#onErrorCallback(this.#msg, this.#httpStatus, null);
                throw err
            });
    }

    /**
     *
     * @param {Response} response
     * @param {(obj: any) => T} serializeFn
     * @returns {Promise<any>}
     */
    #parseResponse(response, serializeFn) {

        // Parse JSON response
        return response.json()
            .then((resJson) => {

                // Parse server response
                const serverRes = HttpServerResponse.from(resJson);

                // Check for successful or failure response status
                if (serverRes.status === 'success') {

                    // Parse data from successful response
                    // If response data is an array, each item in it must be serialized independently
                    if (Array.isArray(serverRes.data)) this.#data = serverRes.data.map(item => serializeFn(item));
                    else this.#data = serializeFn(serverRes.data);

                    // If the onDataCallback has been set at this point, giver' a call
                    if (this.#onDataCallback) {
                        this.#onErrorCallback = null;
                        this.#onDataCallback(this.#data, response)
                        this.#onDataCallback = null;
                    }
                }
                else {
                    // Request was not successful
                    // If the onErrorCallback has been set at this point, giver' a call
                    if (this.#onErrorCallback) {
                        this.#onDataCallback = null;
                        this.#onErrorCallback(serverRes.message, response.status, response)
                        this.#onErrorCallback = null;
                    }
                }

                // Update the remaining response status fields that have not been updated yet
                this.#status = serverRes.status;
                this.#httpStatus = response.status;
                this.#msg = serverRes.message;
                this.#rawResponse = response;
            })
            .catch((err) => {
                this.#status = 'error';
                this.#httpStatus = response.status;
                this.#msg = err.message;
                this.#rawResponse = response;
                throw Error(`Received malformed response from server. Trace: ${err.message}`)
            })
    }

    /**
     * @param {string} originUrl
     * @param {string} refreshToken
     * @returns {Promise<string>}
     */
    #makeReauthRequest(originUrl, refreshToken) {
        const url = new URL(`${originUrl}/reauthenticate`);
        const headers = {'Content-Type': 'text/plain'};
        const params = {method: 'POST', headers: headers, body: refreshToken};

        return fetch(url, params)
            .then(response => {

                return response.json()
                    .then(resJson => {

                        const serverRes = HttpServerResponse.from(resJson);
                        if (response.status === 200)
                            return serverRes.data;  // new access token
                        else
                            throw Error(serverRes.message);
                    })
                    .catch(err => {
                        throw err;
                    })
            })
            .catch(err => {
                throw err;
            })
    }

    /**
     * @param {(data: T, rawResponse: Response) => void} callback
     * @returns {HttpApiResponse}
     */
    onData(callback) {
        // Pretty sure this won't ever happen, but just in case, here we are checking the 'status' field to see if
        // the http request has already been completed by the time onData is called on the ApiHttpResponse object by
        // whoever is making the API request. If the 'status' field indicates a successful response, call the
        // provided callback argument; otherwise, set the onDataCallback so that when the request is successfully
        // completed we have a way to notify the caller
        if (this.#status === 'success')
            callback(this.#data, this.#rawResponse)
        else
            this.#onDataCallback = callback;
        return this;
    }

    /**
     * @param {(text: string, code: number|null, rawResponse: Response|null) => void} callback
     * @returns {HttpApiResponse}
     */
    onError(callback) {
        // Pretty sure this won't ever happen, but just in case, here we are checking the 'status' field to see if
        // the http request has already been completed by the time onError is called on the ApiHttpResponse object by
        // whoever is making the API request. If the 'status' field indicates a failed response, call the
        // provided callback argument; otherwise, set the onErrorCallback so that when the request is errors out we
        // have a way to notify the caller
        if (this.#status === 'error')
            callback(this.#msg, this.#httpStatus, this.#rawResponse)
        else
            this.#onErrorCallback = callback;
        return this;
    }
}