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
import {getTextWidth} from "../utils/__index__.js";
import {SvgContainer} from "./svg-container.js";
import {TeletypeController} from "../coordinators/teletype-controller.js";

export class CodeBox extends BaseReusableElement {

    // I think I'll just put this here for now...
    static LexerColorSchemes = {
        geel: {
            function: 'mediumorchid',
            channel: 'limegreen',
            string: 'coral',
            number: 'dodgerblue',
            unknown: 'dimgray'
        }
    }

    /**
     * @type {HTMLDivElement}
     */
    #lineNoCol = document.createElement('div');;

    /**
     * @type {HTMLDivElement}
     */
    #layerContainer = document.createElement('div');

    /**
     * @type {HTMLPreElement}
     */
    #highlightLayer = document.createElement('pre');

    /**
     * @type {HTMLTextAreaElement}
     */
    #textBox = document.createElement('textarea');

    /**
     * @type {Number}
     */
    #currLineCount = 0;

    /**
     * (maybe support 'sqlite' or even 'js' in the future) 'geel' = green eyes expression language
     * @type {'geel'}
     */
    #lexerType;

    /**
     * @returns {string}
     */
    get codeText () { return this.#textBox.value; }

    /**
     * @param {string} newVal
     */
    set codeText (newVal) {
        this.#textBox.value = newVal;
        this.#onInput(null);
        this.setLinterHints([], [], []);
        this.#updateLineNumbersIfNeeded();
    }

    /**
     * Function handle for when the code box is edited
     * @type {(codeBox: CodeBox, updatedText: string) => {entityTypes: string[], entityLocs: number[][]} | void}
     */
    onDidMakeEdits = (codeBox, updatedText) => void 0;

    /**
     * Creates and returns and instance of a CodeBox
     * @param {'geel'} lexerType
     * @returns {CodeBox}
     */
    static new(lexerType = 'geel') {

        /** @type {CodeBox} */
        const el = super.new();
        el.classList.add('code-box');
        el.#lexerType = lexerType;
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        TeletypeController.shared.disconnectFrom(this.#textBox);
        this.#textBox.removeEventListener('input', this.#onInput.bounded(this));
        this.#textBox.removeEventListener('keydown', this.#onKeyDown.bounded(this));
        this.#textBox.removeEventListener('blur', this.#onBlur.bounded(this));
        this.#textBox.removeEventListener('scroll', this.#onScroll.bounded(this));
        this.#layerContainer.getElementsByClassName('code-box__linter-hint__icon')[0]?.removeEventListener(
            'click', this.#onClickHint.bounded(this)
        )
    }

    connectedCallback() {
        super.connectedCallback();
        TeletypeController.shared
            .connectTo(this.#textBox, 'geel', {showOnNoWord: false, showOnFocus: false});

        this.#textBox.addEventListener('input', this.#onInput.bounded(this));
        this.#textBox.addEventListener('keydown', this.#onKeyDown.bounded(this));
        this.#textBox.addEventListener('blur', this.#onBlur.bounded(this));
        this.#textBox.addEventListener('scroll', this.#onScroll.bounded(this));
        this.#layerContainer.getElementsByClassName('code-box__linter-hint__icon')[0]?.addEventListener(
            'click', this.#onClickHint.bounded(this)
        );
        this.#updateLineNumbersIfNeeded();
    }

    _setup() {
        super._setup();

        this.#lineNoCol.classList.add('code-box__line-no-col');
        this.appendChild(this.#lineNoCol);

        this.#layerContainer.classList.add('code-box__layer-container');
        this.appendChild(this.#layerContainer);

        this.#highlightLayer.classList.add('code-box__highlight-layer');
        this.#layerContainer.appendChild(this.#highlightLayer);

        this.#textBox.classList.add('code-box__text-box');
        this.#textBox.spellcheck = false;
        this.#layerContainer.appendChild(this.#textBox);

        this.#updateLineNumbersIfNeeded();
    }

    /**
     * Highlights the provided lines (via ranges) and displays the messages in the code editor (if any arguments
     * are empty, any messages present in the editor is removed)
     * @param {number[][]} ranges
     * @param {string[]} messages
     * @param {['warning'|'error']} severities
     */
    setLinterHints(ranges, messages, severities) {
        const rawText = this.#textBox.value;

        // Teardown any old hints
        const oldHints = this.#layerContainer.getElementsByClassName('code-box__linter-hint');
        for (const hint of oldHints) {
            const hintIcon = hint.getElementsByClassName('code-box__linter-hint__icon')[0];
            hintIcon.removeEventListener('click', this.#onClickHint.bounded(this));
            hint.remove()
        }

        // Add new hints
        for (let i = 0; i < ranges.length; i++) {
            const [txtRange, msg, sev] = [ranges[i], messages[i], severities[i]];
            if (!txtRange || !msg || !sev) continue;

            while (txtRange[0] <= txtRange[1] && rawText[txtRange[0]].trim() === '') txtRange[0] += 1;

            const hintRectTop = this.#getRangeRectInHighlightLayer(txtRange[0], txtRange[1])?.top;

            const lineRange = [
                Math.max(rawText.lastIndexOf('\n', txtRange[0]), 0),
                Math.max(rawText.indexOf('\n', txtRange[1]), rawText.length)
            ];

            const hint = document.createElement('div');
            hint.classList.add('code-box__linter-hint');
            hint.classList.add(`code-box__linter-hint--${sev}`);
            hint.style.top = `calc(${hintRectTop == null ? '0.6em' : hintRectTop + 'px'} - 0.6em)`;
            hint.style.height = '1.6em';
            this.#layerContainer.append(hint);

            const hintFiller = document.createElement("span");
            hintFiller.classList.add('code-box__linter-hint__filler');
            hintFiller.style.font = getComputedStyle(this.#highlightLayer).font;
            hintFiller.textContent = rawText.slice(lineRange[0], lineRange[1]);
            hint.appendChild(hintFiller);

            const hintMsg = document.createElement("span");
            hintMsg.classList.add('code-box__linter-hint__msg');
            hintMsg.classList.add(`code-box__linter-hint__msg--${sev}`);
            hintMsg.textContent = msg;
            hint.appendChild(hintMsg);

            const iconPath = sev === 'warning'
                ? '../static/assets/warning-icon-white.svg'
                : '../static/assets/error-icon-white.svg'

            SvgContainer.new().loadSvg(iconPath, (svg) => {
                svg.classList.add('code-box__linter-hint__icon');
                svg.classList.add(`code-box__linter-hint__icon--${sev}`);
                svg.setAttribute('width', '1.7em')
                svg.setAttribute('height', '1.7em')
                svg.addEventListener('click', this.#onClickHint.bounded(this));
                hint.insertBefore(svg, hintMsg)
            });
        }
    }

    /**
     * Applies syntax highlighting styles based on entity types and their positions
     * @param {string[]} entityTypes
     * @param {number[][]} entityLocs
     */
    applyLexerHighlights(entityTypes, entityLocs) {
        const rawText = this.#textBox.value;

        // 1) Zip + sort entities
        const entities = entityLocs.map((loc, i) => ({
            start: loc[0],
            end: loc[1],
            type: entityTypes[i]
        })).sort((a, b) => a.start - b.start);

        // 2) Build syntax-highlighted string
        const escapeHTML = (str) =>
            str.replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/ /g, "&nbsp;")
                .replace(/\t/g, '&nbsp;&nbsp;');

        let result = '';
        let cursor = 0;

        for (const { start, end, type } of entities) {
            if (start < cursor) continue;
            result += escapeHTML(rawText.slice(cursor, start));
            const color = CodeBox.LexerColorSchemes[this.#lexerType][type];
            result += `<span style="color: ${color}">${escapeHTML(rawText.slice(start, end))}</span>`;
            cursor = end;
        }

        result += escapeHTML(rawText.slice(cursor));

        // 3) Replace line breaks with real HTML ones
        this.#highlightLayer.innerHTML = result.replace(/\n/g, '<br>');
    }

    /**
     * Uses the rel_height and line rel_height of the text box to compute how many line numbers exist, then updates the line
     * number column element
     */
    #updateLineNumbersIfNeeded() {

        requestAnimationFrame(() => {
            this.#textBox.style.height = 'auto';
            this.#textBox.style.height = `max(${this.#textBox.scrollHeight + 'px'}, 4em)`;

            // Get computed line rel_height
            const computedStyle = window.getComputedStyle(this.#textBox);
            const lineHeight = parseFloat(computedStyle.lineHeight);

            // Get actual rel_height of the element
            const height = this.#textBox.getBoundingClientRect().height;

            // Estimate number of lines and calculate the diff
            const numberOfLines = Math.round(height / lineHeight);
            const lineCountDiff = numberOfLines - this.#currLineCount;

            // Update the text in the line number column to reflect the new number of lines
            for (let i = 0; i < Math.abs(lineCountDiff); i++) {

                if (lineCountDiff > 0) {
                    this.#currLineCount += 1;
                    this.#lineNoCol.innerHTML += this.#currLineCount.toString() + '<br>';
                }
                else {
                    const p1 = this.#lineNoCol.innerHTML.lastIndexOf('<br>');
                    this.#lineNoCol.innerHTML = this.#lineNoCol.innerHTML.slice(0, p1);
                    const p2 = this.#lineNoCol.innerHTML.lastIndexOf('<br>');
                    this.#lineNoCol.innerHTML = this.#lineNoCol.innerHTML.slice(0, p2 + 4);
                    this.#currLineCount -= 1;
                }
            }
        })
    }

    /**
     * Called when the code text box is edited
     * @param {KeyboardEvent | null} event
     */
    #onInput(event) {

        this.#highlightLayer.innerHTML = this.#textBox.value
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/ /g, "&nbsp;")
            .replace(/\t/g, '&nbsp;&nbsp;')
            .replaceAll('\n', '<br>');

        if (event != null) {
            this.onDidMakeEdits(this, this.#textBox.value);
            event.stopPropagation();
        }

        this.#updateLineNumbersIfNeeded();

        this.dispatchEvent(new CustomEvent('input', {
            detail: { originalEvent: event },
            bubbles: true,
            composed: true
        }));
    }

    /**
     * Called when a key is pressed while editing the text area
     * @param {KeyboardEvent} event
     */
    #onKeyDown(event) {
        event.stopPropagation();

        if (['Tab', '(', ')', 'Enter', "'", '"', '`'].includes(event.key) === false)
            return;

        const start = this.#textBox.selectionStart;
        const end = this.#textBox.selectionEnd;
        const before = this.#textBox.value.substring(0, start);
        const after = this.#textBox.value.substring(end);
        const between = this.#textBox.value.substring(start, end)

        if (event.key === 'Tab') {
            event.preventDefault();

            // Insert 2 spaces for tab
            const tab = '\t';
            this.#textBox.value = before + tab + after;

            // Move caret after inserted tab
            this.#textBox.selectionStart = this.#textBox.selectionEnd = start + tab.length;
            this.#onInput(event);
        }
        else if (event.key === '(') {
            event.preventDefault();
            this.#textBox.value = before + `(${between})` + after;

            // Move caret after first parentheses
            this.#textBox.selectionStart = this.#textBox.selectionEnd = start + 1;
            this.#onInput(event);
        }
        else if (event.key === ')') {
            if (after[0] !== ')')
                return;

            event.preventDefault();

            // Move caret after last parentheses
            this.#textBox.selectionStart = this.#textBox.selectionEnd = start + 1;
        }
        else if (event.key === 'Enter') {
            if (TeletypeController.shared.view.isConnected || event.defaultPrevented) {
                this.#onInput(event);
                return;
            }

            event.preventDefault();

            const openPs = (before.match(/\(/g)||[]).length;
            const closedPs = (before.match(/\)/g)||[]).length;
            const isSandwich = before[before.length - 1] === '(' && after[0] === ')';
            const indent = '\t'.repeat(Math.max(0, openPs - closedPs));
            const prevIndent = '\t'.repeat(Math.max(0, openPs - closedPs - 1));

            this.#textBox.value = before + '\n' + indent + (isSandwich ? '\n' : '') + prevIndent + after;

            // Adjust caret properly
            this.#textBox.selectionStart = this.#textBox.selectionEnd = start + 1 + indent.length;
            this.#onInput(event);
        }
        else if (["'", '"', '`'].includes(event.key)) {
            event.preventDefault();

            const char = event.key;

            if (after[0] === char) {
                this.#textBox.selectionStart = this.#textBox.selectionEnd = start + 1;
                return;
            }

            this.#textBox.value = before + `${char}${between}${char}` + after;

            // Adjust caret properly
            this.#textBox.selectionStart = this.#textBox.selectionEnd = start + 1;
            this.#onInput(event);
        }
    }

    /**
     * Called when the user clicks out of the text area
     * @param {FocusEvent} event
     */
    #onBlur(event) {

    }

    /**
     * Called when the text area is scrolled
     * @param {Event} event
     */
    #onScroll(event) {
        this.#highlightLayer.scrollTop = this.#textBox.scrollTop;
        this.#highlightLayer.scrollLeft = this.#textBox.scrollLeft;
    }

    /**
     * Called when the hint icon or hint message element is clicked
     * @param {Event} event
     */
    #onClickHint(event) {
        const hintIcon = event.currentTarget;
        const hint = hintIcon.parentElement;
        const hintMsg = hint.querySelector('.code-box__linter-hint__msg');
        const hintFiller = hint.querySelector('.code-box__linter-hint__filler');
        const hintFillerWidth = hintFiller.getBoundingClientRect().width;
        const hintWidth = hint.getBoundingClientRect().width;
        const isMsgHidden = hintMsg.style.display === 'none';
        const isMsgClipped = (
            hint.scrollLeft < hintFillerWidth
            && Math.abs(hint.scrollLeft - hintFillerWidth) > 10
            && Math.abs(hint.scrollWidth - hintWidth) > 1
            && hint.scrollWidth - hint.scrollLeft > hintWidth
        );

        // Toggle hint message visibility as needed
        if (isMsgHidden) {
            hintMsg.style.display = '';
            hint.scrollLeft = hintFillerWidth;
        }
        else if (isMsgClipped)
            hint.scrollLeft = hintFillerWidth;
        else
            hintMsg.style.display = 'none';
    }

    /**
     * Takes a string range from the text area and uses it to walk the DOM tree of the highlight layer in order to
     * ascertain and return the rect area in the editor of the string range
     * @param {number} startOffset
     * @param {number} endOffset
     * @returns {DOMRect | null}
     */
    #getRangeRectInHighlightLayer(startOffset, endOffset) {

        const container = this;
        const layer = this.#layerContainer;
        if (!layer || startOffset >= endOffset) return null;

        const walker = document.createTreeWalker(layer, NodeFilter.SHOW_ALL);
        let node, offset = 0;
        let rangeStartNode = null, rangeStartOffset = 0;
        let rangeEndNode = null, rangeEndOffset = 0;

        const containerRect = container.getBoundingClientRect();

        while ((node = walker.nextNode())) {
            if (node.nodeType === Node.TEXT_NODE) {
                const len = node.textContent.length;

                if (!rangeStartNode && offset + len >= startOffset) {
                    rangeStartNode = node;
                    rangeStartOffset = startOffset - offset;
                }
                if (!rangeEndNode && offset + len >= endOffset) {
                    rangeEndNode = node;
                    rangeEndOffset = endOffset - offset;
                    break;
                }

                offset += len;

            }
            else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
                if (!rangeStartNode && offset + 1 >= startOffset) {
                    rangeStartNode = node;
                    rangeStartOffset = 0;
                }
                if (!rangeEndNode && offset + 1 >= endOffset) {
                    rangeEndNode = node;
                    rangeEndOffset = 0;
                    break;
                }

                offset += 1; // treat <br> as one character
            }
        }

        if (!rangeStartNode || !rangeEndNode) return null;

        const range = document.createRange();
        range.setStart(rangeStartNode, rangeStartOffset);
        range.setEnd(rangeEndNode, rangeEndOffset);

        const rangeRect = range.getBoundingClientRect();

        return {
            top: rangeRect.top - containerRect.top,
            right: rangeRect.right - containerRect.right,
            bottom: rangeRect.bottom - containerRect.bottom,
            left: rangeRect.left - containerRect.left,
            width: rangeRect.width,
            height: rangeRect.height,
            x: rangeRect.x - containerRect.x,
            y: rangeRect.y - containerRect.y
        };
    }

}
