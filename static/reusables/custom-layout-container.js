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
import {DraggableView} from "./draggable-view.js";

// NOTE: sorry, things really got out of hand here, and this class is a bit of a beast
export class CustomLayoutContainer extends BaseReusableElement {
    /**  @type {number} */
    minCellWidthPx;

    /** @type {number} */
    minCellHeightPx;

    /** @type {number} */
    cellSpacingMultiplier;

    /**
     * @returns {number}
     */
    get numberOfSubsects() {
        if (this.__numberOfSubsects) return this.__numberOfSubsects;
        this.__numberOfSubsects = this.getElementsByClassName('custom-layout-container__subsection').length;
        return this.__numberOfSubsects;
    }

    /**
     * @param {number|null} newVal
     */
    set numberOfSubsects(newVal) {
        this.__numberOfSubsects = newVal;
    }

    /**
     * @type {(cell: HTMLElement, cellWdPct: number, cellHtPct: number,
     *         subsectHtPct: number, subsectIdx: number, cellIdx: number) => void}
     */
    onDidUpdateCellLayout;

    /**
     * Creates and returns and instance of a CustomLayoutContainer
     * @param {number} minCellWidthPx
     * @param {number} minCellHeightPx
     * @param {number} [cellSpacingMultiplier=2.0]
     * @returns {CustomLayoutContainer}
     */
    static new(minCellWidthPx, minCellHeightPx, cellSpacingMultiplier = 2.0) {
        /** @type {CustomLayoutContainer} */
        const el = super.new();
        el.classList.add('custom-layout-container');
        el.minCellWidthPx = minCellWidthPx;
        el.minCellHeightPx = minCellHeightPx;
        el.cellSpacingMultiplier = cellSpacingMultiplier;
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    connectedCallback() {
        super.connectedCallback();
    }

    /**
     * Called when a cell inside the layout container begins user initiated resizing
     * @param {ResizableView} cell
     * @param {EdgeOrCorner} handle
     * @param {DOMRect} eventFrame
     * @returns {boolean}
     */
    #onCellStartResize(cell, handle, eventFrame) {
        const subsect = cell.parentElement;
        const sect = subsect.parentElement;
        this.#justifySpaceInSect(sect);
    }

    /**
     * Called when a cell inside the layout container wants to change its size due to user activity
     * @param {ResizableView} cell
     * @param {EdgeOrCorner} handle
     * @param {DOMRect} eventFrame
     * @returns {boolean}
     */
    #onCellShouldResize(cell, handle, eventFrame) {
        const subsect = cell.parentElement;
        const sect = subsect.parentElement;
        const sectRect = sect.getBoundingClientRect();
        const spacing = parseFloat(getComputedStyle(sect).getPropertyValue('gap'));
        const cellRect = cell.getBoundingClientRect();
        const maxSectHeightPx = window.innerHeight;
        const currPreferWd = parseFloat(cell.parentElement.style.flexGrow);
        const currPreferHt = parseFloat(cell.style.flexGrow);
        const widthDiffPct = (eventFrame.width - cellRect.width) / sectRect.width;
        const heightDiffPct = (eventFrame.height - cellRect.height) / sectRect.height;

        if (eventFrame.width !== cellRect.width) {
            let newPreferWdPct = currPreferWd + widthDiffPct;
            let subsectNeigh = handle === 'left' ? subsect.previousElementSibling : subsect.nextElementSibling;
            if (!subsectNeigh) return false;
            let newSubsetNeighPreferWdPct = parseFloat(subsectNeigh?.style.flexGrow ?? '0') - widthDiffPct;
            const isTargToSmall = newPreferWdPct * sectRect.width < this.minCellWidthPx;
            const isNeighToSmall = newSubsetNeighPreferWdPct * sectRect.width < this.minCellWidthPx;

            // Manually enforce the minimum element rel_width during resize
            if (isTargToSmall) {
                const adjWdDiffPct = (this.minCellWidthPx - cellRect.width) / sectRect.width;
                newPreferWdPct = currPreferWd + adjWdDiffPct;
                newSubsetNeighPreferWdPct = parseFloat(subsectNeigh?.style.flexGrow ?? '0') - adjWdDiffPct;
            }
            else if (isNeighToSmall) {
                const projSubsectNeighWd = newSubsetNeighPreferWdPct * sectRect.width;
                const adjWdDiffPct = widthDiffPct - ((this.minCellWidthPx - projSubsectNeighWd) / sectRect.width);
                newPreferWdPct = currPreferWd + adjWdDiffPct;
                newSubsetNeighPreferWdPct = parseFloat(subsectNeigh?.style.flexGrow ?? '0') - adjWdDiffPct;
            }

            subsect.style.flex = `${newPreferWdPct} ${1 - newPreferWdPct} 100%`;
            subsectNeigh.style.flex = `${newSubsetNeighPreferWdPct} ${1 - newSubsetNeighPreferWdPct} 100%`;
        }

