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

import {NdArray} from "./ndarray.js";
import {decodeBytes, decodeDate} from "./encode-decode-ops.js";

export class ObjectDeserializer {

    /**
     * @type {object}
     */
    refObj;

    /**
     * @type {string}
     */
    refName;

    /**
     * @constructor
     * @param {object} refObj
     * @param {string} refName
     */
    constructor(refObj, refName) {
        this.refObj = refObj;
        this.refName = refName;
    }

    /**
     * @param {string} fieldName
     * @param {'string'|'boolean'|'number'|'object'|'array'|'date'|'bytes'|'ndarray'} expectType
     * @param nullable
     * @throws {Error}
     * @returns {unknown}
     */
    decodeField(fieldName, expectType, nullable = false) {

        // Check for existence of field in reference object
        if (!(fieldName in this.refObj))
            throw Error(`Missing '${fieldName}' field in ${this.refName} object (expected: '${expectType}')`);

        const fieldVal = this.refObj[fieldName];

        // Check against null field
        if (fieldVal == null) {
            if (nullable) return null;
            throw Error(`Field '${fieldName}' in ${this.refName} object must not be null (expected: '${expectType}')`);
        }

        // Check against primitive types and plain objects (expected plain objects that is)
        if (typeof fieldVal === expectType)
            return fieldVal

        // Check for stringified objects and arrays
        if ((expectType === 'object' || expectType === 'array') && typeof fieldVal === 'string') {
            try {
                return JSON.parse(fieldVal);
            } catch (e) {
                throw Error(`Field '${fieldName}' in ${this.refName} object is not a valid JSON string 
             (expected: ${expectType})`);
            }
        }

        // Check against arrays
        if (expectType === 'array' && Array.isArray(fieldVal))
            return fieldVal

        // Check against dates
        if (expectType === 'date') {
            try {
                return decodeDate(fieldVal);
            } catch (e) {
                throw Error(`Field '${fieldName}' in ${this.refName} object must be a valid date in the form 
             of an ISO formatted string or unix epoch timestamp`);
            }
        }

        // Check against bytes
        if (expectType === 'bytes') {
            try {
                return decodeBytes(fieldVal);
            } catch (e) {
                throw Error(`Field '${fieldName}' in ${this.refName} object must be byte deserializable in the 
             form of a Base64 encoded string`);
            }
        }

        // Check against ndarrays
        if (expectType === 'ndarray') {
            return NdArray.from(fieldVal)
        }

        throw Error(`Field '${fieldName}' in ${this.refName} object does not match expected type 
        (expected: '${expectType}', actual: '${typeof fieldVal}')`);
    }
}