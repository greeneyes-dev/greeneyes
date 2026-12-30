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

import {estByteSize} from "../utils/__index__.js";
import {GeelFieldType} from "../enums/geel-field-type.js";
import {IGeelTensor} from "../interfaces/i-geel-tensor.js";
import {IMemoryAware} from "../interfaces/i-memory-aware.js";
import {ISerializable} from "../interfaces/i-serializable.js";
import {NdArray} from "../utils/ndarray.js";
import {ObjectDeserializer} from "../utils/object-deserializer.js";
import {uint8ArrayToBase64} from "../utils/encode-decode-ops.js";

/**
 * @implements {IGeelTensor}
 * @implements {IMemoryAware}
 */
export class Datum {
    static #LOCAL_ID_COUNTER = 0;

    static VALUE_TYPE_NULL = 0x0;
    static VALUE_TYPE_STRING = 0x1;
    static VALUE_TYPE_NUMBER = 0x2;
    static VALUE_TYPE_BOOLEAN = 0x3;
    static VALUE_TYPE_DATE = 0x4;
    static VALUE_TYPE_NDARRAY = 0x5;
    static VALUE_TYPE_BYTES = 0x6;
    static VALUE_TYPE_BYTES_IMG_MONO = 0x10;
    static VALUE_TYPE_BYTES_IMG_RGB = 0x11;
    static VALUE_TYPE_BYTES_IMG_RGBA = 0x12;
    static VALUE_TYPE_BYTES_JPEG = 0x13;
    static VALUE_TYPE_BYTES_PNG = 0x14;
    static VALUE_TYPE_BYTES_MP3 = 0x20;
    static VALUE_TYPE_BYTES_WAV = 0x21;
    static VALUE_TYPE_BYTES_MP4 = 0x30;

    /** @type {number|null} */
    id;
    /** @type {string} */
    channel;
    /** @type {number|string|boolean|NdArray|Date|Uint8Array|null} */
    value;
    /** @type {number} */
    value_type;
    /** @type {number|string|boolean|null|Date} */
    tag;
    /** @type {number} */
    tag_type;
    /** @type {number} */
    channel_msg_no;
    /** @type {number} */
    msg_no;
    /** @type {Date} */
    timestamp;
    /** @type {boolean} */
    is_state;
    /** @type {object|null} */
    state;
    /** @type {string} */
    src_id;

    /**
     * @constructor
     * @param {number|null} id
     * @param {string} channel
     * @param {number|string|boolean|NdArray|Date|Uint8Array|null} value
     * @param {number} value_type
     * @param {number|string|boolean|null} tag
     * @param {number} tag_type
     * @param {number} channel_msg_no
     * @param {number} msg_no
     * @param {Date} timestamp
     * @param {boolean} is_state
     * @param {object|null} state
     * @param {string} src_id
     */
    constructor(id, channel, value, value_type, tag, tag_type,
                channel_msg_no, msg_no, timestamp, is_state, state,
                src_id) {
        this.id = id;
        this.channel = channel;
        this.value = value;
        this.value_type = value_type;
        this.tag = tag;
        this.tag_type = tag_type;
        this.channel_msg_no = channel_msg_no;
        this.msg_no = msg_no;
        this.timestamp = timestamp instanceof Date ? timestamp : new Date(timestamp);
        this.is_state = is_state;
        this.state = state;
        this.src_id = src_id;
    }

    /**
     * Lazily generated id that is unique between datums within the same thread (~53 bits of entropy)
     * @returns {number}
     */
    localId() {
        this.__localId = this.__localId ?? Datum.#LOCAL_ID_COUNTER++;
        return this.__localId;
    }

    /**
     * @returns {string}
     */
    toString() {
        return ` - chan<${this.channel}> tag<${this.tag}> src<${this.src_id}> sta<${this.state}> val<${this.value}>`
    }

    /**
     * Returns the value associated with the provided geel field type
     * @param {GeelFieldType.Value} fieldType
     * @returns {unknown|undefined}
     */
    geelFieldValue(fieldType) {
        if (!fieldType || fieldType.isVirtual) return undefined;
        if (!(fieldType.fieldName in this)) return undefined;
        if (!fieldType.subfieldName) return this[fieldType.fieldName];
        if (typeof this[fieldType.fieldName] !== "object") return undefined;
        if (!(fieldType.subfieldName in this[fieldType.fieldName])) return undefined;
        return this[fieldType.fieldName][fieldType.subfieldName];
    }