        else if (eventFrame.height !== cellRect.height) {
            let cellNeigh = handle === 'top' ? cell.previousElementSibling : cell.nextElementSibling;

            // Check if the section itself should be resized rather than the elements inside the section
            if (!cellNeigh) {
                const newSectPreferHtPx = sectRect.height + sectRect.height * heightDiffPct;

                const minSectHeightPx = (() => {
                    let mh = this.minCellHeightPx + spacing;
                    for (const subsect of sect.children)
                        mh = Math.max(mh, subsect.children.length * (this.minCellHeightPx + spacing))
                    return mh - spacing;
                })()

                if (newSectPreferHtPx < minSectHeightPx) return false;
                if (newSectPreferHtPx > maxSectHeightPx) return false;

                if (handle === 'bottom') {
                    sect.style.height = newSectPreferHtPx + 'px';
                    return false;
                }

                const sectNeigh = sect.previousElementSibling; if (!sectNeigh) return false;
                const sectNeighRect = sectNeigh.getBoundingClientRect();
                const newSectNeighPreferHtPx = sectNeighRect.height - sectRect.height * heightDiffPct;

                if (newSectNeighPreferHtPx < minSectHeightPx) return false;
                if (newSectNeighPreferHtPx > maxSectHeightPx) return false;

                sect.style.height = newSectPreferHtPx + 'px';
                sectNeigh.style.height = newSectNeighPreferHtPx + 'px';
                return false;
            }

            let newCellPreferHt = currPreferHt + heightDiffPct;
            let newCellNeighPreferHt = parseFloat(cellNeigh.style.flexGrow) - heightDiffPct;

            // Manually enforce the minimum element rel_height during resize
            if (newCellPreferHt * sectRect.height < this.minCellHeightPx) {
                const adjHtDiffPct = (this.minCellHeightPx - cellRect.height) / sectRect.height;
                newCellPreferHt = currPreferHt + adjHtDiffPct;
                newCellNeighPreferHt = parseFloat(cellNeigh.style.flexGrow) - adjHtDiffPct;
            }
            else if (newCellNeighPreferHt * sectRect.height < this.minCellHeightPx) {
                const projCellNeighHt = newCellNeighPreferHt * sectRect.height;
                const adjHtDiffPct = heightDiffPct - ((this.minCellHeightPx - projCellNeighHt) / sectRect.height);
                newCellPreferHt = currPreferHt + adjHtDiffPct;
                newCellNeighPreferHt = parseFloat(cellNeigh.style.flexGrow) - adjHtDiffPct;
            }

            cell.style.flex = `${newCellPreferHt} ${1 - newCellPreferHt} 100%`;
            cellNeigh.style.flex = `${newCellNeighPreferHt} ${1 - newCellNeighPreferHt} 100%`;
        }

