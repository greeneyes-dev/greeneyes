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

import {BaseInterface} from "../abc/base-interface.js";
import {accessTensor} from "../utils/tensor-ops.js";

import {NdArray} from "../utils/ndarray.js";

/**
 * @interface
 */
export class IGeelTensor extends BaseInterface {
    /**
     * @typedef {Object} IGeelTensorTensorInfo
     * @property {GeelFieldType.Value|null} dimType
     * @property {string} tensorName
     * @property {GeelFieldType.Value|null} tensorType
     */

    /**
     * General name for the dimension that this array belongs to. If this dimension is directly aligned to user data,
     * this field should be an empty string. The value of this field, if not empty, should always be equal to a field
     * name (column name) in Datum, and should always be equal to that of any other adjacent
     * arrays this array may be next to unless it is part of a ragged tensor
     * @type {GeelFieldType.Value|null}
     */
    get dimType () { return this._dimType; }

    /** @param {GeelFieldType.Value|null} newVal */
    set dimType (newVal) { this._dimType = newVal; }

    /**
     * Describes the user named entity that the data in this array is aligned with. For example, if this array
     * consisted of raw data from a single channel, then this field should be equal to the name of that channel.
     * This value of this field should be an empty string if the data in this array is not directly aligned to a user
     * named entity
     * @type {string|any}
     */
    get tensorName () { return this._tensorName ?? ""; }

    /** @param {string|any} newVal */
    set tensorName (newVal) { this._tensorName = newVal; }

    /**
     * Describes the entity type that the data in this array is aligned with. This should always be equal to the field
     * name (in Datum) where the value for `tensorName` was sourced from. This value of this field should be an
     * empty string if the data in this array is not directly aligned to a user named entity (same as `tensorName`)
     * @type {GeelFieldType.Value|null}
     */
    get tensorType () { return this._tensorType; }

    /** @param {GeelFieldType.Value|null} newVal */
    set tensorType (newVal) { this._tensorType = newVal; }

    /**
     * @param {number[]} [idx]
     * @returns {IGeelTensorTensorInfo[] | IGeelTensorTensorInfo}
     */
    tensorPathInfo(idx = null) {
        if (!Array.isArray(this))
            return {dimType: this.dimType, tensorName: this.tensorName, tensorType: this.tensorType};

        /** @type {{dimType: GeelFieldType.Value|null, tensorName: string, tensorType: GeelFieldType.Value|null}[]} */
        let tensorInfoArr = [];
        let curr = this;
        let depth = 0;

        while (Array.isArray(curr) && (idx != null ? depth <= idx.length : true)) {
            tensorInfoArr.push({dimType: curr.dimType, tensorName: curr.tensorName, tensorType: curr.tensorType});
            curr = idx == null ? curr[0] : curr[idx[depth]];
            depth++;
        }

        if ((!Array.isArray(curr)) && (idx != null ? depth <= idx.length : false)) {
            if (tensorInfoArr.length === 0) tensorInfoArr.push({dimType: null, tensorName: "", tensorType: null});
            const iLast = tensorInfoArr.length - 1;
            tensorInfoArr[iLast].tensorName = curr?.tensorName || tensorInfoArr[iLast].tensorName;
            tensorInfoArr[iLast].tensorType = curr?.tensorType ?? tensorInfoArr[iLast].tensorType;
        }

        return tensorInfoArr;
    }

