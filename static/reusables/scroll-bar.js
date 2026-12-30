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
import * as Extensions from "../utils/extensions.js"

export class ScrollBar extends BaseReusableElement {
    /**
     * @callback ScrollBarEventHandler
     * @param {number} offsetPct
     * @returns {boolean} (return false to cancel default behavior which simply updates the scroll offset manually)
     */

    /**
     * @type {WeakRef}
     */
    #weakParentRef;

    /**
     *
     * @type {boolean}
     */
    #setupComplete = false;

    /**
     * @type {HTMLElement}
     */
    #track;

    /**
     * @type {HTMLElement}
     */
    #grip;

    /**
     * @type {HTMLElement}
     */
    #incScrollButton;

    /**
     * @type {HTMLElement}
     */
    #decScrollButton;

    /**
     * @type {boolean}
     */
    #scrollThrottleFlag = false;

    /**
     * @type {boolean}
     */
    #didScroll = false;

    /**
     *
     * @type {boolean}
     */
    #isGripDragging = false;

    /**
     *
     * @type {boolean}
     */
    #isHoldingScrollButton = false;

    /**
     *
     * @type {{x: number, y: number}}
     */
    #initialGripMouseDownPos = {x: 0, y: 0}

    /**
     *
     * @type {boolean}
     */
    alwaysVisible = false;

    /**
     * @type {ScrollBarEventHandler}
     */
    #onScrollEventHandler;

    /**
     * @type {ScrollBarEventHandler}
     */
    #onScrollBarEventHandler;

    /**
     * @type {'horizontal'|'vertical'}
     */
    #barStyle;


