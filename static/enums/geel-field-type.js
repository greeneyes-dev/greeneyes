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

import {BaseEnum} from "../abc/base-enum.js";

export class GeelFieldType extends BaseEnum {

    static Value = class extends BaseEnum.Value {
        /** @returns {string|null} */
        get fieldName() { return this.info['fieldName']; }

        /** @returns {string|null} */
        get subfieldName() { return this.info['subfieldName']; }

        /** @returns {boolean} */
        get isVirtual() { return this.fieldName == null }

        toString() { return this.displayName; }
    }

    static CHANSEQ = new GeelFieldType.Value(0, null, null, {fieldName: 'channel_msg_no'});
    static MSGNO = new GeelFieldType.Value(1, null, null, {fieldName: 'msg_no'});
    static CHANNEL = new GeelFieldType.Value(2, null, null, {fieldName: 'channel'});
    static $VALUE = new GeelFieldType.Value(3, null, null, {fieldName: 'value'});
    static TAG = new GeelFieldType.Value(4, null, null, {fieldName: 'tag'});
    static SOURCE = new GeelFieldType.Value(5, null, null, {fieldName: 'src_id'});
    static TIMESTAMP = new GeelFieldType.Value(6, null, null, {fieldName: 'timestamp'});

    static ATTR = class extends GeelFieldType.Value {

        /** @param {string} attrName */
        constructor(attrName) {
            super(7, `ATTR('${attrName}')`, null, {fieldName: 'attr', subfieldName: attrName});
        }
    }

    static STATE = class extends GeelFieldType.Value {

        /** @param {string} stateName */
        constructor(stateName) {
            super(8, `STATE('${stateName}')`, null, {fieldName: 'modus', subfieldName: stateName});
        }
    }

    static $DIM = class extends GeelFieldType.Value {

        /**
         * @param {''|'<'|'>'|'>='|'<='} rangePrefix
         * @param {number} dimNo (nonzero)
         */
        constructor(rangePrefix, dimNo) {
            if (dimNo === 0) throw new Error('Number value for $DIM GeelFieldType enum cannot be zero');
            const rangeSign = rangePrefix === '>=' ? '≥' : rangePrefix === '<=' ? '≤' : rangePrefix;
            super(9, `$DIM(${rangeSign}${dimNo})`, null, {dimNo: dimNo, rangePrefix: rangePrefix});
        }

        /**
         * (nonzero)
         * @returns {number}
         */
        get dimNo() { return this.info['dimNo']; }

        /** @returns {''|'<'|'>'|'>='|'<='} */
        get rangePrefix() { return this.info['rangePrefix']; }

        /**
         * Computes the start and end dimensions based on the set `dimNo` and `rangePrefix` from the
         * provided number of dimensions. Start and end outputs are index-based (a value from zero to `kDims - 1`)
         * except when the set `dimNo` dictates unsqueezing (when the value of `dimNo` is less than `-kDims`),
         * then a negative value is returned for both start and end. Outputs are capped at `kDims - 1`
         * @param {number} kDims (>= 0)
         * @returns {[number, number]} [start, end]
         */
        dimRangeIn(kDims) {
            /** @type {number} */
            let kf;
            let ki = this.dimNo < 0 ? kDims + this.dimNo : this.dimNo - 1;

            switch (this.rangePrefix) {
                case "": kf = ki; break;
                case "<": ki -= 1; kf = Math.min(ki, 0); break;
                case ">": ki += 1; kf = Math.max(ki, kDims - 1); break;
                case "<=": kf = Math.min(ki, 0); break;
                case ">=": kf = Math.max(ki, kDims - 1); break;
            }

            if (ki > kf) {
                const temp = ki;
                ki = kf;
                kf = temp;
            }

            return [Math.min(ki, Math.max(kDims - 1, 0)), Math.min(kf, Math.max(kDims - 1, 0))];
        }
    }

}

GeelFieldType._finalize();  // @protected linter warning: OK
