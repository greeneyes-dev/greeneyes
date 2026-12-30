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

/**
 * @template T
 * @typedef {new (...args: any[]) => T} Constructor
 */

/**
 * @template T
 * @typedef {(Base: Constructor<any>) => Constructor<T>} Mixin
 */

/**
 * Utility for building branded mixins with reliable `instanceof` support.
 *
 * This wrapper handles three things automatically:
 *  1. Applies a unique `Symbol` brand to all instances of the mixin.
 *  2. Defines a custom `Symbol.hasInstance` so `instanceof` works as expected.
 *  3. Exposes a canonical `Type` class for checking conformance directly.
 * ------------------------------------------------------------------------------
 * @example
 * // Defining a concrete mixin:
 * const MyMixin = BaseMixin(Base => class extends Base { myProp = 'myVal'; ... });W
 *
 * // Applying a concrete mixin to a class:
 * class MyClass extends MyMixin(Object) { ... }
 *
 * // Behavior (followed from above definitions):
 * const d = new MyClass("foo");
 * console.log(d instanceof MyMixin.Type);  // true
 * console.log(d.myProp);  // "myVal"
 *
 * @template T
 * @param {Mixin<T>} mixin User-provided mixin definition (class factory).
 * @returns {Mixin<T> & {Type: Constructor<T>}} Wrapped mixin + `Type`.
 */
export const BaseMixin = (mixin) => {

    const InnerMixin = (Base) => class extends Base {
        constructor(...args) {
            super(...args);
            this[mixin.__brand__] = true;
        }

        static [Symbol.hasInstance](obj) {
            return obj != null
                && typeof obj === "object"
                && mixin.__brand__ in obj
                && (Base == null || this.name === obj?.constructor?.name);
        }
    };

    const OuterMixin = (Base) => {
        mixin.__brand__ = Symbol();
        return mixin(InnerMixin(Base))
    };

    OuterMixin.Type = OuterMixin(null);

    return OuterMixin;
};
