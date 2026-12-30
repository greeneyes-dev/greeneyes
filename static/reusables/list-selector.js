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

export class ListSelector extends BaseReusableElement {

    /**
     *
     * @typedef {'vertical'|'horizontal'|'grid'}
     */
    #layoutType;

    /**
     *
     * @typedef {'bad'|'caution'|''}
     */
    #colorScheme;

    /**
     *
     * @callback SelectionHandler
     * @param {string} item
     * @param {number} index
     */
    /**
     *
     * @type {SelectionHandler}
     */
    #selectionHandler;

    /**
     * @type {boolean}
     */
    #selectionRequiresFullClick;


    /**
     * Creates and returns and instance of a ListSelector
     * @returns {ListSelector}
     */
    static new() {
        /** @type {ListSelector}  */
        const el = super.new();
        el.classList.add(`list-selector`);
        return el
    }

    disconnectedCallback() {
        super.disconnectedCallback();

        for (const li of this.getElementsByClassName('list-selector__item')) {
            li.removeEventListener('click', this.#onSelection.bounded(this));
            li.removeEventListener('pointerdown', this.#onMouseDown.bounded(this));
        }
    }

    connectedCallback() {
        super.connectedCallback();

        for (const li of this.getElementsByClassName('list-selector__item')) {
            li.addEventListener('click', this.#onSelection.bounded(this));
            li.addEventListener('pointerdown', this.#onMouseDown.bounded(this));
        }
    }

    /**
     * @param {MouseEvent} ev
     */
    #onMouseDown(ev) {
        if (this.#selectionHandler) {
            ev.stopPropagation();
            if (!this.#selectionRequiresFullClick) {
                console.log('MD')

                const li = ev.target;
                const allListItems = Array.from(this.getElementsByClassName('list-selector__item'));
                const idx = allListItems.indexOf(li);
                console.log(idx, li)
                if (idx >= 0) this.#selectionHandler(li.textContent, idx)
            }
        }
    }

    /**
     * @param {PointerEvent} ev
     */
    #onSelection(ev) {
        if (this.#selectionHandler) {
            ev.stopPropagation();
            if (this.#selectionRequiresFullClick) {
                const li = ev.target;
                const allListItems = Array.from(this.getElementsByClassName('list-selector__item'));
                const idx = allListItems.indexOf(li);
                if (idx >= 0) this.#selectionHandler(li.textContent, idx)
            }
        }
    }

    /**
     *
     * @param {string} text
     * @returns {HTMLElement}
     */
    #createListItem(text) {
        const listItem = document.createElement('li');
        listItem.classList.add(`list-selector__item`);
        if (this.#colorScheme) listItem.classList.add(`list-selector__item--${this.#colorScheme}`);
        if (this.#layoutType) listItem.classList.add(`list-selector__item--${this.#layoutType}`);
        listItem.innerHTML = text;
        if (this.isConnected) listItem.addEventListener('click', this.#onSelection.bounded(this));
        if (this.isConnected) listItem.addEventListener('mousedown', this.#onMouseDown.bounded(this));

        return listItem;
    }

    /**
     * Sets the layout type of the list selector
     * @param {'vertical'|'horizontal'|'grid'} layoutType
     */
    setLayoutType(layoutType) {
        this.classList.add(`list-selector--${layoutType}`);

        this.querySelectorAll('.list-selector__item').forEach(li => {
            if (this.#layoutType) li.classList.remove(`list-selector__item--${this.#layoutType}`);
            li.classList.add(`list-selector__item--${layoutType}`);
        });

        const titleEl = this.querySelector(`.list-selector__title`);
        if (titleEl) {
            if (this.#layoutType) titleEl.classList.remove(`list-selector__title--${this.#layoutType}`);
            titleEl.classList.add(`list-selector__title--${layoutType}`);
        }

        this.#layoutType = layoutType;
    }

    /**
     * Sets the color scheme of the list selector
     * @param {'bad'|'caution'|'sys'|''} colorScheme
     */
    setColorScheme(colorScheme) {

        this.querySelectorAll('.list-selector__item').forEach(li => {
            if (this.#colorScheme) li.classList.remove(`list-selector__item--${this.#colorScheme}`);
            li.classList.add(`list-selector__item--${colorScheme}`);
        });

        const titleEl = this.querySelector(`.list-selector__title`);
        if (titleEl) {
            if (this.#colorScheme) titleEl.classList.remove(`list-selector__title--${this.#colorScheme}`);
            titleEl.classList.add(`list-selector__title--${colorScheme}`);
        }

        this.#colorScheme = colorScheme;
    }

    /**
     * Sets the title text of the list selector
     * @param {string} text
     */
    setTitle(text) {

        const titleEl = this.querySelector(`.list-selector__title`);
        if (titleEl) {
            titleEl.textContent = text;
        }
        else {
            const titleEl = document.createElement('h4');
            titleEl.classList.add('list-selector__title');
            if (this.#layoutType) titleEl.classList.add(`list-selector__title--${this.#layoutType}`);
            titleEl.textContent = text;
            this.insertBefore(titleEl, this.firstChild);
        }
    }

    /**
     * Sets an event handler callback for when a selection is made from the list
     * @param {SelectionHandler} handle
     * @param {boolean} [fullClick=true]
     */
    setSelectionHandler(handle, fullClick = true) {
        this.#selectionHandler = handle;
        this.#selectionRequiresFullClick = fullClick;
    }

    /**
     * Applies hover-like styling to the list item at the provided index (cycles if provided index is over or under shot)
     * @param {number} idx
     */
    highlightItemAtIndex(idx) {
        let pos = 0;

        for (const li of this.getElementsByClassName(`list-selector__item`)) {
            if (pos === idx) li.classList.add('highlighted');
            else li.classList.remove('highlighted');
            pos++;
        }

        if (idx < 0)
            this.getElementAtIndex((idx % -pos) + pos)?.classList.add('highlighted')
        else if (pos <= idx)
            this.getElementAtIndex(idx % pos)?.classList.add('highlighted');
    }

    /**
     * Returns the index of the highlighted item (if any - else null)
     * @returns {number | null}
     */
    getHighlightedItemIndex() {
        let idx = 0;

        for (const li of this.getElementsByClassName(`list-selector__item`)) {
            if (li.classList.contains('highlighted')) return idx;
            idx++;
        }

        return null
    }

    /**
     * Returns the text contents of the list item at the provided index. Returns null for out of range indices
     * @param {number} idx
     * @returns {string|null}
     */
    getItemAtIndex(idx) {
        const currItems = this.getElementsByClassName(`list-selector__item`);
        if (idx >= currItems.length || idx < 0)
            return null;
        return currItems[idx].textContent;
    }

    /**
     * Returns the list item element at the provided index. Returns null for out of range indices
     * @param {number} idx
     * @returns {HTMLLIElement}
     */
    getElementAtIndex(idx) {
        const currItems = this.getElementsByClassName(`list-selector__item`);
        if (idx >= currItems.length || idx < 0)
            return null;
        return currItems[idx];
    }

    /**
     * Adds a new item to the list selector with the given text
     * @param {string} text
     */
    appendItem(text) {
        const listItem = this.#createListItem(text);
        this.appendChild(listItem);
    }

    /**
     * Adds an array of new items to the list selector
     * @param {string[]} items
     */
    appendItems(items) {
        items.forEach(str => this.appendItem(str));
    }

    /**
     * Inserts an item in list selector at the specified index
     * @param {string} text
     * @param {number} idx
     */
    insertItemAtIndex(text, idx) {
        const li = this.#createListItem(text);
        const currItems = this.getElementsByClassName(`list-selector__item`);
        if (idx >= currItems.length) {
            this.appendChild(li);
        } else {
            const refChild = currItems[idx]
            this.insertBefore(li, refChild);
        }
    }

    /**
     * Internal call for removal of a list item to ensure proper teardown of the item
     * @param {HTMLElement} item
     */
    #removeItem(item) {
        item.removeEventListener('click', this.#onSelection.bind(this));
        item.remove();
    }

    /**
     * Removes the last item from the list selector
     */
    removeLastItem() {
        const currItems = this.getElementsByClassName(`list-selector__item`);
        if (currItems.length > 0)
            this.#removeItem(currItems[currItems.length - 1])
    }

    /**
     * Removes an item from the list selector at the specified index
     * @param {number} idx
     */
    removeItemAtIndex(idx) {
        const currItems = this.getElementsByClassName(`list-selector__item`);
        if (currItems.length > idx && idx >= 0)
            this.#removeItem(currItems[idx])
    }

    /**
     * Removes all the items from the list selector
     */
    removeAllItems() {
        const currItems = Array.from(this.getElementsByClassName(`list-selector__item`));
        for (const item of currItems) this.#removeItem(item);
    }
}