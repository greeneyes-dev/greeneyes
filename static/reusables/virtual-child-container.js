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
import * as Utils from "../utils/__index__.js"
import { ScrollBar } from "./scroll-bar.js";

export class VirtualChildContainer extends BaseReusableElement {
    /**
     * @typedef {Node} NodeVirtualExtended
     * @property {NodeVirtualExtended} previousVirtualSibling
     * @property {NodeVirtualExtended} nextVirtualSibling
     */

    /**
     * @type {NodeVirtualExtended}
     */
    #firstVirtualChild;

    /**
     * @type {NodeVirtualExtended}
     */
    #lastVirtualChild;

    /**
     * @type {number}
     */
    #nVirtualChildren = 0;

    /**
     *
     * @type {{lastHead: NodeVirtualExtended, firstTail: NodeVirtualExtended,
     *         lastTail: NodeVirtualExtended, firstHead: NodeVirtualExtended}}
     */
    #observedChildren = {
        firstHead: null,
        firstTail: null,
        lastTail: null,
        lastHead: null
    }

    /**
     * @type {*}
     */
    #observedChildrenLocs = new Map();

    /**
     * @type {IntersectionObserver}
     */
    #intersectionObserver = null;

    /**
     * @type {number}
     */
    #nLoadPreviousCalls = 0;

    /**
     * @type {number}
     */
    #nUnloadPreviousCalls = 0;

    /**
     * @type {number}
     */
    #nUnloadNextCalls = 0;

    /**
     * @type {number}
     */
    #nLoadNextCalls = 0;

    /**
     * @type {boolean}
     */
    #virtualChildrenEnabled = false;

    /**
     * @type {number}
     */
    #batchLoadSize = 12;

    /**
     * @type {number}
     */
    #batchOffset = 0;

    /**
     * @type {ScrollBar}
     */
    scrollBar;

    /**
     * @type {number}
     */
    get #nonVirtualChildrenLimit () { return this.#batchLoadSize * 4; }

    /**
     * Creates and returns and instance of a VirtualChildContainer
     * @returns {VirtualChildContainer}
     */
    static new() {
        /** @type {VirtualChildContainer} */
        const el = super.new();
        el.classList.add('virtual-child-container');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.removeEventListener('wheel', this.#onScrollWheel.bounded(this));
    }

    connectedCallback() {
        super.connectedCallback();
        if (this.#virtualChildrenEnabled) this.addEventListener('wheel', this.#onScrollWheel.bounded(this));
    }

    _setup() {
        super._setup();

        this.scrollBar = ScrollBar.new('vertical');
        this.scrollBar.setOnScrollEventHandler(this.#onScrollEventHandler.bind(this))
        this.scrollBar.setOnScrollBarEventHandler(this.#onScrollEventHandler.bind(this))
        super.prepend(this.scrollBar);

        this.#intersectionObserver = this.#createIntersectionObserver();
    }

    /**
     * @returns {IntersectionObserver}
     */
    #createIntersectionObserver() {

        return new IntersectionObserver((entries) => {
            entries.forEach(entry => {

                const rect = entry.boundingClientRect;
                const viewport = entry.rootBounds;
                const target = entry.target;

                let edge = "";

                if (rect.top <= viewport.top)
                    edge = "top";
                else if (rect.bottom >= viewport.bottom)
                    edge = "bottom";
                else if (rect.left <= viewport.left)
                    edge = "left";
                else if (rect.right >= viewport.right)
                    edge = "right";

                const prevLoc = this.#observedChildrenLocs.get(target) || entry.boundingClientRect.top;
                const currLoc = entry.boundingClientRect.top;
                this.#observedChildrenLocs.set(target, currLoc)

                let direction = "";

                if (currLoc < prevLoc)
                    direction = "down";
                else if (currLoc > prevLoc)
                    direction = "up";

                if (entry.isIntersecting && edge === "top" && direction === "up"
                    && (entry.target === this.#observedChildren.firstHead
                        || entry.target === this.#observedChildren.firstHead?.nextVirtualSibling
                        || entry.target === this.#observedChildren.firstHead?.nextVirtualSibling?.nextVirtualSibling))
                    this.#loadPreviousBatch()
                if (!entry.isIntersecting && edge === "top" && direction === "down"
                    && (entry.target === this.#observedChildren.firstTail
                        || entry.target === this.#observedChildren.firstTail?.previousVirtualSibling
                        || entry.target === this.#observedChildren.firstTail?.previousVirtualSibling?.previousVirtualSibling))
                    this.#unloadPreviousBatch()
                if (!entry.isIntersecting && edge === "bottom" && direction === "up"
                    && (entry.target === this.#observedChildren.lastTail
                        || entry.target === this.#observedChildren.lastTail?.nextVirtualSibling
                        || entry.target === this.#observedChildren.lastTail?.nextVirtualSibling?.nextVirtualSibling))
                    this.#unloadNextBatch()
                if (entry.isIntersecting && edge === "bottom" && direction === "down"
                    && (entry.target === this.#observedChildren.lastHead
                        || entry.target === this.#observedChildren.lastHead?.previousVirtualSibling
                        || entry.target === this.#observedChildren.lastHead?.previousVirtualSibling?.previousVirtualSibling))
                    this.#loadNextBatch()
            });
        }, { root: this, threshold: 0.1 });
    }

    #resetObservedChildren() {

        let fwdCurr = this.getFirstExistingVirtualChild();
        let rvsCurr = this.getLastExistingVirtualChild();
        if (fwdCurr === rvsCurr) return;
        let firstHead = fwdCurr;
        let lastHead = rvsCurr;
        let firstTail = null;
        let lastTail = null;
        let count = 0;

        while (fwdCurr && rvsCurr) {
            count += 1;
            [firstTail, lastTail] = [fwdCurr, rvsCurr];
            if (count >= this.#nonVirtualChildrenLimit / 2) break;
            fwdCurr = fwdCurr.nextVirtualSibling;
            if (fwdCurr === rvsCurr) break;
            rvsCurr = rvsCurr.previousVirtualSibling;
            if (rvsCurr === fwdCurr) break;
        }


        if (!firstTail || !lastTail) return;
        this.#observedChildren.firstHead = firstHead;
        this.#observedChildren.firstTail = firstTail;
        this.#observedChildren.lastTail = lastTail;
        this.#observedChildren.lastHead = lastHead;


        this.#refocusObservedChildren();
    }

    #refocusObservedChildren() {
        this.#intersectionObserver.disconnect();
        this.#observedChildrenLocs = new Map();

        const oc = this.#observedChildren;

        [oc.firstHead, oc.firstTail, oc.lastTail, oc.lastHead].forEach(c => {
            if (c) this.#intersectionObserver.observe(c)
        });

        if (oc.firstHead?.nextVirtualSibling)
            this.#intersectionObserver.observe(oc.firstHead.nextVirtualSibling)
        if (oc.firstTail?.previousVirtualSibling)
            this.#intersectionObserver.observe(oc.firstTail.previousVirtualSibling)
        if (oc.lastTail?.nextVirtualSibling)
            this.#intersectionObserver.observe(oc.lastTail.nextVirtualSibling)
        if (oc.lastHead?.previousVirtualSibling)
            this.#intersectionObserver.observe(oc.lastHead.previousVirtualSibling)
        if (oc.firstHead?.nextVirtualSibling?.nextVirtualSibling)
            this.#intersectionObserver.observe(oc.firstHead.nextVirtualSibling.nextVirtualSibling)
        if (oc.firstTail?.previousVirtualSibling?.previousVirtualSibling)
            this.#intersectionObserver.observe(oc.firstTail.previousVirtualSibling.previousVirtualSibling)
        if (oc.lastTail?.nextVirtualSibling?.nextVirtualSibling)
            this.#intersectionObserver.observe(oc.lastTail.nextVirtualSibling.nextVirtualSibling)
        if (oc.lastHead?.previousVirtualSibling?.previousVirtualSibling)
            this.#intersectionObserver.observe(oc.lastHead.previousVirtualSibling.previousVirtualSibling)
    }

    #loadPreviousBatch() {
        this.#batchOffset -= 0.5
        this.#nLoadPreviousCalls += 1;
        if (this.#nLoadPreviousCalls - this.#nUnloadNextCalls >= 1) this.#unloadNextBatch();
        if (this.#nLoadPreviousCalls === this.#nUnloadNextCalls)
            [this.#nLoadPreviousCalls, this.#nUnloadNextCalls] = [0, 0];

        this.#intersectionObserver.disconnect();

        let curr = this.#observedChildren.firstHead?.previousVirtualSibling;
        let count = 0;

        while (curr) {
            if (count >= this.#batchLoadSize) break;
            super.insertBefore(curr, curr.nextVirtualSibling);
            curr = curr.previousVirtualSibling;
            count += 1;
        }

        this.#resetObservedChildren();
    }

    #unloadPreviousBatch() {
        this.#batchOffset += 0.5
        this.#nUnloadPreviousCalls += 1;
        if (this.#nUnloadPreviousCalls - this.#nLoadNextCalls >= 1) this.#loadNextBatch();
        if (this.#nUnloadPreviousCalls === this.#nLoadNextCalls)
            [this.#nUnloadPreviousCalls, this.#nLoadNextCalls] = [0, 0];

        this.#intersectionObserver.disconnect();

        let headCurr = this.#observedChildren.firstHead;
        let tailCurr = this.#observedChildren.firstTail;

        while (headCurr && headCurr !== (this.#observedChildren.firstTail.nextVirtualSibling ?? this.#observedChildren.firstTail)) {
            super.removeChild(headCurr);
            headCurr = headCurr.nextVirtualSibling;
            tailCurr = tailCurr?.nextVirtualSibling;
            if (tailCurr == null || tailCurr === this.#observedChildren.lastTail) break;
        }

        this.#resetObservedChildren();
    }

    #unloadNextBatch() {
        this.#batchOffset -= 0.5
        this.#nUnloadNextCalls += 1;
        if (this.#nUnloadNextCalls - this.#nLoadPreviousCalls >= 1) this.#loadPreviousBatch();
        if (this.#nUnloadNextCalls === this.#nLoadPreviousCalls)
            [this.#nUnloadNextCalls, this.#nLoadPreviousCalls] = [0, 0];

        this.#intersectionObserver.disconnect();

        let headCurr = this.#observedChildren.lastHead;
        let tailCurr = this.#observedChildren.lastTail;

        while (headCurr && headCurr !== (this.#observedChildren.lastTail.previousVirtualSibling ?? this.#observedChildren.lastTail)) {
            super.removeChild(headCurr);
            headCurr = headCurr.previousVirtualSibling;
            tailCurr = tailCurr?.previousVirtualSibling;
            if (tailCurr == null || tailCurr === this.#observedChildren.firstTail) break;
        }

        this.#resetObservedChildren();
    }

    #loadNextBatch() {
        this.#batchOffset += 0.5
        this.#nLoadNextCalls += 1;
        if (this.#nLoadNextCalls - this.#nUnloadPreviousCalls >= 1) this.#unloadPreviousBatch();
        if (this.#nLoadNextCalls === this.#nUnloadPreviousCalls)
            [this.#nLoadNextCalls, this.#nUnloadPreviousCalls] = [0, 0];

        this.#intersectionObserver.disconnect();

        let curr = this.#observedChildren.lastHead?.nextVirtualSibling;
        let count = 0;

        while (curr) {
            if (count >= this.#batchLoadSize) break;
            super.appendChild(curr);
            curr = curr.nextVirtualSibling;
            count += 1;
        }

        this.#resetObservedChildren();
    }

    /**
     *
     * @param {WheelEvent} e
     */
    #onScrollWheel(e) {
        if (!this.#virtualChildrenEnabled) return;

        if (this.isScrollPosAtBottom()) {
            if (this.getLastExistingVirtualChild() !== this.#lastVirtualChild) {
                this.#loadNextBatch();
                this.scrollTo(0, this.scrollHeight / 2);
                console.log('wheel bottom')
            }
            if (!this.isScrollPosAtTop()) return;
        }

        if (this.isScrollPosAtTop()) {
            if (this.getFirstExistingVirtualChild() !== this.#firstVirtualChild) {
                this.#loadPreviousBatch();
                this.scrollTo(0, this.scrollHeight / 2);
                console.log('wheel top')

            }
            return;
        }

        e.preventDefault();

        // Adjust these values to fine-tune the scroll speed
        const scrollLimit = 100; // Maximum scroll distance per event

        let wheelDelta = e.deltaY || -e.detail;
        let scrollDirection = wheelDelta > 0 ? -1 : 1;
        let scrollDistance = Math.min(Math.abs(wheelDelta), scrollLimit) * scrollDirection;
        let currScrollTop = this.scrollTop;

        this.scrollTo({
            top: this.scrollTop - scrollDistance
        });
    }


    /**
     * Should only be called by scroll bar
     * @param newScrollOffsetPct
     * @returns {boolean} - return false to prevent default scroll bar behavior
     */
    #onScrollEventHandler(newScrollOffsetPct) {
        if (!this.#virtualChildrenEnabled || this.#nVirtualChildren < this.#nonVirtualChildrenLimit) return true;

        if (this.isScrollPosAtTop() && this.getFirstExistingVirtualChild() === this.#firstVirtualChild) {
            this.#batchOffset = 0;
            this.scrollBar.currentOffsetPct = 0;
            return false;
        }

        if (this.isScrollPosAtBottom() && this.getLastExistingVirtualChild() === this.#lastVirtualChild) {
            this.#batchOffset = this.#nVirtualChildren / this.#batchLoadSize;
            this.scrollBar.currentOffsetPct = 1;
            return false;
        }

        const nBatches = (this.#nVirtualChildren / this.#batchLoadSize);
        const currBatchOffsetPct = Math.max(0, this.#batchOffset - 1) / nBatches;
        const nextBatchOffsetPct = Math.min(nBatches, this.#batchOffset + 1) / nBatches;
        const batchGapPct = nextBatchOffsetPct - currBatchOffsetPct;
        const correctedScrollOffsetPct = currBatchOffsetPct + (batchGapPct * newScrollOffsetPct)
        this.scrollBar.currentOffsetPct = Math.min(Math.max(correctedScrollOffsetPct, 0), 1)

        return false;
    }

    /**
     * Should only be called by scroll bar
     * @param newOffsetPct
     * @returns {boolean} - return false to prevent default scroll bar behavior
     */
    #onScrollBarEventHandler(newOffsetPct) {
        if (!this.#virtualChildrenEnabled || this.#nVirtualChildren < this.#nonVirtualChildrenLimit) return true;

        let virtualScrollInfo = this.getVirtualScrollInfo();
        const nBatches = (this.#nVirtualChildren / this.#batchLoadSize);
        const currOffsetPct = virtualScrollInfo.offsetPct;
        const currBatchOffset = nBatches * currOffsetPct;
        const newBatchOffset = nBatches * newOffsetPct;
        const batchOffsetDiff = newBatchOffset - currBatchOffset;


        if (Math.abs(batchOffsetDiff) < 1.5) {

            if (this.isScrollPosAtTop() && this.getFirstExistingVirtualChild() !== this.#firstVirtualChild) {
                this.#loadPreviousBatch();

            }
            else if (this.isScrollPosAtBottom() && this.getLastExistingVirtualChild() !== this.#lastVirtualChild) {
                this.#loadNextBatch();
            }
            else {
                const scrollOffsetDelta = virtualScrollInfo.estScrollHeight * (newOffsetPct - currOffsetPct);
                if (newOffsetPct < 0.01) this.scrollTo(0, 0)
                else if (newOffsetPct > 0.99) this.scrollTo(0, this.scrollHeight)
                else this.scrollTo({top: this.scrollTop += scrollOffsetDelta});
            }

            this.#batchOffset = newBatchOffset;
            virtualScrollInfo.offsetPct = newOffsetPct;
            virtualScrollInfo.fresh = false;
        }
        else {

            // Get child location info
            let targetPos = Math.floor(newOffsetPct * this.#nVirtualChildren);
            let currPos = Math.floor(currOffsetPct * this.#nVirtualChildren);
            let currChild = this.getFirstExistingVirtualChild();

            this.#intersectionObserver.disconnect();

            // Remove all connected virtual children
            while (currChild && currChild.isConnected) {
                super.removeChild(currChild);
                currChild = currChild.nextVirtualSibling;
                currPos += 1;
            }

            // Seek to closest virtual child for new offset from current location, first location, or last location
            // depending on which ever is closest to the target
            const dCurrPos = Math.abs(currPos - targetPos);
            const dFirstPos = targetPos;
            const dLastPos = this.#nVirtualChildren - targetPos;
            let direction;

            if (currChild && dCurrPos < dFirstPos && dCurrPos < dLastPos) {
                direction = currPos > targetPos ? -1 : 1;
            }
            else if (dFirstPos < dLastPos) {
                currChild = this.#firstVirtualChild;
                direction = 1;
                currPos = 0;
            }
            else {
                currChild = this.#lastVirtualChild;
                direction = -1;
                currPos = this.#nVirtualChildren;
            }

            while (currChild) {
                if (direction === 1 && currPos > targetPos + this.#batchLoadSize * 2) break;
                if (direction === 1 && currPos > targetPos - this.#batchLoadSize * 2) super.appendChild(currChild);
                if (direction === -1 && currPos < targetPos - this.#batchLoadSize * 2) break;
                if (direction === -1 && currPos < targetPos + this.#batchLoadSize * 2) super.prepend(currChild);
                if (direction === 1) currChild = currChild.nextVirtualSibling;
                if (direction === -1) currChild = currChild.previousVirtualSibling;
                currPos += direction
            }

            super.prepend(this.scrollBar);
            virtualScrollInfo.offsetPct = newOffsetPct;
            virtualScrollInfo.fresh = true;
            this.#batchOffset = newBatchOffset;
            if (newOffsetPct < 0.01) this.scrollTo(0, 0)
            else if (newOffsetPct > 0.99) this.scrollTo(0, this.scrollHeight)
            else this.scrollTo(0, this.scrollHeight / 2);
            this.#resetObservedChildren();
        }

        return false;
    }

    /**
     *
     * @returns {*|{estScrollHeight: number, offsetPct: number, fresh: boolean}}
     */
    getVirtualScrollInfo() {

        if (this.__cache_getVirtualScrollInfo_virtualScrollInfo?.fresh)
            return this.__cache_getVirtualScrollInfo_virtualScrollInfo;

        setTimeout(() => {
            if (!this.__cache_getVirtualScrollInfo_virtualScrollInfo?.fresh)
                delete this.__cache_getVirtualScrollInfo_virtualScrollInfo;
        }, 200);

        let fwdCurr = this.#firstVirtualChild;
        let fwdCount = 0;
        let rvsCurr = this.#lastVirtualChild;
        let rvsCount = 0;
        const firstExistingChild = this.getFirstExistingVirtualChild();
        const lastExistingChild = this.getLastExistingVirtualChild();

        while (fwdCurr || rvsCurr) {
            if (fwdCurr && fwdCurr !== firstExistingChild) {
                fwdCurr = fwdCurr.nextVirtualSibling;
                fwdCount += 1;
            }
            if (rvsCurr && rvsCurr !== lastExistingChild) {
                rvsCurr = rvsCurr.previousVirtualSibling;
                rvsCount += 1;
            }
            if (fwdCurr === firstExistingChild && rvsCurr === lastExistingChild) break;
        }

        const nExistingChildren = this.#nVirtualChildren - fwdCount - rvsCount;
        const preciseCurrOffsetPct = fwdCount / (this.#nVirtualChildren - nExistingChildren);
        const estTotalScrollHeight = this.scrollHeight * (this.#nVirtualChildren / nExistingChildren);

        this.__cache_getVirtualScrollInfo_virtualScrollInfo = {
            offsetPct: preciseCurrOffsetPct,
            estScrollHeight: estTotalScrollHeight,
            fresh: true
        };

        return this.__cache_getVirtualScrollInfo_virtualScrollInfo;
    }

    /**
     *
     * @param tolerance
     * @returns {boolean}
     */
    isScrollPosAtBottom(tolerance = 10.0) {
        return Math.abs(this.scrollHeight - this.scrollTop - this.clientHeight) < tolerance
    }

    /**
     *
     * @param tolerance
     * @returns {boolean}
     */
    isScrollPosAtTop(tolerance = 10.0) {
        return this.scrollTop < tolerance
    }

    /**
     *
     * @returns {NodeVirtualExtended|null}
     */
    getFirstExistingVirtualChild() {
        let curr = this.firstElementChild;

        while (curr) {
            if (VirtualChildContainer.isVirtualChild(curr)) return curr;
            curr = curr.nextElementSibling;
        }
        return null;
    }

    /**
     *
     * @returns {NodeVirtualExtended|null}
     */
    getLastExistingVirtualChild() {
        let curr = this.lastElementChild;

        while (curr) {
            if (VirtualChildContainer.isVirtualChild(curr)) return curr;
            curr = curr.previousElementSibling;
        }
        return null;
    }

    /**
     *
     * @param {ChildNode} child
     * @returns {boolean}
     */
    static isVirtualChild(child) {
        return child != null
            && child.hasOwnProperty('nextVirtualSibling')
            && child.hasOwnProperty('previousVirtualSibling')
    }

    /**
     *
     * @param {ChildNode} child
     * @returns {{rel_width: number, rel_height: number}}
     */
    static getChildSize(child) {
        const cstyle = window.getComputedStyle(child);
        const vMarg = parseFloat(cstyle.marginTop) + parseFloat(cstyle.marginBottom);
        const hMarg = parseFloat(cstyle.marginLeft) + parseFloat(cstyle.marginRight);
        return {width: parseFloat(cstyle.width) + hMarg, height: parseFloat(cstyle.height) + vMarg}
    }

    prepend(...nodes) {
        if (!this.#virtualChildrenEnabled) return super.prepend(...nodes);

        for (let i = nodes.length - 1; i >= 0; i--) {
            const node = nodes[i];
            node.remove = this.removeChild.bind(this, node);  // Method swizzle the remove() function of this element
            this.#nVirtualChildren += 1;

            if (this.#firstVirtualChild) {
                this.#firstVirtualChild.previousVirtualSibling = node
                node.nextVirtualSibling = this.#firstVirtualChild;
                node.previousVirtualSibling = null;
                this.#firstVirtualChild = node;
            }
            else {
                this.#lastVirtualChild = node;
                this.#firstVirtualChild = node;
                node.nextVirtualSibling = null;
                node.previousVirtualSibling = null;
            }

            if (this.isScrollPosAtTop()) {
                super.prepend(node);
                if (this.#nVirtualChildren >= this.#nonVirtualChildrenLimit) {
                    const lvc = this.getLastExistingVirtualChild();
                    if (lvc) super.removeChild(lvc);
                    this.#resetObservedChildren();
                }
                this.scrollTo(0, 0);
                this.#batchOffset = 0;
            }
            else if (this.#nVirtualChildren < this.#nonVirtualChildrenLimit) {
                super.prepend(node);
            }
            else if (this.#nVirtualChildren === this.#nonVirtualChildrenLimit) {
                this.#resetObservedChildren();
            }
        }
    }

    insertBefore(node, child) {
        if (!this.#virtualChildrenEnabled) return super.insertBefore(node, child);
        if (child == null) return this.appendChild(node);

        const isPrevVirtual = VirtualChildContainer.isVirtualChild(child.previousSibling);

        if (VirtualChildContainer.isVirtualChild(child)) {
            node.nextVirtualSibling = child;
            node.previousVirtualSibling = isPrevVirtual ? child.previousSibling : null;
            if (child.previousVirtualSibling) child.previousVirtualSibling.nextVirtualSibling = node;
            child.previousVirtualSibling = node;
            if (child === this.#firstVirtualChild) this.#firstVirtualChild = node;
        }
        else if (isPrevVirtual) {
            node.nextVirtualSibling = null;
            node.previousVirtualSibling = child.previousSibling;
            child.previousSibling.nextVirtualSibling = node;
        }
        else if (!this.#firstVirtualChild && !this.#lastVirtualChild) {
            node.previousVirtualSibling = null;
            node.nextVirtualSibling = null;
            this.#firstVirtualChild = node;
            this.#lastVirtualChild = node;
        }
        else {
            // New node is between two non-virtual siblings; don't make this new node a virtual child
            return super.insertBefore(node, child)
        }

        this.#nVirtualChildren += 1;
        node.remove = this.removeChild.bind(this, node);  // Method swizzle the remove() function of this element

        if (this.#nVirtualChildren < this.#nonVirtualChildrenLimit) {
            super.insertBefore(node, child);
        }
        else if (this.#nVirtualChildren === this.#nonVirtualChildrenLimit) {
            this.#resetObservedChildren();
        }
    }

    insertAdjacentHTML(position, text) {
        switch (position) {
            case "afterbegin": this.prepend(Utils.parseHTMLString(text)); break;
            case "beforeend": this.append(Utils.parseHTMLString(text)); break;
            default: super.insertAdjacentHTML(position, text);
        }
    }

    insertAdjacentText(where, data) {
        switch (position) {
            case "afterbegin": this.prepend(data); break;
            case "beforeend": this.append(data); break;
            default: super.insertAdjacentText(where, data);
        }
    }

    insertAdjacentElement(where, element) {
        switch (position) {
            case "afterbegin": this.prepend(element); break;
            case "beforeend": this.append(element); break;
            default: super.insertAdjacentElement(where, element);
        }
    }

    append(...nodes) {
        if (!this.#virtualChildrenEnabled) return super.append(...nodes);
        nodes.forEach(node => this.appendChild(node));
    }

    appendChild(node) {
        if (!this.#virtualChildrenEnabled) return super.appendChild(node);
        node.remove = this.removeChild.bind(this, node);  // Method swizzle the remove() function of this element

        this.#nVirtualChildren += 1;

        if (this.#lastVirtualChild) {
            this.#lastVirtualChild.nextVirtualSibling = node;
            node.previousVirtualSibling = this.#lastVirtualChild;
            node.nextVirtualSibling = null;
            this.#lastVirtualChild = node;
        }
        else {
            node.previousVirtualSibling = null;
            node.nextVirtualSibling = null;
            this.#firstVirtualChild = node;
            this.#lastVirtualChild = node;
            return super.append(node);
        }

        if (this.isScrollPosAtBottom()) {
            super.appendChild(node);
            if (this.#nVirtualChildren >= this.#nonVirtualChildrenLimit) {
                const fvc = this.getFirstExistingVirtualChild();
                if (fvc) super.removeChild(fvc);
                this.#resetObservedChildren();
            }
            this.scrollTo(0, this.scrollHeight);
            this.#batchOffset = this.#nVirtualChildren / this.#batchLoadSize;
        }
        else if (this.#nVirtualChildren < this.#nonVirtualChildrenLimit) {
            super.appendChild(node);
        }
        else if (this.#nVirtualChildren === this.#nonVirtualChildrenLimit) {
            this.#resetObservedChildren();
        }
    }

    replaceChild(node, child) {
        if (!this.#virtualChildrenEnabled) return super.replaceChild(node, child);
        if (!VirtualChildContainer.isVirtualChild(child)) return super.replaceChild(node, child);

        if (child === this.#firstVirtualChild) this.#firstVirtualChild = node;
        if (child === this.#lastVirtualChild) this.#lastVirtualChild = node;
        if (child.previousVirtualSibling) child.previousVirtualSibling.nextVirtualSibling = node;
        if (child.nextVirtualSibling) child.nextVirtualSibling.previousVirtualSibling = node;
        node.nextVirtualSibling = child.nextVirtualSibling;
        node.previousVirtualSibling = child.previousVirtualSibling;
        node.remove = this.removeChild.bind(this, node);  // Method swizzle the remove() function of this element
        child.nextVirtualSibling = null;
        child.previousVirtualSibling = null;
        child.remove = null;

        if (child.isConnected) super.replaceChild(node, child);
    }

    removeChild(child) {
        if (!this.#virtualChildrenEnabled) return super.removeChild(child);
        if (!VirtualChildContainer.isVirtualChild(child)) return super.removeChild(child);
        this.#nVirtualChildren -= 1;

        if (child === this.#firstVirtualChild) this.#firstVirtualChild = child.nextVirtualSibling;
        if (child === this.#lastVirtualChild) this.#lastVirtualChild = child.previousVirtualSibling;
        if (child.previousVirtualSibling) child.previousVirtualSibling.nextVirtualSibling = child.nextVirtualSibling;
        if (child.nextVirtualSibling) child.nextVirtualSibling.previousVirtualSibling = child.previousVirtualSibling;
        child.nextVirtualSibling = null;
        child.previousVirtualSibling = null;
        child.remove = null;

        if (child.isConnected) super.removeChild(child);
    }

    /**
     * @param enabled
     */
    setVirtualChildrenEnabled(enabled) {
        this.#virtualChildrenEnabled = enabled;

        if (this.isConnected && enabled) {
            this.addEventListener('wheel', this.#onScrollWheel.bind(this));
            if (this.#nVirtualChildren >= this.#batchLoadSize * 4) this.#resetObservedChildren()
        }
        else
            this.removeEventListener('wheel', this.#onScrollWheel.bind(this));
    }

    /**
     * @param size
     */
    setVirtualChildrenBatchLoadSize(size) {
        if (size < 4) this.#batchLoadSize = 4;
        else this.#batchLoadSize = size;
    }
}