    /**
     * Minimizes this datum by deleting all fields not listed in retainFields.
     * A field name entry in the provided map can optionally specify nested subfields
     * that ought to also be retained. If the value for a field name has no subfield
     * entries in the provided map, all of its subfields will remain attached (if any)
     * If a field name is not in the map, it will be deleted entirely.
     * @param {Map<string, Set<string>|null>} retainFields
     */
    minimize(retainFields) {
        for (const key of Object.keys(this)) {
            if (!retainFields.has(key))
                delete this[key];

            const selectedSubfields = retainFields.get(key);
            if (selectedSubfields instanceof Set && typeof this[key] === "object") {

                for (const subfield of Object.keys(this[key]))
                    if (!selectedSubfields.has(subfield))
                        delete this[key][subfield];
            }
        }
    }


    /**
     * Marshals this Datum into a compact DJSON-like representation.
     * Each key name is replaced by the hexadecimal representation of its column number.
     * @returns {Object}
     */
    marshal() {
        const obj = {};
        for (const key of Object.keys(this)) {
            const colNo = this.colNoForFieldName(key);
            const hexKey = colNo?.toString(16);
            const val = this[key];
            if (key === '__localId')            obj['_'] = val
            if (colNo === undefined)            continue;
            if (val instanceof Date)            obj[hexKey] = val.toISOString();
            else if (val instanceof Uint8Array) obj[hexKey] = uint8ArrayToBase64(val);
            else if (val instanceof NdArray)    obj[hexKey] = val.serialized();
            else                                obj[hexKey] = val;
        }
        return obj;
    }

    /**
     * Computes the corresponding column number in the database from the provided field name
     * @param {string} fieldName
     * @returns {number|undefined}
     */
    colNoForFieldName(fieldName) {
        const fieldValue = this[fieldName];
        switch (fieldName) {
            case "tag_type": return -2;
            case "value_type": return -1;
            case "id": return 0;
            case "channel": return 1;
            case "value":
                if (typeof fieldValue === "number") return 2;
                if (typeof fieldValue === "boolean") return 3;
                if (typeof fieldValue === "string") return 4;
                if (fieldValue instanceof Uint8Array) return 5;
                if (fieldValue instanceof Date) return 6;
                if (Array.isArray(fieldValue)) return 7;
                return 3;
            case "tag":
                if (typeof fieldValue === "number") return 8;
                if (typeof fieldValue === "boolean") return 9;
                if (typeof fieldValue === "string") return 10;
                if (fieldValue instanceof Date) return 11;
                return 9;
            case "channel_msg_no": return 12;
            case "msg_no": return 13;
            case "timestamp": return 14;
            case "is_state": return 15;
            case "state": return 16
            case "src_id": return 17;
            default: return undefined;
        }
    }

    /**
     * @param {object} obj
     * @returns {Datum}
     * @throws {Error}
     */
    static from(obj) {
        const od = new ObjectDeserializer(obj, 'Datum');
        const valueTypeNum = od.decodeField('value_type', 'number');
        const valueTypeStr = Datum.friendlyValType(Math.min(valueTypeNum, 0x6));
        const tagTypeNum = od.decodeField('tag_type', 'number');
        const tagTypeStr = Datum.friendlyValType(tagTypeNum);

        const newDatum =  new Datum(
            od.decodeField('id', 'number', true),
            od.decodeField('channel', 'string'),
            od.decodeField('value', valueTypeStr, true),
            valueTypeNum,
            od.decodeField('tag', tagTypeStr, true),
            tagTypeNum,
            od.decodeField('channel_msg_no', 'number'),
            od.decodeField('msg_no', 'number'),
            od.decodeField('timestamp', 'date'),
            od.decodeField('is_state', 'boolean'),
            od.decodeField('state', 'object', true),
            od.decodeField('src_id', 'string')
        );

        if ('__localId' in obj) newDatum.__localId = obj.__localId;
        if ('_dimType' in obj) newDatum._dimType = obj._dimType;
        if ('_tensorName' in obj) newDatum._tensorName = obj._tensorName;
        if ('_tensorType' in obj) newDatum._tensorType = obj._tensorType;

        return newDatum;
    }

