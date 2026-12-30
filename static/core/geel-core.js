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
import {Datum, DatumArray} from "../objs/datum.js";
import {accessTensor, reduceTensor, mapTensor, tensorShape, broadcastTensors, traverseRaggedTensorDF, transposeTensor,
    updateTensor, tensorShapeInfo, traceTensorShape} from "../utils/tensor-ops.js";
import "../utils/extensions.js";
import {decodeRawImage} from "../utils/encode-decode-ops.js";
import {TeletypeController} from "../coordinators/teletype-controller.js";
import {GeelFieldType} from "../enums/geel-field-type.js";
import {NdArray} from "../utils/ndarray.js";
import {SpatialNdArray} from "../utils/spatial-ndarray.js";


export class GeelException extends Error {
    static SEVERITY_TYPE_ERROR = 0x0;
    static SEVERITY_TYPE_WARNING = 0x1;
    static SEVERITY_TYPE_INFO = 0x2;

    /**
     * @constructor
     * @param {string} [message='']
     * @param {number} [severity=0]
     * @param {[number, number] | null} [locale=null]
     * @param {string} [help='']
     */
    constructor(message = "", severity = 0, locale = null, help = '') {
        super(message);
        this.message = message;
        this.severity = severity;
        this.locale = locale;
        this.help = help;
    }
}



export class GeelCore {
    /**
     * @typedef {DatumArray<Datum | TelemetryDataTensor> | Datum} TelemetryDataTensor
     */
    /**
     * @callback ExpressionInferenceFn
     * @param {number} callNo
     * @param {Array<TelemetryDataTensor | unknown>} args
     * @returns {TelemetryDataTensor | unknown}
     */
    /**
     * @typedef {object} ExpressionFunctionContext
     * @property {Array<Array<string>>} filters
     * @property {Map<number, object>} cacheLedger
     */
    /**
     * @typedef {object} ExpressionFunctionResult
     * @property {TelemetryDataTensor | unknown} testOutput
     * @property {ExpressionInferenceFn} inferenceFn
     */
    /**
     * @callback ExpressionFunction
     * @param {ExpressionFunctionContext} context
     * @param {Array<TelemetryDataTensor | unknown>} testArgs
     * @returns {ExpressionFunctionResult}
     * @throws
     */
    /**
     * @typedef {object} ParsedExpressionComponents
     * @property {string[]} resolvedCalls
     * @property {unknown[][]} resolvedVars
     * @property {number[][]} resolvedPositions
     * @property {"string"|"number"|"function"|"unknown"|"channel"} resolvedTypes
     */

    static #Utilities = {
        /**
         * Re-organizes argument inputs into a matrix where each row represents a column value in the database for
         * Datum
         * @param {ExpressionFunctionContext} context
         * @param {GeelFieldType.Value} colType
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        colVars(context, colType, testArgs) {

            const opName = (() => {
                switch (true) {
                    case colType.equals(GeelFieldType.CHANSEQ): return "SEQVARS";
                    case colType.equals(GeelFieldType.MSGNO): return "MSGVARS";
                    case colType.equals(GeelFieldType.CHANNEL): return "CHANVARS";
                    case colType.equals(GeelFieldType.$VALUE): return "VALVARS";
                    case colType.equals(GeelFieldType.TAG): return "TAGVARS";
                    case colType.equals(GeelFieldType.SOURCE): return "SRCVARS";
                    case colType.equals(GeelFieldType.TIMESTAMP): return "TIMEVARS";
                    case colType.equals(GeelFieldType.ATTR): return "ATTRVARS";
                    case colType.equals(GeelFieldType.STATE): return "STAVARS";
                }
            })();

            if (testArgs.length < 1) throw new GeelException(`${opName} requires one or more arguments`);

            /** @type {string} */
            let testArgsAlignment;

            for (let i = 0; i < testArgs.length; i++) {

                // Ensure there are no constants that were provided as arguments - everything should be an instance of
                // Datum
                const [testArgShape, testArgRaggedDims] = tensorShapeInfo(testArgs[i]);

                // Ensure this tensor has not been ragged
                if (!testArgRaggedDims.slice(0, -1).every(x => x === false))
                    throw new GeelException(`Cannot apply ${opName} to variables that have ragged dimensions (see argument`
                        + ` #${i + 1})`);

                const testArgBase = accessTensor(testArgs[i], testArgShape.map(x => 0));

                if (!(testArgBase instanceof Datum))
                    throw new GeelException(`Arguments for ${opName} must not contain constants (see argument #${i + 1})`)

                // TODO: re-evaluate below, commented-out exception
                if (testArgShape.length === 0 && testArgs.length === 1)
                    void 0;
                    //throw new GeelException(`Cannot apply ${opName} to a scalar`)

                // Ensure column is a hashable type
                const testColVal = testArgBase[colType.fieldName][colType.subfieldName] ?? testArgBase[colType.fieldName];

                if (['string', 'number', 'boolean'].includes(typeof testColVal) === false)
                    throw new GeelException(`Cannot apply ${opName} to channel data that contains`
                        + ` ${(testColVal?.constructor) ?? typeof testColVal} types`
                        + ` (see argument #${i + 1})`)

                // Inspect dimension alignment of this test arg to make sure it is:
                // 1) consistent with the other test args
                // 2) not already aligned to the specified/provided dimension/column
                const thisTestArgAlignment = testArgs[i] instanceof DatumArray
                    ? testArgs[i].tensorPathInfo().map(x => x.dimType?.toString()).join(', ')
                    : testArgs[i].tensorName;

                testArgsAlignment = testArgsAlignment == null ? thisTestArgAlignment : testArgsAlignment;

                if (thisTestArgAlignment !== testArgsAlignment)
                    throw new GeelException(`Two or more arguments in ${opName} were found to be aligned to different dimensions.`
                        + ` This is illegal (see arguments #${i} [dims: ${testArgsAlignment || 'UNSPECIFIED'}] and`
                        + ` #${i + 1} [dims: ${thisTestArgAlignment || 'UNSPECIFIED'}])`);

                if (thisTestArgAlignment.split(', ').includes(colType.toString()))
                    throw new GeelException(`Argument #${i + 1} in ${opName} has already been aligned to the ${colType} dimension`);
            }

            /** @type {ExpressionInferenceFn} */
            const inferenceFn = (callNo, args) => {

                // Since, at this point, there will either be only one argument, or multiple arguments aligned to the
                // exact same dimensions, just peek the first argument to get current dimensions blueprint to follow
                const dimsBp = args[0] instanceof DatumArray
                    ? args[0].tensorPathInfo().map(x => x.dimType)
                    : [];
                dimsBp.unshift(colType);

                // Create output tensor to collect new variables under with a dimension type equal to the
                // new column name, then flat dump all telemetry data elements found in args into it
                const outputTensor = DatumArray.from([], colType, '', null);
                traverseRaggedTensorDF(args, el => outputTensor.push(el))

                // If input tensor contains no elements, just wrap the output tensor with the newly added dim around
                // the input tensor and return an empty tensor
                if (outputTensor.length === 0) {
                    outputTensor.push(...args);
                    return outputTensor
                }

                // Iterate through column names in dimensions blueprint
                for (let i = 0; i < dimsBp.length; i++) {
                    const currColType = dimsBp[i];

                    // If this entry in the column blueprint is empty, it means this dimension is unspecified which
                    // really just means the data in this dimension is aligned to a user named entity like the name of
                    // a channel, or the name of a tag, etc. rather than the actual name of a column like 'channel'
                    // and can just be safely ignored
                    if (!currColType) {
                        dimsBp.splice(i, 1); i--; continue;
                    }

                    // Define a column map for grouping data together with the same column value
                    /** @type {Map<string, DatumArray>} */
                    let colMap = new Map();

                    // Define a function that creates a new array for a new group of data with the same tensorName values
                    /** @type {(telData: Datum) => DatumArray<Datum>} */
                    const createColValGroup = (telData) =>
                        DatumArray.from(
                            [telData],
                            dimsBp[i + 1] ?? null,
                            telData[currColType.fieldName][currColType.subfieldName] ?? telData[currColType.fieldName],
                            currColType);

                    // Begin iterating through tensor to gather column groups
                    traverseRaggedTensorDF(outputTensor, (el, idx, parentRef) => {

                        // Get column value for this element under the current column name
                        const elColVal = el[currColType.fieldName][currColType.subfieldName] ?? el[currColType.fieldName];

                        // Here's where we use column map to figure out if there is a group already created for this
                        // element with its column value and update the column map with this element accordingly
                        if (colMap.has(elColVal))
                            colMap.get(elColVal).push(el);
                        else
                            colMap.set(elColVal, createColValGroup(el));

                        // If we have reached the end of this innermost array, we should clear its contents, and dump
                        // the results stored in the colMap into it, thus creating a new inner dimension for this
                        // current column
                        if (idx[idx.length - 1] >= parentRef.length - 1) {
                            parentRef.splice(0, parentRef.length);
                            for (const colValGroup of colMap.values()) parentRef.push(colValGroup)
                            colMap.clear();
                            return -1;
                        }
                    });
                }

                return outputTensor
            }

