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

import { BaseReusableElement } from "../abc/base-reusable-element.js"
import { VirtualChildContainer } from "./virtual-child-container.js";
import * as Utils from "../utils/__index__.js";

export class TabView extends BaseReusableElement {

    /**
     * @type {HTMLElement}
     */
    header;

    /**
     * @type {HTMLElement}
     */
    #title;

    /**
     * @type {HTMLElement}
     */
    #closeButton;

    /**
     * @type {HTMLElement}
     */
    #expandButton;

    /**
     * @type {VirtualChildContainer}
     */
    contentView;

    /**
     * @type {boolean}
     */
    #isExpanded = false;

    /**
     * @type {() => void}
     */
    #onCloseHandler;

    /**
     * @type {(isExpanded: boolean) => void}
     */
    #onExpandedToggleHandler;

    /**
     * Creates and returns and instance of a TabView
     * @returns {TabView}
     */
    static new() {
        /** @type {TabView} */
        const el = super.new();
        el.classList.add('tab-view');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.#closeButton.removeEventListener('click', this.#onClose.bounded(this));
        this.#expandButton.removeEventListener('click', this.#onExpandedToggle.bounded(this));
    }

    connectedCallback() {
        super.connectedCallback();
        this.#closeButton.addEventListener('click', this.#onClose.bounded(this));
        this.#expandButton.addEventListener('click', this.#onExpandedToggle.bounded(this))
    }

    _setup() {
        super._setup();

        this.header = document.createElement('div');
        this.header.classList.add('tab-view__header');
        this.prepend(this.header);

        this.contentView = VirtualChildContainer.new()
        this.contentView.classList.add('tab-view__content-view');
        this.appendChild(this.contentView);

        this.#title = this.#title ?? document.createElement('h4');
        this.#title.classList.add('tab-view__title');
        this.header.appendChild(this.#title);

        this.#closeButton = document.createElement('h4');
        this.#closeButton.classList.add('tab-view__close-button');
        this.#closeButton.textContent = 'X';
        this.#closeButton.style.display = 'none';
        this.header.appendChild(this.#closeButton);

        this.#expandButton = document.createElement('h4');
        this.#expandButton.classList.add('tab-view__expand-button');
        this.#expandButton.textContent = '<|>';
        this.#expandButton.style.display = 'none';
        this.header.appendChild(this.#expandButton);

    }

    #onClose() {
        if (this.#onCloseHandler)
            this.#onCloseHandler()
    }


    #onExpandedToggle() {
        if (this.#onExpandedToggleHandler) {
            this.#onExpandedToggleHandler(!this.#isExpanded);
            this.#isExpanded = !this.#isExpanded;
            this.#expandButton.textContent = this.#isExpanded ? '>|<' : '<|>';
        }
    }

    /**
     * Sets an event handler callback for when this tab view is closed
     * @param {(() => void)|'default'} handle
     */
    setOnCloseHandler(handle) {
        if (handle === 'default')
            this.#onCloseHandler = () => { this.remove() }
        else
            this.#onCloseHandler = handle;
        this.#closeButton.style.display = 'inline-block';
    }

    /**
     * Sets an event handler callback for when this tab view is expanded
     * @param {((isExpanded: boolean) => void)|'default'} handle
     */
    setOnExpandedToggleHandler(handle) {
        if (handle === 'default')
            this.#onExpandedToggleHandler = () => {
                // TODO: needs implementing
            }
        else
            this.#onExpandedToggleHandler = handle;
        this.#expandButton.style.display = 'inline-block';
    }

    /**
     * Calls the close handler if provided
     */
    close() {
        this.#onClose();
    }

    /**
     * Calls the toggle expand handler if provided
     */
    toggleExpand() {
        this.#onExpandedToggle();
    }

    /**
     * Sets the title of the tab
     * @param {string} text
     */
    setTitle(text) {
        this.#title = this.#title ?? document.createElement('h4');
        this.#title.textContent = text;
    }

    /**
     * Returns the current title text of the tab view
     * @returns {string}
     */
    getTitle() {
        return this.#title.textContent;
    }
}

// TODO: dom logger
// class DOMLogger {
//     constructor(container, batchInterval = 50) {
//         this.container = container;
//         this.queue = [];
//         this.timer = null;
//         this.batchInterval = batchInterval;
//     }
//
//     log(message) {
//         this.queue.push(message);
//         if (!this.timer) {
//             this.timer = setTimeout(() => this.flush(), this.batchInterval);
//         }
//     }
//
//     flush() {
//         const fragment = document.createDocumentFragment();
//         for (const msg of this.queue) {
//             const div = document.createElement('div');
//             div.textContent = msg;
//             fragment.appendChild(div);
//         }
//         this.container.appendChild(fragment);
//         this.container.scrollTop = this.container.scrollHeight; // auto-scroll
//         this.queue.length = 0;
//         this.timer = null;
//     }
// }
