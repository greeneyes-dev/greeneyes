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

// export class TeletypeController {
//     static shared = {
//         addSourceData() {}
//     }
// }

import { BaseViewController} from "../abc/base-view-controller.js";
import { ListSelector } from "../reusables/list-selector.js";
import { Trie } from "../utils/trie.js";
import { throttleGate } from "../utils/__index__.js";

/**
 * @extends {BaseViewController<ListSelector>}
 */
export class TeletypeController extends BaseViewController {
    /**
     * @typedef {object} TeletypeSuggestionMetadata
     * @property {'function'|'number'|'string'|'ndarray'|'date'} dataType
     * @property {string} sourceExt
     */
    /**
     * @typedef {object} TeletypeSourceData
     * @property {string} word
     * @property {string[]} pseudonyms
     * @property {TeletypeSuggestionMetadata} info
     */
    /**
     * @typedef {object} TeletypeConnectionOptions
     * @property {boolean} showOnFocus
     * @property {boolean} showOnNoWord
     */
    /**
     * @typedef {object} TeletypeConnectionInfo
     * @property {TeletypeConnectionOptions} options
     * @property {string} dataSourceId
     */

    /**
     * @type {TeletypeController}
     */
    static shared = new TeletypeController();

    /**
     * @type {Map<string, Trie<TeletypeSuggestionMetadata>>}
     */
    dataSources = new Map();

    /**
     * @type {WeakMap<HTMLElement, TeletypeConnectionInfo>}
     */
    #connections = new WeakMap();

    /**
     * @type {HTMLElement}
     */
    #activeConnection;

    /**
     * @constructor
     */
    constructor() {
        super(ListSelector.new());
    }

    /**
     * Called every time the underlying view gets connected to the DOM
     * @protected
     */
    _onViewConnected() {
        super._onViewConnected();
    }

    /**
     * Called every time the underlying view gets disconnected from the DOM
     * @protected
     */
    _onViewDisconnected() {
        super._onViewDisconnected();
    }

    /**
     * Called only once during the view controller's lifetime when the view connects to the DOM for the first time
     * @protected
     */
    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        this.view.style.position = 'absolute';
        this.view.style.zIndex = `${Number.MAX_SAFE_INTEGER}`;
        this.view.style.width = 'fit-content';
        this.view.style.height = 'fit-content';
        this.view.style.border = '1px dashed var(--bg-color)'
        this.view.setColorScheme('sys');
        this.view.setSelectionHandler(this.#onManualListItemSelection.bind(this), false)
    }

    /**
     * Supplies the teletype controller with source data for suggesting keyboard completions
     * @param {string} sourceIdentifier
     * @param {TeletypeSourceData[]} sourceData
     */
    addSourceData(sourceIdentifier, sourceData) {
        const existingSourceData = this.dataSources.get(sourceIdentifier);

        if (existingSourceData)
            sourceData.forEach(x => existingSourceData.addWord(x.word, x.info, x.pseudonyms));
        else
            this.dataSources.set(sourceIdentifier, new Trie(sourceData));
    }