        return false;
    }

    /**
     * Called when a cell inside the layout container is finished being resized by the user
     * @param {ResizableView} cell
     * @param {EdgeOrCorner} handle
     * @param {DOMRect} eventFrame
     * @returns {boolean}
     */
    #onCellEndResize(cell, handle, eventFrame) {
        const subsect = cell.parentElement;
        const sect = subsect.parentElement;

        let updatedCells = Array.from(sect.getElementsByClassName('custom-layout-container__cell'));

        if (handle === 'top' && cell.previousElementSibling == null && sect.previousElementSibling != null)
            updatedCells.push(...Array.from(sect.previousElementSibling
                .getElementsByClassName('custom-layout-container__cell')))

        if (this.onDidUpdateCellLayout)
            for (const updatedCell of updatedCells)
                this.onDidUpdateCellLayout(updatedCell, ...this.#getLayoutInfoForCell(updatedCell));
    }

    /**
     * Called when a cell inside the layout container starts being dragged/moved by the user
     * @param {DraggableView} cell
     * @param {x: number, y: number} eventLoc
     */
    #onCellStartDrag(cell, eventLoc) {
        this.__onCellDrag_srcSect = cell.parentElement.parentElement;
        this.__onCellDrag_srcSubsect = cell.parentElement;
        this.__onCellDrag_srcCell = cell;
        this.__onCellDrag_srcSubsectNextAnchor = cell.parentElement?.nextElementSibling;
        this.__onCellDrag_srcCellNextAnchor = cell.nextElementSibling;

        this.__onCellDrag_scrollContainer = (() => {
            let curr = this;
            while (curr != null && curr.scrollHeight === curr.offsetHeight) curr = curr.parentElement;
            return curr ?? this;
        })();

        cell.style.opacity = '0.5';

        const activeElemRect = cell.getClientRectRelativeTo(this);
        const sects = Array.from(this.getElementsByClassName('custom-layout-container__section'));

        for (const sect of sects) this.#addPlaceholdersForSect(sect);

        if (cell.parentElement.getElementsByClassName('custom-layout-container__cell').length === 1)
            cell.parentElement.remove();

        cell.remove();
        cell.style.position = 'absolute';
        cell.style.left = activeElemRect.x + 'px';
        cell.style.top = activeElemRect.y + 'px';
        cell.style.width = activeElemRect.width + 'px';
        cell.style.height = activeElemRect.height + 'px';
        this.appendChild(cell);

        this.#justifySpaceInSect(this.__onCellDrag_srcSect);

        const spacing = parseFloat(getComputedStyle(this.__onCellDrag_srcSect).getPropertyValue('gap'));
        const scrollContainer = this.__onCellDrag_scrollContainer;
        const scrollContainerTop = scrollContainer.getBoundingClientRect().top + scrollContainer.scrollTop;
        const layoutContainerRect = this.getBoundingClientRect();
        let newScrollTop = scrollContainer.scrollTop;

        for (const s of this.getElementsByClassName('custom-layout-container__section')) {
            if (s === this.__onCellDrag_srcSect) break;

            const currActiveCellTop = parseFloat(cell.style.top);
            const sRect = s.getBoundingClientRect();

            if (sRect.height !== spacing) continue;

            cell.style.top = currActiveCellTop + (spacing * 2) + 'px';

            if (sRect.bottom > scrollContainerTop && layoutContainerRect.top >= scrollContainerTop - (spacing * 2))
                newScrollTop += (spacing * 2);
        }

        scrollContainer.scrollTop = newScrollTop;
    }

    /**
     * Called when a cell inside the layout container is dragged/moved by the user
     * @param {DraggableView} cell
     * @param {{x: number, y: number}} eventLoc
     */
    #onCellDidDrag(cell, eventLoc) {
        const scrollContainer = this.__onCellDrag_scrollContainer;
        const scrollContainerRect = scrollContainer.getBoundingClientRect();
        const viewportRect = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
        const autoscrollZoneSize = 50;
        const scrollUpZoneStart = Math.max(viewportRect.top, scrollContainerRect.top);
        const scrollUpZoneEnd = scrollUpZoneStart + autoscrollZoneSize;
        const scrollDownZoneEnd = Math.min(viewportRect.bottom, scrollUpZoneStart + scrollContainerRect.height);
        const scrollDownZoneStart = scrollDownZoneEnd - autoscrollZoneSize;
        const scrollHeight = scrollContainer.scrollHeight;
        const scrollTop = scrollContainer.scrollTop;
        const scrollLimThreshold = 5;
        const isScrollContainerAtTop = scrollTop <= scrollLimThreshold;
        const isScrollContainerAtBottom = scrollHeight - scrollTop - scrollContainer.clientHeight <= scrollLimThreshold;

        if (eventLoc.y <= scrollUpZoneEnd && !isScrollContainerAtTop)
            this.#updateAutoscrollDirection('up', scrollContainer);
        else if (eventLoc.y >= scrollDownZoneStart && !isScrollContainerAtBottom)
            this.#updateAutoscrollDirection('down', scrollContainer);
        else
            this.#updateAutoscrollDirection(null, scrollContainer);  // cancels

        // Next steps below
        const mouseElem = document.elementFromPoint(eventLoc.x, eventLoc.y);
        const isMouseElemPlaceholder = mouseElem?.classList.contains('custom-layout-container__placeholder');
        const targPlace = isMouseElemPlaceholder ? mouseElem : null;

        if (targPlace === this.__onCellDrag_targPlace) return;
        this.__onCellDrag_targPlace = targPlace;
        this.__onCellDrag_targSubsect = null;
        this.__onCellDrag_targSect = null;
        if (targPlace == null) return;

        const targSubsect = (() => {
            let curr = targPlace;
            while (curr && !curr.classList.contains('custom-layout-container__subsection')) curr = curr.parentElement;
            return curr;
        })();

        const targSect = (() => {
            let curr = targSubsect ?? targPlace;
            while (curr && !curr.classList.contains('custom-layout-container__section')) curr = curr.parentElement;
            return curr;
        })();

        this.__onCellDrag_targSubsect = targSubsect;
        this.__onCellDrag_targSect = targSect;

        const spacerPx = parseFloat(getComputedStyle(targSect).getPropertyValue('gap'));
        const spacerWdPct = spacerPx / targSect.offsetWidth;
        const spacerHtPct = spacerPx / targSect.offsetHeight;

        if (!targSubsect) {
            let maxPhWdPct = 0;

            for (const ph of targSect.getElementsByClassName('custom-layout-container__placeholder')) {
                if (ph.parentElement !== targSect) continue;  // ignore placeholders inside subsects
                maxPhWdPct = Math.max(parseFloat(ph.style.flexGrow), maxPhWdPct)
                if (ph !== targPlace) ph.style.flex = `${spacerWdPct} ${1 - spacerWdPct} 0`;
            }
            targPlace.style.flex = `${maxPhWdPct} ${1 - maxPhWdPct} 0`;
        }
        else if (targSubsect) {
            let maxPhHtPct = 0;

            for (const ph of targSubsect.getElementsByClassName('custom-layout-container__placeholder')) {
                maxPhHtPct = Math.max(parseFloat(ph.style.flexGrow), maxPhHtPct)
                if (ph !== targPlace) ph.style.flex = `${spacerHtPct} ${1 - spacerHtPct} 0`;
            }
            targPlace.style.flex = `${maxPhHtPct} ${1 - maxPhHtPct} 0`;
        }
    }

    /**
     * Called when a cell inside the layout container ends being dragged/moved by the user
     * @param {DraggableView} cell
     * @param {x: number, y: number} eventLoc
     */
    #onCellEndDrag(cell, eventLoc) {

        const resetDragState = () => {
            this.__onCellDrag_targPlace = undefined;
            this.__onCellDrag_srcSect = undefined;
            this.__onCellDrag_srcSubsect = undefined;
            this.__onCellDrag_srcCell = undefined;
            this.__onCellDrag_scrollContainer = undefined;
            this.__onCellDrag_autoscrollState = undefined;
            this.__onCellDrag_srcCellNextAnchor = undefined;
            this.__onCellDrag_srcSubsectNextAnchor = undefined;
            this.__onCellDrag_targSubsect = undefined;
            this.__onCellDrag_targSect = undefined;
            this.__onCellDrag_didFlushLayoutOrdering = undefined;
            cell.style.opacity = '1';
        }

        const resetLayoutState = () => {
            const sects = Array.from(this.getElementsByClassName('custom-layout-container__section'));

            for (const sect of sects) {
                this.#removePlaceholdersForSect(sect);
                if (sect.children.length === 0) sect.remove();
                else this.#splitOutSectionIfNeeded(sect);
            }

            this.numberOfSubsects = null;
        }

        cell.remove();
        cell.style.position = '';
        cell.style.left = '';
        cell.style.top = '';
        cell.style.width = '';
        cell.style.height = '';

        let targPlace = this.__onCellDrag_targPlace;
        const srcSect = this.__onCellDrag_srcSect;
        const srcSubsect = this.__onCellDrag_srcSubsect;
        const oldCellPos = srcSubsect.dataset.order + ',' + cell.dataset.order;

        if (!targPlace) {
            const cellAnchor = this.__onCellDrag_srcCellNextAnchor;
            const srcSubsectAnchor = this.__onCellDrag_srcSubsectNextAnchor;

            if (srcSubsect.isConnected) {
                this.__onCellDrag_targSubsect = srcSubsect;
                targPlace = cellAnchor?.previousElementSibling ?? srcSubsect.lastElementChild;
            }
            else {
                targPlace = srcSubsectAnchor?.previousElementSibling ?? srcSect.lastElementChild;
            }

            this.__onCellDrag_targSect = srcSect;
            this.__onCellDrag_targPlace = targPlace;
        }

        const isTargPlaceInsideSubsect = targPlace.parentElement.classList.contains('custom-layout-container__subsection');

        if (isTargPlaceInsideSubsect) {
            const targSubsect = this.__onCellDrag_targSubsect;

            targSubsect.insertBefore(cell, targPlace);
            cell.style.flex = targPlace.style.flex;
            cell.dataset.order = targPlace.dataset.order;
        }
        else {
            const targSect = this.__onCellDrag_targSect;

            if (targSect.style.height === targSect.style.minHeight) {
                targSect.style.height = window.innerHeight / 2 + 'px';
                targSect.style.minHeight = '';
            }

            const newSubsect = this.#createSubsection(targSect, false);
            this.__onCellDrag_targSubsect = newSubsect;

            targSect.insertBefore(newSubsect, targPlace.nextElementSibling);
            newSubsect.style.flex = targPlace.style.flex;
            newSubsect.dataset.order = targPlace.dataset.order;

            newSubsect.appendChild(cell);
            cell.style.flex = `1 0 100%`;
            cell.dataset.order = '0';
        }

        resetLayoutState();

        const targSect = this.__onCellDrag_targSect;
        const targSubsect = this.__onCellDrag_targSubsect;
        const didCellMove = targSubsect.dataset.order + ',' + cell.dataset.order !== oldCellPos;
        const didFlushLayoutOrdering = this.__onCellDrag_didFlushLayoutOrdering;

        let updatedCells = [];

        if (didFlushLayoutOrdering) {
            updatedCells = this.getElementsByClassName('custom-layout-container__cell');
        }
        else if (didCellMove) {
            updatedCells = Array.from(targSect.getElementsByClassName('custom-layout-container__cell'));

            if (targSect !== srcSect)
                updatedCells
                    .push(...Array.from(srcSect.getElementsByClassName('custom-layout-container__cell')));
        }

        if (this.onDidUpdateCellLayout)
            for (const updatedCell of updatedCells)
                this.onDidUpdateCellLayout(updatedCell, ...this.#getLayoutInfoForCell(updatedCell));

        resetDragState();
    }

    /**
     * Adds placeholders inside and around the provided section
     * @param {HTMLDivElement} sect
     */
    #addPlaceholdersForSect(sect) {
        this.#justifySpaceInSect(sect);

        const subsects = Array.from(sect.getElementsByClassName('custom-layout-container__subsection'));
        const spacing = parseFloat(getComputedStyle(sect).getPropertyValue('gap'));
        const sectRect = sect.getBoundingClientRect();
        const gapWdNeededPx = (subsects.length - 1) * spacing
        const availSectWidth = sectRect.width - (subsects.length * this.minCellWidthPx) - gapWdNeededPx;
        const sectCells = Array.from(sect.getElementsByClassName('custom-layout-container__cell'));

        const newSectPlaceholder = (htPx, order) => {
            const newSect = this.#createSection(false);
            newSect.style.minHeight = htPx + 'px';
            newSect.style.height = htPx + 'px';
            newSect.appendChild(this.#createPlaceholder(`1 0 0`, order));
            return newSect;
        }

        if (this.firstElementChild === sect && (sect !== this.__onCellDrag_srcSect || subsects.length > 1))
            this.insertBefore(newSectPlaceholder(
                spacing, this.#calcPrevIndexForSubsectOrCell(subsects[0]).toString()), sect);

        if (sect !== this.__onCellDrag_srcSect || subsects.length > 1)
            this.insertBefore(newSectPlaceholder(
                spacing, this.#calcNextIndexForSubsectOrCell(subsects[subsects.length - 1]).toString()),
                sect.nextElementSibling);

        if (sect === this.__onCellDrag_srcSect && subsects.length === 1)
            sect.previousElementSibling?.remove();

        const newSubsectPlaceholder = (wp, order) => this.#createPlaceholder(`${wp} ${1 - wp} 0`, order);
        const newCellPlaceholder = (hp, order) => this.#createPlaceholder(`${hp} ${1 - hp} 0`, order);

        for (const subsect of subsects) {
            subsect.style.flexBasis = '0';

            const cells = Array.from(subsect.getElementsByClassName('custom-layout-container__cell'));
            const gapHtNeededPx = (cells.length - 1) * spacing
            const availSubsectHeight = sectRect.height - (cells.length * this.minCellHeightPx) - gapHtNeededPx;
            const isSrcSect = sect === this.__onCellDrag_srcSect;
            const isSrcSubsect = subsect === this.__onCellDrag_srcSubsect;

            if (availSectWidth >= this.minCellWidthPx) {
                const isLastSubsect = subsect === subsects[subsects.length - 1];
                const isFirstSubsect = subsect === subsects[0];
                const isUnarySubsect = cells.length === 1;
                const spacerWdPct = spacing / sectRect.width;
                const evenWdPct = 1 / (subsects.length + 1);
                const subsectWdPct = parseFloat(subsect.style.flexGrow);
                const subsectEvenWdPct = subsectWdPct * (1 - evenWdPct);
                const subsectNext = subsect.nextElementSibling;
                const preSubsectOrder = this.#calcPrevIndexForSubsectOrCell(subsect).toString();
                const postSubsectOrder = this.#calcNextIndexForSubsectOrCell(subsect).toString();

                if (isSrcSubsect && cells.length > 1)
                    sect.insertBefore(newSubsectPlaceholder(subsectEvenWdPct, preSubsectOrder), subsect);

                else if (isSrcSubsect)
                    sect.insertBefore(newSubsectPlaceholder(subsectWdPct, preSubsectOrder), subsect);

                else if (isFirstSubsect)
                    sect.insertBefore(newSubsectPlaceholder(spacerWdPct, preSubsectOrder), subsect);

                if (isLastSubsect && !isSrcSubsect && !isSrcSect)
                    sect.insertBefore(newSubsectPlaceholder(evenWdPct, postSubsectOrder), subsectNext);

                else if (subsectNext !== this.__onCellDrag_srcSubsect && (!isSrcSubsect || !isUnarySubsect))
                    sect.insertBefore(newSubsectPlaceholder(spacerWdPct, postSubsectOrder), subsectNext);
            }

            for (const cell of cells) {
                cell.style.flexBasis = '0';

                const isColEligible = (availSubsectHeight >= this.minCellHeightPx || isSrcSubsect)
                    && subsects.length > 1
                    && (sectCells.length > cells.length + (isSrcSect ? 1 : 0) || isSrcSubsect);

                if (isColEligible) {
                    const isSrcCell = cell === this.__onCellDrag_srcCell;
                    const isFirstCell = cell === cells[0];
                    const isLastCell = cell === cells[cells.length - 1];
                    const cellHtPct = parseFloat(cell.style.flexGrow);
                    const evenHtPct = 1 / (cells.length + 1);
                    const spacerHtPct = spacing / sectRect.height;
                    const nextCell = cell.nextElementSibling;
                    const preCellOrder = this.#calcPrevIndexForSubsectOrCell(cell).toString();
                    const postCellOrder = this.#calcNextIndexForSubsectOrCell(cell).toString();

                    if (isSrcCell)
                        subsect.insertBefore(newCellPlaceholder(cellHtPct, preCellOrder), cell);

                    else if (isFirstCell)
                        subsect.insertBefore(newCellPlaceholder(spacerHtPct, preCellOrder), cell);

                    if (isLastCell && !isSrcCell && !isSrcSubsect)
                        subsect.insertBefore(newCellPlaceholder(evenHtPct, postCellOrder), nextCell);

                    else if (nextCell !== this.__onCellDrag_srcCell && !isSrcCell)
                        subsect.insertBefore(newCellPlaceholder(spacerHtPct, postCellOrder), nextCell);
                }
            }
        }

        this.#justifySpaceInSect(sect);
    }

    /**
     * Justifies the sizing of the inner elements within the provided section ensuring occupied space totals 1.0 (100%)
     * @param {HTMLDivElement} sect
     */
    #justifySpaceInSect(sect) {
        let sectPlaceholderWdPct = 0;
        let sectSubsectWdPct = 0;

        /** @type {HTMLDivElement[]} */
        let subsects = [];

        for (const child of sect.children) {
            if (child.classList.contains('custom-layout-container__subsection')) {
                sectSubsectWdPct += parseFloat(child.style.flexGrow);
                subsects.push(child);
            }
            else if (child.classList.contains('custom-layout-container__placeholder')) {
                sectPlaceholderWdPct += parseFloat(child.style.flexGrow);
            }
        }

        let nAdjSubsects = subsects.length;

        if (sect === this.__onCellDrag_targSect) {
            const srcCell = this.__onCellDrag_srcCell;
            if (!srcCell.previousElementSibling && !srcCell.nextElementSibling) nAdjSubsects -= 1;
        }

        for (const subsect of subsects) {
            const occSectWdPct = sectPlaceholderWdPct + sectSubsectWdPct;
            const sectWdPct = parseFloat(subsect.style.flexGrow);
            const adjSubsectWdPct = sectWdPct + (1 - occSectWdPct) / nAdjSubsects;

            if (subsect !== this.__onCellDrag_targSubsect || nAdjSubsects === subsects.length) {
                subsect.style.flex = `${adjSubsectWdPct} ${1 - adjSubsectWdPct} ${subsect.style.flexBasis}`;
            }

            let subsectPlaceholderHtPct = 0;
            let subsectCellHtPct = 0;

            /** @type {HTMLDivElement[]} */
            let cells = [];

            for (const child of subsect.children) {
                if (child.classList.contains('custom-layout-container__cell')) {
                    subsectCellHtPct += parseFloat(child.style.flexGrow);
                    cells.push(child);
                }
                else if (child.classList.contains('custom-layout-container__placeholder')) {
                    subsectPlaceholderHtPct += parseFloat(child.style.flexGrow);
                }
            }

            const nAdjCells = subsect === this.__onCellDrag_targSubsect ? cells.length - 1 : cells.length;

            for (const cell of cells) {
                const occSubsectHtPct = subsectPlaceholderHtPct + subsectCellHtPct;
                const cellHtPct = parseFloat(cell.style.flexGrow);
                const adjCellHtPct = cellHtPct + (1 - occSubsectHtPct) / nAdjCells;

                if (cell !== this.__onCellDrag_srcCell)
                    cell.style.flex = `${adjCellHtPct} ${1 - adjCellHtPct} ${cell.style.flexBasis}`;
            }
        }
    }

    /**
     * Removes any placeholders for/in the provided section and restores original cell sizes
     * @param {HTMLDivElement} sect
     */
    #removePlaceholdersForSect(sect) {
        const holders = Array.from(sect.getElementsByClassName('custom-layout-container__placeholder'));
        const subsects = Array.from(sect.getElementsByClassName('custom-layout-container__subsection'));
        const cells = Array.from(sect.getElementsByClassName('custom-layout-container__cell'));

        for (const subsect of subsects) subsect.style.flexBasis = '100%';
        for (const cell of cells) cell.style.flexBasis = '100%';
        for (const placeholder of holders) placeholder.remove();

        this.#justifySpaceInSect(sect);
    }

    /**
     * Checks to see if the provided section contains only one subsection with multiple cells then creates a new
     * section for each cell in the subsection if needed
     * @param {HTMLDivElement} sect
     */
    #splitOutSectionIfNeeded(sect) {
        const subsects = Array.from(sect.getElementsByClassName('custom-layout-container__subsection'));
        const cells = Array.from(sect.getElementsByClassName('custom-layout-container__cell'));

        if (subsects.length > 1 || cells.length <= 1)
            return;

        const subsect = subsects[0];
        const cellHeights = cells.map(x => x.offsetHeight)

        for (let i = 0; i < cells.length; i++) {
            const cell = cells[i]
            const cellHeight = cellHeights[i];
            cell.remove();
            cell.style.flex = '1 0 100%';
            cell.dataset.order = '0';

            const newSect = this.#createSection(false);
            newSect.style.height = cellHeight + 'px';
            this.insertBefore(newSect, sect);

            const newSubsect = this.#createSubsection(newSect, true);
            newSubsect.style.flex = '1 0 100%';
            newSubsect.dataset.order = subsect.dataset.order;
            newSubsect.dataset.order = `${this.#calcPrevIndexForSubsectOrCell(newSubsect)}`;
            newSubsect.appendChild(cell);
        }

        if (this.onDidUpdateCellLayout)
            for (const cell of cells)
                this.onDidUpdateCellLayout(cell, ...this.#getLayoutInfoForCell(cell));

        sect.remove();
    }

    /**
     * Starts or stops autoscrolling in a given direction.
     * @param {'up'|'down'} direction
     * @param {HTMLElement} scrollContainer
     */
    #updateAutoscrollDirection(direction, scrollContainer) {
        if (!this.__onCellDrag_autoscrollState)
            this.__onCellDrag_autoscrollState = { direction: null, ticking: false, lastFrameTime: 0, active: false };

        const autoscrollState = this.__onCellDrag_autoscrollState;

        if (autoscrollState.direction === direction) return;
        autoscrollState.direction = direction;

        if (direction && !autoscrollState.active) {
            autoscrollState.active = true;
            autoscrollState.lastFrameTime = performance.now();
            requestAnimationFrame((t) => this.#handleAutoscroll(scrollContainer, t));
        }
        else if (!direction) {
            autoscrollState.active = false;
        }
    }

    /**
     * Updates the scroll offset of the scroll container at the desired rate/speed
     * @param {HTMLElement} scrollContainer
     * @param {DOMHighResTimeStamp} timestamp
     */
    #handleAutoscroll(scrollContainer, timestamp) {
        const autoscrollState = this.__onCellDrag_autoscrollState;
        if (!autoscrollState?.active || !autoscrollState?.direction) return;

        const autoscrollIntervalMs = 1000 / 60;
        const autoscrollStepPx = 24;
        const elapsed = timestamp - autoscrollState.lastFrameTime;

        if (elapsed >= autoscrollIntervalMs) {
            const direction = autoscrollState.direction;
            const scrollTop = scrollContainer.scrollTop;
            const scrollHeight = scrollContainer.scrollHeight;
            const offsetHeight = scrollContainer.offsetHeight;

            if (direction === 'up' && scrollTop > 0) {
                scrollContainer.scrollTop = Math.max(0, scrollTop - autoscrollStepPx);
            }
            else if (direction === 'down' && scrollTop < scrollHeight - offsetHeight) {
                scrollContainer.scrollTop = Math.min(scrollHeight - offsetHeight, scrollTop + autoscrollStepPx);
            }

            autoscrollState.lastFrameTime = timestamp;
        }

        requestAnimationFrame((t) => this.#handleAutoscroll(scrollContainer, t));
    }

    /**
     * Creates a new section (row) and automatically adds it to the layout container by default
     * @param {boolean} [autoAppend=true]
     * @returns {HTMLDivElement}
     */
    #createSection(autoAppend = true) {
        const sect = document.createElement('div');
        sect.classList.add('custom-layout-container__section');
        sect.style.gap = `calc(var(--app-padding) * ${this.cellSpacingMultiplier})`;
        sect.style.marginBottom = `calc(var(--app-padding) * ${this.cellSpacingMultiplier})`;
        if (!autoAppend) return sect;
        this.appendChild(sect);
        return sect;
    }

    /**
     * Creates a new subsection (column) and automatically adds it inside an existing section in the layout container
     * by default
     * @param {HTMLDivElement} parentSect
     * @param {boolean} [autoAppend=true]
     * @returns {HTMLDivElement}
     */
    #createSubsection(parentSect, autoAppend = true) {
        const subsect = document.createElement('div');
        subsect.classList.add('custom-layout-container__subsection');
        subsect.style.gap = `calc(var(--app-padding) * ${this.cellSpacingMultiplier})`;
        if (!autoAppend) return subsect;
        parentSect.appendChild(subsect);
        return subsect;
    }

    /**
     * Creates a new placeholder element with the provided style properties
     * @param {string} flexShorthand
     * @param {string} order
     * @returns {HTMLDivElement}
     */
    #createPlaceholder(flexShorthand, order) {
        const placeholder = document.createElement('div');
        placeholder.classList.add('custom-layout-container__placeholder');
        placeholder.style.flex = flexShorthand;
        placeholder.dataset.order = order;
        return placeholder;
    }

    /**
     * Finds and returns the section that should contain the element at the provided index (only returns null when
     * the layout container contains no sections)
     * @param {number} index
     * @returns {HTMLDivElement|null}
     */
    #sectionContainingIndex(index) {
        for (const subsect of this.getElementsByClassName('custom-layout-container__subsection')) {
            const subsectIdx = parseFloat(subsect.dataset.order);
            if (index <= subsectIdx) return subsect.parentElement;
        }
        return this.lastElementChild;
    }

    /**
     * Finds and returns the subsection at the provided index (returns null if not found)
     * @param {number} index
     * @param {HTMLDivElement} sect
     * @returns {HTMLDivElement|null}
     */
    #subsectionAtIndexInSect(index, sect) {
        for (const subsect of sect.getElementsByClassName('custom-layout-container__subsection')) {
            const subsectIdx = parseFloat(subsect.dataset.order);
            if (index === subsectIdx) return subsect;
        }
        return null;
    }

    /**
     * Returns the first subsection found after the provided index (returns null if no such subsect exists)
     * @param {number} index
     * @param {HTMLDivElement} sect
     * @returns {HTMLDivElement|null}
     */
    #subsectionAfterIndexInSect(index, sect) {
        for (const subsect of sect.getElementsByClassName('custom-layout-container__subsection')) {
            const subsectIdx = parseFloat(subsect.dataset.order);
            if (subsectIdx > index) return subsect;
        }
        return null;
    }

    /**
     * Calculates the amount of rel_width occupied in the provided section (value is returned as a percentage)
     * @param {HTMLDivElement} sect
     * @returns {number}
     */
    #occupiedWidthInSection(sect) {
        let totalSubsectWidthPct = 0;
        for (const subsect of sect.getElementsByClassName('custom-layout-container__subsection')) {
            totalSubsectWidthPct += parseFloat(subsect.style.flexGrow);
        }
        return totalSubsectWidthPct;
    }

    /**
     * Calculates the amount of rel_height occupied by cells in the provided subsection (value is returned as a percentage)
     * @param {HTMLDivElement} subsect
     * @returns {number}
     */
    #occupiedHeightInSubsection(subsect) {
        let totalCellHeightPct = 0;
        for (const cell of subsect.getElementsByClassName('custom-layout-container__cell')) {
            totalCellHeightPct += parseFloat(cell.style.flexGrow);
        }
        return totalCellHeightPct;
    }

    /**
     * Calculates the layout information needed to abs_pos and size the provided cell accordingly
     * @param {HTMLElement} cell
     * @return {[number, number, number, number, number]} (cellWidthPct, cellHeightPct, sectHeightPct, subsectIdx, cellIdx)
     */
    #getLayoutInfoForCell(cell) {
        const subsect = cell.parentElement;
        const sect = subsect.parentElement;

        return [
            parseFloat(subsect.style.flexGrow),
            parseFloat(cell.style.flexGrow),
            sect.offsetHeight / window.innerHeight,
            parseFloat(subsect.dataset.order),
            parseFloat(cell.dataset.order)
        ]
    }

    /**
     * Calculates the previous, non overlapping index (or order) for the provided element (can be a subsection or cell)
     * @param {HTMLElement} elem
     * @returns {number}
     */
    #calcPrevIndexForSubsectOrCell(elem) {
        const currIndex = parseFloat(elem.dataset.order);
        const isElemSubsect = elem.classList.contains('custom-layout-container__subsection');

        let prevElem = isElemSubsect
            ? (elem.previousElementSibling ?? elem.parentElement.previousElementSibling?.lastElementChild)
            : elem.previousElementSibling;

        // Ignore placeholders if any
        while (prevElem != null && prevElem.classList.contains('custom-layout-container__placeholder'))
            prevElem = isElemSubsect
                ? (prevElem.previousElementSibling ?? prevElem.parentElement.previousElementSibling?.lastElementChild)
                : prevElem.previousElementSibling;

        if (prevElem) {
            const neighIndex = parseFloat(prevElem.dataset.order);
            const projIndex = (currIndex + neighIndex) / 2;

            if (projIndex === currIndex || projIndex === neighIndex) {
                this.#reflushLayoutOrdering();
                return this.#calcPrevIndexForSubsectOrCell(elem);
            }

            return projIndex;
        }

        return currIndex - 1;
    }

    /**
     * Calculates the next, non overlapping index (or order) for the provided element (can be a subsection or cell)
     * @param {HTMLElement} elem
     * @returns {number}
     */
    #calcNextIndexForSubsectOrCell(elem) {
        const currIndex = parseFloat(elem.dataset.order);
        const isElemSubsect = elem.classList.contains('custom-layout-container__subsection');

        let nextElem = isElemSubsect
            ? (elem.nextElementSibling ?? elem.parentElement.nextElementSibling?.firstElementChild)
            : elem.nextElementSibling;

        // Ignore placeholders if any
        while (nextElem != null && nextElem.classList.contains('custom-layout-container__placeholder'))
            nextElem = isElemSubsect
                ? (nextElem.nextElementSibling ?? nextElem.parentElement.nextElementSibling?.firstElementChild)
                : nextElem.nextElementSibling;

        if (nextElem) {
            const neighIndex = parseFloat(nextElem.dataset.order);
            const projIndex = (currIndex + neighIndex) / 2;

            if (projIndex === currIndex || projIndex === neighIndex) {
                this.#reflushLayoutOrdering();
                return this.#calcNextIndexForSubsectOrCell(elem);
            }

            return projIndex;
        }

        return currIndex + 1;
    }

    /**
     * Adjusts the ordering/indexing for all items in the layout to match the DOM tree (should only be called during
     * dragging)
     */
    #reflushLayoutOrdering() {
        this.__onCellDrag_didFlushLayoutOrdering = true;
        let subsectNo = 0;

        for (const sect of this.getElementsByClassName('custom-layout-container__section')) {
            for (const subsectOrPlaceholder of sect.children) {
                let cellNo = 0;

                for (const cell of subsectOrPlaceholder.children) {
                    cell.dataset.order = `${cellNo}`
                    cellNo++;
                }

                subsectOrPlaceholder.dataset.order = `${subsectNo}`;
                subsectNo++;
            }
        }
    }


    /**
     * Adds an element to the last available section in the layout container and attempts to satisfy the provided
     * size specification
     * @param {HTMLElement | DraggableView} cell
     * @param {number} preferCellWdPct
     * @param {number} preferCellHtPct
     * @param {number} preferSectHtPct
     * @param {number|null} [preferSubsectIdx=null]
     * @param {number|null} [preferCellIdx=null]
     * @returns {number} - subsectOffset
     * TODO: insertion position at the sect/subsect level doesn't work quite as expected
     */
    insertCell(cell,
               preferCellWdPct,
               preferCellHtPct,
               preferSectHtPct,
               preferSubsectIdx = null,
               preferCellIdx = null) {

        const [subsectIdx, cellIdx] = [preferSubsectIdx ?? this.numberOfSubsects, preferCellIdx ?? 0];

        if (cell instanceof DraggableView) {
            cell.onStartResize = this.#onCellStartResize.bounded(this);
            cell.onShouldResize = this.#onCellShouldResize.bounded(this);
            cell.onEndResize = this.#onCellEndResize.bounded(this);
            cell.onStartDrag = this.#onCellStartDrag.bounded(this);
            cell.onDidDrag = this.#onCellDidDrag.bounded(this);
            cell.onEndDrag = this.#onCellEndDrag.bounded(this);
            cell.setResizeHandleLocations(['top', 'left', 'bottom', 'right']);
        }
        cell.classList.add('custom-layout-container__cell');

        let insertSect = this.#sectionContainingIndex(subsectIdx) ?? this.#createSection();
        let insertSubsect = this.#subsectionAtIndexInSect(subsectIdx, insertSect);
        let subsectOffset = 0;

        const maxSectHtPx = window.innerHeight;
        const currSectHtPx = insertSect.offsetHeight;
        const sectWdPx = insertSect.offsetWidth;
        const insertSectAvailWdPct = 1.0 - this.#occupiedWidthInSection(insertSect);
        const insertSubsectAvailHtPct = insertSubsect ? 1.0 - this.#occupiedHeightInSubsection(insertSubsect) : 0;

        let newSectHtPx = Math.min(Math.max(currSectHtPx, preferSectHtPct * maxSectHtPx), maxSectHtPx);

        const preferCellHtPx = newSectHtPx * preferCellHtPct;
        const actualCellHtPx = Math.max(preferCellHtPx, this.minCellHeightPx);

        if (preferCellHtPx !== actualCellHtPx && (newSectHtPx * actualCellHtPx) / preferCellHtPx <= maxSectHtPx)
            newSectHtPx = (newSectHtPx * actualCellHtPx) / preferCellHtPx;

        const actualCellHtPct = actualCellHtPx / newSectHtPx;

        if (insertSubsect && insertSubsectAvailHtPct >= actualCellHtPct) {
            // Add new item to existing subsection
            const cells = Array.from(insertSubsect.getElementsByClassName('custom-layout-container__cell'));
            insertSubsect.insertBefore(cell, cells[cellIdx]);
        }
        else if (insertSectAvailWdPct * sectWdPx > this.minCellWidthPx && insertSectAvailWdPct >= preferCellWdPct) {
            // Add new subsection with new item to existing section
            subsectOffset = insertSubsect ? 1 : 0;
            insertSubsect = this.#createSubsection(insertSect, false);
            insertSect.insertBefore(insertSubsect, this.#subsectionAfterIndexInSect(subsectIdx + subsectOffset, insertSect));
            insertSubsect.appendChild(cell);
            this.numberOfSubsects++;
        }
        else {
            // Add new section with a new subsection containing the new item
            subsectOffset = insertSubsect ? 1 : 0;
            insertSect = this.#createSection();
            insertSubsect = this.#createSubsection(insertSect, false);
            insertSect.insertBefore(insertSubsect, this.#subsectionAfterIndexInSect(subsectIdx + subsectOffset, insertSect));
            insertSubsect.appendChild(cell);
            this.numberOfSubsects++;
        }

        insertSect.style.height = (subsectOffset === 0 ? newSectHtPx : currSectHtPx) + 'px';
        insertSubsect.style.flex = `${preferCellWdPct} ${1 - preferCellWdPct} 100%`;
        insertSubsect.dataset.order = `${subsectIdx + subsectOffset}`;
        cell.style.flex = `${actualCellHtPct} ${1 - actualCellHtPct} 100%`;
        cell.dataset.order = `${subsectOffset === 0 ? preferCellIdx : 0}`;

        return subsectOffset;
    }


    /**
     * Removes the provided cell from the layout container
     * @param {DraggableView} cell
     */
    removeCell(cell) {
        const subsect = cell.parentElement;
        const sect = subsect?.parentElement;

        if (!sect || !subsect || sect.parentElement !== this) return;

        cell.remove();
        if (subsect.children.length === 0) subsect.remove();
        if (sect.children.length === 0) sect.remove();

        if (sect.isConnected) {
            this.#justifySpaceInSect(sect);
            this.#splitOutSectionIfNeeded(sect);
        }

        this.numberOfSubsects -= subsect.isConnected ? 0 : 1;
    }
}