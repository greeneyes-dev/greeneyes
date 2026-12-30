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

export class Instance {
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
    iteration;

    /**
     * @type {boolean}
     */
    persistent;

    /**
     * @type {boolean}
     */
    deleted;

    /**
     * @type {Date}
     */
    created;

    /**
     *
     * @constructor
     * @param {number|null} id
     * @param {string} name
     * @param {number|null} iteration
     * @param {boolean} persistent
     * @param {boolean} deleted
     * @param {Date|null} created
     */
    constructor(id, name, iteration, persistent, deleted,  created) {
        this.id = id;
        this.name = name;
        this.iteration = iteration ?? 0;
        this.persistent = persistent;
        this.deleted = deleted;
        this.created = created ?? (new Date()).toISOString();
    }

    /**
     *
     * @param {object} obj
     * @returns {Instance}
     */
    static from(obj) {

        const od = new ObjectDeserializer(obj, 'Instance');

        return new Instance(
            od.decodeField('id', 'number'),
            od.decodeField('name', 'string'),
            od.decodeField('iteration', 'number'),
            od.decodeField('persistent', 'boolean'),
            od.decodeField('deleted', 'boolean'),
            od.decodeField('created', 'date')
        );
    }
}