            return {
                testOutput: inferenceFn(null, testArgs
                    .map(x => GeelCore.#Utilities.cloneTelemetryDataTensor(x))),
                inferenceFn
            }
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {'depth-first'|'breadth-first'} aggType
         * @param {'any'|'comparable'|'numeric'|'hashable'} valConstraint
         * @param {string} opName
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {{testOutput: TelemetryDataTensor, shouldApplyCaching: boolean}}
         * @throws
         */
        preflightAggOp(context, aggType, valConstraint, opName, testArgs) {

            if (testArgs.length !== 1 || testArgs[0] === undefined)
                throw new GeelException(`${opName} requires exactly one argument`);

            if (!Array.isArray(testArgs[0]) && !NdArray.isArray(testArgs[0]?.value))
                throw new GeelException(`(${opName}) Cannot aggregate a scalar value`);

            const [testShape, testRaggedDims] = tensorShapeInfo(testArgs[0]);

            // TODO: recheck this condition
            if (!testRaggedDims.slice(0, -1).every(x => x === false))
                if (aggType !== 'breadth-first')
                    void 0
                    //throw new GeelException(`Cannot apply ${opName} function to ragged tensor`)

            const firstScalIdx = testShape.map(x => 0);
            const testBase = accessTensor(testArgs[0], firstScalIdx);
            const testBaseType = testBase.value_type;
            const testDimsInfo = testArgs[0] instanceof DatumArray
                ? testArgs[0].tensorPathInfo().filter(x => x.dimType != null)
                : []

            traverseRaggedTensorDF(testArgs[0], (testEl) => {
                if (testEl.value_type !== testBaseType && valConstraint !== 'any')
                    throw new GeelException(`Found multiple value types in argument passed to ${opName} function (${testBaseType}`
                        + ` and ${testEl?.friendlyValueType}). This is illegal`)
            })

            if (testBaseType == null)
                throw new GeelException(`(${opName}) Channel data not found`);

            if (valConstraint === 'comparable')
                if (testBaseType >= Datum.VALUE_TYPE_BYTES)
                    throw new GeelException(`Cannot apply ${opName} function to byte types`);

            if (valConstraint === 'numeric')
                if (testBaseType !== Datum.VALUE_TYPE_NUMBER && testBaseType !== Datum.VALUE_TYPE_NDARRAY)
                    throw new GeelException(`Cannot apply ${opName} function to a non-numeric type`);

            if (valConstraint === 'hashable')
                if (testBaseType === Datum.VALUE_TYPE_NDARRAY)
                    throw new GeelException(`Cannot apply ${opName} function to tensor types`);

            const willApplyAggregationToValue = aggType === 'breadth-first'
                ? NdArray.isArray(testBase?.value) && testShape.length === 0
                : NdArray.isArray(testBase?.value) && testBase?.value.length > 0;  // depth-first

            // For depth-first aggregation functions, caching should only be applied if the last dimension is the
            // 'data' dimension (a.k.a dim type = empty string <''>). For breadth-first, we check for the same, but in
            // the first dimension instead of the last. However, if the data dimension contains tensor values, don't
            // apply caching
            // const shouldApplyCaching = aggType === 'breadth-first'
            //     ? (testDimsInfo[0] ?? [])[0] === '' && !willApplyAggregationToValue
            //     : (testDimsInfo[testDimsInfo.length - 1] ?? [])[0] === '' && !willApplyAggregationToValue;  // depth-first

            const shouldApplyCaching = aggType === 'breadth-first'
                ? testShape.length === 1 && !willApplyAggregationToValue
                : testArgs[0].dimType == null && testArgs[0].tensorType != null && !willApplyAggregationToValue;  // depth-first

            return { testOutput: null, shouldApplyCaching }

            // TODO: remove when you're sure you don't need
            // if (aggType === 'depth-first') {
            //     if (NdArray.isArray(testBase.value))
            //         return {
            //             testOutput: mapTensor(testArgs[0], (t) => {
            //                 t.value = t.value.reduce(pv => pv)
            //                 if (!NdArray.isArray(t.value)) t.value_type = Datum.VALUE_TYPE_NUMBER
            //                 return t;
            //             }),
            //             shouldApplyCaching
            //         };
            //     else
            //         return {
            //             testOutput: reduceTensor(testArgs[0], (pv) => pv),
            //             shouldApplyCaching
            //         };
            // }
            //
            // if (aggType === 'breadth-first') {
            //
            //     if (Array.isArray(testArgs[0]))
            //         return {testOutput: testArgs[0][0], shouldApplyCaching};
            //     else
            //         return {
            //             testOutput: mapTensor(testArgs[0], (t) => {
            //                 t.value = t.value.get(0);
            //                 if (!NdArray.isArray(t.value)) t.value_type = Datum.VALUE_TYPE_NUMBER
            //                 return t
            //             }),
            //             shouldApplyCaching
            //         };
            // }

            throw new GeelException('Unknown aggregation type found')
        },

        /**
         * Breadth first aggregation operation
         * @param {(pv: Tensor, cv: Tensor, ci: number, arr: Tensor) => Tensor} reduceFn
         * @param {(el: Tensor) => Tensor} irreducibleFn
         * @param {(tdt: TelemetryDataTensor, callNo: number) => TelemetryDataTensor} applyCacheFn
         * @returns {ExpressionInferenceFn}
         * @throws
         */
        bfAggOp(reduceFn, irreducibleFn, applyCacheFn) {

            return (callNo, args) => {

                const data = args[0];
                const dataShape = tensorShape(data);
                const baseData = accessTensor(data, dataShape.map(x => 0));
                const shouldApplyAggToDataValue = NdArray.isArray(baseData?.value) && dataShape.length === 0;

                if (shouldApplyAggToDataValue) {
                    /** @type {NdArray} */
                    data.value;

                    if (data.value.length <= 1) {
                        data.value = irreducibleFn(data);
                        return data
                    }

                    let temp = data.value;
                    let prev = temp.get(0);

                    for (let i = 1; i < data.value.length; i++) {
                        temp = reduceFn(prev, data.value.get(i), i, data.value);
                        prev = temp;
                    }

                    data.value = temp;
                    if (!NdArray.isArray(data.value)) data.value_type = Datum.VALUE_TYPE_NUMBER;
                    return data
                }

                if ((data.length ?? 0) <= 1) {
                    const agg = applyCacheFn(irreducibleFn(data), callNo);
                    if (!agg) return data;
                    agg.tensorName = data.tensorName;
                    agg.tensorType = data.tensorType;
                    return agg
                }

                let temp = data;
                let prev = temp[0];

                for (let i = 1; i < data.length; i++) {
                    temp = reduceFn(prev, data[i], i, data);
                    prev = temp;
                }

                return applyCacheFn(temp, callNo)
            }
        },

        /**
         * Depth first aggregation operation
         * @param {(pv: Tensor, cv: Tensor, ci: number, arr: Tensor, ti: number[]) => Tensor} reduceFn
         * @param {(el: Tensor, arr: Tensor) => Tensor} irreducibleFn
         * @param {(aggregated: TelemetryDataTensor) => TelemetryDataTensor} applyCacheFn
         * @returns {ExpressionInferenceFn}
         * @throws
         */
        dfAggOp(reduceFn, irreducibleFn, applyCacheFn) {

            return (callNo, args) => {
                const data = args[0];
                const dataShape = tensorShape(data);
                const baseData = accessTensor(data, dataShape.map(x => 0));
                const shouldApplyAggToDataValue = NdArray.isArray(baseData?.value) && baseData?.value.length > 0;

                if (shouldApplyAggToDataValue) {
                    return mapTensor(data, (tdt, _, parentRef) => {

                        /** @type {NdArray} */
                        let ndArr = tdt.value;
                        let isIrreducible = true;

                        let tensor = ndArr.reduce((p, c, i, a, ti) => {
                            isIrreducible = false;
                            return reduceFn(p, c, i, a, ti)
                        });

                        if (isIrreducible)
                            tensor = irreducibleFn(tensor, parentRef)

                        tdt.value = tensor;
                        if (!NdArray.isArray(tdt.value)) tdt.value_type = Datum.VALUE_TYPE_NUMBER;

                        return tdt;
                    });
                }

                // Check for irreducibility
                traverseRaggedTensorDF(data, (el, _, parentRef) => {
                    if (parentRef.length <= 1)
                        mapTensor(parentRef, x => {
                            let y = irreducibleFn(x, parentRef);
                            y.tensorName = parentRef.tensorName;
                            y.tensorType = parentRef.tensorType;
                            return y;
                        });
                    return -1;
                })

                let aggregated = reduceTensor(data, (p, c, i, a, ti) => {
                    const reduced = reduceFn(p, c, i, a, ti);
                    reduced.tensorName = a.tensorName;
                    reduced.tensorType = a.tensorType;
                    return reduced
                });

                aggregated = applyCacheFn(aggregated);

                return aggregated
            }
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {'ADD'|'SUB'|'MUL'|'DIV'|'MOD'|'POW'|'ROOT'|'LOG'} opType
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        binaryMathOp(context, opType, testArgs) {
            if (testArgs.length !== 2)
                throw new GeelException(`${opType} requires exactly two arguments`);

            let testOutput;

            for (let i = 0; i < testArgs.length; i++) {

                const testArgShape = tensorShape(testArgs[i]);
                const testArgBase = accessTensor(testArgs[i], testArgShape.map(x => 0));

                if (testArgBase.value_type !== Datum.VALUE_TYPE_NUMBER)
                    if (testArgBase.value_type !== Datum.VALUE_TYPE_NDARRAY)
                        if (typeof testArgBase !== 'number')
                            if (GeelCore.#Utilities.mathConst(`${testArgBase}`) == null)
                                throw new GeelException(`Cannot apply ${opType} function to a non-numeric type`
                                    + `(see argument #${i + 1})`);

                if (testOutput == null && (testArgBase instanceof Datum))
                    testOutput = testArgs[i];
            }

            if (testOutput == null)
                throw new GeelException(`${opType} must contain at least one argument that is not a constant`)

            // Test to ensure broadcasting can be performed between the two input tensors
            try {
                const [testT1, testT2] = broadcastTensors(structuredClone(testArgs[0]), structuredClone(testArgs[1]));

                mapTensor(testT1, (e1, idx) => {
                    const e2 = accessTensor(testT2, idx)
                    return NdArray.broadcast(e1.value ?? e1, e2.value ?? e2, (t1, t2) => t1)
                })
            }
            catch (e) {
                throw new GeelException(`(${opType}) ${e.message}`);
            }

            // Below will throw if one of the test arguments is a constant which is what we want
            let gateInferenceFn;
            try { gateInferenceFn = GeelCore.#Functions.gate(context, testArgs).inferenceFn; }
            catch (e) { gateInferenceFn = null; }

            const inferenceFn = (callNo, args) => {
                if (gateInferenceFn) args = gateInferenceFn(callNo, args);

                for (let i = 0; i < args.length; i++)
                    if (typeof args[i] === 'string')
                        args[i] = GeelCore.#Utilities.mathConst(args[i])

                let [t1, t2] = [args[0], args[1]];
                const [s1, s2] = [tensorShape(t1), tensorShape(t2)]

                try { [t1, t2] = broadcastTensors(args[0], args[1]); }
                catch (e) {
                    // This logic should really only be invoked when an aggregation function is applied that should
                    // return a scalar, but actually returns an empty array because it has no data to work with
                    const t = s2.length > s1.length ? t2 : t1;
                    return mapTensor(t, el => {
                        el.value = Number.NaN;
                        return el;
                    })
                }

                let flipOp = false;

                if (s2.length > s1.length) {
                    const temp = t1;
                    t1 = t2;
                    t2 = temp;
                    flipOp = true;
                }

                return mapTensor(t1, (t1El, idx) => {
                    let t2El = accessTensor(t2, idx);

                    if (!(t1El instanceof Datum) && (t2El instanceof Datum)) {
                        const temp = t1El;
                        t1El = t2El;
                        t2El = temp;
                        flipOp = true;
                    }

                    const [t1ElVal, t2ElVal] = [(t1El?.value) ?? t1El, (t2El?.value) ?? t2El];

                    const valOpRes = NdArray.broadcast(t1ElVal, t2ElVal, (x, y) => {
                        switch (opType) {
                            case "ADD": return x + y;
                            case "SUB": return flipOp ? y - x : x - y;
                            case "MUL": return x * y;
                            case "DIV": return flipOp ? y / x : x / y;
                            case "MOD": return flipOp ? y % x : x % y;
                            case "POW": return flipOp ? Math.pow(y, x) : Math.pow(x, y);
                            case "ROOT": return flipOp ? y ** (1 / x) : x ** (1 / y);
                            case "LOG": return flipOp ? Math.log10(y) / Math.log10(x) : Math.log10(x) / Math.log10(y);
                        }
                    })

                    if (t1El instanceof Datum) t1El.value = valOpRes;
                    else t1El = valOpRes;
                    return t1El;
                })
            }

            return {testOutput, inferenceFn};
        },

        /**
         * (unary math op that may have a constant)
         * @param {ExpressionFunctionContext} context
         * @param {'ABS'|'SIN'|'COS'|'TAN'|'SINH'|'COSH'|'TANH'
         *         |'ASIN'|'ACOS'|'ATAN'|'ASINH'|'ACOSH'|'ATANH'} opType
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        unaryMathOp(context, opType, testArgs) {
            if (testArgs.length !== 1)
                throw new GeelException(`${opType} requires exactly one argument`);

            const testArgShape = tensorShape(testArgs[0]);
            const testArgBase = accessTensor(testArgs[0], testArgShape.map(x => 0));

            if (!(testArgBase instanceof Datum))
                throw new GeelException(`Cannot apply ${opType} function to a constant`);

            if (testArgBase.value_type !== Datum.VALUE_TYPE_NUMBER)
                if (testArgBase.value_type !== Datum.VALUE_TYPE_NDARRAY)
                    throw new GeelException(`Cannot apply ${opType} function to a non-numeric type`);

            const inferenceFn = (callNo, args) => {

                return mapTensor(args[0], (td, idx) => {

                    const op = (x) => {
                        switch (opType) {
                            case "ABS": return Math.abs(x);
                            case "SIN": return Math.sin(x);
                            case "COS": return Math.cos(x);
                            case "TAN": return Math.tan(x);
                            case "SINH": return Math.sinh(x);
                            case "COSH": return Math.cosh(x);
                            case "TANH": return Math.tanh(x);
                            case "ASIN": return Math.asin(x);
                            case "ACOS": return Math.acos(x);
                            case "ATAN": return Math.atan(x);
                            case "ASINH": return Math.asinh(x);
                            case "ACOSH": return Math.acosh(x);
                            case "ATANH": return Math.atanh(x);
                        }
                    }

                    if (td.value instanceof NdArray) td.value = td.value.map(x => op(x));
                    else td.value = op(td.value);

                    return td;
                })
            }

            return {testOutput: testArgs[0], inferenceFn};
        },

        /**
         * @param {string} constName
         * @returns {number | null}
         */
        mathConst (constName) {
            constName = constName.trim().toLowerCase();

            switch (constName) {
                case "pi":
                case "π":
                    return Math.PI; // Pi (π)

                case "e":
                    return Math.E; // Euler's Number (e)

                case "phi":
                case "φ":
                case "gr":
                    return (1 + Math.sqrt(5)) / 2; // Golden Ratio (φ)

                case "i":
                    return NaN; // Imaginary Unit (i)

                case "feigenbaum delta":
                case "delta":
                case "δ":
                    return 4.669201609102990; // Feigenbaum's delta constant

                case "feigenbaum alpha":
                case "alpha":
                case "α":
                    return 2.502907875095892; // Feigenbaum's alpha constant

                case "apery":
                case "zeta3":
                    return 1.202056903159594; // Apéry’s Constant (ζ(3))

                case "gamma":
                case "em":
                case "γ":
                    return 0.5772156649015329; // Euler-Mascheroni Constant (γ)

                case "sqrt2":
                case "rt2":
                    return Math.SQRT2; // Square Root of 2 (√2)

                case "sqrt3":
                case "rt3":
                    return Math.sqrt(3); // Square Root of 3 (√3)

                case "catalan":
                case "g":
                    return 0.915965594177219; // Catalan’s Constant (G)

                case "ln2":
                    return Math.LN2; // Natural Log of 2 (ln(2))

                case "ln10":
                    return Math.LN10; // Natural Log of 10 (ln(10))

                case "zeta2":
                    return Math.PI ** 2 / 6; // Riemann Zeta Function at 2 (ζ(2))

                default:
                    return null;
            }
        },

        /**
         * Creates a separate copy of a tensor that contains telemetry data
         * @param {TelemetryDataTensor} tensor
         * @returns {TelemetryDataTensor}
         */
        cloneTelemetryDataTensor (tensor) {

            if (!Array.isArray(tensor)) {
                if (!(tensor instanceof Datum)) return tensor;
                const cloned = Datum.from(tensor);
                if (NdArray.isArray(cloned.value)) cloned.value = NdArray.from(cloned.value);
                return cloned
            }

            const cloned = DatumArray.from(tensor, tensor.dimType, tensor.tensorName, tensor.tensorType);
            const visitQueue = [[]];

            while (visitQueue.length > 0) {
                let currIdx = visitQueue.pop();
                let curr = cloned;

                for (let i = 0; i < currIdx.length; i++)
                    curr = curr == null ? null : curr[currIdx[i]];

                if (curr instanceof DatumArray) {
                    if (currIdx.length > 0) {
                        const newArr = DatumArray.from(curr, curr.dimType, curr.tensorName, curr.tensorType);
                        accessTensor(cloned, currIdx.slice(0, -1))[currIdx[currIdx.length - 1]] = newArr
                    }

                    for (let i = 0; i < curr.length; i++) {
                        if (curr[i] instanceof DatumArray) visitQueue.push([...currIdx, i]);
                        else if (curr[i] instanceof Datum) {
                            curr[i] = Datum.from(curr[i]);
                            if (curr[i].value instanceof NdArray) curr[i].value = NdArray.from(curr[i].value);
                        }
                    }
                }
            }

            return cloned;
        },

        /**
         * Registers a tensor that persists between invocations, and returns two function hooks for accessing and
         * updating the persistent tensor
         * @param {ExpressionFunctionContext} context
         * @returns {{accessCacheTensor: (idxPathInfo: [string, string, string, string][]) => TelemetryDataTensor,
         *            updateCacheTensor: (idxPathInfo: [string, string, string, string][], newVal: TelemetryDataTensor) => TelemetryDataTensor}}
         */
        registerCacheTensor (context) {

            // TODO: we should really be compressing Datum objects here down to just 'id' and 'value' and then
            //  reconstruct when accessCacheTensor is called
            // Create cached tensor and register it in the cache ledger
            /** @type {{tensor: TelemetryDataTensor, rootIdxPathMap: Map}} */
            const cache = {tensor: null, rootIdxPathMap: new Map()};
            context.cacheLedger.set(context.cacheLedger.size, cache);

            // Create function for accessing cached tensor
            /** @type {(idxPathInfo: IGeelTensorTensorInfo[]) => TelemetryDataTensor} */
            const accessCacheTensor = (idxPathInfo) => {
                const pathNodeNames = idxPathInfo
                    .slice(1, idxPathInfo.length)  // ignore 1st dim info
                    .map(x => `${x.dimType},${x.tensorName},${x.tensorType})`);

                if (pathNodeNames.length === 0)
                    return accessTensor(cache.tensor, [])

                /** @type {Map<string, unknown>} */
                let currNode = cache.rootIdxPathMap;

                /** @type {number[]} */
                const cacheIdx = pathNodeNames.map(x => {
                    if (!currNode.has(x)) currNode.set(x, {pos: currNode.size, childrenMap: new Map()})
                    const {pos, childrenMap} = currNode.get(x);
                    currNode = childrenMap;
                    return pos
                });

                return accessTensor(cache.tensor, cacheIdx)
            }

            // Create function for updating cached tensor
            /** @type {(idxPathInfo: IGeelTensorTensorInfo[], newVal: TelemetryDataTensor) => TelemetryDataTensor} */
            const updateCacheTensor = (idxPathInfo, newVal) => {
                const pathNodeNames = idxPathInfo
                    .slice(1, idxPathInfo.length)  // ignore 1st dim info
                    .map(x => `${x.dimType},${x.tensorName},${x.tensorType})`);

                if (pathNodeNames.length === 0) {
                    cache.tensor = updateTensor(cache.tensor, [], newVal)
                    return cache.tensor
                }

                /** @type {Map<string, unknown>} */
                let currNode = cache.rootIdxPathMap;

                /** @type {number[]} */
                const cacheIdx = pathNodeNames.map(x => {
                    if (!currNode.has(x)) currNode.set(x, {pos: currNode.size, childrenMap: new Map()})
                    const {pos, childrenMap} = currNode.get(x);
                    currNode = childrenMap;
                    return pos
                });

                cache.tensor = updateTensor(cache.tensor, cacheIdx, newVal);

                // After updating cache tensor, ensure dimension and array info is maintained within the cache tensor
                // (i.e. cache tensor should be a full instance of DatumArray)
                for (let i = 0; i < cacheIdx.length; i++) {
                    const currIdx = cacheIdx.slice(0, i);
                    const currTensor = accessTensor(cache.tensor, currIdx);

                    if (Array.isArray(currTensor) && !(currTensor instanceof DatumArray)) {
                        let info = idxPathInfo[i];
                        info = [info.dimType, info.tensorName, info.tensorType];
                        cache.tensor = updateTensor(cache.tensor, currIdx, DatumArray.from(currTensor, ...info))
                    }
                }

                return cache.tensor
            }

            return {accessCacheTensor, updateCacheTensor}
        }
    }

    // Things to know about these functions:
    // 1) no function should be allowed to return a constant
    // 2) telemetry data tensors (channel data) should not exceed more than 2 dimensions
    /** @type {Object<string, ExpressionFunction>} */
    static #Functions = {

        // region Breadth-first aggregation ops
        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        first(context, testArgs) {
            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'breadth-first', 'any', 'FIRST', testArgs);

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const inferenceFn = GeelCore.#Utilities.bfAggOp(
                (pv, cv, i, arr) => {
                    return pv;
                },
                (tensor) => {
                    return tensor[0];
                },
                (tensor, callNo) => {

                    if (!shouldApplyCaching)
                        return tensor;

                    const prevFirst = accessCacheTensor([]);
                    if (prevFirst == null) updateCacheTensor([], tensor)
                    return prevFirst ?? tensor;
                },
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        last(context, testArgs) {
            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'breadth-first', 'any', 'LAST', testArgs);

            GeelCore.#Utilities.registerCacheTensor(context)

            const inferenceFn = GeelCore.#Utilities.bfAggOp(
                (pv, cv, i, arr) => {
                    return cv;
                },
                (tensor) => {
                    return tensor[tensor.length - 1];
                },
                (tensor, callNo) => {
                    return tensor;
                },
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },
        // endregion

        // region Depth-first aggregation ops
        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        min(context, testArgs) {

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'comparable', 'MIN', testArgs);

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const inferenceFn = GeelCore.#Utilities.dfAggOp(
                (pv, cv, i, arr) => {
                    if (!(cv instanceof Datum)) return cv < pv ? cv : pv;
                    return cv.value < pv.value ? cv : pv;
                },
                (tensor) => {
                    return tensor;
                },
                (aggregated) => {
                    if (!shouldApplyCaching) return aggregated
                    let cacheInfused = accessCacheTensor([]);

                    traverseRaggedTensorDF(aggregated, (tdt, idx) => {
                        const idxPathInfo = aggregated instanceof DatumArray ? aggregated.tensorPathInfo(idx) : []
                        const prevTens = accessCacheTensor(idxPathInfo);
                        const newMin = (prevTens == null || prevTens.value > tdt.value) ? tdt : prevTens;
                        cacheInfused = updateCacheTensor(idxPathInfo, newMin);
                    });

                    return GeelCore.#Utilities.cloneTelemetryDataTensor(cacheInfused ?? aggregated);
                },
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        max(context, testArgs) {

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'comparable', 'MAX', testArgs);

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const inferenceFn = GeelCore.#Utilities.dfAggOp(
                (pv, cv, i, arr) => {
                    if (!(cv instanceof Datum)) return cv > pv ? cv : pv;
                    return cv.value > pv.value ? cv : pv;
                },
                (tensor) => {
                    return tensor;
                },
                (aggregated) => {

                    if (!shouldApplyCaching) return aggregated
                    let cacheInfused = accessCacheTensor([]);

                    traverseRaggedTensorDF(aggregated, (tdt, idx) => {
                        const idxPathInfo = aggregated instanceof DatumArray ? aggregated.tensorPathInfo(idx) : []
                        const prevTens = accessCacheTensor(idxPathInfo);
                        const newMax = (prevTens == null || tdt.value > prevTens.value) ? tdt : prevTens;
                        cacheInfused = updateCacheTensor(idxPathInfo, newMax);
                    });

                    return GeelCore.#Utilities.cloneTelemetryDataTensor(cacheInfused ?? aggregated);
                },
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        range(context, testArgs) {
            const cloneFn = GeelCore.#Utilities.cloneTelemetryDataTensor;

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'comparable', 'RANGE', testArgs.map(x => cloneFn(x)));

            const maxOp = GeelCore.#Functions.max(context, testArgs.map(x => cloneFn(x)));
            const minOp = GeelCore.#Functions.min(context, testArgs);

            const inferenceFn = (callNo, args) => {
                const [minInferenceFn, maxInferenceFn] = [minOp.inferenceFn, maxOp.inferenceFn];
                const max = maxInferenceFn(callNo, args.map(x => cloneFn(x)));
                const min = minInferenceFn(callNo, args);

                return mapTensor(min, (td, tdIdx) => {
                    td.value = mapTensor(td.value, (vEl, vIdx) => {
                        return accessTensor(accessTensor(max, tdIdx).value, vIdx) - vEl
                    })
                    return td
                })
            }

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        sum(context, testArgs) {

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'numeric', 'SUM', testArgs);

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const inferenceFn = GeelCore.#Utilities.dfAggOp(
                (pv, cv, i, arr) => {
                    if (!(cv instanceof Datum)) return pv + cv;
                    pv.value = pv.value + cv.value;
                    return pv;
                },
                (tensor) => {
                    return tensor;
                },
                (aggregated) => {
                    if (!shouldApplyCaching) return aggregated
                    let cacheInfused = accessCacheTensor([]);

                    traverseRaggedTensorDF(aggregated, (tdt, idx) => {
                        const idxPathInfo = aggregated instanceof DatumArray ? aggregated.tensorPathInfo(idx) : []
                        const prevTens = accessCacheTensor(idxPathInfo);
                        if (prevTens != null) tdt.value += prevTens.value;
                        cacheInfused = updateCacheTensor(idxPathInfo, tdt);
                    });

                    return GeelCore.#Utilities.cloneTelemetryDataTensor(cacheInfused ?? aggregated);
                },
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        count(context, testArgs) {

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'any', 'COUNT', testArgs);

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const inferenceFn = GeelCore.#Utilities.dfAggOp(
                (pv, cv, i, arr) => {
                    if (!(cv instanceof Datum)) return arr.length;
                    pv.value = arr.length;
                    return pv;
                },
                (tensor) => {
                    if (!(tensor instanceof Datum))
                        return 1;
                    tensor.value = 1;
                    return tensor;
                },
                (aggregated) => {
                    if (!shouldApplyCaching) return aggregated
                    let cacheInfused = accessCacheTensor([]);

                    traverseRaggedTensorDF(aggregated, (tdt, idx) => {
                        const idxPathInfo = aggregated instanceof DatumArray ? aggregated.tensorPathInfo(idx) : []
                        const prevTens = accessCacheTensor(idxPathInfo);
                        if (prevTens != null) tdt.value += prevTens.value;
                        cacheInfused = updateCacheTensor(idxPathInfo, tdt);
                    });

                    return GeelCore.#Utilities.cloneTelemetryDataTensor(cacheInfused ?? aggregated);
                },
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        mean(context, testArgs) {
            const cloneFn = GeelCore.#Utilities.cloneTelemetryDataTensor;

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'numeric', 'AVG', testArgs.map(x => cloneFn(x)));

            const countOp = GeelCore.#Functions.count(context, testArgs.map(x => cloneFn(x)));
            const sumOp = GeelCore.#Functions.sum(context, testArgs);

            const [sumInferenceFn, countInferenceFn] = [sumOp.inferenceFn, countOp.inferenceFn]

            const inferenceFn = (callNo, args) => {
                const count = countInferenceFn(callNo, args.map(x => cloneFn(x)));
                const sum = sumInferenceFn(callNo, args);

                return mapTensor(sum, (td, tdIdx) => {
                    td.value = mapTensor(td.value, (vEl, vIdx) => {
                        return vEl / accessTensor(accessTensor(count, tdIdx).value, vIdx)
                    })
                    return td
                })
            }

            return { testOutput: sumOp.testOutput, inferenceFn };
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        med(context, testArgs) {
            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'comparable', 'MED', testArgs);

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const inferenceFn = GeelCore.#Utilities.dfAggOp(
                (pv, cv, i, arr) => {
                    if (!Array.isArray(pv) && pv instanceof Datum)
                        pv = DatumArray.from([pv], arr.dimType, arr.tensorName, arr.tensorType);
                    else if (!Array.isArray(pv))
                        pv = [pv]
                    if (!(cv instanceof Datum)) {
                        pv.binaryInsert(cv);
                        return arr.length - 1 <= i ? pv[Math.floor(pv.length / 2)] : pv;
                    }
                    pv.binaryInsert(cv, 'value')
                    return pv;
                },
                (tensor, arr) => {
                    if (!(tensor instanceof Datum))
                        return tensor;
                    return mapTensor(tensor, x =>
                        DatumArray.from([x], arr.dimType, arr.tensorName, arr.tensorType));
                },
                (sorted) => {

                    if (!shouldApplyCaching)
                        return reduceTensor(sorted, (pv, cv, i, arr) =>
                            i > arr.length / 2 ? pv : cv);

                    let cacheInfused = accessCacheTensor([]);

                    traverseRaggedTensorDF(sorted, (tdt, idx, parentRef) => {
                        const idxPathInfo = sorted.tensorPathInfo(idx);
                        delete sorted.tensorName;
                        const prevTens = accessCacheTensor(idxPathInfo);
                        if (prevTens != null) parentRef.forEach(x => prevTens.binaryInsert(x, 'value'));
                        cacheInfused = updateCacheTensor(idxPathInfo, prevTens ?? parentRef)
                        return -1;
                    });

                    return reduceTensor(GeelCore.#Utilities.cloneTelemetryDataTensor(cacheInfused ?? sorted),
                        (pv, cv, i, arr) => i > arr.length / 2 ? pv : cv);
                }
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        mode(context, testArgs) {
            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'any', 'MODE', testArgs);

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            /** @type {(valCountMap: Map) => Datum | unknown}*/
            const findModeInValCountMap = (valCountMap) => {
                let maxCountAndElement = [0, null];
                for (const [_, v] of valCountMap) if (v[0] >= maxCountAndElement[0]) maxCountAndElement = v;
                return maxCountAndElement[1];
            }

            /** @type {(valCountMap: Map, newItem: unknown, count: number=1) => void}*/
            const addEntryInValCountMap = (valCountMap, newItem, count = 1) => {
                const realVal = newItem instanceof Datum ? newItem.value : newItem;
                if (!valCountMap.has(realVal)) valCountMap.set(realVal, [0, newItem]);
                valCountMap.get(realVal)[0] += count;
                valCountMap.get(realVal)[1] = newItem;
            }

            const inferenceFn = GeelCore.#Utilities.dfAggOp(
                (pv, cv, i, arr) => {
                    if (pv instanceof Datum)
                        pv = new Map([[pv.value, [1, pv]]]);

                    else if (!(pv instanceof Map))
                        pv = new Map([[pv, [1, pv]]]);

                    addEntryInValCountMap(pv, cv);

                    if (arr.length - 1 <= i && !(cv instanceof Datum))
                        return findModeInValCountMap(pv);

                    return pv;
                },
                (tensor) => {
                    if (tensor instanceof Datum)
                        return new Map([[tensor.value, [1, tensor]]]);
                    return tensor;
                },
                (aggregated) => {

                    if (!shouldApplyCaching)
                        return mapTensor(aggregated, x => {
                            const mode = findModeInValCountMap(x);
                            mode.tensorName = x.tensorName;
                            return mode;
                        });

                    let cacheInfused = accessCacheTensor([]);

                    traverseRaggedTensorDF(aggregated, (map, idx, parentRef) => {
                        const scalarInfo = {dimType: null, tensorName: map.tensorName, tensorType: map.tensorType};
                        delete map.tensorName;
                        const idxPathInfo = aggregated instanceof DatumArray
                            ? aggregated.tensorPathInfo(idx).concat([scalarInfo])
                            : [scalarInfo]
                        const prevMap = accessCacheTensor(idxPathInfo);
                        if (prevMap != null)  for (const [_, [c, v]] of map) addEntryInValCountMap(prevMap, v, c)
                        cacheInfused = updateCacheTensor(idxPathInfo, prevMap ?? map);
                    });

                    cacheInfused = Array.isArray(cacheInfused)
                        ? GeelCore.#Utilities.cloneTelemetryDataTensor(cacheInfused)
                        : cacheInfused ?? aggregated;

                    return mapTensor(cacheInfused, x => {
                        const mode = findModeInValCountMap(x);
                        mode.tensorName = x.tensorName;
                        return mode;
                    });
                },
            );

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * (sample variance)
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        svar(context, testArgs) {
            const cloneFn = GeelCore.#Utilities.cloneTelemetryDataTensor;

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'numeric', 'SVAR', testArgs.map(x => cloneFn(x)));

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const meanInferenceFn = GeelCore.#Functions.mean(context, testArgs).inferenceFn;

            const inferenceFn = (callNo, args) => {

                // Unpack data and calculate mean
                let data = args[0];
                const meanTens = meanInferenceFn(callNo, [cloneFn(data)]);

                // If telemetry data contains a tensor, we'll need to use the below variables for tracking across
                // reduce function calls
                const meanIndices = [];
                let currMeanIdx = -1;

                // Merge data with cache before reducing if needed
                if (shouldApplyCaching) {
                    let cacheTensor = accessCacheTensor([]);

                    traverseRaggedTensorDF(data, (el, idx, parentArr) => {
                        const idxPathInfo = data instanceof DatumArray ? data.tensorPathInfo(idx) : [];
                        const prevElements = accessCacheTensor(idxPathInfo);
                        if (prevElements != null) prevElements.push(...parentArr)
                        cacheTensor = updateCacheTensor(idxPathInfo, prevElements ?? parentArr)
                        return -1;
                    });

                    if (cacheTensor) data = cloneFn(cacheTensor);
                }

                const aggOp = GeelCore.#Utilities.dfAggOp(
                    (pv, cv, i, arr, ti) => {

                        if (!(pv instanceof Datum)) {
                            if (meanIndices.length === 0)
                                traverseRaggedTensorDF(meanTens, (tdt, tdtIdx) =>
                                    traverseRaggedTensorDF(tdt.value, (_, valIdx) =>
                                        meanIndices.push(tdtIdx)));
                            let localMean = i === 1
                                ? null
                                : accessTensor(meanTens, meanIndices[currMeanIdx]).value;
                            if (i === 1) {
                                currMeanIdx++;
                                localMean = accessTensor(meanTens, meanIndices[currMeanIdx]).value;
                                pv = Math.pow(pv - accessTensor(localMean, ti.slice(0, -1)), 2);
                            }
                            pv += Math.pow(cv - accessTensor(localMean, ti.slice(0, -1)), 2);
                            return arr.length - 1 <= i ? (1 / (arr.length - 1)) * pv : pv;
                        }

                        if (i === 1) {
                            pv.value = Math.pow(pv.value - accessTensor(meanTens, ti.slice(0, -1)).value, 2);
                        }
                        pv.value += Math.pow(cv.value - accessTensor(meanTens, ti.slice(0, -1)).value, 2);
                        pv.value = arr.length - 1 <= i ? (1 / (arr.length - 1)) * pv.value : pv.value;
                        return pv
                    },
                    (tensor, arr) => {
                        if (!(tensor instanceof Datum))
                            return mapTensor(tensor, x => Number.NaN);
                        tensor.value = Number.NaN;
                        return tensor
                    },
                    (tensor) => {
                        return tensor;  // (caching already applied if it was needed)
                    },
                );

                return aggOp(callNo, [data]);
            }

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },

        /**
         * (population variance)
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        pvar(context, testArgs) {
            const cloneFn = GeelCore.#Utilities.cloneTelemetryDataTensor;

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'numeric', 'PVAR', testArgs.map(x => cloneFn(x)));

            const {accessCacheTensor, updateCacheTensor} = shouldApplyCaching
                ? GeelCore.#Utilities.registerCacheTensor(context)
                : {accessCacheTensor: null, updateCacheTensor: null};

            const meanInferenceFn = GeelCore.#Functions.mean(context, testArgs).inferenceFn;

            const inferenceFn = (callNo, args) => {

                // Unpack data and calculate mean
                let data = args[0];
                const meanTens = meanInferenceFn(callNo, [cloneFn(data)]);

                // If telemetry data contains a tensor, we'll need to use the below variables for tracking across
                // reduce function calls
                const meanIndices = [];
                let currMeanIdx = -1;

                // Merge data with cache before reducing if needed
                if (shouldApplyCaching) {
                    let cacheTensor = accessCacheTensor([]);

                    traverseRaggedTensorDF(data, (el, idx, parentArr) => {
                        const idxPathInfo = data instanceof DatumArray ? data.tensorPathInfo(idx) : [];
                        const prevElements = accessCacheTensor(idxPathInfo);
                        if (prevElements != null) prevElements.push(...parentArr)
                        cacheTensor = updateCacheTensor(idxPathInfo, prevElements ?? parentArr)
                        return -1;
                    });

                    if (cacheTensor) data = cloneFn(cacheTensor);
                }

                const aggOp = GeelCore.#Utilities.dfAggOp(
                    (pv, cv, i, arr, ti) => {

                        if (!(pv instanceof Datum)) {
                            if (meanIndices.length === 0)
                                traverseRaggedTensorDF(meanTens, (tdt, tdtIdx) =>
                                    traverseRaggedTensorDF(tdt.value, (_, valIdx) =>
                                        meanIndices.push(tdtIdx)));
                            let localMean = i === 1
                                ? null
                                : accessTensor(meanTens, meanIndices[currMeanIdx]).value;
                            if (i === 1) {
                                currMeanIdx++;
                                localMean = accessTensor(meanTens, meanIndices[currMeanIdx]).value;
                                pv = Math.pow(pv - accessTensor(localMean, ti.slice(0, -1)), 2);
                            }
                            pv += Math.pow(cv - accessTensor(localMean, ti.slice(0, -1)), 2);
                            return arr.length - 1 <= i ? (1 / (arr.length)) * pv : pv;
                        }

                        if (i === 1) {
                            pv.value = Math.pow(pv.value - accessTensor(meanTens, ti.slice(0, -1)).value, 2);
                        }
                        pv.value += Math.pow(cv.value - accessTensor(meanTens, ti.slice(0, -1)).value, 2);
                        pv.value = arr.length - 1 <= i ? (1 / (arr.length)) * pv.value : pv.value;
                        return pv
                    },
                    (tensor, arr) => {
                        if (!(tensor instanceof Datum))
                            return mapTensor(tensor, x => Number.NaN);
                        tensor.value = Number.NaN;
                        return tensor
                    },
                    (tensor) => {
                        return tensor;  // (caching already applied if it was needed)
                    },
                );

                return aggOp(callNo, [data]);
            }

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },


        /**
         * (standard deviation)
         * (implementation detail: if no second argument is provided, sample variance is used to derive standard
         * deviation rather than population variance)
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        stdev(context, testArgs) {
            const varChoice = `${testArgs[1] ?? 'S'}`.toUpperCase();

            if (varChoice !== 'S' && varChoice !== 'P')
                throw new GeelException('Argument #2 in STDEV, if provided, must equal either "S" or "P"');

            testArgs = [testArgs[0]];

            const cloneFn = GeelCore.#Utilities.cloneTelemetryDataTensor;

            let {testOutput, shouldApplyCaching} = GeelCore.#Utilities.preflightAggOp(context,
                'depth-first', 'numeric', 'STDEV', testArgs.map(x => cloneFn(x)));

            const varOp = varChoice === 'P'
                ? GeelCore.#Functions.pvar(context, testArgs)
                : GeelCore.#Functions.svar(context, testArgs);

            const varInferenceFn = varOp.inferenceFn;

            const inferenceFn = (callNo, args) => {
                const variance = varInferenceFn(callNo, [args[0]]);

                return mapTensor(variance, (td, tdIdx) => {
                    td.value = mapTensor(td.value, (vEl, vIdx) => {
                        return Math.sqrt(vEl);
                    });
                    return td
                })
            }

            const tempShouldApplyCaching = shouldApplyCaching;
            shouldApplyCaching = false;
            testOutput = inferenceFn(0, testArgs);
            shouldApplyCaching = tempShouldApplyCaching;

            return {testOutput, inferenceFn};
        },
        // endregion

        // region Binary math ops
        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        add(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'ADD', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        sub(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'SUB', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        mul(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'MUL', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        div(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'DIV', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        mod(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'MOD', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        pow(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'POW', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        root(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'ROOT', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        log(context, testArgs) {
            return GeelCore.#Utilities.binaryMathOp(context, 'LOG', testArgs)
        },
        // endregion

        // region Unary math ops
        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        abs(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'ABS', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        sin(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'SIN', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        sinh(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'SINH', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        asin(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'ASIN', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        asinh(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'ASINH', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        cos(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'COS', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        cosh(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'COSH', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        acos(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'ACOS', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        acosh(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'ACOSH', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        tan(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'TAN', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        tanh(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'TANH', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        atan(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'ATAN', testArgs)
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        atanh(context, testArgs) {
            return GeelCore.#Utilities.unaryMathOp(context, 'ATANH', testArgs)
        },
        // endregion

        // region Type Coercion Ops
        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        img(context, testArgs) {
            if (testArgs.length !== 1)
                throw new GeelException("IMG function requires exactly one argument");

            const testShape = tensorShape(testArgs[0]);
            const testBase = accessTensor(testArgs[0], testShape.map(x => 0));
            const testBaseType = testBase.value_type;

            if (testBaseType !== Datum.VALUE_TYPE_NDARRAY || !(testBase.value instanceof NdArray))
                throw new GeelException(`Argument #1 in IMG function must have a tensor value type, not`
                    + ` '${Datum.friendlyValType(testBaseType)}'`);

            const testBaseValueShape = testBase.value.shape;

            if ([2, 3].includes(testBaseValueShape.length) === false)
                throw new GeelException(`Tensor value of argument #1 in IMG function must have exactly`
                    + ` 2 (for monochrome images) or 3 (for RGB & RGBA images) dimensions`
                    + ` (dimensions found: ${testBaseValueShape.length}`);

            if (testBaseValueShape.length === 3 && [3, 4].includes(testBaseValueShape[2]) === false)
                throw new GeelException(`Tensor value of argument #1 in IMG function must have a size of exactly`
                    + ` 3 (for RGB images) or 4 (for RGBA images) in the color/alpha channel dimension `
                    + ` (third dimension), not a size of ${testBaseValueShape[2]}`);

            // TODO: It would sure be nice to throw a warning at this point if the test base tensor here has
            //  values outside the range of Uint8, but you would need to figure out how to do this without throwing
            //  an exception...

            /** @type {(callNo: number, data: TelemetryDataTensor[]) => TelemetryDataTensor} */
            const inferenceFn = (callNo, args) => {
                const data = args[0];

                // Convert the underlying value type of all elements in present in the data
                traverseRaggedTensorDF(data, (el) => {

                    switch (testBaseValueShape.length) {
                        case 1: el.value_type = Datum.VALUE_TYPE_BYTES_IMG_MONO; break;
                        case 3: el.value_type = Datum.VALUE_TYPE_BYTES_IMG_RGB; break;
                        case 4: el.value_type = Datum.VALUE_TYPE_BYTES_IMG_RGBA; break;
                    }
                });

                return data
            }