    /**
     * Unmarshals a compact D-JSON like object back into a Datum instance.
     * Inverse of `marshal()` - restores field names from hex keys.
     * @param {Object} encoded
     * @returns {Datum}
     */
    static unmarshal(encoded) {
        const expanded = {};
        for (const [hexKey, value] of Object.entries(encoded)) {
            const colNo = parseInt(hexKey, 16);
            const field = Datum.fieldNameForColNo(colNo);
            if (field) expanded[field] = value;
            else if (hexKey === '_') expanded.__localId = value;
        }
        return Datum.from(expanded);
    }

    /**
     * Computes the corresponding field name from the provided column number.
     * @param {number} colNo
     * @returns {string | null}
     */
    static fieldNameForColNo(colNo) {
        switch (colNo) {
            case -2: return "tag_type";
            case -1: return "value_type";
            case 0: return "id";
            case 1: return "channel";
            case 2: return "value";
            case 3: return "value";
            case 4: return "value";
            case 5: return "value";
            case 6: return "value";
            case 7: return "value";
            case 8: return "tag";
            case 9: return "tag";
            case 10: return "tag";
            case 11: return "tag";
            case 12: return "channel_msg_no";
            case 13: return "msg_no";
            case 14: return "timestamp";
            case 15: return "is_state";
            case 16: return "state";
            case 17: return "src_id";
            default: return null;
        }
    }

    /**
     * @param {number} rawValTypeInt
     */
    static friendlyValType (rawValTypeInt) {
        switch (rawValTypeInt) {
            case Datum.VALUE_TYPE_NULL: return 'null';
            case Datum.VALUE_TYPE_STRING: return 'string';
            case Datum.VALUE_TYPE_NUMBER: return 'number';
            case Datum.VALUE_TYPE_BOOLEAN: return 'boolean';
            case Datum.VALUE_TYPE_DATE: return 'date';
            case Datum.VALUE_TYPE_NDARRAY: return 'ndarray';
            case Datum.VALUE_TYPE_BYTES: return 'bytes';
            case Datum.VALUE_TYPE_BYTES_IMG_MONO: return 'bytes (image/raw)';
            case Datum.VALUE_TYPE_BYTES_JPEG: return 'bytes (jpeg)';
            case Datum.VALUE_TYPE_BYTES_PNG: return 'bytes (png)';
            case Datum.VALUE_TYPE_BYTES_MP3: return 'bytes (mp3)';
            case Datum.VALUE_TYPE_BYTES_WAV: return 'bytes (wav)';
            case Datum.VALUE_TYPE_BYTES_MP4: return 'bytes (mp4)';
        }
    }

    //region IGeelTensor Interface
    /** @type {GeelFieldType.Value|null}  */
    get dimType () { return this._dimType; }
    /** @param {GeelFieldType.Value|null} newVal */
    set dimType (newVal) { this._dimType = newVal; }
    /** @type {string|any} */
    get tensorName () { return this._tensorName ?? ""; }
    /** @param {string|any} newVal */
    set tensorName (newVal) { this._tensorName = newVal; }
    /** @type {GeelFieldType.Value|null} */
    get tensorType () { return this._tensorType; }
    /** @param {GeelFieldType.Value|null} newVal */
    set tensorType (newVal) { this._tensorType = newVal; }
    tensorPathInfo(idx) { return IGeelTensor.prototype.tensorPathInfo.call(this, idx); }
    annotAddrForTensorAt(idx, ctx) { return IGeelTensor.prototype.annotAddrForTensorAt.call(this, idx, ctx); }
    realAddrForTensorAt(idx, ctx) { return IGeelTensor.prototype.realAddrForTensorAt.call(this, idx, ctx); }
    tensorCtxHash(idx, ctx) { return IGeelTensor.prototype.tensorCtxHash.call(this, idx, ctx); }
    //endregion

