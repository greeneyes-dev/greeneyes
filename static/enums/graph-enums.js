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
import {GeelFieldType} from "./geel-field-type.js";

export class GraphEnums extends BaseEnum {
    static Value = class extends BaseEnum.Value { }


    static AutoTrackMode = class extends BaseEnum {
        static Value = class extends GraphEnums.Value {}

        static OFF = new this.Value(0, 'OFF');
        static ZOOM = new this.Value(1, 'ZOM');
        static WIN = new this.Value(2, 'WIN');
        static XWIN = new this.Value(3, 'WIN/OFF');
        static XZOOM = new this.Value(4, 'ZOM/OFF');
        static YWIN = new this.Value(5, 'OFF/WIN');
        static YZOOM = new this.Value(6, 'OFF/ZOM');
        static XWINYZOOM = new this.Value(7, 'WIN/ZOM');
        static XZOOMYWIN = new this.Value(8, 'ZOM/WIN');

    }

    static AxisType = class extends BaseEnum {
        static Value = class extends GraphEnums.Value { }

        static DOMAIN = new this.Value(0);
        static RANGE = new this.Value(1);
    }


    static AxisAlignOpt = class extends BaseEnum {
        static Value = class extends GraphEnums.Value {
            fieldName() { return this.info['fieldName'] }
        }

        static NATURAL = new this.Value(-1, null, null, {fieldName: null});
        static CHANSEQ = new this.Value(...GeelFieldType.CHANSEQ._constructor_args());
        static MSGNO = new this.Value(...GeelFieldType.MSGNO._constructor_args());
        static CHANNEL = new this.Value(...GeelFieldType.CHANNEL._constructor_args());
        static VALUE = new this.Value(...GeelFieldType.$VALUE._constructor_args());
        static TAG = new this.Value(...GeelFieldType.TAG._constructor_args());
        static SOURCE = new this.Value(...GeelFieldType.SOURCE._constructor_args());
        static TIMESTAMP = new this.Value(...GeelFieldType.TIMESTAMP._constructor_args());
    }


    static ScaleType = class extends BaseEnum {
        static Value = class extends GraphEnums.Value {
            get isDiscrete () { return this.info['isDiscrete'] }
            get isContiguous () { return !this.info['isDiscrete'] }
        }

        static LINEAR = new this.Value(0, null, null, {isDiscrete: false});
        static LOG = new this.Value(1, null, null, {isDiscrete: false});
        static TIME = new this.Value(2, null, null, {isDiscrete: false});
        static SYMLOG = new this.Value(3, null, null, {isDiscrete: false});
        static SQRT = new this.Value(4, null, null, {isDiscrete: false});
        static POW = new this.Value(5, null, null, {isDiscrete: false});

        static BAND = new this.Value(6, null, null, {isDiscrete: true});
    }


    static GraphLayoutType = class extends BaseEnum {
        static Value = class extends GraphEnums.Value { }

        static HORIZONTAL = new this.Value(0);
        static VERTICAL = new this.Value(1);
    }


    static BinningMode = class extends BaseEnum {
        static Value = class extends GraphEnums.Value { }

        static STRICT = new this.Value(0);
        static REALTIME = new this.Value(1);
    }


    static BarCompositionType = class extends BaseEnum {
        static Value = class extends GraphEnums.Value { }

        static SINGLET = new this.Value(0);
        static STACKED = new this.Value(1);
        static GROUPED = new this.Value(2);
    }
}

GraphEnums.AutoTrackMode._finalize();  // @protected linter warning: OK
GraphEnums.AxisType._finalize();  // @protected linter warning: OK
GraphEnums.AxisAlignOpt._finalize();  // @protected linter warning: OK
GraphEnums.ScaleType._finalize();  // @protected linter warning: OK
GraphEnums.GraphLayoutType._finalize();  // @protected linter warning: OK
GraphEnums.BinningMode._finalize();  // @protected linter warning: OK
GraphEnums.BarCompositionType._finalize();  // @protected linter warning: OK

GraphEnums._finalize();  // @protected linter warning: OK

