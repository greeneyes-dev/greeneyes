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

export class Project {
    /**
     * @type {number}
     */
    id;

    /**
     * @type {string}
     */
    name;

    /**
     * @type {Date}
     */
    created;

    /**
     *
     * @constructor
     * @param {number|null} id
     * @param {string} name
     * @param {Date|null} created
     */
    constructor(id, name, created) {
        this.id = id;
        this.name = name;
        this.created = created ?? new Date();
    }

    /**
     * @param {object} obj
     * @returns {Project}
     */
    static from(obj) {
        const od = new ObjectDeserializer(obj, 'Project');

        return new Project(
            od.decodeField('id', 'number'),
            od.decodeField('name', 'string'),
            od.decodeField('created', 'date')
        );
    }
}