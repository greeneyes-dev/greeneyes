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

import { DatumCacheStoreAxesTranslator } from './datum-cache-store.axes.translator.js';
import {DatumCacheStoreHyperparams} from "./datum-cache-store.hyperparams.js";
import {DatumCacheStoreAlertType} from "../enums/datum-cache-store.alert-type.js";


/**
 * DatumCacheStoreAxes
 *
 * Represents a collection of axes used in a DatumCacheStore context.
 * Each axis defines its data type, optional field override, and translation logic
 * for mapping between raw values and spatial coordinates.
 */
export class DatumCacheStoreAxes {
    /** @type {DatumCacheStoreConfigOptions} */
    #sharedConfig;

    /** @type {('number'|'date'|'boolean'|'string')[]} */
    dtypes;

    /** @type {(GeelFieldType.Value|null)[]} */
    overrides;

    /** @type {(DatumCacheStoreAxesTranslator|null)[]} */
    translators;

    /** @type {number} */
    get count () { return this.dtypes.length; }

    /**
     * @param {DatumCacheStoreConfigOptions} config
     */
    constructor(config) {
        this.#sharedConfig = config;
        this.clear();
    }

    /**
     * Adds a new axis definition to this set.
     * @param {'number'|'date'|'boolean'|'string'} dtype
     * @param {GeelFieldType.Value|null} override
     * @param {DatumCacheStoreAxesTranslator|null} translator
     */
    addAxis(dtype, override, translator) {
        const {defaultDescriptorForDiscreteAxes} = this.#sharedConfig;
        const useDefaultTranslatorIfNeeded = this.#isDtypeDiscrete(dtype) && defaultDescriptorForDiscreteAxes;
        const defaultTranslator = useDefaultTranslatorIfNeeded
            ? DatumCacheStoreAxesTranslator.from(defaultDescriptorForDiscreteAxes) : null

        this.dtypes.push(dtype);
        this.overrides.push(override);
        this.translators.push(translator ?? defaultTranslator);
    }

    /**
     * Updates the entire axis configuration set.
     * This replaces any existing axes and optionally reuses translators
     * when the provided override has not changed and the axis count is stable.
     * All dtypes are updated to `undefined` as a result of this function
     * @param {number} nAxes
     * @param {(AxisDescriptorType.Value|null)[]} [axisDescriptors=[]]
     * @param {(GeelFieldType.Value|null)[]} [axisOverrides=[]]
     */
    reconfigure(nAxes, axisDescriptors = [], axisOverrides = []) {
        const nAxesPrev = this.count;
        const prevOverrides = this.overrides;
        const prevTranslators = this.translators;
        this.clear();

        for (let i = 0; i < nAxes; i++) {
            const override = axisOverrides[i] ?? null;
            const descriptor = axisDescriptors[i];
            const descriptorTranslator = descriptor ? DatumCacheStoreAxesTranslator.from(descriptor) : null;
            const overrideDidNotChange = override?.toString() === prevOverrides[i]?.toString();
            const arePrevAxesStable = nAxesPrev === nAxes;
            const isPrevTranslatorApplicable = overrideDidNotChange && arePrevAxesStable;
            const prevTranslator = isPrevTranslatorApplicable ? prevTranslators[i] : null;
            this.addAxis(undefined, override, descriptorTranslator ?? prevTranslator);
        }
    }

    /**
     * Clears all axis definitions.
     */
    clear() {
        this.dtypes = [];
        this.overrides = [];
        this.translators = [];
    }