    /**
     * Returns the annotated path name (driven by user data) of the tensor at the specified index.
     * The annotations in the pathname are useful for both debugging/visualizing and preventing
     * user-driven naming collisions during runtime.
     * @param {number[]} idx
     * @param {{tensorPathInfo: IGeelTensorTensorInfo[] | IGeelTensorTensorInfo | null}} [ctx]
     * @param {boolean} [debug=false]
     * @returns {string}
     */
    annotAddrForTensorAt(idx, ctx, debug = false) {
        const tpInfo = ctx?.tensorPathInfo ?? this.tensorPathInfo(idx);

        /** @type {(x: IGeelTensorTensorInfo, k: number) => string} */
        const infoToStr = (x, k) => {
            if (debug) {
                const dimStr = x.dimType ? `[${x.dimType}]` : `[$${k + 1}]`;
                const arrStr = x.tensorType ? `${x.tensorType}("${x.tensorName}")` : `"${x.tensorName}"`;
                return (arrStr + ' ' + dimStr).trim();
            } else {
                const dimStr = x.dimType ? `d${x.dimType.rawValue}` : `$${k + 1}`;
                const arrStr = x.tensorType ? `t${x.tensorType.rawValue}u${x.tensorName}` : `u${x.tensorName}`;
                return (arrStr + ':' + dimStr).trim();
            }
        };

        if (Array.isArray(tpInfo)) {
            return tpInfo
                .reduce((pv, cv, i) => (pv !== '' ? pv + '\u29F8' + infoToStr(cv, i) : infoToStr(cv, i)), '');
        }
        else {
            if (debug) {
                return tpInfo.tensorType
                    ? `${tpInfo.tensorType}("${tpInfo.tensorName}")`
                    : `"${tpInfo.tensorName}"`;
            } else {
                return tpInfo.tensorType
                    ? `t${tpInfo.tensorType.rawValue}u${tpInfo.tensorName}`
                    : `u${tpInfo.tensorName}`;
            }
        }
    }


    /**
     * Returns the real path name (driven by user data) of the tensor at the specified index. This path name
     * consists of only user data with separators and may produce path collisions where the tensor types are
     * different, but tensor names (tensor type value on the base datum) are the same
     * @param {number[]} idx
     * @param {{baseDatum: Datum, tensorPathInfo: IGeelTensorTensorInfo[] | IGeelTensorTensorInfo | null}} [ctx]
     * @returns {string}
     */
    realAddrForTensorAt(idx, ctx) {
        const tpInfo = ctx?.tensorPathInfo ?? this.tensorPathInfo(idx);

        /** @type {Datum|null} */
        let baseDatum = ctx?.baseDatum ?? accessTensor(this, idx);

        if (Array.isArray(baseDatum))
            while (Array.isArray(baseDatum))
                baseDatum = baseDatum[0];

        if (!Array.isArray(tpInfo))
            return baseDatum?.geelFieldValue(tpInfo.tensorType) ?? 0

        return tpInfo
            .slice(0, idx.length)
            .map((x, i) => `${baseDatum?.geelFieldValue?.(x.dimType)
                ?? baseDatum?.geelFieldValue?.(tpInfo[i + 1]?.tensorType)
                ?? idx[i]}`)
            .join('\u29F8');
    }

    /**
     * Returns a unique hash string that is shared among tensors who share the same dim type path
     * and share the same tensor type path
     * @param {number[]} idx
     * @param {{baseDatum: Datum, tensorPathInfo: IGeelTensorTensorInfo[] | IGeelTensorTensorInfo | null}} [ctx]
     * @returns {string}
     */
    tensorCtxHash(idx, ctx) {
        const tpInfo = ctx?.tensorPathInfo ?? this.tensorPathInfo(idx);

        /** @type {Datum|null} */
        let baseDatum = ctx?.baseDatum ?? accessTensor(this, idx);

        if (Array.isArray(baseDatum))
            while (Array.isArray(baseDatum))
                baseDatum = baseDatum[0];

        if (!Array.isArray(tpInfo) || idx.length === 0)
            return "";

        let ctxId = "";

        for (let i = 0; i < tpInfo.length; i++) {
            const info = tpInfo[i];

            if (info.dimType) {
                ctxId += `d${info.dimType.rawValue}`;
            }
            if (info.tensorType) {
                if (baseDatum?.geelFieldValue(info.tensorType) === info.tensorName)
                    ctxId += `t${info.tensorType.rawValue}`
                else
                    ctxId += `u${info.tensorName}`
            }
            if (!info.dimType && !info.tensorType && i !== idx.length - 1) {
                ctxId += idx[i];
            }
        }

        return ctxId;
    }
}