    /**
     * Creates and returns and instance of a ScrollBar
     * @param {'horizontal'|'vertical'} barStyle
     * @returns {ScrollBar}
     */
    static new(barStyle) {
        /** @type {ScrollBar} */
        const el = super.new();
        el.classList.add('scroll-bar');
        el.classList.add(`scroll-bar--${barStyle}`)
        el.#barStyle = barStyle;
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.#weakParentRef?.deref()?.removeEventListener('scroll', this.#onScroll.bounded(this));
        this.#weakParentRef = null;
        this.#track.removeEventListener('click', this.#onTrackClick.bounded(this));
        this.#grip.removeEventListener('mousedown', this.#onGripMouseDown.bounded(this));
        this.#grip.removeEventListener('mousemove', this.#onGripMouseMove.bounded(this));
        this.#grip.removeEventListener('mouseup', this.#onGripMouseUp.bounded(this));
        document.removeEventListener('mousemove', this.#onGripMouseMove.bounded(this));
        document.removeEventListener('mouseup', this.#onGripMouseUp.bounded(this));
        this.#incScrollButton.removeEventListener('mousedown', this.#onIncScrollButtonMouseDown.bounded(this));
        this.#incScrollButton.removeEventListener('mouseup', this.#onIncScrollButtonMouseUpOut.bounded(this));
        this.#incScrollButton.removeEventListener('mouseout', this.#onIncScrollButtonMouseUpOut.bounded(this));
        this.#decScrollButton.removeEventListener('mousedown', this.#onDecScrollButtonMouseDown.bounded(this));
        this.#decScrollButton.removeEventListener('mouseup', this.#onDecScrollButtonMouseUpOut.bounded(this));
        this.#decScrollButton.removeEventListener('mouseout', this.#onDecScrollButtonMouseUpOut.bounded(this));
    }

    connectedCallback() {
        super.connectedCallback();
        this.#weakParentRef = new WeakRef(this.parentElement);
        this.#weakParentRef?.deref()?.addEventListener('scroll', this.#onScroll.bounded(this));
        this.#track.addEventListener('click', this.#onTrackClick.bounded(this));
        this.#grip.addEventListener('mousedown', this.#onGripMouseDown.bounded(this));
        this.#grip.addEventListener('mousemove', this.#onGripMouseMove.bounded(this));
        this.#grip.addEventListener('mouseup', this.#onGripMouseUp.bounded(this));
        document.addEventListener('mousemove', this.#onGripMouseMove.bounded(this));
        document.addEventListener('mouseup', this.#onGripMouseUp.bounded(this));
        this.#incScrollButton.addEventListener('mousedown', this.#onIncScrollButtonMouseDown.bounded(this));
        this.#incScrollButton.addEventListener('mouseup', this.#onIncScrollButtonMouseUpOut.bounded(this));
        this.#incScrollButton.addEventListener('mouseout', this.#onIncScrollButtonMouseUpOut.bounded(this));
        this.#decScrollButton.addEventListener('mousedown', this.#onDecScrollButtonMouseDown.bounded(this));
        this.#decScrollButton.addEventListener('mouseup', this.#onDecScrollButtonMouseUpOut.bounded(this));
        this.#decScrollButton.addEventListener('mouseout', this.#onDecScrollButtonMouseUpOut.bounded(this));
    }

    _setup() {
        super._setup();

        const barStyle = this.#barStyle;

        this.#decScrollButton = document.createElement('button');
        this.#decScrollButton.classList.add('scroll-bar__scroll-button');
        this.#decScrollButton.classList.add(`scroll-bar__dec-scroll-button--${barStyle}`);
        this.#decScrollButton.textContent = this.#barStyle === 'horizontal' ? '<' : 'Λ';
        this.appendChild(this.#decScrollButton);

        this.#track = document.createElement('div');
        this.#track.classList.add('scroll-bar__track');
        this.#track.classList.add(`scroll-bar__track--${barStyle}`);
        this.appendChild(this.#track);

        this.#incScrollButton = document.createElement('button');
        this.#incScrollButton.classList.add('scroll-bar__scroll-button');
        this.#incScrollButton.classList.add(`scroll-bar__inc-scroll-button--${barStyle}`);
        this.#incScrollButton.textContent = this.#barStyle === 'horizontal' ? '>' : 'V';
        this.appendChild(this.#incScrollButton);

        this.#grip = document.createElement('div');
        this.#grip.classList.add('scroll-bar__grip');
        this.#grip.classList.add(`scroll-bar__grip--${barStyle}`);
        this.#grip.textContent = this.#barStyle === 'horizontal' ? '||' : '=';
        this.appendChild(this.#grip);

        requestAnimationFrame(() => {
            const trackRect = this.#track.getRelativeBoundingClientRect();
            if (this.#barStyle === 'horizontal') {
                this.#grip.style.left = trackRect.left + 'px';
                this.parentElement.style.paddingBottom = this.clientHeight + 'px';
                this.style.transform = `translate(0, ${this.clientWidth}px)`;
            }
            else {
                this.#grip.style.top = trackRect.top + 'px';
                this.parentElement.style.paddingRight = this.clientWidth + 'px';
                this.style.transform = `translate(${this.clientWidth}px, 0)`;
            }
        })
    }

    /**
     * @param {MouseEvent} ev
     */
    #onTrackClick(ev) {
        const rect = ev.target.getBoundingClientRect();
        const x = ev.clientX - rect.left;
        const y = ev.clientY - rect.top;
        const offsetPct = {x: x / rect.width, y: y / rect.height};
        this.currentOffsetPct = offsetPct;
        this.#updateScrollOffsetIfNeeded()
    }

    /**
     * @param {MouseEvent} ev
     * @param {number} holdDelay
     */
    #onDecScrollButtonMouseDown(ev, holdDelay= 200) {
        this.parentElement.scrollTo(
            this.parentElement.scrollLeft - 25,
            this.parentElement.scrollTop - 25
        );

        setTimeout(() => {
            if (this.#isHoldingScrollButton) this.#onDecScrollButtonMouseDown(ev, 50);
        }, holdDelay);

        this.#isHoldingScrollButton = true;
    }

    /**
     * @param {MouseEvent} ev
     */
    #onDecScrollButtonMouseUpOut(ev) {
        this.#isHoldingScrollButton = false;
    }

    /**
     * @param {MouseEvent} ev
     * @param {number} holdDelay
     */
    #onIncScrollButtonMouseDown(ev, holdDelay= 200) {
        this.parentElement.scrollTo(
            this.parentElement.scrollLeft + 25,
            this.parentElement.scrollTop + 25
        );

        setTimeout(() => {
            if (this.#isHoldingScrollButton) this.#onIncScrollButtonMouseDown(ev, 50);
        }, holdDelay);

        this.#isHoldingScrollButton = true;
    }

    /**
     * @param {MouseEvent} ev
     */
    #onIncScrollButtonMouseUpOut(ev) {
        this.#isHoldingScrollButton = false;
    }

    /**
     *
     * @param {MouseEvent} ev
     */
    #onGripMouseDown(ev) {
        this.#initialGripMouseDownPos.x = ev.clientX - this.#grip.offsetLeft;
        this.#initialGripMouseDownPos.y = ev.clientY - this.#grip.offsetTop;
        this.#isGripDragging = true;
        this.#grip.focus();
    }

    /**
     *
     * @param {MouseEvent} ev
     */
    #onGripMouseMove(ev) {
        if (!this.#isGripDragging) return;

        requestAnimationFrame(() => {

            const gripRect = this.#grip.getRelativeBoundingClientRect();
            const trackRect = this.#track.getRelativeBoundingClientRect();
            const initialMousePos = this.#initialGripMouseDownPos;

            if (this.#barStyle === 'horizontal') {
                const newLeft = ev.clientX - initialMousePos.x;
                if (newLeft + gripRect.width > trackRect.right)
                    this.#grip.style.left = trackRect.right - gripRect.width + 'px';
                else if (newLeft < trackRect.left)
                    this.#grip.style.left = trackRect.left + 'px';
                else
                    this.#grip.style.left = newLeft + 'px';
            }
            else {
                const newTop = ev.clientY - initialMousePos.y;
                if (newTop + gripRect.height > trackRect.bottom)
                    this.#grip.style.top = trackRect.bottom - gripRect.height + 'px';
                else if (newTop < trackRect.top)
                    this.#grip.style.top = trackRect.top + 'px';
                else
                    this.#grip.style.top = newTop + 'px';
            }

        });

        this.#updateScrollOffsetIfNeeded();
    }

    /**
     *
     * @param {MouseEvent} ev
     */
    #onGripMouseUp(ev) {
        this.#isGripDragging = false;
    }

    /**
     *
     * @param {Event} ev
     */
    #onScroll(ev) {
        if (this.#isGripDragging) return;

        // Update grip abs_pos if needed
        requestAnimationFrame(() => {
            this.#updateScrollBarOffsetIfNeeded();
        })

        // Throttling logic here
        if (this.#scrollThrottleFlag) {
            this.#didScroll = true;
            return;
        }
        setTimeout(() => {
            this.#scrollThrottleFlag = false;
            if (this.#didScroll) this.#onScroll(ev);
            this.#didScroll = false;
        }, 200);
        this.#scrollThrottleFlag = true;
    }


    /**
     *
     * @param {{x: number, y: number}|null} desiredOffset
     */
    #updateScrollOffsetIfNeeded(desiredOffset= null) {

        if (!desiredOffset)
            desiredOffset = this.currentOffsetPct;

        const shouldUpdateScrollOffset = this.#onScrollBarEventHandler
            ? this.#onScrollBarEventHandler(this.#barStyle === 'horizontal' ? desiredOffset.x : desiredOffset.y)
            : true;

        if (shouldUpdateScrollOffset) {
            this.parentElement.scrollTo(
                desiredOffset.x * (this.parentElement.scrollWidth - this.parentElement.clientWidth),
                desiredOffset.y * (this.parentElement.scrollHeight - this.parentElement.clientHeight)
            )
        }
    }

    /**
     *
     * @param {{x: number, y: number}|null} desiredOffset
     */
    #updateScrollBarOffsetIfNeeded(desiredOffset= null) {

        if (!desiredOffset)
            desiredOffset = {
                x: this.parentElement.scrollLeft / (this.parentElement.scrollWidth - this.parentElement.clientWidth),
                y: (this.parentElement.scrollTop) / (this.parentElement.scrollHeight - this.parentElement.clientHeight)
            };

        const shouldUpdateScrollBarOffset = this.#onScrollEventHandler
            ? this.#onScrollEventHandler(this.#barStyle === 'horizontal' ? desiredOffset.x : desiredOffset.y)
            : true;

        if (shouldUpdateScrollBarOffset)
            this.currentOffsetPct = desiredOffset
    }

    /**
     * @returns {{x: number, y: number}}
     */
    get currentOffsetPct() {
        const trackRect = this.#track.getBoundingClientRect();
        const gripRect = this.#grip.getBoundingClientRect();
        const offsetPctX = ((gripRect.left - trackRect.left) / (trackRect.width - gripRect.width));
        const offsetPctY = ((gripRect.top - trackRect.top) / (trackRect.height - gripRect.height));
        return {x: offsetPctX, y: offsetPctY};
    }

    /**
     *
     * @param {{x: number, y: number}|number} newValue
     */
    set currentOffsetPct(newValue) {
        if (this.#isGripDragging) return;

        newValue = typeof newValue == 'number' ? {x: newValue, y: newValue} : newValue

        const trackRect = this.#track.getRelativeBoundingClientRect();
        const gripRect = this.#grip.getBoundingClientRect();

        if (this.#barStyle === 'horizontal') {
            const gripLeft = newValue.x * (trackRect.width - gripRect.width) + trackRect.left;
            this.#grip.style.left = gripLeft + 'px';
        }
        else {
            const gripTop = newValue.y * (trackRect.height - gripRect.height) + trackRect.top;
            this.#grip.style.top = gripTop + 'px';
        }
    }

    /**
     * Sets an event handler callback for when the scroll abs_pos is adjusted (return false to cancel default behavior)
     * @param {ScrollBarEventHandler} handle
     */
    setOnScrollEventHandler(handle) {
        this.#onScrollEventHandler = handle;
    }

    /**
     * Sets an event handler callback for when this scroll-bar is adjusted (return false to cancel default behavior)
     * @param {ScrollBarEventHandler} handle
     */
    setOnScrollBarEventHandler(handle) {
        this.#onScrollBarEventHandler = handle;
    }
}