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

export class HttpServerResponse {
    /**
     * @type {'success'|'error'}
     */
    status;

    /**
     * @type {any|null}
     */
    data;

    /**
     * @type {string|null}
     */
    message;

    /**
     *
     * @constructor
     * @param {'success'|'error'} status
     * @param {any|null} data
     * @param {string|null} message
     */
    constructor(status, data, message) {
        this.status = status;
        this.data = data;
        this.message = message;
    }

    /**
     *
     * @param {object} obj
     * @returns {HttpServerResponse}
     */
    static from(obj) {

        let deserializationErrorMsg = 'Could not deserialize ServerHttpResponse object from provided object. ' +
            'Reason: object is missing "{field_name}" field or "{field_name}" is not a valid {field_type}';

        if (('status' in obj && typeof obj['status'] === "string") === false)
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'status')
                    .replace('{field_type}', 'string')
            );


        if (('message' in obj && typeof obj['message'] === "string") === false)
            if (('data' in obj) === false)
                throw Error(
                    deserializationErrorMsg
                        .replace('{field_name}', 'message/data')
                        .replace('{field_type}', 'string/any')
                );

        return new HttpServerResponse(obj['status'], obj['data'], obj['message']);
    }
}