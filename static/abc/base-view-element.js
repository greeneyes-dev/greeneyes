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

export class BaseViewElement extends HTMLElement {

    /** @type {Map<Function, string>} */
    static #tagRegistry = new Map();

    /**
     * @readonly
     * @protected
     * @type {string}
     */
    static _tagPrefix = "app";

    /**
     * @type {boolean}
     */
    #didCallSetup = false;

    /**
     * (leave as undefined when initializing - see below usage as to why)
     * @type {ResizeObserver}
     */
    #resizeObserver;

    /**
     * Creates a new instance of this element
     */
    static new() {
        let tagName;
        if (__ENV_DEBUG__) tagName = `${this._tagPrefix}-${this.name.toDashCase()}`;
        else tagName = BaseViewElement.#tagRegistry.get(this)
            ?? `${this._tagPrefix}-${BaseViewElement.#tagRegistry.size}`;
        BaseViewElement.#registerElementTagIfNeeded.call(this, tagName);
        return /** @type {this} */ (document.createElement(tagName));
    }

    /**
     * Registers the tag name for a custom element when seen for the first time
     * @param {string} tagName
     */
    static #registerElementTagIfNeeded(tagName) {
        if (customElements.get(tagName) !== undefined) return;
        customElements.define(tagName, this);
        if (!__ENV_DEBUG__) BaseViewElement.#tagRegistry.set(this, tagName);
    }

    /**
     * (not to be called directly - use new instead)
     * @constructor
     */
    constructor() {
        super();
    }

    /**
     * Called when the element is added to the DOM
     * (be sure to always call super method when overwriting this method)
     */
    connectedCallback() {
        if (!this.#didCallSetup) this._setup();

        // (dependency in base-view-controller)
        this.dispatchEvent(new CustomEvent("connected", {bubbles: false, composed: false}));

        // Only attach a resize observer if it is implemented/overrode in a subclass
        if (this._onResize !== BaseViewElement.prototype._onResize)
            this.#attachResizeObserver();
    }

    /**
     * Called when the element is removed from the DOM
     * (be sure to always call super method when overwriting this method)
     */
    disconnectedCallback() {
        // (dependency in base-view-controller)
        this.dispatchEvent(new CustomEvent("disconnected", {bubbles: false, composed: false}));

        if (this.#resizeObserver)
            this.#detachResizeObserver();
    }

    /**
     * A method that is meant to be overwritten by a concrete subclass and is called only once in the element's
     * life-cycle upon connecting to the DOM tree (be sure to always call super method when overwriting this method)
     * @protected
     */
    _setup() {
        this.#didCallSetup = true;
    }

    /**
     * Creates and attaches a resize observer to the element. Resize events are then handled in the `_onResize(w, h)`
     * method which should be overrode in a subclass when calling this function.
     */
    #attachResizeObserver() {
        this.#resizeObserver = new ResizeObserver(([entry]) => {
            if (entry.target !== this) return;
            
            const { width, height } = entry.contentRect;
            this._onResize(width, height);

            // (dependency in base-view-controller)
            this.dispatchEvent(new CustomEvent("resized", {bubbles: false, composed: false}));
        });
        this.#resizeObserver.observe(this);
    }

    /**
     * Creates and attaches a resize observer to the element. Resize events are then handled in the `_onResize(w, h)`
     * method which should be overrode in a subclass when calling this function.
     */
    #detachResizeObserver() {
        this.#resizeObserver.disconnect();
        this.#resizeObserver = null;
    }

    /**
     * Resize event handler for the view element. Becomes active after calling `#attachResizeObserver()`
     * @param {number} width
     * @param {number} height
     * @protected
     */
    _onResize(width, height) {
        void 0;
    }
}