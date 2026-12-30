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
import { TabView } from "./tab-view.js";
import {BaseViewElement} from "../abc/base-view-element.js";

export class PromptView extends TabView {
    /**
     * @callback PromptViewPromptCallback
     * @property {PromptViewResponseCallback} next
     * @returns {void}
     */
    /**
     * @callback PromptViewResponseCallback
     * @property {PromptViewPromptCallback} prev
     * @param {string} userInput
     * @throws {boolean}
     */


    /**
     * @type {boolean}
     * (if true, it prevents the prompt queue from being completely emptied)
     */
    #isInfinite;

    /** @type {HTMLElement} */
    #inputBox;

    /** @type {HTMLElement} */
    #caret;

    /** @type {ResizeObserver} */
    #resizeObserver;

    /**
     * @callback PromptCallback
     * @param {string} input
     * @returns {[string, PromptCallback|void]}
     */
    /** @type {PromptCallback} */
    #callback;
    
    /**
     * @type {((text: string|undefined) => void)[]}
     */
    #promptQueue = [];


    /**
     * Creates and returns an instance of a PromptView
     * @param {boolean} [isInfinite=false]
     * @returns {PromptView}
     */
    static new(isInfinite = false) {
        /** @type {PromptView} */
        const el = super.new();
        el.classList.add('prompt-view');
        el.#isInfinite = isInfinite;
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.contentView?.removeEventListener('click', this.#onFocus.bounded(this));
        this.#inputBox?.removeEventListener('click', this.#onInput.bounded(this));
        this.#inputBox?.removeEventListener('input', this.#onInput.bounded(this));
        this.#inputBox?.removeEventListener('keydown', this.#onKeyDown.bounded(this));
        this.#inputBox?.removeEventListener('focus', this.#onFocus.bounded(this));
        this.#inputBox?.removeEventListener('blur', this.#onBlur.bounded(this));
        document.removeEventListener('keydown', this.#onKeyDown.bounded(this));
        this.#resizeObserver?.disconnect();
        this.#callback = null;
    }

    connectedCallback() {
        super.connectedCallback();
        this.contentView?.addEventListener('click', this.#onFocus.bounded(this));
        this.#inputBox?.addEventListener('click', this.#onInput.bounded(this));
        this.#inputBox?.addEventListener('input', this.#onInput.bounded(this));
        this.#inputBox?.addEventListener('keydown', this.#onKeyDown.bounded(this));
        this.#inputBox?.addEventListener('focus', this.#onFocus.bounded(this));
        this.#inputBox?.addEventListener('blur', this.#onBlur.bounded(this));
        document.addEventListener('keydown', this.#onKeyDown.bounded(this));

        this.#resizeObserver = new ResizeObserver(() =>
            requestAnimationFrame(() =>
                this.#updateCaretPosition()));
        this.#resizeObserver.observe(this);
    }

    _setup() {
        super._setup();

        const guidePrompts = ['(Press ENTER/RETURN when finished typing)'];
        if (!this.#isInfinite) guidePrompts.push('(Press ESC at anypoint to exit)');

        guidePrompts.forEach(gp => {
            const gpEl = document.createElement('p');
            gpEl.classList.add('prompt-view__text');
            gpEl.textContent = gp;
            gpEl.style.display = 'block';
            this.contentView.appendChild(gpEl);
        });

        this.#caret = document.createElement('div');
        this.#caret.classList.add('prompt-view__caret');
        this.#caret.style.display = 'none';
        this.contentView.appendChild(this.#caret);
    }

    /**
     * TODO: depricate this function in favor of the newer 'prompt()' function
     * Adds a prompt entry to the view for the user to answer
     * @param {string} text
     * @param {PromptCallback} callback
     */
    oldPrompt(text, callback) {
        this.#detachInputBoxIfNeeded();

        // Reset callback
        this.#callback = callback;

        const promptMsg = document.createElement('p');
        promptMsg.classList.add('prompt-view__text');
        promptMsg.textContent = `$ ${text}:`;
        this.contentView.appendChild(promptMsg);

        this.#inputBox = document.createElement('p');
        this.#inputBox.classList.add('prompt-view__input_text');
        this.#inputBox.contentEditable = 'true';
        this.#inputBox.style.minWidth = 'var(--app-padding)';
        this.#inputBox.addEventListener('click', this.#onInput.bounded(this));
        this.#inputBox.addEventListener('input', this.#onInput.bounded(this));
        this.#inputBox.addEventListener('keydown', this.#onKeyDown.bounded(this));
        this.#inputBox.addEventListener('focus', this.#onFocus.bounded(this));
        this.#inputBox.addEventListener('blur', this.#onBlur.bounded(this));
        this.contentView.appendChild(this.#inputBox);

        requestAnimationFrame(() => {
            this.#inputBox.focus()
            this.#updateCaretPosition();
            this.#caret.style.display = 'block';
        });
    }

    /**
     * Adds a prompt entry to the view for the user to answer
     * @param {string} text
     * @returns {PromptView}
     */
    prompt(text) {

        const promptCallback = () => {

            this.#detachInputBoxIfNeeded();

            const promptMsg = document.createElement('p');
            promptMsg.classList.add('prompt-view__text');
            promptMsg.textContent = `$ ${text}:`;
            this.contentView.appendChild(promptMsg);

            this.#inputBox = document.createElement('p');
            this.#inputBox.classList.add('prompt-view__input_text');
            this.#inputBox.contentEditable = 'true';
            this.#inputBox.style.minWidth = 'var(--app-padding)';
            this.#inputBox.addEventListener('click', this.#onInput.bounded(this));
            this.#inputBox.addEventListener('input', this.#onInput.bounded(this));
            this.#inputBox.addEventListener('keydown', this.#onKeyDown.bounded(this));
            this.#inputBox.addEventListener('focus', this.#onFocus.bounded(this));
            this.#inputBox.addEventListener('blur', this.#onBlur.bounded(this));
            this.contentView.appendChild(this.#inputBox);

            requestAnimationFrame(() => {
                this.#inputBox.focus()
                this.#updateCaretPosition();
                this.#caret.style.display = 'block';
            });
        }

        if (this.#promptQueue.length === 0)
            promptCallback();

        if (this.#promptQueue.length % 2 === 0)
            this.#promptQueue.push(promptCallback);

        return this;
    }

    /**
     * Adds a prompt entry to the view for the user to answer
     * @param {(userInput: string) => Promise<void>} callback
     * @returns {PromptView}
     */
    response(callback) {

        /** @type {(userInput: string) => void} */
        const responseCallback = async (userInput) => {
            try {
                await callback(userInput);

                if (this.#isInfinite)
                    if (this.#promptQueue.length > 2)
                        this.#promptQueue.splice(2, 2)

                if (!this.#isInfinite)
                    this.#promptQueue.splice(0, 2);
            }
            finally {
                if (this.#promptQueue.length > 0) this.#promptQueue[0]();
            }
        }

        if (this.#promptQueue.length % 2 !== 0)
            this.#promptQueue.push(responseCallback);

        return this;
    }

    /**
     * Writes an unformatted message to the prompt view
     * @param {string} text
     */
    write(text) {
        const msg = document.createElement('p');
        msg.classList.add('prompt-view__text');
        msg.innerHTML = text;
        msg.style.whiteSpace = 'pre-wrap';
        msg.style.display = 'block';
        this.contentView.appendChild(msg);
    }


    /**
     * Writes info into to the prompt view
     * @param {string} text
     */
    writeInfo(text) {
        const infoMsg = document.createElement('p');
        infoMsg.classList.add('prompt-view__text');
        infoMsg.textContent = `(${text})`;
        infoMsg.style.display = 'block';
        this.contentView.appendChild(infoMsg);
    }

    /**
     * Writes a warning message into to the prompt view
     * @param {string} text
     */
    writeWarning(text) {
        const errMsg = document.createElement('p');
        errMsg.classList.add('prompt-view__text');
        errMsg.textContent = `(${text})`;
        errMsg.style.color = 'var(--warning-color)';
        errMsg.style.display = 'block';
        this.contentView.appendChild(errMsg);
    }

    /**
     * Writes an error message into to the prompt view
     * @param {string} text
     */
    writeError(text) {
        const errMsg = document.createElement('p');
        errMsg.classList.add('prompt-view__text');
        errMsg.textContent = `(${text})`;
        errMsg.style.color = 'var(--destructive-color)';
        errMsg.style.display = 'block';
        this.contentView.appendChild(errMsg);
    }

    /**
     * @param {Event} event
     */
    #onInput(event) {
        this.#updateCaretPosition();
    }

    /**
     * @param {KeyboardEvent} event
     */
    #onKeyDown(event) {
        event.stopPropagation();

        if (event.key === 'Enter' && event.target !== document) {
            if (this.#promptQueue.length > 0) {
                if (this.#promptQueue.length > 1) this.#promptQueue[1](this.#inputBox.textContent);
            }
            else {
                // TODO: remove this old style that doesn't use the promptQueue
                const nextPrompt = this.#callback(this.#inputBox.textContent);
                if (nextPrompt) {
                    const [nextPromptText, nextPromptCallback] = nextPrompt;
                    this.oldPrompt(nextPromptText, nextPromptCallback);
                }
                else {
                    this.#detachInputBoxIfNeeded();
                }
            }
        }
        else if (event.key === 'Escape' && this.#isInfinite === false)
            this.close();
        else if (['ArrowLeft', 'ArrowRight'].includes(event.key))
            requestAnimationFrame(() => this.#updateCaretPosition());
    }

    /**
     * @param {FocusEvent} event
     */
    #onFocus(event) {
        this.#caret.classList.remove('prompt-view__caret--solid');
        if (event.target === this.contentView) this.#inputBox.focus();
    }

    /**
     * @param {FocusEvent} event
     */
    #onBlur(event) {
        this.#caret.classList.add('prompt-view__caret--solid');
    }

    #updateCaretPosition() {
        const selection = window.getSelection();
        if (!selection.rangeCount) return;

        const range = selection.getRangeAt(0);
        const tempRange = range.cloneRange();
        tempRange.collapse(true);

        const caretRect = tempRange.getBoundingClientRect();
        const isCaretRectZero = ((r) => (!r.width && !r.height && !r.x && !r.y))(caretRect);

        const editorRect = this.#inputBox.getBoundingClientRect();
        const parentRect = this.contentView.getBoundingClientRect();
        const editorRectLeft = editorRect.left - parentRect.left;
        const editorRectTop = editorRect.top - parentRect.top;

        if (isCaretRectZero || selection.anchorNode?.parentElement !== this.#inputBox) {
            this.#caret.style.top = `${editorRectTop + this.contentView.scrollTop}px`;
            this.#caret.style.left = `${editorRectLeft + this.contentView.scrollLeft}px`;
            return
        }

        const caretRectLeft = caretRect.left - parentRect.left;
        const caretRectTop = caretRect.top - parentRect.top;
        const caretLeftDif = caretRectLeft >= 0 ? caretRectLeft - editorRectLeft : 0;
        const caretTopDif = caretRectTop >= 0 ? caretRectTop - editorRectTop : 0;

        this.#caret.style.top = `${caretTopDif + editorRectTop + this.contentView.scrollTop}px`;
        this.#caret.style.left = `${caretLeftDif + editorRectLeft + this.contentView.scrollLeft}px`;
    }

    #detachInputBoxIfNeeded() {
        if (this.#inputBox) {
            this.#inputBox.removeEventListener('input', this.#onInput.bind(this));
            this.#inputBox.removeEventListener('keydown', this.#onKeyDown.bind(this));
            this.#inputBox.removeEventListener('blur', this.#onBlur.bind(this));
            this.#inputBox.contentEditable = 'false';
            this.#inputBox.style.display = 'block';
            this.#inputBox = null;
            this.#caret.style.display = 'none';
        }
    }
}