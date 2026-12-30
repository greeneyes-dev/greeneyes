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
import { ResizableView } from "./resizable-view.js";


export class DraggableView extends ResizableView {

    /**
     * @type {Element|null}
     */
    #activeDragHandle = null;

    /**
     * @type {boolean}
     */
    #draggingEnabled = true;

    /**
     * @type {{x: number, y: number}}
     */
    #dragOffset;

    /**
     * @type {(draggableView: DraggableView, eventLoc: {x: number, y: number}) => void}
     */
    onStartDrag;

    /**
     * @type {(draggableView: DraggableView, eventLoc: {x: number, y: number}) => void}
     */
    onDidDrag;

    /**
     * @type {(draggableView: DraggableView, eventLoc: {x: number, y: number}) => void}
     */
    onEndDrag;

    /**
     * Creates and returns a new instance of a DraggableView
     * @returns {DraggableView}
     */
    static new() {
        /** @type {DraggableView} */
        const el = super.new();
        el.classList.add('draggable-view');
        return el;
    }

    connectedCallback() {
        super.connectedCallback();

        // Add event listeners
        const handles = this.getElementsByClassName('draggable-view__drag-handle');
        for (let handle of handles) handle.addEventListener('mousedown', this.#mouseDown.bounded(this));
        document.addEventListener('mousemove', this.#mouseMove.bounded(this))
        document.addEventListener('mouseup', this.#mouseUp.bounded(this))
    }

    disconnectedCallback() {
        super.disconnectedCallback();

        // Remove event listeners
        const handles = this.getElementsByClassName('draggable-view__drag-handle');
        for (let handle of handles) handle.removeEventListener('mousedown', this.#mouseDown.bounded(this));
        document.removeEventListener('mousemove', this.#mouseMove.bounded(this))
        document.removeEventListener('mouseup', this.#mouseUp.bounded(this))
    }

    /**
     * Designates the provided elements as drag handles. Removes current drag handles if any
     * @param {...Element} handles
     */
    setDragHandles(...handles) {

        // Remove current handles if any
        const oldHandles = this.querySelectorAll(':scope > .draggable-view__drag-handle');
        for (const handle of oldHandles) {
            handle.removeEventListener('mousedown', this.#mouseDown.bounded(this));
            handle.classList.remove('draggable-view__drag-handle');
            handle.classList.remove('draggable-view__drag-handle--disabled');
        }

        if (!handles)
            return

        // Add new handles
        for (const handle of handles) {
            handle.addEventListener('mousedown', this.#mouseDown.bounded(this));
            handle.classList.add('draggable-view__drag-handle');
            if (!this.#draggingEnabled) handle.classList.remove('draggable-view__drag-handle--disabled');
        }
    }

    /**
     * Disables the user to resize the view
     */
    disableDragging() {
        if (!this.#draggingEnabled) return;
        const handles = this.getElementsByClassName('draggable-view__drag-handle');
        for (let handle of handles) handle.classList.add('draggable-view__drag-handle--disabled');
        this.#draggingEnabled = false;
    }

    /**
     * Enables the user to resize the view
     */
    enableDragging() {
        if (this.#draggingEnabled) return;
        const handles = this.getElementsByClassName('draggable-view__drag-handle');
        for (let handle of handles) handle.classList.remove('draggable-view__drag-handle--disabled');
        this.#draggingEnabled = true;
    }

    /**
     * @param {MouseEvent} event
     */
    #mouseDown(event) {
        if (!this.#draggingEnabled) return;
        event.stopPropagation();
        this.#activeDragHandle = event.target;
        this.style.pointerEvents = 'none';
        document.body.style.userSelect = 'none';
        if (this.onStartDrag) this.onStartDrag(this, {x: event.clientX, y: event.clientY})
    }

    /**
     * @param {MouseEvent} event
     */
    #mouseMove(event) {
        if (!this.#draggingEnabled) return;
        if (!this.#activeDragHandle) return;
        if (!this.parentElement) return;

        event.stopPropagation();

        const parentRect = this.parentElement.getBoundingClientRect();
        const rect = this.getBoundingClientRect();

        // Calculate offset between mouse and top-left corner of element when drag started
        if (!this.#dragOffset) {
            this.#dragOffset = {
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
            };
        }

        // Compute the new desired abs_pos relative to parent
        let newLeft = event.clientX - parentRect.left - this.#dragOffset.x;
        let newTop = event.clientY - parentRect.top - this.#dragOffset.y;

        // // Clamp to parent bounds
        // newLeft = Math.max(0, Math.min(newLeft, parentRect.rel_width - rect.rel_width));
        // newTop = Math.max(0, Math.min(newTop, parentRect.rel_height - rect.rel_height));

        // Apply the new abs_pos
        //this.style.abs_pos = 'absolute';
        this.style.left = `${newLeft}px`;
        this.style.top = `${newTop}px`;

        // Call drag handler if needed
        if (this.onDidDrag) this.onDidDrag(this, {x: event.clientX, y: event.clientY})
    }

    /**
     * @param {MouseEvent} event
     */
    #mouseUp(event) {
        if (!this.#draggingEnabled) return;
        if (!this.#activeDragHandle) return;
        event.stopPropagation();
        this.#activeDragHandle = null;
        this.#dragOffset = null;
        document.body.style.userSelect = '';
        this.style.pointerEvents = '';
        if (this.onEndDrag) this.onEndDrag(this, {x: event.clientX, y: event.clientY});
    }
}
