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

export class BaseEnum {

    /**
     * (Note: do not add additional stored properties when subclassing - they will not be carried over when `.from()`
     * is called on the enum class - use `info` instead (if you must do this, override the `.from()` method and pray))
     */
    static Value = class {

        /**
         * @constructor
         * @param {number | string} rawValue
         * @param {string | null} [displayName=null]
         * @param {number | null} [sortOrder=null]
         * @param {object | null} [info=null]
         */
        constructor (rawValue, displayName = null, sortOrder = null,
                     info = null) {
            this.rawValue = rawValue;
            this.displayName = displayName;
            this.sortOrder = sortOrder;
            this.info = info;
        }

        /**
         * Compares this enum value with another and checks for === equality between raw values
         * @param {BaseEnum.Value|typeof BaseEnum.Value} e
         */
        equals(e) {
            if (e instanceof BaseEnum.Value)
                return this.rawValue === e.rawValue;
            else if (typeof e === "function" && BaseEnum.Value.isPrototypeOf(e))
                return this.constructor === e;
            else
                return false;
        }

        toString() {
            return `(${this.rawValue}) ${this.displayName}`;
        }

        /**
         * Utility function for putting the initial constructor args back into an array in the order in which
         * the constructor expects them (this is mainly for faux enum extensions FYI)
         * @protected
         */
        _constructor_args() {
            return [this.rawValue, this.displayName, this.sortOrder, this.info]
        }
    }

    /**
     * Returns a list of all available values contained within the enum (values will be sorted by class declaration
     * order by default as of ES2015+ so only use sorted option when absolutely necessary - utilizes
     * BaseEnum.Value.sortOrder)
     * @param {boolean} [sorted=false]
     * @returns {BaseEnum.Value[]}
     */
    static enumerated(sorted = false) {

        /** @type {BaseEnum.Value[]} */
        const enumVals = Object.keys(this)
            .filter(key => this[key] instanceof this.Value && key !== 'Value')
            .map(key => this[key]);

        if (sorted)
            enumVals
                .sort((a, b) =>
                    (a.sortOrder ?? a.rawValue) - (b.sortOrder ?? b.rawValue))

        return enumVals;
    }

    /**
     * Creates a new instance of an enum value from a raw value. If no enum element has a raw value that matches, this
     * function will return null - also, this function fields already constructed enum values to make decoding simpler
     * @param {number | string | typeof BaseEnum.Value} rawValue
     * @returns {typeof BaseEnum.Value | null}
     */
    static from(rawValue) {
        if (rawValue instanceof this.Value)
            return rawValue

        const enumVal = this.__rawValueMap.get(rawValue);

        if (!enumVal)
            return null;

        return new this.Value(rawValue, enumVal.displayName, enumVal.sortOrder, enumVal.info);
    }

    /**
     * Freezes all static enum values and the class itself to prevent mutation, stashes a static dictionary for
     * quick lookups on raw values, and inserts the enum element symbol as the default displayName if none was provided.
     * Should be called only once after declaring the enum class
     * values are defined
     * @protected
     * @throws {Error}
     */
    static _finalize() {
        /**
         * @protected
         * @type {Map<(string|number), BaseEnum.Value>}
         */
        this.__rawValueMap = new Map();

        const enumKeys = Object.keys(this)
            .filter(key => this[key] instanceof this.Value && key !== 'Value');

        for (const key of enumKeys) {

            /** @type {BaseEnum.Value} */
            const val = this[key];

            if (this.__rawValueMap.has(val.rawValue))
                throw new Error(`Reusing raw values for different enum elements is not allowed (see: ${this.name})`);

            val.displayName = val.displayName || key;

            Object.freeze(val);

            this.__rawValueMap.set(val.rawValue, val);
        }

        Object.freeze(this);
    }
}

/**
 * @template ET
 */
export class DeprecatedEnum {
    // TODO: don't use this class for now, it's bad

    /**
     * Create a generic enum from a definition object
     * @constructor
     * @param {ET} definition - The enum definition
     * @returns {ET}
     */
    constructor(definition) {

        // Extract and freeze the enum options directly on `this`
        Object.entries(definition)
            .filter(([key, val]) => val instanceof DeprecatedEnumValue)
            .forEach(([key, value]) => {
                Object.defineProperty(this, key, {
                    value: Object.freeze(value),
                    writable: false,
                    enumerable: true,
                });
            });

        // Add methods directly to the instance
        Object.entries(definition)
            .filter(([key, value]) => typeof value === "function") // Include only methods
            .forEach(([key, method]) => {
                this[key] = method.bind(this);
            });
    }

    /**
     * Enumerate all options, sorted by their `order` property
     * @returns {DeprecatedEnumValue<VT>[]}
     */
    enumerated() {
        return Object.values(this)
            .filter((val) => val instanceof DeprecatedEnum.Value)
            .sort((a, b) => a.order - b.order);
    }

    /**
     * Get an option by its index in the ordered enumeration
     * @param {number} idx - The index
     * @returns {DeprecatedEnumValue<VT>}
     */
    atIndex(idx) {
        const options = this.enumerated();
        return options[idx] || null;
    }
}

/**
 * @template VT
 */
export class DeprecatedEnumValue {

    /**
     * @constructor
     * @param {VT} value
     * @param {number} order
     * @param {string} displayName
     */
    constructor(value, order, displayName = '') {
        this.value = value;
        this.order = order;
        this.displayName = displayName;
    }
}
