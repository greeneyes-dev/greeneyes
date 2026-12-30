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

import {ObjectDeserializer} from "../utils/object-deserializer.js";

export class AccessKey {
    static ROLE_TYPE_ADMIN = 0;
    static ROLE_TYPE_READWRITE = 1;
    static ROLE_TYPE_READONLY = 2;

    /**
     * @type {number}
     */
    id;

    /**
     * @type {string}
     */
    name;

    /**
     * @type {number}
     */
    role;

    /**
     * @type {string|null}
     */
    project_scope;

    /**
     * @type {string}
     */
    code;

    /**
     * @type {Date|null}
     */
    expires;

    /**
     * @type {Date}
     */
    created;

    /**
     *
     * @constructor
     * @param {number|null} id
     * @param {string} name
     * @param {number} role
     * @param {string|null} projectScope
     * @param {string} code
     * @param {Date|null} expires
     * @param {Date|null} created
     */
    constructor(id, name, role, projectScope, code, expires, created) {
        this.id = id;
        this.name = name;
        this.role = role;
        this.project_scope = projectScope;
        this.code = code;
        this.expires = expires
        this.created = created ?? (new Date()).toISOString();
    }

    get roleFriendly() {
        if (this.role === AccessKey.ROLE_TYPE_ADMIN) return 'admin';
        if (this.role === AccessKey.ROLE_TYPE_READWRITE) return 'read-write';
        if (this.role === AccessKey.ROLE_TYPE_READONLY) return 'read-only';
        return null;
    }

    get expiresFriendly() {
        if (this.expires == null) return 'never';
        if (this.expires <= new Date()) return 'expired';
        return this.expires.timeUntil();
    }

    get codeFriendly() {
        return this.code.substring(0, 8) + " (...)";
    }

    get projectScopeFriendly() {
        return this.project_scope ?? '*';
    }

    /**
     *
     * @param {object} obj
     * @returns {AccessKey}
     */
    static from(obj) {

        const od = new ObjectDeserializer(obj, 'AccessKey');

        return new AccessKey(
            od.decodeField('id', 'number'),
            od.decodeField('name', 'string'),
            od.decodeField('role', 'number'),
            od.decodeField('project_scope', 'string', true),
            od.decodeField('code', 'string'),
            od.decodeField('expires', 'date', true),
            od.decodeField('created', 'date')
        );
    }
}