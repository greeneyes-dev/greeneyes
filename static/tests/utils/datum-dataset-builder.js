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

import {Datum} from "../../objs/datum.js";
import {NdArray} from "../../utils/ndarray.js";

/**
 * @typedef {Object} DatumDatasetBuilderDatumProperties
 * @property {number|null}         [id]
 * @property {string}         [channel]
 * @property {number|string|boolean|NdArray|Date|Uint8Array|null} value
 * @property {number|string|boolean|Date|null} tag
 * @property {number}         [channel_msg_no]
 * @property {number}         [msg_no]
 * @property {Date}           [timestamp]
 * @property {boolean}        [is_state]
 * @property {object|null}    [state]
 * @property {string}         [src_id]
 * @property {Object.<string, unknown>} [attrs]
 */
export class DatumDatasetBuilder {

    /** @type {Map<string, Datum[]>} */
    #channels;

    /** @type {number} */
    #size;

    /** @type {DatumDatasetBuilderDatumProperties} */
    #customTemplate;

    /** @type {Datum[]} */
    get buffer () { return [...this.#channels.values()].flatMap(arr => arr); }

    /** @type {number} */
    get size() { return this.#size }

    constructor() {
       this.#channels = new Map();
       this.#size = 0;
       this.#customTemplate = {};
    }

    /**
     * @param {DatumDatasetBuilderDatumProperties} template
     * @returns {DatumDatasetBuilder}
     */
    setTemplate(template) {
        this.#customTemplate = template;
        return this;
    }

    /**
     * @param {number} count
     * @param {string|null} [channel]
     * @param {(datum: Datum, i: number) => void} [mutationHook]
     * @returns {DatumDatasetBuilder}
     */
    addDatums(count, channel=null, mutationHook=null) {
        for (let i = 0; i < count; i++) {
            const datum = this.#makeDatum(this.#activeTemplate());
            datum.channel = channel || datum.channel;
            datum.channel_msg_no = this.#channels.get(datum.channel)?.length ?? 0;
            mutationHook?.(datum, i);

            if (this.#channels.has(datum.channel))
                this.#channels.get(datum.channel).push(datum);
            else
                this.#channels.set(datum.channel, [datum]);

            this.#size++;
        }
        return this;
    }

    /**
     * @param {string} channel
     * @returns {Datum[]}
     */
    channel(channel) {
        return this.#channels.get(channel) ?? [];
    }

    /**
     * @param {DatumDatasetBuilderDatumProperties} template
     * @returns {Datum}
     */
    #makeDatum(template) {
        const valueType = (() => {
            const v = template.value;
            switch (true) {
                case typeof v === 'number': return Datum.VALUE_TYPE_NUMBER;
                case typeof v === 'string': return Datum.VALUE_TYPE_STRING;
                case typeof v === 'boolean': return Datum.VALUE_TYPE_BOOLEAN;
                case v instanceof Date: return Datum.VALUE_TYPE_DATE;
                case v instanceof NdArray: return Datum.VALUE_TYPE_NDARRAY;
                case v instanceof Uint8Array: return Datum.VALUE_TYPE_BYTES;
                case v === null: return Datum.VALUE_TYPE_NULL;
                default: return Datum.VALUE_TYPE_NULL;
            }
        })();
        const tagType = (() => {
            const v = template.tag;
            switch (true) {
                case typeof v === 'number': return Datum.VALUE_TYPE_NUMBER;
                case typeof v === 'string': return Datum.VALUE_TYPE_STRING;
                case typeof v === 'boolean': return Datum.VALUE_TYPE_BOOLEAN;
                case v instanceof Date: return Datum.VALUE_TYPE_DATE;
                case v === null: return Datum.VALUE_TYPE_NULL;
                default: return Datum.VALUE_TYPE_NULL;
            }
        })();

        return Datum.from({...template, tag_type: tagType, value_type: valueType });
    }

    /**
     * @returns {DatumDatasetBuilderDatumProperties}
     */
    #activeTemplate() {
        return {...this.#defaultTemplate(), ...structuredClone(this.#customTemplate)};
    }

    /**
     * @returns {DatumDatasetBuilderDatumProperties}
     */
    #defaultTemplate() {
        return {
            id: null,
            channel: "test-chan",
            value: Math.floor(Math.random() * 1000),
            value_type: Datum.VALUE_TYPE_NUMBER,
            tag: null,
            tag_type: Datum.VALUE_TYPE_NULL,
            channel_msg_no: this.#channels.get("test-chan")?.length ?? 0,
            msg_no: this.#size,
            timestamp: new Date(),
            is_state: false,
            state: null,
            src_id: "test-src",
            attrs: {},
        }
    }
}