            return { testOutput: inferenceFn(null, testArgs), inferenceFn };
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        xy(context, testArgs) {
            if (testArgs.length !== 2)
                throw GeelException("XY function requires exactly two arguments");

            const testShape = tensorShape(testArgs[0]);
            const testBase = accessTensor(testArgs[0], testShape.map(x => 0));
            const testBaseType = testBase.value_type;

            if (testBaseType !== Datum.VALUE_TYPE_NDARRAY || !(testBase.value instanceof NdArray))
                throw new GeelException(`Argument #1 in XY function must be of an ndarray value type, not`
                    + ` '${Datum.friendlyValType(testBaseType)}'`);

            if (typeof testArgs[1] !== 'number')
                throw new GeelException(`Argument #2 in XY function must be a number`);

            if (testArgs[1] <= 1)
                throw new GeelException(`Argument #2 in XY function must be a number greater than 1`);

            try {
                traverseRaggedTensorDF(testArgs[0], (datum) => {
                    SpatialNdArray.fromNdArray(datum.value, testArgs[1]);
                });
            }
            catch (e) {
                throw new GeelException(`(XY) ${e.message}`);
            }

            /** @type {(callNo: number, data: TelemetryDataTensor[]) => TelemetryDataTensor} */
            const inferenceFn = (callNo, args) => {
                const data = args[0];
                const nSpatialDims = args[1];

                // Convert the underlying value type of all elements in present in the data
                traverseRaggedTensorDF(data, (datum) => {
                    datum.value = SpatialNdArray.fromNdArray(datum.value, nSpatialDims);
                });

                return data
            }

            return { testOutput: inferenceFn(null, testArgs), inferenceFn };
        },

