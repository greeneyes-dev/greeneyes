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
import { ListSelector } from "./list-selector.js";
import { Button } from "./button.js";


export class DropDownSelector extends BaseReusableElement {

    /**
     * @type {number|null}
     */
    #currSelectionIdx = 0;

    /**
     * @type {(item: string, index: number) => void}
     */
    #selectionHandler;

    /**
     * Creates and returns and instance of a DropDownSelector
     * @returns {DropDownSelector}
     */
    static new() {
        /** @type {DropDownSelector} */
        const el = super.new();
        el.classList.add('drop-down-selector');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        if (this.isListVisible()) this.toggleShowList();
    }

    connectedCallback() {
        super.connectedCallback();
    }

    /**
     * Sets the type of visual appearance the drop-down-list element will have
     * @param {'minimal'|'default'} styleType
     */
    setStyleType(styleType) {

        if (styleType === 'minimal')
            this.classList.add('drop-down-selector--minimal');

        else if (styleType === 'default')
            this.classList.remove('drop-down-selector--minimal');
    }

    /**
     * Sets whether the list, when visible, respects the bounds of adjacent elements or ignores them and is rendered
     * on top of any surrounding elements ('out-of-flow' = ignore)
     * @param {'in-flow'|'out-of-flow'} flowStyle
     */
    setListFlow(flowStyle) {

        if (flowStyle === 'out-of-flow')
            this.classList.add('drop-down-selector--out-of-flow');

        else if (flowStyle === 'in-flow')
            this.classList.remove('drop-down-selector--out-of-flow');
    }

    /**
     * Sets the title of the drop-down selector
     * @param {string} text
     */
    setTitle(text) {

        const title = this.querySelector('.drop-down-selector__title')
        if (title) {
            title.textContent = text;
        }
        else {
            const title = document.createElement('h4');
            title.classList.add('drop-down-selector__title');
            title.textContent = text;
            this.insertBefore(title, this.firstChild);
        }
    }

    /**
     * Sets elements that can be selected from the drop-down list
     * @param {string[]} items
     */
    setItems(items) {

        /** @type {Button} */
        let button = this.querySelector('.drop-down-selector__button');
        if (!button) {
            button = Button.new('(SELECT ONE)');
            button.classList.add('drop-down-selector__button');
            this.appendChild(button);
        }

        button.setOnClickHandler(() => {
            if (items.length > 2) this.toggleShowList();
            else this.setSelectedIndex(this.#currSelectionIdx === 0 ? 1 : 0)
        })

        /** @type {ListSelector} */
        let listSelector = this.querySelector('.drop-down-selector__list');
        if (!listSelector) {
            listSelector = ListSelector.new();
            listSelector.classList.add('drop-down-selector__list');
            listSelector.style.display = 'none';
            this.appendChild(listSelector);
            listSelector.setLayoutType('vertical');
            listSelector.appendItems(items);
            listSelector.setSelectionHandler(this.#onSelection.bind(this));
        }
        else {
            listSelector.removeAllItems();
            listSelector.appendItems(items);
        }

        this.#currSelectionIdx = null;
        this.setSelectedIndex(0);
        return this;
    }

    /**
     * Sets the selected item from the drop-down list at the provided index (assumes static array ordering)
     * @param {number} idx
     */
    setSelectedIndex(idx) {
        /** @type {ListSelector} */
        const listSelector = this.querySelector('.drop-down-selector__list');
        const button = this.querySelector('.drop-down-selector__button');

        if (this.#currSelectionIdx != null) {
            listSelector.insertItemAtIndex(button.textContent, this.#currSelectionIdx);
        }

        const newSelection = listSelector.getItemAtIndex(idx);

        if (newSelection == null) {
            if (this.#currSelectionIdx != null) listSelector.removeItemAtIndex(this.#currSelectionIdx);
            return;
        }

        button.textContent = newSelection;
        listSelector.removeItemAtIndex(idx);
        this.#currSelectionIdx = idx;
    }

    /**
     * Sets an event handler callback for when a selection is made from the list
     * @param {SelectionHandler} handle
     */
    setSelectionHandler(handle) {
        this.#selectionHandler = handle;
    }

    /**
     * Default handler for when the user makes a selection from the drop-down list
     * @param {string} item
     * @param {number} idx
     */
    #onSelection(item, idx) {
        /** @type {ListSelector} */
        const listSelector = this.querySelector('.drop-down-selector__list');
        listSelector.removeItemAtIndex(idx);
        const button = this.querySelector('.drop-down-selector__button');
        const reinsertIdx = idx < this.#currSelectionIdx ? this.#currSelectionIdx - 1 : this.#currSelectionIdx;
        listSelector.insertItemAtIndex(button.textContent, reinsertIdx);
        button.textContent = item;
        this.#currSelectionIdx = idx >= this.#currSelectionIdx ? idx + 1 : idx;
        if (this.#selectionHandler) this.#selectionHandler(item, this.#currSelectionIdx);
    }

    toggleShowList() {
        /** @type {ListSelector} */
        const listSelector = this.querySelector('.drop-down-selector__list');

        if (listSelector?.style.display === 'none') {

            requestAnimationFrame(() => {
                listSelector.style.display = 'block';

                const sampleListItem = listSelector.querySelector('.drop-down-selector__list__item')
                if (sampleListItem) {
                    const title = this.querySelector('.drop-down-selector__title');
                    const button = this.querySelector('.drop-down-selector__button');
                    const listItemPadding = parseFloat(window.getComputedStyle(sampleListItem).padding);
                    const listWidth = listSelector.offsetWidth;
                    button.style.width = `${listWidth - title.offsetWidth - listItemPadding * 2}px`;
                }

                if (this.classList.contains('drop-down-selector--minimal')) {
                    const button = this.querySelector('.drop-down-selector__button');
                    button.style.border = '1px solid var(--app-green)';
                    button.style.borderBottom = '0';
                }

                document.addEventListener('click', this.toggleShowList.bounded(this), {once: true})
            });
        }
        else {
            listSelector.style.display = 'none';

            if (this.classList.contains('drop-down-selector--minimal')) {
                const button = this.querySelector('.drop-down-selector__button');
                button.style.border = '0';
            }

            document.removeEventListener('click', this.toggleShowList.bounded(this))
        }
    }

    isListVisible() {
        const listSelector = this.querySelector('.drop-down-selector__list');
        return listSelector != null && listSelector.style.display !== 'none'
    }

}