    /**
     * Connects the teletype controller to the provided view and generates text completion suggestions from the
     * data source with the provided name
     * @param {HTMLElement} sourceView
     * @param {string} dataSourceId
     * @param {TeletypeConnectionOptions} options
     */
    connectTo(sourceView, dataSourceId, options) {
        this.#connections.set(sourceView, {dataSourceId, options});
        sourceView.addEventListener('input', this.#onConnectedViewInput.bounded(this));
        sourceView.addEventListener('focusout', this.#onConnectedViewFocusOut.bounded(this));
        sourceView.addEventListener('focusin', this.#onConnectedViewFocusIn.bounded(this));
        sourceView.addEventListener('keydown', this.#onConnectedViewKeyDown.bounded(this));
    }

    /**
     * Disconnects the teletype controller from the provided view so that it no longer receives input events from the
     * provided source view
     * @param {HTMLElement} sourceView
     */
    disconnectFrom(sourceView) {
        this.#connections.delete(sourceView);
        sourceView.removeEventListener('input', this.#onConnectedViewInput.bounded(this));
        sourceView.removeEventListener('focusout', this.#onConnectedViewFocusOut.bounded(this));
        sourceView.removeEventListener('focusin', this.#onConnectedViewFocusIn.bounded(this));
        sourceView.removeEventListener('keydown', this.#onConnectedViewKeyDown.bounded(this));

    }

    /**
     * Called when a connected view receives keyboard input
     * @param {KeyboardEvent} ev
     */
    #onConnectedViewInput(ev) {
        const connInfo = this.#connections.get(ev.target);
        const dataSource = this.dataSources.get(connInfo?.dataSourceId);

        if (!dataSource || !connInfo)
            return;

        if (!throttleGate(this, '__onConnectedViewInput_throttle', 128, () => this.#onConnectedViewInput(ev)))
            return;

        const caretInfo = this.#getInfoFromActiveSelection();
        if (!caretInfo) return;

        const sugLim = 64
        const suggestions = dataSource.exploreWords(caretInfo.word, 64);

        if (suggestions.length === 0 || (!caretInfo.word && !connInfo.options.showOnNoWord)) {
            if (this.view.isConnected) this.view.remove();
            this.view.removeAllItems();
            return;
        }

        if (!this.view.isConnected)
            document.body.appendChild(this.view);

        this.view.removeAllItems();

        for (let i = 0; i < suggestions.length; i++)
            this.view.appendItem(this.#makeSuggestionListItem(suggestions[i].word, suggestions[i].info));

        this.view.highlightItemAtIndex(0);
        this.view.style.top = document.documentElement.scrollTop + caretInfo.rect.top + 30 + 'px';
        this.view.style.left = document.documentElement.scrollLeft + caretInfo.rect.left + 'px';
    }

    /**
     * Called when the connected view blurs (the users focus moves to another element)
     * @param {FocusEvent} ev
     */
    #onConnectedViewFocusIn(ev) {
        this.#activeConnection = ev.target;
        if (this.view.isConnected) this.view.remove();

        const connectionInfo = this.#connections.get(ev.target);
        const dataSource = this.dataSources.get(connectionInfo?.dataSource);

        if (!dataSource)
            return;
    }

    /**
     * Called when the connected view blurs (the users focus moves to another element)
     * @param {FocusEvent} ev
     */
    #onConnectedViewFocusOut(ev) {
        setTimeout(() =>{
            if (this.#activeConnection === ev.target) this.#activeConnection = null;
            if (this.view.isConnected) this.view.remove();
        }, 0)
    }

    /**
     * Called when the document receives keydown event and the teletype view is connected to the DOM
     * @param {KeyboardEvent} ev
     */
    #onConnectedViewKeyDown(ev) {
        if (!this.view.isConnected) return;

        switch (ev.key) {
            case 'Esc':
            case 'Escape':
                ev.preventDefault();
                this.view.remove();
                break;

            case 'ArrowLeft':
            case 'ArrowRight':
                this.view.removeAllItems();
                this.view.remove();
                break;

            case 'ArrowUp':
            case 'ArrowDown':
                ev.preventDefault();
                const hIdxDelta = ev.key === 'ArrowDown' ? 1 : -1;
                const currHIdx = this.view.getHighlightedItemIndex() ?? 0;
                this.view.highlightItemAtIndex(currHIdx + hIdxDelta);
                break;

            case 'Enter':
                ev.preventDefault();
                const selectedIdx = this.view.getHighlightedItemIndex();
                const selectedLi = this.view.getElementAtIndex(selectedIdx);
                const selectedWord = selectedLi.children.item(1).textContent;
                this.#replaceActiveSelectionWithWord(selectedWord);
                this.view.remove();
        }
    }

    /**
     * Called when the user manually clicks an option from the teletype suggestions
     * @param {string} li
     * @param {number} idx
     */
    #onManualListItemSelection(li, idx) {
        const selectedWord = this.view.getElementAtIndex(idx).children.item(1).textContent;
        this.#replaceActiveSelectionWithWord(selectedWord);

        const caretInfo = this.#getInfoFromActiveSelection();
        if (!caretInfo) return;
        caretInfo.container.dispatchEvent(new Event('input', { bubbles: false }));
    }

    /**
     * Replaces the word from the active selection with the provided word
     * @param {string} word
     */
    #replaceActiveSelectionWithWord(word) {
        const caretInfo = this.#getInfoFromActiveSelection();
        if (!caretInfo) return;

        const elem = caretInfo.container;

        // 1. TEXTAREA / INPUT
        if (elem instanceof HTMLTextAreaElement || elem instanceof HTMLInputElement) {
            const currText = elem.value;
            elem.value = currText.slice(0, caretInfo.startOffset) + word + currText.slice(caretInfo.endOffset, -1);
        }

        // 2. CONTENTEDITABLE (or any editable DOM node)
        else {
            const currText = elem.textContent;
            elem.textContent = currText.slice(0, caretInfo.startOffset) + word + currText.slice(caretInfo.endOffset, -1);
        }
    }


    /**
     * Gets the word the caret is inside (or next to), scanning directly left and right in the DOM.
     * Does not rely on Range.toString() or flattening innerText.
     *
     * @returns {{ word: string, startOffset: number, endOffset: number, container: Element, rect: DOMRect } | null}
     */
    #getInfoFromActiveSelection() {
        const activeEl = this.#activeConnection;
        const breakRegex = /[\s.,;:!?()[\]{}"'`~<>\n\t\r\u00A0]/;

        // 1. TEXTAREA / INPUT
        if (activeEl instanceof HTMLTextAreaElement || activeEl instanceof HTMLInputElement) {
            const caretPos = activeEl.selectionStart;
            const value = activeEl.value;

            let start = caretPos;
            let end = caretPos;

            while (start > 0 && !breakRegex.test(value[start - 1])) start--;
            while (end < value.length && !breakRegex.test(value[end])) end++;

            return {
                word: value.slice(start, end),
                startOffset: start,
                endOffset: end,
                container: activeEl,
                rect: this.#getApproxCaretPosForNativeTextInputElem(activeEl)
            };
        }

        // 2. CONTENTEDITABLE (or any editable DOM node)
        const sel = document.getSelection();
        if (!sel || !sel.focusNode) return null;

        const node = sel.focusNode;
        const offset = sel.focusOffset;

        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent;
            let start = offset;
            let end = offset;

            while (start > 0 && !breakRegex.test(text[start - 1])) start--;
            while (end < text.length && !breakRegex.test(text[end])) end++;

            let rangeRect = document.createRange();
            rangeRect.setStart(node, start)
            rangeRect.setEnd(node, end);
            rangeRect = rangeRect.getBoundingClientRect();

            return {
                word: text.slice(start, end),
                startOffset: start,
                endOffset: end,
                container: node,
                rect: rangeRect
            };
        }

        return null;
    }

    /**
     * Approximates caret coordinates inside a <textarea> or <input type="text">
     * @param {HTMLTextAreaElement | HTMLInputElement} elem
     * @returns {DOMRect}
     */
    #getApproxCaretPosForNativeTextInputElem(elem) {
        const isTextarea = elem.nodeName === 'TEXTAREA';
        const caretPos = elem.selectionStart;
        const text = elem.value;

        // Parse styles once
        const computed = getComputedStyle(elem);
        const fontSize = parseFloat(computed.fontSize);
        const lineHeight = parseFloat(computed.lineHeight || fontSize * 1.2);
        const paddingLeft = parseFloat(computed.paddingLeft);
        const paddingTop = parseFloat(computed.paddingTop);
        const taRect = elem.getBoundingClientRect();

        // Get line + column
        let line = 0;
        let column = 0;

        if (isTextarea) {
            const lines = text.slice(0, caretPos).split('\n');
            line = lines.length - 1;
            column = lines[line].length;
        }
        else {
            column = caretPos;
        }

        // Estimate character width: decent for monospace fonts
        const charWidth = fontSize * 0.6;
        const localLeft = column * charWidth - elem.scrollLeft + paddingLeft;
        const localTop = line * lineHeight - elem.scrollTop + paddingTop;

        return new DOMRect(taRect.left + localLeft, taRect.top + localTop, 0, 0)
    }

    /**
     * Creates and returns the inner html text needed to display a suggestion list item based on the provided info
     * @param {string} word
     * @param {TeletypeSuggestionMetadata | null} sugInfo
     * @returns {string}
     */
    #makeSuggestionListItem(word, sugInfo) {
        const connInfo = this.#connections.get(this.#activeConnection);

        if (!connInfo || !sugInfo) return word;

        const icon = document.createElement('span');
        icon.style.margin = '0 var(--app-padding) 0 calc(var(--app-padding) / 2)';
        icon.style.fontWeight = 'bold';
        icon.style.fontStyle = `italic`;
        icon.style.pointerEvents = 'none';

        switch (sugInfo.dataType) {
            case "function":
                icon.style.color = 'magenta';
                icon.innerText = 'f';
                break;
            case "number":
                icon.style.color = 'blue';
                icon.innerText = 'n';
                break;
            case "string":
                icon.style.color = 'orange';
                icon.innerText = 's';
                break;
            case "ndarray":
                icon.style.color = 'mediumturquoise';
                icon.innerText = 'a';
                break;
            case "date":
                icon.style.color = 'darkviolet';
                icon.innerText = 'd';
                break;
        }

        const sugText = document.createElement('span');
        sugText.style.marginRight = 'calc(var(--app-padding) / 1)';
        sugText.innerText = word;
        sugText.style.pointerEvents = 'none';

        const srcInfo = document.createElement('span');
        srcInfo.style.color = 'dimgray';
        srcInfo.style.marginLeft = 'auto';
        srcInfo.style.fontSize = '0.70em';
        srcInfo.style.padding = '0.3em 0 0 0';
        srcInfo.style.float = 'right';
        srcInfo.innerText = connInfo.dataSourceId;
        if (sugInfo.sourceExt) srcInfo.innerText += `.${sugInfo.sourceExt}`;
        srcInfo.innerText = `(${srcInfo.innerText})`;
        srcInfo.style.pointerEvents = 'none';

        return icon.outerHTML + sugText.outerHTML + srcInfo.outerHTML;
    }
}