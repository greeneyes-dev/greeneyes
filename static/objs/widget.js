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

import { SubscriptionInfo } from "../api/ws-server-message.js";

import {ObjectDeserializer} from "../utils/object-deserializer.js";

export class Widget {

    static WIDGET_TYPE_STACK = 0x0;
    static WIDGET_TYPE_TABLE = 0x1;
    static WIDGET_TYPE_LOG = 0x2;
    static WIDGET_TYPE_LINE_GRAPH = 0x3;
    static WIDGET_TYPE_BAR_GRAPH = 0x4;
    static WIDGET_TYPE_HISTOGRAM = 0x5;
    static WIDGET_TYPE_SCATTER_PLOT = 0x6;
    static WIDGET_TYPE_PIE_CHART = 0x7;
    static WIDGET_TYPE_HEAT_MAP = 0x8;
    static WIDGET_TYPE_PICTOGRAPH = 0x9;
    static WIDGET_TYPE_GAUGE = 0xA;
    static WIDGET_TYPE_CAPTURE = 0xB;

    /**
     * @type {number|null}
     */
    id;

    /**
     * @type {number}
     */
    widget_type;

    /**
     * @type {string}
     */
    input_exp;

    /**
     * @type {Array<Array<string>>}
     */
    filters;

    /**
     * @type {number}
     */
    group_id;

    /**
     * @type {number}
     */
    abs_pos;

    /**
     * @type {number}
     */
    rel_pos;

    /**
     * @type {string}
     */
    description;

    /**
     * @type {object}
     */
    settings;

    /**
     * @type {number}
     */
    rel_width;

    /**
     * @type {number}
     */
    rel_height;

    /**
     * @type {number}
     */
    abs_height;

    /**
     * @type {Date}
     */
    created;

    /**
     * @constructor
     * @param {number|null} id
     * @param {number} widget_type
     * @param {string} input_exp
     * @param {Array<Array<string>>} filters
     * @param {number} group_id
     * @param {number} abs_pos
     * @param {number} rel_pos
     * @param {string} description
     * @param {object} settings
     * @param {number} rel_width
     * @param {number} rel_height
     * @param {number} abs_height
     * @param {Date|null} created
     */
    constructor(id, widget_type, input_exp,
                filters, group_id, abs_pos, rel_pos, description,
                settings, rel_width = 0.0, rel_height = 0.0, abs_height,
                created = null) {
        this.id = id;
        this.widget_type = widget_type;
        this.input_exp = input_exp;
        this.filters = filters;
        this.group_id = group_id;
        this.abs_pos = abs_pos;
        this.rel_pos = rel_pos;
        this.description = description;
        this.settings = settings;
        this.rel_width = rel_width;
        this.rel_height = rel_height;
        this.abs_height = abs_height;
        this.created = created ?? new Date();
    }

    /**
     * Returns a user-friendly string that describes the widget type from the raw widget type integer
     * @param {number} rawWidgetTypeInt
     * @returns {string | null}
     */
    static getFriendlyWidgetType (rawWidgetTypeInt) {
        switch (rawWidgetTypeInt) {
            case Widget.WIDGET_TYPE_STACK: return 'Stack';
            case Widget.WIDGET_TYPE_TABLE: return 'Table';
            case Widget.WIDGET_TYPE_LOG: return 'Log';
            case Widget.WIDGET_TYPE_LINE_GRAPH: return 'Line Graph';
            case Widget.WIDGET_TYPE_BAR_GRAPH: return 'Bar Graph';
            case Widget.WIDGET_TYPE_HISTOGRAM: return 'Histogram';
            case Widget.WIDGET_TYPE_SCATTER_PLOT: return 'Scatter Plot';
            case Widget.WIDGET_TYPE_PIE_CHART: return 'Pie Chart';
            case Widget.WIDGET_TYPE_HEAT_MAP: return 'Heat Map';
            case Widget.WIDGET_TYPE_PICTOGRAPH: return 'Pictograph';
            case Widget.WIDGET_TYPE_GAUGE: return 'Gauge';
            case Widget.WIDGET_TYPE_CAPTURE: return 'Capture';
        }
        return null;
    }

    /**
     * @param {object} obj
     * @returns {Widget}
     * @throws {Error} If the object is missing required fields or has invalid types
     */
    static from(obj) {

        const od = new ObjectDeserializer(obj, 'Widget');

        return new Widget(
            od.decodeField('id', 'number'),
            od.decodeField('widget_type', 'number'),
            od.decodeField('input_exp', 'string'),
            od.decodeField('filters', 'object'),
            od.decodeField('group_id', 'number'),
            od.decodeField('abs_pos', 'number'),
            od.decodeField('rel_pos', 'number'),
            od.decodeField('description', 'string'),
            od.decodeField('settings', 'object'),
            od.decodeField('rel_width', 'number'),
            od.decodeField('rel_height', 'number'),
            od.decodeField('abs_height', 'number'),
            od.decodeField('created', 'date')
        );
    }
}
