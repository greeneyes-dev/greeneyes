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


export class ResizableView extends BaseReusableElement {

    /**
     * @typedef {'left'|'right'|'top'|'bottom'|'top-left'|'top-right'|'bottom-left'|'bottom-right'} EdgeOrCorner
     */
    /**
     * @type {EdgeOrCorner|null}
     */
    #activeResizeHandle;

    /**
     * @type {boolean}
     */
    #resizingEnabled = true;

    /**
     * @type {(resizableView: ResizableView, handle: EdgeOrCorner, eventFrame: DOMRect) => void}
     */
    onStartResize;

    /**
     * @type {(resizableView: ResizableView, handle: EdgeOrCorner, eventFrame: DOMRect) => boolean}
     */
    onShouldResize;

    /**
     * @type {(resizableView: ResizableView, handle: EdgeOrCorner, eventFrame: DOMRect) => void}
     */
    onEndResize;

    /**
     * Creates and returns a new instance of a ResizableView
     * @returns {ResizableView}
     */
    static new() {
        /** @type {ResizableView} */
        const el = super.new();
        el.classList.add('resizable-view');
        return el;
    }

    connectedCallback() {
        super.connectedCallback();

        // Add event listeners
        const handles = Array.from(this.children).filter(x => x.classList.contains('resizable-view__resize-handle'));
        for (let handle of handles) handle.addEventListener('mousedown', this.#mouseDown.bounded(this));
        document.addEventListener('mousemove', this.#mouseMove.bounded(this))
        document.addEventListener('mouseup', this.#mouseUp.bounded(this))
    }

    disconnectedCallback() {
        super.disconnectedCallback();

        // Remove event listeners
        const handles = Array.from(this.children).filter(x => x.classList.contains('resizable-view__resize-handle'));
        for (let handle of handles) handle.removeEventListener('mousedown', this.#mouseDown.bounded(this));
        document.removeEventListener('mousemove', this.#mouseMove.bounded(this))
        document.removeEventListener('mouseup', this.#mouseUp.bounded(this))
    }

    /**
     * Adds resize handles to the view at the specified handle locations. Removes current resize handles if any
     * @param {'all'|EdgeOrCorner[]} handleLocs
     */
    setResizeHandleLocations(handleLocs) {

        const allOptions = ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
        let selectedOptions;

        if (handleLocs === 'all')
            selectedOptions = allOptions;
        else
            selectedOptions = handleLocs;

        // Remove current handles if any
        const currHandles = this.querySelectorAll(':scope > .resizable-view__resize-handle');
        for (let handle of currHandles) {
            handle.removeEventListener('mousedown', this.#mouseDown.bounded(this));
            handle.remove();
        }

        // Add new handles
        selectedOptions.forEach(val => {
            const handle = document.createElement('div');
            handle.className = `resizable-view__resize-handle resizable-view__resize-handle--${val}`;
            if (!this.#resizingEnabled) handle.classList.add('resizable-view__resize-handle--disabled');
            handle.addEventListener('mousedown', this.#mouseDown.bounded(this));
            this.appendChild(handle);
        });
    }

    /**
     * Disables the user to resize the view
     */
    disableResizing() {
        if (!this.#resizingEnabled) return;
        const handles = this.getElementsByClassName('resizable-view__resize-handle');
        for (let handle of handles) handle.classList.add('resizable-view__resize-handle--disabled');
        this.#resizingEnabled = false;
    }

    /**
     * Enables the user to resize the view
     */
    enableResizing() {
        if (this.#resizingEnabled) return;
        const handles = this.getElementsByClassName('resizable-view__resize-handle');
        for (let handle of handles) handle.classList.remove('resizable-view__resize-handle--disabled');
        this.#resizingEnabled = true;
    }

    /**
     *
     * @param {MouseEvent} event
     */
    #mouseDown(event) {
        if (!this.#resizingEnabled) return;
        event.stopPropagation();

        const handle = event.target;
        const handleClasses = Array.from(handle.classList);
        const handleType = handleClasses.find((val) => val.includes('--'))?.split('--')[1];
        this.#activeResizeHandle = handleType;

        if (this.onStartResize)
            this.onStartResize(this, handleType, this.getBoundingClientRect());
    }

    /**
     *
     * @param {MouseEvent} event
     */
    #mouseMove(event) {
        if (!this.#resizingEnabled) return;
        if (!this.#activeResizeHandle) return;

        event.stopPropagation();
        document.body.style.userSelect = 'none';

        const handle = this.#activeResizeHandle;
        const rect = this.getBoundingClientRect();
        let newWidth = rect.width;
        let newHeight = rect.height;
        let newLeft = rect.left;
        let newTop = rect.top;

        // Calculate resizing logic based on the active handle
        switch (handle) {
            case 'left':
                newWidth = rect.right - event.clientX;
                newLeft = event.clientX;
                break;
            case 'right':
                newWidth = event.clientX - rect.left;
                break;
            case 'top':
                newHeight = rect.bottom - event.clientY;
                newTop = event.clientY;
                break;
            case 'bottom':
                newHeight = event.clientY - rect.top;
                break;
            case 'top-left':
                newWidth = rect.right - event.clientX;
                newLeft = event.clientX;
                newHeight = rect.bottom - event.clientY;
                newTop = event.clientY;
                break;
            case 'top-right':
                newWidth = event.clientX - rect.left;
                newHeight = rect.bottom - event.clientY;
                newTop = event.clientY;
                break;
            case 'bottom-left':
                newWidth = rect.right - event.clientX;
                newLeft = event.clientX;
                newHeight = event.clientY - rect.top;
                break;
            case 'bottom-right':
                newWidth = event.clientX - rect.left;
                newHeight = event.clientY - rect.top;
                break;
        }

        // Check if we should not proceed with frame updates and resizing
        if (this.onShouldResize)
            if (!this.onShouldResize(this, handle, new DOMRect(newLeft, newTop, newWidth, newHeight)))
                return;

        // Update frame and resize
        if (newWidth !== rect.width) this.style.width = `${newWidth}px`;
        if (newHeight !== rect.height) this.style.height = `${newHeight}px`;
    }

    /**
     *
     * @param {MouseEvent} event
     */
    #mouseUp(event) {
        if (this.#activeResizeHandle == null) return;

        document.body.style.userSelect = '';
        event.stopPropagation();

        if (this.onEndResize)
            this.onEndResize(this, this.#activeResizeHandle, this.getBoundingClientRect());

        this.#activeResizeHandle = null;
    }
}