        // endregion

        // region Dimension & Tensor Ops
        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        chanvars(context, testArgs) {
            return GeelCore.#Utilities.colVars(context, GeelFieldType.CHANNEL, testArgs);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        tagvars(context, testArgs) {
            return GeelCore.#Utilities.colVars(context, GeelFieldType.TAG, testArgs);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        srcvars(context, testArgs) {
            return GeelCore.#Utilities.colVars(context, GeelFieldType.SOURCE, testArgs);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        valvars(context, testArgs) {
            return GeelCore.#Utilities.colVars(context, GeelFieldType.$VALUE, testArgs);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        msgvars(context, testArgs) {
            return GeelCore.#Utilities.colVars(context, GeelFieldType.MSGNO, testArgs);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        timevars(context, testArgs) {
            return GeelCore.#Utilities.colVars(context, GeelFieldType.TIMESTAMP, testArgs);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        seqvars(context, testArgs) {
            return GeelCore.#Utilities.colVars(context, GeelFieldType.CHANSEQ, testArgs);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        attrvars(context, testArgs) {

            if (testArgs.length < 2)
                throw new GeelException('ATTRVARS requires exactly two arguments');

            if (typeof testArgs[1] !== "string")
                throw new GeelException('Argument #2 in ATTRVARS must be a string');

            return GeelCore.#Utilities.colVars(context, new GeelFieldType.ATTR(testArgs[1]), testArgs[0]);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        stavars(context, testArgs) {

            if (testArgs.length < 2)
                throw new GeelException('STAVARS requires exactly two arguments');

            if (typeof testArgs[1] !== "string")
                throw new GeelException('Argument #2 in STAVARS must be a string');

            return GeelCore.#Utilities.colVars(context, new GeelFieldType.STATE(testArgs[1]), testArgs[0]);
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        collect(context, testArgs) {
            if (testArgs.length < 1) throw new GeelException('COLLECT requires one or more arguments');

            for (let i = 0; i < testArgs.length; i++) {
                const testShape = tensorShape(testArgs[i]);
                const testBase = accessTensor(testArgs[i], testShape.map(x => 0))

                if (!(testBase instanceof Datum)) {
                    console.warn(testArgs)
                    throw new GeelException(`Cannot apply COLLECT function to constants (see argument #${i + 1})`)
                }
            }

            const inferenceFn = (callNo, args) => {

                if (args.length === 1)
                    return DatumArray.from([args[0]], null, '__collect__', null);

                /** @type {TelemetryDataTensor} */
                const collected = DatumArray.from([], null, '__collect__', null);

                /** @type {Map<string, number>} */
                const dupes = new Map()

                /** @type {(t: TelemetryDataTensor, name: string) => void} */
                const applyNameToTensorIfNeeded = (t, name) => {
                    if (t instanceof DatumArray) {
                        t.tensorName = t.tensorName || name;

                        const dupeKey = `arr/${t.tensorName}`;
                        if (dupes.has(dupeKey)) {
                            dupes.set(dupeKey, dupes.get(dupeKey) + 1);
                            t.tensorName += `(${dupes.get(dupeKey)})`;
                        }
                        else
                            dupes.set(dupeKey, 0);
                    }
                    else if (t instanceof Datum) {
                        t.tensorName = t.tensorName || name;

                        const dupeKey = `scal/${t.tensorName}`;
                        if (dupes.has(dupeKey)) {
                            dupes.set(dupeKey, dupes.get(dupeKey) + 1);
                            t.tensorName += `(${dupes.get(dupeKey)})`;
                        }
                        else
                            dupes.set(dupeKey, 0);
                    }
                }

                for (let i = 0; i < args.length; i++) {
                    const t = args[i];
                    collected.push(t);
                    applyNameToTensorIfNeeded(t, `arg${i}`);
                    if (dupes.size === 0) t.forEach(x => dupes.set(x.tensorName ?? x.tensorName, 0));
                }

                // for (let i = 1; i < args.length; i++) {
                //     const [t1, t2] = [i === 1 ? args[i - 1] : collected, args[i]];
                //     const [[, t1Name, t1Type]] = t1 instanceof DatumArray ? t1.tensorPathInfo([0]) : [[]];
                //     const [[, t2Name, t2Type]] = t2 instanceof DatumArray ? t2.tensorPathInfo([0]) : [[]];
                //
                //     if (t1Name === '__collect__' && t1Type == null) {
                //         if (dupes.size === 0) t1.forEach(x => dupes.set(x.tensorName ?? x.tensorName, 0))
                //         applyNameToTensorIfNeeded(t2, `arg${t1.length + 1}`);
                //         t1[t1.length] = t2;
                //         collected = t1;
                //     }
                //     else if (t2Name === '__collect__' && t2Type == null) {
                //         if (dupes.size === 0) t2.forEach(x => dupes.set(x.tensorName ?? x.tensorName, 0))
                //         applyNameToTensorIfNeeded(t1, `arg${t2.length + 1}`);
                //         t2.splice(0, 0, t1);
                //         collected = t2;
                //     }
                //     else {
                //         applyNameToTensorIfNeeded(t1, `arg${i}`);
                //         applyNameToTensorIfNeeded(t2, `arg${i + 1}`);
                //         collected = DatumArray.from(
                //             [t1, t2],
                //             null,
                //             '__collect__',
                //             null);
                //     }
                // }

                return collected;
            }

            return {
                testOutput: inferenceFn(null, testArgs),
                inferenceFn
            }
        },

        /**
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        concat(context, testArgs) {
            if (testArgs.length < 2)
                throw new GeelException('CONCAT requires at least two arguments');

            let [t1, t2] = [testArgs[0], testArgs[1]];
            let d = testArgs[2];

            if ((!(t1 instanceof DatumArray) && !(t1 instanceof Datum))
                || (!(t2 instanceof DatumArray) && !(t2 instanceof Datum)))
                throw new GeelException('The destination tensor and incoming tensor (arguments #1 and #2 respectively) in CONCAT'
                    + ' cannot be constants');

            let gateInferenceFn;
            try {
                const gateOp = GeelCore.#Functions.gate(context, [t1, t2]);
                gateInferenceFn = gateOp.inferenceFn;
                [t1, t2] = gateOp.testOutput;
            }
            catch (e) {
                throw e; //new GeelException(`(CONCAT) ${e.message}`);
            }

            const [[s1, rd1], [s2, rd2]] = [tensorShapeInfo(t1), tensorShapeInfo(t2)];
            d = d < 0 ? s1.length + d : d ?? s1.length - 1;

            if (!Number.isInteger(d))
                throw new GeelException('The provided dimension target (argument #3) in CONCAT must be an integer constant');

            if (s1.length < 1)
                throw new GeelException('The destination tensor (argument #1) in CONCAT must have 1 or more dimensions'
                    + ' (found scalar instead)');

            if (d >= s1.length || d < 0)
                throw new GeelException(`The destination tensor (argument #1) in CONCAT does not have a ${d + 1}D axis to`
                    + ` concatenate along`);

            if (d >= s2.length)
                throw new GeelException(`The incoming tensor (argument #2) in CONCAT must have at least ${d + 1} dimension(s) based`
                    + ` on the provided destination tensor and dimension target (arguments #1 and #3 respectively).`
                    + ` Found only ${s2.length} dim(s)`);

            for (let i = 0; i < d; i++)
                if (rd1[i] === true)
                    throw new GeelException(`One or more dimensions preceding the target dimension (${d}) in the destination tensor`
                        + ` (argument #1) in CONCAT was found to be ragged (dimension ${i} is ragged). This is illegal`);
                else if (rd2[i] === true)
                    throw new GeelException(`One or more dimensions preceding the target dimension (${d}) in the incoming tensor`
                        + ` (argument #2) in CONCAT was found to be ragged (dimension ${i} is ragged). This is illegal`);

            for (let i = 0; i < d; i++)
                if (s1[i] !== s2[i])
                    throw new GeelException(`Shape mismatch between destination tensor and incoming tensor (arguments #1 and #2`
                        + ` respectively) in CONCAT. The size of the dimensions preceding the target dimension (${d})`
                        + ` must match between the destination tensor and incoming tensor (found shapes`
                        + ` [${s1.join(', ')}] and [${s2.join(', ')}] respectively)`);

            const inferenceFn = (callNo, args) => {

                let [t1, t2] = callNo == null ? [args[0], args[1]] : gateInferenceFn(callNo, [args[0], args[1]]);
                const [[s1, _], [s2, __]] = [tensorShapeInfo(t1), tensorShapeInfo(t2)];
                const d = args[2] < 0 ? s1.length + args[2] : args[2] ?? s1.length - 1;

                traceTensorShape(s2.slice(0, d + 1), idx => {
                    const destParentIdx = idx.slice(0, idx.length - 1);
                    const destParent = accessTensor(t1, destParentIdx);
                    const incoming = accessTensor(t2, idx);
                    if (destParent == null || incoming == null) return;
                    const insertIdx = [...destParentIdx, destParent.length];
                    t1 = updateTensor(t1, insertIdx, incoming);
                });

                return t1
            }

            return {
                testOutput: inferenceFn(null, [t1, t2, d]),
                inferenceFn
            }
        },

        /**
         * // TODO: this function needs to be rechecked before hitting production - consider implementing this later
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        transpose(context, testArgs) {
            if (testArgs.length !== 1 && testArgs.length !== 3)
                throw new GeelException('TRANSPOSE requires exactly one argument, or three arguments');

            const testTensor = testArgs[0];
            let testD1 = testArgs[1] ?? 0;
            let testD2 = testArgs[2] ?? 1;
            const [testTensorShape, testTensorRaggedDims] = tensorShapeInfo(testTensor);

            if (!Number.isInteger(testD1) || !Number.isInteger(testD2))
                throw new GeelException('TRANSPOSE axis arguments must be integers');

            if (testD1 === testD2)
                throw new GeelException(`TRANSPOSE swapping a dimension with itself has no effect (see argument #2 and #3)`);

            if (!testTensorRaggedDims.slice(0, -1).every(x => x === false))
                throw new GeelException('Cannot apply TRANSPOSE function to ragged tensor');

            if (testD1 < 0)
                testD1 = testD1 + testTensorShape.length;
            if (testD2 < 0)
                testD2 = testD2 + testTensorShape.length;

            if (testTensorShape.length <= testD1)
                throw new GeelException(`TRANSPOSE tensor argument does not have a ${testD1 + 1}D axis to transpose`);
            else if (testTensorShape.length <= testD2)
                throw new GeelException(`TRANSPOSE tensor argument does not have a ${testD2 + 1}D axis to transpose`);


            const inferenceFn = (callNo, args) => {
                const tensor = args[0];
                const [d1, d2] = [args[1] ?? 0, args[2] ?? 1];
                const shape = tensorShape(tensor);
                let pathInfoTens = [];

                traceTensorShape(shape.slice(0, -1), idx => {
                    pathInfoTens = updateTensor(pathInfoTens, idx, tensor.tensorPathInfo(idx));
                })

                let transposed = transposeTensor(tensor, d1, d2, shape);

                traceTensorShape(shape, idx => {
                    let tIdx = [...idx];
                    tIdx[d1] = idx[d2];
                    tIdx[d2] = idx[d1];

                    const tBase = accessTensor(transposed, tIdx);
                    const pathInfo = [...accessTensor(pathInfoTens, idx.slice(0, -1))];
                    let tempInfo = pathInfo[d1];
                    pathInfo[d1] = pathInfo[d2];
                    pathInfo[d2] = tempInfo;

                    for (let i = 0; i < tIdx.length; i++) {
                        const subTIdx = tIdx.slice(0, i);
                        const subT = accessTensor(transposed, subTIdx);
                        if (subT == null) break;  // ok and expected

                        const newDimType = pathInfo[i][0];
                        const supDimType = i === 0 ? null : accessTensor(transposed, tIdx.slice(0, i - 1))?.dimType;
                        let newArrName, newArrType;

                        if (tBase == null || supDimType == null) newArrName = '';
                        else newArrName = tBase[supDimType] ?? (tBase?.modus ?? {})[supDimType] ?? ''
                        if (newArrName) newArrType = supDimType;
                        else newArrType = '';

                        if (subT instanceof DatumArray) {
                            subT.dimType = newDimType;

                            // Prevent arr name and type overrides when an element does not exist at this idx/pos
                            if (tBase == null) continue;
                            subT.tensorName = newArrName;
                            subT.tensorType = newArrType;
                        }
                        else {
                            const subTUpdated = DatumArray.from(subT, newDimType, newArrName, newArrType);
                            transposed = updateTensor(transposed, subTIdx, subTUpdated);
                        }
                    }
                })

                return transposed
            }

            return {
                testOutput: inferenceFn(null, testArgs),
                inferenceFn
            }
        },

        /**
         * The gate function takes multiple TelemetryDataTensor arguments as input and will only produce/return
         * non-empty output if all of the
         * innermost arrays are not empty. If just one innermost array is empty, an empty array is returned. A cache
         * is updated at each invocation that incrementally fills the arrays as data comes in. This function should
         * always produce arrays of the same length in the last dimension
         * @param {ExpressionFunctionContext} context
         * @param {Array<TelemetryDataTensor | unknown>} testArgs
         * @returns {ExpressionFunctionResult}
         * @throws
         */
        gate(context, testArgs) {
            if (testArgs.length < 1)
                throw new GeelException('GATE requires one or more arguments');

            // Keep track of what test output will look like
            let testOutput = testArgs.map(x => GeelCore.#Utilities.cloneTelemetryDataTensor(x))

            // For the gate map below, each key in the gate map will be a stringified index into a tensor argument.
            // If there are multiple tensor arguments, they will share the same key where their indices line up. The
            // slots map at each entry in the gate map will track which variables need to go to which queues for the
            // corresponding queues array (initial entry is master gate entry - '')
            /** @type {Map<string, {queues: unknown[], slots: Map<string, number[]>}>} **/
            const gateMap = new Map([['', {queues: [], slots: new Map()}]]);

            // Define function for searching user filters for equality criteria
            /** @type {(colType: string, foundFn: (filtColName: string, filtColTarg: string) => void) => void} */
            const findEqualityFilters = (colType, foundFn) => {
                let dimFilterNotFound = true;

                for (const filter of context.filters) {
                    let [filtColName, filtRelationship, filtColTarg] = filter;

                    if (typeof filtColName === 'number')
                        filtColName = Datum.fieldNameForColNo(filtColName);

                    if (filtColName === colType && filtRelationship === '=') {
                        foundFn(filtColName, filtColTarg);
                        dimFilterNotFound = false;
                    }
                }

                if (dimFilterNotFound)
                    throw new GeelException(`GATE function can only be applied to variables aligned to the`
                        + ` '${colType}' dimension if equality (=) filters are set on this`
                        + ` dimension`)
            }

            traverseRaggedTensorDF(testArgs, (el, idx) => {
                const argNo = idx[0];

                if (idx.length === 1)
                    throw new GeelException(`Cannot apply GATE function to scalars (see argument #${argNo + 1})`);

                if (!(el instanceof Datum))
                    throw new GeelException(`Cannot apply GATE function to constants (see argument #${argNo + 1})`);

                if (idx.length < 3 && testArgs.length === 1)
                    throw new GeelException('GATE function requires either one argument with more than one dimension, or at'
                        + ' least two arguments each with one dimension or more');

                const tensIdx = idx.slice(1, idx.length);
                const tensInfoArr = testArgs[argNo].tensorPathInfo(tensIdx).map?.(x => [x.dimType, x.tensorName, x.tensorType]) ?? [];
                const dimKeyArr = [`arg${argNo}`, ...tensInfoArr.map(x => `${(x[2] || x[0])}/${x[1]}`)];

                // Loop through the dimensions this variable has been aligned to starting from the innermost
                // dimension
                for (let currDepth = idx.length - 1; currDepth >= 0; currDepth--) {
                    const [gateDimType, gateArrName, gateArrType, gateIsRagged] = tensInfoArr[currDepth - 2] ?? [];
                    const [slotDimType, slotArrName, slotArrType, slotIsRagged] = tensInfoArr[currDepth - 1] ?? [];
                    const gateType = (gateArrType || gateDimType);
                    const slotType = (slotArrType || slotDimType);
                    const testArgSrcDims = [GeelFieldType.CHANNEL, null, undefined];

                    let slotMaps = [];
                    let queuesList = [];

                    // Add entries in gate map sourced from test data if possible or sourced from user filters if not
                    if (testArgSrcDims.includes(gateArrType)) {
                        const gateKey = dimKeyArr.slice(0, currDepth - idx.length).join(',');
                        if (!gateMap.has(gateKey)) gateMap.set(gateKey, {queues: [], slots: new Map()});
                        const {slots, queues} = gateMap.get(gateKey);
                        slotMaps.push(slots);
                        queuesList.push(queues);
                    }
                    else {
                        findEqualityFilters(gateArrType, (filtColName, filtColTarg) => {
                            const gateKeyPartial = dimKeyArr.slice(0, currDepth - idx.length - 1).join(',');
                            const gateKey = gateKeyPartial + ',' + gateType + '/' + filtColTarg;
                            if (!gateMap.has(gateKey)) gateMap.set(gateKey, {queues: [], slots: new Map()});
                            const {slots, queues} = gateMap.get(gateKey);
                            slotMaps.push(slots);
                            queuesList.push(queues);
                        })
                    }

                    // Create slots for this/these gate entries
                    if (testArgSrcDims.includes(slotArrType)) {
                        const slotKey = dimKeyArr[currDepth];

                        slotMaps.forEach((slots, i) => {
                            if (!slots.has(slotKey)) {
                                slots.set(slotKey, [slots.size]);
                                queuesList[i].push([]);
                            }
                        })
                    }
                    else {
                        findEqualityFilters(slotArrType, (filtColName, filtColTarg) => {
                            const slotKey = slotType + '/' + filtColTarg;

                            slotMaps.forEach((slots, i) => {
                                if (!slots.has(slotKey)) {
                                    slots.set(slotKey, [slots.size]);
                                    queuesList[i].push([]);
                                }
                            })

                            // Insert this item into the test output if not already represented in the test output
                            if ((el[filtColName] ?? (el.state ?? {})[filtColName]) !== filtColTarg) {
                                let itemCopy = accessTensor(testArgs, idx.slice(0, currDepth));
                                itemCopy = GeelCore.#Utilities.cloneTelemetryDataTensor(itemCopy);

                                // Update parent array copy to match filter info if needed
                                if (itemCopy.tensorType === filtColName)
                                    itemCopy.arrName = filtColTarg;

                                // Update elements to match filter info
                                traverseRaggedTensorDF(itemCopy, x => {
                                    if (filtColName in x) x[filtColName] = filtColTarg;
                                    else if (filtColName in (x.state ?? {})) x.state[filtColName] = filtColTarg;
                                })

                                // Insert
                                const itemParent = accessTensor(testOutput, idx.slice(0, currDepth - 1));
                                const insertPos = [...idx.slice(0, currDepth - 1), itemParent.length ?? 0]
                                testOutput = updateTensor(testOutput, insertPos, itemCopy)
                            }
                        })
                    }
                }

                return -1;
            });

            // Finalize test output
            testOutput.forEach((x, i) => {
                if (x instanceof DatumArray) x.tensorName = x.tensorName || `arg${i + 1}`;
            });
            testOutput = DatumArray.from(testOutput, null, '__gate__', null)

            // Create empty output template to return when no inputs have yet reached the master gate
            const emptyOutput = GeelCore.#Utilities.cloneTelemetryDataTensor(testOutput)
            traverseRaggedTensorDF(emptyOutput, (el, idx, parentArr) => {
                parentArr.splice(0, parentArr.length);
                return -1;
            })

            const inferenceFn = (callNo, args) => {
                let masterGateOutputs = [];

                traverseRaggedTensorDF(args, (currEl, idx, parentRef) => {

                    const argNo = idx[0];
                    const argIdx = idx.slice(1, idx.length);
                    const tensInfoArr = args[argNo].tensorPathInfo(argIdx).map?.(x => [x.dimType, x.tensorName, x.tensorType]) ?? [];
                    const dimKeyArr = [`arg${argNo}`, ...tensInfoArr.map(x => `${(x[2] || x[0])}/${x[1]}`)];
                    let currDepth = idx.length - 1;

                    while (currDepth >= 0) {
                        const [gateDimType, gateArrName, gateArrType] = tensInfoArr[currDepth - 2] ?? [];
                        const [slotDimType, slotArrName, slotArrType, slotScalName] = tensInfoArr[currDepth - 1] ?? [];
                        const currGateKey = dimKeyArr.slice(0, currDepth - idx.length).join(',');
                        const currSlotKey = dimKeyArr[currDepth];
                        const {queues, slots} = gateMap.get(currGateKey);

                        // Grab the queue locations at this slot and begin move this input element to the proper
                        // gate queues
                        for (const qi of slots.get(currSlotKey).values()) {
                            if (Array.isArray(currEl) && slotDimType !== undefined)
                                queues[qi]
                                    .push(DatumArray
                                        .from(currEl, slotDimType, slotArrName, slotArrType));
                            else if (slotDimType !== undefined)
                                queues[qi]
                                    .push(DatumArray
                                        .from([currEl], slotDimType, slotArrName, slotArrType));
                            else if (Array.isArray(currEl) && !(currEl instanceof DatumArray))
                                queues[qi].push(...currEl)
                            else
                                queues[qi].push(currEl);
                        }

                        // Calculate the length of the smallest queue at this gate level
                        const minQueueLen = queues.reduce((pv, cv) => {
                            pv = cv.length < pv.length ? cv : pv;
                            return pv
                        }).length;

                        // Check if all gate queues have at least one element before proceeding
                        if (minQueueLen < 1) break;

                        // Begin dequeue-ing elements from the queues until the smallest queue is finally emptied
                        // (implementation detail: the length of the smallest queue will always be 1 or 0). Collect
                        // these elements in 'nextEl' and carry them over to the next gate (loop iteration)
                        let nextEl = [];
                        for (const queue of queues) {
                            for (let i = 0; i < minQueueLen; i++) {
                                const qItem = queue.shift();
                                if (Array.isArray(qItem) && !(qItem instanceof DatumArray))
                                    nextEl.push(...qItem);
                                else
                                    nextEl.push(qItem);
                            }
                        }

                        currEl = nextEl;
                        currDepth--;
                    }

                    // If the depth reached was less than zero, it means the inputs made it all the way to the master
                    // gate. Push the element to the master gate outputs array
                    if (currDepth < 0)
                        masterGateOutputs.push(...currEl);

                    // Clear all elements from parent array when finished traversing. This is done so we can use the
                    // inputs as the empty return value if the master gate has not been cleared
                    if (idx[idx.length - 1] >= parentRef.length - 1) {
                        parentRef.splice(0, parentRef.length);
                    }
                });

                // Check if any data has made it to the master gate
                // If there is only one item in the master gate queue, we can just return it with the added gate dim
                if (masterGateOutputs.length === 1) {
                    masterGateOutputs.forEach((x, i) => {
                        if (x instanceof DatumArray) x.tensorName = x.tensorName || `arg${i + 1}`;
                    });

                    return DatumArray.from(masterGateOutputs, null, '__gate__', null);
                }

                // If there are more than one outputs in the master gate queue, we need to concatenate the outputs
                // along the last dimension (stacking) with respect to the number of arguments in the gate function.
                // This ensures a single, full tensor comes out of the gate, and the arguments for the gate function
                // can be found inside the new (first) gate dim
                if (masterGateOutputs.length > 1) {
                    let concatenated = masterGateOutputs.slice(0, args.length);

                    for (let i = 0; i < masterGateOutputs.length / args.length; i++) {
                        const outputSlice = masterGateOutputs.slice((i + 1) * args.length, (i + 2) * args.length);

                        traverseRaggedTensorDF(outputSlice, (el, idx, parentRef) => {
                            accessTensor(concatenated, idx.slice(0, -1)).push(...parentRef);
                            return -1;
                        });
                    }

                    concatenated.forEach((x, i) => {
                        if (x instanceof DatumArray) x.tensorName = x.tensorName || `arg${i + 1}`;
                    });

                    return DatumArray.from(concatenated, null, '__gate__', null)
                }

                return GeelCore.#Utilities.cloneTelemetryDataTensor(emptyOutput);
            }

            return {
                testOutput,
                inferenceFn
            }
        },
        // endregion
    }

    /**
     * @readonly
     * @type {GeelCore}
     */
    static runtime = new GeelCore();

    /**
     * @type {Map<string, Datum>}
     */
    #variables;

    /**
     * @private
     * @constructor
     */
    constructor() {
        this.#variables = new Map();

        /** @type {Object<string, string[]>} */
        const fnPseudonymTable = {
            last: [],
            min: [],
            max: [],
            range: [],
            sum: ['total'],
            count: [],
            mean: ['avg', 'average'],
            med: ['median'],
            mode: [],
            svar: ['samplevariance', 'var'],
            pvar: ['populationvariance', 'var'],
            stdev: ['std', 'standarddeviation'],
            add: [],
            sub: ['subtract'],
            mul: ['multiply'],
            div: ['divide'],
            mod: ['modulo'],
            pow: ['exp'],
            root: ['sqrt'],
            log: ['ln'],
            abs: [],
            sin: ['sinh', 'asin', 'asinh'],
            sinh: ['sin'],
            asin: ['sin'],
            asinh: ['sin'],
            cos: ['cosh', 'acos', 'acosh'],
            cosh: ['cos'],
            acos: ['cos'],
            acosh: ['cos'],
            tan: ['tanh', 'atan', 'atanh'],
            tanh: ['tan'],
            atan: ['tan'],
            atanh: ['tan'],
            img: ['image'],
            xy: ['xy', 'xyz', 'xyzw'],
            chanvars: ['channelvars', 'vars'],
            tagvars: ['vars'],
            srcvars: ['source', 'vars'],
            valvars: ['value', 'vars'],
            stavars: ['statevars', 'vars'],
            seqvars: ['vars'],
            collect: [],
            concat: ['cat', 'concatenate'],
            transpose: [],
            gate: [],
        };

        TeletypeController.shared.addSourceData(
            'geel',
            Object.keys(GeelCore.#Functions).map((fnName) => {
                const word = fnName.toUpperCase();
                const info = {dataType: 'function', sourceExt: 'functions'};
                const pseudonyms = fnPseudonymTable[fnName] ?? [];
                return {word, info, pseudonyms};
            })
        );
    }

