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

import {BaseViewElement} from "./base-view-element.js";

export class BaseReusableElement extends BaseViewElement {

    /**
     * Buffer for postponing child element insertions until the element is connected to the DOM (pesky custom elements)
     * @type {Element[] | undefined}
     * TODO: ? or maybe not todo
     */
    childrenBuffer;

    /**
     * @readonly
     * @protected
     * @type {string}
     */
    static _tagPrefix = "reusable";

    /**
     * Creates a new instance of this element
     */
    static new() {
        return super.new();
    }

    /**
     * (not to be called directly)
     * @constructor
     */
    constructor() {
        super();
    }
}