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


export class InputField extends BaseReusableElement {

    /**
     * @type {(newValue: string) => string|void} handler
     */
    #onValueUpdatedHandler;

    /**
     * Creates and returns and instance of a InputField
     * @returns {InputField}
     */
    static new() {
        /** * @type {InputField} */
        const el = super.new();
        el.classList.add('input-field');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();

        const field = this.querySelector('.input-field__field');
        field?.removeEventListener('input', this.#onInput.bounded(this));
        field?.removeEventListener('keydown', this.#onKeyDown.bounded(this));
        field?.removeEventListener('focus', this.#onKeyDown.bounded(this));
        field?.removeEventListener('blur', this.#onBlur.bounded(this));
        this.#onValueUpdatedHandler = null;
    }

    connectedCallback() {
        super.connectedCallback();

        const field = this.querySelector('.input-field__field');
        field?.addEventListener('input', this.#onInput.bounded(this));
        field?.addEventListener('keydown', this.#onKeyDown.bounded(this));
        field?.addEventListener('focus', this.#onFocus.bounded(this));
        field?.addEventListener('blur', this.#onBlur.bounded(this));
        field.style.width = `${field.value.length}ch`;
    }

    _setup() {
        super._setup();

        const field = document.createElement('input');
        field.classList.add('input-field__field');
        this.appendChild(field);
    }

    /**
     *
     * @param {Event} event
     */
    #onInput(event) {

        // Update input field rel_width
        /** @type {HTMLInputElement} */
        const field = event.target;
        const nChars = field.value.length;
        field.style.width = `${nChars}ch`;
    }

    /**
     * @param {KeyboardEvent} event
     */
    #onKeyDown(event) {
        void 0;
    }

    /**
     * @param {FocusEvent} event
     */
    #onFocus(event) {
        void 0;
    }

    /**
     * @param {FocusEvent} event
     */
    #onBlur(event) {
        /** @type {HTMLInputElement} */
        const field = this.querySelector('.input-field__field');
        field.value = field.value.trim();

        if (this.#onValueUpdatedHandler) {
            const res = this.#onValueUpdatedHandler(field.value);
            this.setValidationMessage(res);
        }
    }

    /**
     * Sets the type of visual appearance the drop-down-list element will have
     * @param {'minimal'|'default'} styleType
     */
    setStyleType(styleType) {

        if (styleType === 'minimal')
            this.classList.add('input-field--minimal');

        else if (styleType === 'default')
            this.classList.remove('input-field--minimal');
    }

    /**
     * Sets the title of the input field
     * @param {string} text
     */
    setTitle(text) {

        const title = this.querySelector('.input-field__title')
        if (title) {
            title.textContent = text;
        }
        else {
            const title = document.createElement('h4');
            title.classList.add('input-field__title');
            title.textContent = text;
            this.insertBefore(title, this.firstChild);
        }
    }

    /**
     * Sets the value of the input field
     * @param {string} text
     */
    setFieldValue(text) {

        const field = this.querySelector('.input-field__field');
        if (field) {
            field.value = text;
            field.style.width = `${text.length}ch`;
        }

        if (this.#onValueUpdatedHandler) {
            const res = this.#onValueUpdatedHandler(field.value);
            this.setValidationMessage(res);
        }
    }

    /**
     * Returns the current field value
     */
    getFieldValue () {
        const field = this.querySelector('.input-field__field');
        return field?.value;
    }

    /**
     * Sets an event handler for when the value of the input field is updated by the user. The handler can optionally
     * return a string which, if present, will be considered an input error message
     * @param {(newValue: string) => string|void} handler
     */
    setOnValueUpdatedHandler(handler) {
        this.#onValueUpdatedHandler = handler;
    }

    /**
     * Adds a validation error message just below the input field. If this method is called and an empty string is
     * passed as the message argument, the error messgae below will be removed
     * @param {string} msg
     */
    setValidationMessage(msg) {
        const field = this.querySelector('.input-field__field');
        const title = this.querySelector('.input-field__title');
        const validationMsg = this.querySelector('.input-field__validation-message');
        if (validationMsg) {
            if (msg) {
                validationMsg.textContent = `(${msg})`;
                field.classList.add('input-field__field--error');
                title?.classList.add('input-field__title--error');
            } else {
                validationMsg.remove();
                field.classList.remove('input-field__field--error');
                title?.classList.remove('input-field__title--error');
            }
        }
        else if (msg) {
            const validationMsg = document.createElement('p');
            validationMsg.classList.add('input-field__validation-message');
            validationMsg.textContent = `(${msg})`;
            this.appendChild(validationMsg);

            field.classList.add('input-field__field--error');
            title?.classList.add('input-field__title--error');
        }
    }
}