    /**
     * Enforces the configured axis alignment policy.
     * This may cause the input coordinate to be reshaped, coerced,
     * or otherwise mutated to fit the template axes (`this`).
     * This may also result in the template axes being mutated and subsequently,
     * requiring a repartition of an underlying dataset.
     * Returns alignment issues (if any) and suggested course of action for said issues
     * @param {{axisDtypes: string[], axisValues: KDNodeComparableType[] & KDNodeComparableType[][]}} coordInfo
     * @param {number} nAxesTarg
     * @returns {{misalignmentInfo: DatumCacheStoreAlertHookContext,
     *            requiresRepartition: boolean, irreconcilable: boolean, axis: number}[]}
     */
    synchronizeWith(coordInfo, nAxesTarg) {
        const policy = this.#sharedConfig.axisMisalignmentPolicy;
        const dimSourcingStyle = this.#sharedConfig.dimSourcingStyle;
        const defaultComparableType = DatumCacheStoreHyperparams.DEFAULT_COMPARABLE_TYPE;
        const defaultComparableTypeCoercionOp = DatumCacheStoreHyperparams.DEFAULT_COMPARABLE_TYPE_COERCION_OP;
        const {axisDtypes: coordDtypes, axisValues: coordValues} = coordInfo;

        /** @type {DatumCacheStoreAlertHookContext[]} */
        let issues = [];
        let requiresRepartition = false;
        let irreconcilable = false;

        // Check if we need to trim or unsqueeze the axes we just computed
        // in order to fit the number of axes needed
        if (coordDtypes.length !== nAxesTarg) {
            const diff = coordDtypes.length - nAxesTarg;

            if (diff > 0) {
                // Trim
                if (dimSourcingStyle === 'depth-first') {
                    coordValues.splice(0, diff);
                    coordDtypes.splice(0, diff);
                } else {
                    coordValues.length = nAxesTarg;
                    coordDtypes.length = nAxesTarg;
                }
            }
            else if (diff < 0) {
                // Unsqueeze
                const n = Math.abs(diff);
                const zeros = Array(n).fill(0);
                const zty = Array(n).fill("number");

                if (dimSourcingStyle === 'depth-first') {
                    coordValues.unshift(...zeros);
                    coordDtypes.unshift(...zty);
                } else {
                    coordValues.push(...zeros);
                    coordDtypes.push(...zty);
                }
            }
        }

        /**
         * (Helper function for writing axis descriptions in alert messages in subsequent logic)
         * @type {(axisPos: number) => string}
         */
        const axisDesc = (axisPos) => {
            const dimNo = dimSourcingStyle === 'depth-first' ? axisPos - nAxesTarg : axisPos + 1;
            const dimOverride = this.overrides[axisPos];
            return dimOverride != null ? `${dimOverride} axis` : `axis #${dimNo}`;
        }

        // Check for null axis values before checking for mismatches to avoid potentially repartitioning
        // over a datum that we ought to ignore anyway - just return if all axes types align while we're checking
        for (let i = 0; i < nAxesTarg; i++) {
            if (coordValues[i] == null || coordDtypes[i] == null)
                return [{
                    misalignmentInfo: {
                        alertType: DatumCacheStoreAlertType.AXIS_NULL_ENCOUNTER,
                        alertMsg: `Encountered null value along ${axisDesc(i)}`
                    },
                    irreconcilable: true,
                    requiresRepartition: false,
                    axis: i
                }]

            if (coordDtypes[i] !== this.dtypes[i]) break;
            else if (i + 1 >= nAxesTarg) return [];
        }

        // One or more axis do not agree on the same data type.
        // Find the type mismatches between target axis types (current kd tree axis types)
        // and the provided axis types
        for (let i = 0; i < nAxesTarg; i++) {
            if (coordDtypes[i] === this.dtypes[i]) continue;

            if (this.count <= i) {
                this.addAxis(coordDtypes[i], null, null);
                requiresRepartition = true;
                issues[i] = {alertType: DatumCacheStoreAlertType.NEW_AXIS_CREATED,
                             alertMsg: `New axis created: ${axisDesc(i)}`};
                continue;
            }
            else if (this.dtypes[i] == null) {
                // Template axis dtype has yet to be configured - do it here
                this.#setAxisDtype(i, coordDtypes[i]);
                continue;
            }

            if (policy === 'coerce') {
                const ex1p1 = this.dtypes[i] === 'number' && coordDtypes[i] === 'string';
                const ex1p2 = ex1p1 && !isNaN(Number(coordValues[i]));
                const ex2p1 = this.dtypes[i] === 'date' && coordDtypes[i] === 'string';
                const ex2p2 = ex2p1 && !isNaN(Date.parse(coordValues[i])) && isNaN(Number(coordValues[i]));

                if (ex1p1 && ex1p2) {
                    coordValues[i] = Number(coordValues[i]);
                    coordDtypes[i] = "number";
                } else if (ex2p1 && ex2p2) {
                    coordValues[i] = new Date(Date.parse(coordValues[i]));
                    coordDtypes[i] = "date";
                } else if (this.dtypes[i] !== defaultComparableType) {
                    this.dtypes[i] = defaultComparableType;
                    coordValues[i] = defaultComparableTypeCoercionOp(coordValues[i]);
                    coordDtypes[i] = defaultComparableType;
                    requiresRepartition = true;
                } else {
                    coordValues[i] = defaultComparableTypeCoercionOp(coordValues[i]);
                    coordDtypes[i] = defaultComparableType;
                }

                if (requiresRepartition)
                    issues[i] = {
                        alertType: DatumCacheStoreAlertType.AXIS_TYPE_COERCION,
                        alertMsg: `Repartition performed along ${axisDesc(i)} in order to reconcile`
                            + ` ${this.dtypes[i]} datatypes with ${coordDtypes[i]} datatypes. All values`
                            + ` along ${axisDesc(i)} are now treated as ${this.dtypes[i]} datatypes`
                    };
                else
                    issues[i] = {
                        alertType: DatumCacheStoreAlertType.AXIS_TYPE_COERCION,
                        alertMsg: `One or more values along ${axisDesc(i)} were coerced from a ${coordDtypes[i]}`
                            + ` datatype to a ${this.dtypes[i]} datatype in order to conform with`
                            + ` established axis datatypes`
                    };
            }
            else if (policy === 'ignore') {
                irreconcilable = true;
                issues[i] = {
                    alertType: DatumCacheStoreAlertType.DATUM_IGNORED,
                    alertMsg: `Datum dropped due to data type mismatch along ${axisDesc(i)}`
                        + ` (required-type: ${this.dtypes[i]}, found-type: ${coordDtypes[i]})`
                };
                break;
            }
        }

        return issues.flatMap((issue, i, arr) => {
            if (!issue) return [];
            return {
                misalignmentInfo: issue,
                irreconcilable: i === arr.length - 1 ? irreconcilable : false,
                requiresRepartition: i === arr.length - 1 ? requiresRepartition : false
            };
        });
    }

    /**
     * Helper function to determine whether the given data type is discrete (non-continuous).
     * Currently, only `'boolean'` and `'string'` types are considered discrete.
     * @param {string} dtype
     * @returns {boolean}
     */
    #isDtypeDiscrete(dtype) {
        return dtype === 'boolean' || dtype === 'string';
    }

    /**
     * Updates the dtype of the indicated axis if the current dtype is not yet configured
     * @param {number} i
     * @param {'number'|'date'|'boolean'|'string'} dtype
     */
    #setAxisDtype(i, dtype) {
        if (i < 0 || i >= this.dtypes.length || this.dtypes[i] !== undefined)
            throw Error('Invalid axis dtype update');

        this.dtypes[i] = dtype;

        const {defaultDescriptorForDiscreteAxes} = this.#sharedConfig;
        const useDefaultTranslatorIfNeeded = this.#isDtypeDiscrete(dtype) && defaultDescriptorForDiscreteAxes;
        const defaultTranslator = useDefaultTranslatorIfNeeded
            ? DatumCacheStoreAxesTranslator.from(defaultDescriptorForDiscreteAxes) : null

        this.translators[i] = this.translators[i] ?? defaultTranslator;
    }
}