    //region IMemoryAware Interface
    estByteSize () {
        let bytes = 32;
        bytes += 16                               // id (number)
        bytes += 32 + this.channel.length * 2     // channel (string)
        bytes += 16;                              // value_type (number)
        bytes += 16;                              // tag_type (number)
        bytes += 16;                              // channel_msg_no (number)
        bytes += 16                               // msg_no (number)
        bytes += 16;                              // timestamp (Date)
        bytes += 16;                              // is_state (boolean)
        bytes += 32 + this.src_id.length * 2;     // src_id (string)
        bytes += 32 + this.tensorName.length * 2; // tensorName (string)
        bytes += 8 + estByteSize(this.value)      // value (unknown)
        bytes += 8 + estByteSize(this.tag)        // tag (unknown)
        bytes += 8 + estByteSize(this.state)      // state (Object)
        bytes += this.__localId != null ? 16 : 0  // __localId (number)
        return bytes;
    }
    //endregion
}

/**
 * @extends Array<Datum>
 * @implements {IGeelTensor}
 */
export class DatumArray extends Array {

    /**
     * DO NOT CALL DIRECTLY (use `.from(...)` instead)
     * @param args
     */
    constructor(...args) {
        super(...args);
    }

    /**
     * @param {Array<Datum>} arr
     * @param {GeelFieldType.Value|null} dimType
     * @param {string} arrName
     * @param {GeelFieldType.Value|null} arrType
     * @returns {DatumArray}
     */
    static from (arr, dimType, arrName, arrType) {
        const newVal = new DatumArray();
        for (const v of arr) newVal.push(v);
        newVal.dimType = dimType;
        newVal.tensorName = arrName;
        newVal.tensorType = arrType;
        return newVal;
    }

    toString() {
        return JSON.stringify([
            `${(this.dimType ?? '') || 'DATA'} array<${this.tensorName || 'nil'}, ${this.tensorType || 'nil'}>`,
            ...this.map(x => (x instanceof DatumArray) ? JSON.parse(x.toString()) : x?.toString())
        ], null, 4)
    }

    reverse() { super.reverse(); return this; }
    sort(...args) { super.sort(...args); return this; }
    fill(...args) { super.fill(...args); return this; }
    slice(...args) { return DatumArray.from(super.slice(...args), this.dimType, this.tensorName, this.tensorType); }
    filter(...args) { return DatumArray.from(super.filter(...args), this.dimType, this.tensorName, this.tensorType); }
    map(...args) { return DatumArray.from(super.map(...args), this.dimType, this.tensorName, this.tensorType); }
    concat(...args) { return DatumArray.from(super.concat(...args), this.dimType, this.tensorName, this.tensorType); }
    flat(...args) { return DatumArray.from(super.flat(...args), this.dimType, this.tensorName, this.tensorType); }
    splice(start, deleteCount, ...items) { return DatumArray.from(super.splice(start, deleteCount, ...items),
        this.dimType, this.tensorName, this.tensorType); }


    //region IGeelTensor Interface
    /** @type {GeelFieldType.Value|null}  */
    get dimType () { return this._dimType; }
    /** @param {GeelFieldType.Value|null} newVal */
    set dimType (newVal) { this._dimType = newVal; }
    /** @type {string|any} */
    get tensorName () { return this._tensorName ?? ""; }
    /** @param {string|any} newVal */
    set tensorName (newVal) { this._tensorName = newVal; }
    /** @type {GeelFieldType.Value|null} */
    get tensorType () { return this._tensorType; }
    /** @param {GeelFieldType.Value|null} newVal */
    set tensorType (newVal) { this._tensorType = newVal; }
    tensorPathInfo(idx) { return IGeelTensor.prototype.tensorPathInfo.call(this, idx); }
    annotAddrForTensorAt(idx, ctx) { return IGeelTensor.prototype.annotAddrForTensorAt.call(this, idx, ctx); }
    realAddrForTensorAt(idx, ctx) { return IGeelTensor.prototype.realAddrForTensorAt.call(this, idx, ctx); }
    tensorCtxHash(idx, ctx) { return IGeelTensor.prototype.tensorCtxHash.call(this, idx, ctx); }
    //endregion
}