    /**
     * @param {string} expression
     * @returns ParsedExpressionComponents
     * @throws {Error}
     */
    evaluate(expression) {

        // Define control chars
        const pushCallChars = new Set(['(']);
        const popCallChars = new Set([')']);
        const pushVarChars = new Set([',']);
        const escapeChars = new Set(['`']);
        const stringChars = new Set([`'`, `"`]);

        // Keep track of call stack, var stack, pos stack, buffer, escape context, expression info (note: the posStack
        // and resolvedPosition arrays are ultimately used for mapping the abs_pos of an item in the call stack or
        // var stack to its location in the expression string)
        let resolvedCalls = [];
        let resolvedVars = [];
        let resolvedPositions = [];
        let resolvedTypes = [];
        let callStack = [];
        let varStack = [];
        let posStack = [];
        let buffer = '';
        let escapeFlag = false;
        let stringFlag = false;

        // Since multiple vars/args can be passed to a call, the varStack consists of an array of arrays, and this is
        // a method to add a var to the last array of vars in the varStack
        const varStackPushPush = (item) => {
            // If the last var/arg in the last array in the varStack is the number, 1, perform a replacement op rather
            // than a push op on the var/arg list in the varStack (see check for push var control character in below
            // loop for context)
            if (varStack[varStack.length - 1][varStack[varStack.length - 1].length - 1] === 1)
                varStack[varStack.length - 1][varStack[varStack.length - 1].length - 1] = item;
            else
                varStack[varStack.length - 1].push(item);
        }

        // A method that is similar to the one above, only for the posStack array rather than the varStack array, and
        // without the additional complications
        const posStackPushPush = (item) => {
            if (Array.isArray(posStack[posStack.length - 1]))
                posStack[posStack.length - 1].push(item);
            else
                posStack.push([item]);
        }

        // Iterate through characters in expression string
        for (let pos = 0; pos < expression.length; pos++) {
            const char = expression[pos];

            // Escape flag checks
            if (escapeFlag && escapeChars.has(char)) { buffer += char; escapeFlag = false; continue }
            if (escapeChars.has(char) && !stringFlag) { buffer += char; escapeFlag = true; continue }
            if (escapeFlag) { buffer += char; continue }

            // String flag checks
            if (stringFlag && stringChars.has(char)) { buffer += char; stringFlag = false; continue }
            if (stringChars.has(char) && !escapeFlag) { buffer += char; stringFlag = true; continue }
            if (stringFlag) { buffer += char; continue }

            // Check for stack control characters
            if (pushCallChars.has(char)) {
                // Push current buffer string (should be function name or empty) to callStack array, push empty array to
                // varStack (to be filled with args later - or not I suppose), track abs_pos info, then clear buffer.
                // But before we do the above operations, we must check if the varStack is not empty. If varStack is not
                // empty (or callStack for that matter), this indicates this next call we are about to push to the
                // callStack is inside the current call. As such, push -1 to the last arg/var list in the varStack which
                // represents the args/vars for the current/outer call on the callStack to indicate this var will be the
                // computed result of inner call that is about to be pushed to the callStack. This will be consumed
                // later
                if (varStack.length > 0) varStackPushPush(-1);
                callStack.push(buffer.trim());
                varStack.push([]);
                posStack.push([pos - buffer.length, pos]);
                posStack.push([]);
                buffer = '';
            }
            else if (popCallChars.has(char)) {
                // Pop last call name off the callStack, add it to the resolvedCalls array, then do the same for the
                // last var/arg list in the varStack and add it to the resolvedVars array.
                // But first, move the current buffer value to the current (last) var/arg list in the varStack if the
                // buffer is not empty. Update abs_pos info and clear buffer when finished
                if (buffer.trim() !== '') {
                    varStack[varStack.length - 1].push(buffer.trim());
                    posStackPushPush([pos - buffer.length, pos]);
                }
                resolvedCalls.push(callStack.pop());
                resolvedVars.push(varStack.pop());
                resolvedPositions.push(posStack.pop());
                resolvedPositions.push(posStack.pop());
                buffer = '';
            }
            else if (pushVarChars.has(char)) {
                // Push the current buffer value to the current (last) var/arg list in the varStack.
                // If the varStack is not empty (or callStack for that matter), this indicates that the variable (or
                // function result) we are about to push to the varStack exists outside of any function parameters. As
                // such, it will be assumed that the user wants to COLLECT this variable with another variable that will
                // come next in the expression string, so we'll push the COLLECT function to the callStack on behalf of
                // the user, and we'll push the vars/args to be used in the COLLECT function specified as whatever var
                // name is in the current buffer value (or -1 if the buffer is empty which will serve to point to the
                // previous in-line function result if one exists - fails otherwise) and 1 as the second var/arg which
                // serves to point to the next in-line variable or function result if one exists - fails otherwise.
                // Update abs_pos info and clear buffer when finished
                if (varStack.length === 0) {
                    callStack.push('');
                    varStack.push([buffer.trim() || -1, 1]);
                    posStack.push([[pos - buffer.length, pos]])
                    if (buffer.trim() !== '') posStackPushPush([])
                    else posStack.push([])
                }
                else if (buffer.trim() !== '') {
                    varStackPushPush(buffer.trim());
                    posStackPushPush([pos - buffer.length, pos])
                }
                buffer = '';
            }
            else {
                // No stack operations performed; add character to buffer string
                buffer += char
            }
        }

        // Finished parsing expression string
        // Check if there is still a value inside the buffer, and if so, push or push push it to the varStack
        if (buffer.trim() !== '') {
            if (varStack.length > 0) varStackPushPush(buffer.trim());
            else varStack.push([buffer.trim()]);
            posStackPushPush([expression.length - buffer.length, expression.length])
        }

        // If there are still any items left on the callStack or varStack, pop them off into the resolvedCalls and
        // resolvedVars arrays (this ensures we've collected all variables specified by the user and also allows for
        // a more 'soft' or 'relaxed' syntax as users don't always have to close their function calls with a closing
        // parentheses unless the expression becomes ambiguous without them)
        for (let i = varStack.length - 1; i >= 0; i--) {
            resolvedCalls.push(callStack.pop());
            resolvedVars.push(varStack.pop());
        }

        // Do the same as above, except for the posStack which interleaves between the callStack and varStack
        for (let i = posStack.length - 1; i >= 0; i--) {
            resolvedPositions.push(posStack.pop());
        }

        // Remove empty items that were created to receive future positions of variables - but never did - from
        // the resolvedPositions array, and flatten any 2d arrays it might contain. Also, remove any invalid ranges
        for (let i = 0; i < resolvedPositions.length; i++) {
            if (!resolvedPositions[i] || resolvedPositions[i].length === 0) {
                resolvedPositions.splice(i, 1);
                i--;
            }
            else if (Array.isArray(resolvedPositions[i][0])) {
                resolvedPositions.splice(i, 1, ...resolvedPositions[i]);
                //i--;
            }
        }

        // Iterate through resolvedVars (and resolvedCalls by extension) in order to parse the types found in the
        // expression and to perform type coercion where needed to be worked with easily at a later time
        for (let i = 0; i < resolvedVars.length; i++) {
            if (resolvedVars[i] == null)
                continue;

            // Before continuing, inspect the corresponding call name for this abs_pos that will receive the vars/args
            // at this abs_pos. If the call name is empty, it means that the user entered parentheses in the expression
            // without providing function name in which case it will be assumed that the user wants to vertically
            // stack whatever variables are within the parentheses
            if (resolvedCalls[i] === '') resolvedCalls[i] = 'COLLECT'

            // Loop through list of individual vars/args inside resolvedVars at this abs_pos
            for (let j = 0; j < resolvedVars[i].length; j++) {
                const varName = resolvedVars[i][j];

                // Parse var type
                // Ensure var exists first
                if (!varName) {
                    resolvedTypes.push('')
                    continue;
                }

                const varStartChar = varName[0];
                const varEndChar = varName[varName.length - 1];

                // Check for computed types
                // At this point everything in the resolvedVars array should be a string type except for vars/args
                // that need to be computed which are represented by neg numbers that indicate the call abs_pos of the
                // computed value relative to the current call abs_pos, and since we will be converting the actual
                // number values entered by the user from strings to numbers, we need a way to discern the two, so we'll
                // just replace call abs_pos number with a function that returns the call abs_pos number as to not
                // confuse this variable later with an actual number
                if (typeof varName === 'number') {
                    resolvedVars[i][j] = () => varName;
                }

                // Check for string
                else if (stringChars.has(varStartChar) && stringChars.has(varEndChar) && varStartChar === varEndChar) {
                    resolvedVars[i][j] = varName.slice(1, -1);
                    resolvedTypes.push('string');
                }

                // Check for number
                else if (parseFloat(varName).toString() === varName) {
                    resolvedVars[i][j] = parseFloat(varName);
                    resolvedTypes.push('number');
                }

                // If this variable did not match any of the above types, it is assumed to be a channel variable
                else {
                    // Check if variable has escape characters surrounding it first, then remove them if so
                    const isEscaped = escapeChars.has(varStartChar) && escapeChars.has(varEndChar);
                    if (isEscaped && varStartChar === varEndChar) resolvedVars[i][j] = varName.slice(1, -1);

                    // Check if this channel has been discovered. If so, replace this variable with the discovered
                    // telemetry data which can be used for testing the expression and other things. If this channel
                    // has not been discovered, replace this variable with an error which should make the expression fail
                    // later on as expected
                    if (this.#variables.has(resolvedVars[i][j])) {
                        resolvedVars[i][j] = this.#variables.get(resolvedVars[i][j]);
                        resolvedTypes.push('channel');
                    }
                    else {
                        resolvedVars[i][j] = new GeelException(`Channel '${resolvedVars[i][j]}' not found`);
                        resolvedTypes.push('unknown');
                    }
                }
            }

            // Since the resolvedTypes array (and resolvedPositions for that matter) interleave between the resolvedVars
            // and resolvedCalls, in that order - always, push type 'function' to the resolvedTypes array if the
            // function exists, else push type 'unknown'
            const callName = resolvedCalls[i]?.toLowerCase();
            if (GeelCore.#Functions.hasOwnProperty(callName)) resolvedTypes.push('function');
            else resolvedTypes.push('unknown')
        }

        // console.log('CALLS', resolvedCalls)
        // console.log('ARGS ', resolvedVars)
        // console.log('POS  ', resolvedPositions)
        // console.log('TYPES', resolvedTypes)
        // if (resolvedTypes.length > resolvedPositions.length)
        //     resolvedTypes = resolvedTypes.slice(0, resolvedPositions.length)  // for top level implicit function

        return { resolvedCalls, resolvedVars, resolvedPositions, resolvedTypes }
    }

    /**
     * @param {ExpressionFunctionContext} context
     * @param {string | ParsedExpressionComponents} expression
     * @returns {{inferenceFn: (data: Datum | Datum[]) => TelemetryDataTensor, testOutput: TelemetryDataTensor}}
     * @throws {Error}
     */
    transpile(context, expression) {

        // Parse entities from expression syntax (both of these arrays are returned in stack order / invocation order)
        let resolvedCalls, resolvedVars, resolvedPositions;
        if (typeof expression === 'string') {
            try {
                const expressionInfo = this.evaluate(expression);
                resolvedCalls = expressionInfo.resolvedCalls;
                resolvedVars = expressionInfo.resolvedVars;
                resolvedPositions = expressionInfo.resolvedPositions;
            } catch (e) {
                throw new GeelException('Expression contains syntax errors')
            }
        }
        else {
            resolvedCalls = expression.resolvedCalls;
            resolvedVars = expression.resolvedVars;
            resolvedPositions = expression.resolvedPositions;
        }

        // Setup call queue, arg queue
        /** @type {Array<ExpressionFunctionResult>} */
        let callStack = [];
        let argStack = [];
        let currCallNo = 0;
        let callStrPosIdx = 0;

        // Begin dequeue-ing the calls in the resolvedCalls array and adding them to callStack along with the arguments
        // for each call in the resolvedVars array
        while (resolvedCalls.length > 0) {
            const callName = resolvedCalls.shift();
            let callArgs = resolvedVars.shift();

            if (callName === undefined && callArgs === undefined) continue;

            let callStrPos = resolvedPositions[callStrPosIdx + callArgs.length];

            // Ensure none of the arguments that need to be passed to this call are errors. If there are any errors, it
            // means the user provided a channel variable that does not exist (yet), or a function that isn't
            // specified/supported in the expression
            callArgs.forEach((val, i) => {
                if (val instanceof Error) {
                    if (val instanceof GeelException) {
                        val.locale = resolvedPositions[callStrPosIdx + i];
                    }
                    throw val
                }
            })

            // Make sure the call name is not undefined. If it is, it means that the expression consists of a single
            // variable/channel. In this case, we need only return an inference function that returns whatever data
            // is passed to it which should be the raw channel data
            if (callName === undefined && callArgs.length === 1) {
                const chanData = callArgs[0];
                const chanArr = DatumArray.from([chanData], null, chanData.channel, GeelFieldType.CHANNEL);
                callStack.push({testOutput: chanArr, inferenceFn: (callNo, args) => args[0]});
                argStack.push(callArgs);
                break;
            }

            // Ensure a function exists that matches the callName
            if (!GeelCore.#Functions.hasOwnProperty(callName.toLowerCase()))
                throw new GeelException(`Function '${callName}' not found`, 0, callStrPos);

            // At this point, we will need to make a distinction between raw arguments and computed arguments for
            // dealing with nested functions. Raw arguments can either be arguments passed directly to the function, or
            // arguments passed to a nested function within the function. Computed arguments would of course be the
            // return value of calls to nested functions. We need to do this in order to propagate the testing inputs
            // and outputs forward which allow us to validate the expression before it is fully compiled and called
            // during inference, but we also need to keep track of the raw arguments so we can slot them accordingly
            // later. Also, here is where we should un-squeeze any channel variables (telemetry data) to pass as test
            // data since raw channel data will always come in as a 1d array - only do this with the computed value
            /** @type {Array<{raw: unknown | unknown[], computed: unknown | unknown[]}>} */
            callArgs = callArgs.map(val => {
                return {
                    raw: val,
                    computed: val instanceof Datum
                        ? DatumArray
                            .from([Datum.from(val)], null, val.channel, GeelFieldType.CHANNEL)
                        : val
                }
            })

            // If any of the call arguments consist of functions (the to-be computed results of functions), locate these
            // functions in the callStack - they should already be there at the end of the queue - and chain them to
            // this function, then remove them from the callStack since all of them will be invoked by calling this one
            // function instead of calling each of them directly - give the same treatment to the argStack
            let nestedCalls = [];
            let hasNestedCalls = false;
            for (let i = callArgs.length - 1; i >= 0; i--) {
                if (typeof callArgs[i].raw !== 'function') { nestedCalls.unshift(null); continue; }
                nestedCalls.unshift(callStack[callStack.length - 1].inferenceFn);
                callArgs[i].raw = argStack[argStack.length - 1];
                callArgs[i].computed = callStack[callStack.length - 1].testOutput;
                callStack.pop()
                argStack.pop();
                hasNestedCalls = true;
            }

            // Build the function for this expression call and add it to the callStack, then, and also, add its raw args
            // to the argStack for tracking purposes
            let expRes;
            try {
                /** @type {ExpressionFunction} */
                const expFn = GeelCore.#Functions[callName.toLowerCase()];
                expRes = expFn(context, callArgs.map(x => x.computed));
                callStack.push(expRes);
                argStack.push(callArgs.map(x => x.raw));
            }
            catch (e) {
                if (e instanceof GeelException) e.locale = callStrPos;
                throw e;
            }

            // Swizzle the resulting inference function by layering any nested functions (which need to be computed
            // first, of course) between the CALL to the inference function and the actual invocation of the raw
            // inference function. This allows us to compute the nested functions first, and pass their outputs as args
            // to the outer function
            const rawInferenceFn = expRes.inferenceFn;
            const inferenceCallNo = currCallNo;
            expRes.inferenceFn = (_, args) => {

                // Replace args for nested functions with computed results of calls to nested functions w/provided args
                for (let i = 0; i < args.length; i++)
                    if (nestedCalls[i] != null)
                        args[i] = nestedCalls[i](null, args[i]);

                // Return call to raw inference function with computed args
                return rawInferenceFn(inferenceCallNo, args);
            }

            currCallNo++;
            callStrPosIdx += callArgs.length;
        }

        // At this point, whatever is left in the stacks - should be just one function and one arg set - will need
        // to be integrated into a master inference function that should control slotting arguments to the proper calls
        // at the bottom/outermost level. This master inference function should only ever receive raw telemetry/channel
        // data, so any constants that appear as arguments anywhere will need to be stored inside the function - this
        // will occur when we make a reference to the argument queue and will also pull in any channel data that was
        // used for testing which we don't need, but it should be pretty negligible since only one sample item from
        // each channel being used in the expression should have been used
        const bottomInferenceFn = callStack[0].inferenceFn;
        const bottomTestOutput = callStack[0].testOutput;
        const bottomArgsTemplate = argStack[0];

        /** @type {(data: Datum[] | Datum) => TelemetryDataTensor} */
        const masterInferenceFn = (data) => {
            data = Array.isArray(data) ? data : [data];
            data = structuredClone(data)

            /** @type {Datum[]} */
            data = data.map(x => Datum.from(x))

            // Split telemetry data stream into 2d array where each row consists of data for a single channel, except
            // just use a map with the channel name as the key instead of a 2d array
            /** @type {Map<string, Datum[]>} */
            let chanMap = new Map();
            data.forEach(x => chanMap.has(x.channel) ? chanMap.get(x.channel).push(x) : chanMap.set(x.channel, [x]));


            // FIXME: some of the below logic could be computed beforehand outside of this function such that we only
            //  need to iterate through the channels provided in the input to this function and not any of the constants
            //  or other channels by searching for the indices in the args array that are channel arguments and then
            //  just map those to the channel inputs - this could save some compute for larger expressions

            // TODO: duplicate channel inputs should be renamed

            // Since the only true variables of the expression consist of channel data, we need only replace the
            // test args that are instances of Datum (channel data). The rest of the test args which were
            // derived from the user provided expression can be kept since they are constants that don't change
            // from invocation to invocation. If we don't have any data for a channel that appears in the
            // expression, be sure to replace that channel argument with an empty array in the invocation
            let bottomArgs = structuredClone(bottomArgsTemplate)

            // Loop iterate through all args and nested args and perform replacements for channel inputs
            traverseRaggedTensorDF(bottomArgs, (el, idx, parentArr) => {
                const parentPos = idx[idx.length - 1];

                if (el instanceof Object && chanMap.has(el.channel)) {
                    const chanVec = chanMap.get(el.channel).map(x => Datum.from(x));
                    parentArr[parentPos] = DatumArray.from(chanVec, null, el.channel, GeelFieldType.CHANNEL);
                }
                else if (el instanceof Object) {
                    parentArr[parentPos] = DatumArray.from([], null, el.channel, GeelFieldType.CHANNEL);
                }
            });

            // Finally, invoke bottom/outermost inference function and return result
            return bottomInferenceFn(0, bottomArgs);
        }

        return {inferenceFn: masterInferenceFn, testOutput: bottomTestOutput}
    }

    /**
     * Adds a variable (telemetry data template value) to the geel runtime scope. Returns false if variable is already
     * part of runtime scope
     * @param {Datum} variable
     * @returns {boolean}
     */
    scopeRuntimeVariable(variable) {
        if (this.#variables.has(variable.channel)) return false;
        this.#variables.set(variable.channel, variable);

        TeletypeController.shared
            .addSourceData('geel', [{
                word: variable.channel,
                info: {sourceExt: 'runtime', dataType: Datum.friendlyValType(variable.value_type)},
                pseudonyms: []}]);

        return true;
    }
}

/*
(ADD(myDog, 1), channel1)
*/