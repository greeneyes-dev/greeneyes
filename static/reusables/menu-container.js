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
import { ListSelector } from "./list-selector.js"
import { ResizableView } from "./resizable-view.js";
import { DraggableView } from "./draggable-view.js";


export class MenuContainer extends DraggableView {
    /**
     * @type {HTMLElement[]}
     */
    #tabContent = [];

    /**
     * @type {HTMLElement}
     */
    #header;

    /**
     * @type {ListSelector}
     */
    #menu;

    /**
     * @type {HTMLElement}
     */
    #closeButton;

    /**
     * @type {HTMLElement}
     */
    #expandButton;

    /**
     * @type {HTMLElement}
     */
    #mainContainer;

    /**
     * @type {HTMLElement}
     */
    contentView;

    /**
     * @type {ResizableView}
     */
    #sidePanel;

    /**
     * @type {boolean}
     */
    #isExpanded = false;

    /**
     * @type {() => void}
     */
    #onCloseHandler;

    /**
     * @type {(isExpanded: boolean) => void}
     */
    #onExpandedToggleHandler;

    /**
     * @type {number|null}
     */
    #openedTabIdx;

    /**
     * @type {string|null}
     */
    #openedTabName;

    /**
     * @type {boolean}
     */
    #isCurrTabFullscreen = false;

    /**
     * @type {boolean}
     */
    #defaultToFullscreenTab = false;

    /**
     * @type {(tabEl: HTMLElement, tabName: string, tabIdx: number) => void}
     */
    onWillCloseTab = (tabEl, tabName, tabIdx) => void 0;

    /**
     * @type {(tabEl: HTMLElement, tabName: string, tabIdx: number) => void}
     */
    onDidCloseTab = (tabEl, tabName, tabIdx) => void 0;

    /**
     * @type {(tabEl: HTMLElement, tabName: string, tabIdx: number) => void}
     */
    onDidOpenTab = (tabEl, tabName, tabIdx) => void 0;

    /**
     * @returns {HTMLElement|null}
     */
    get currOpenedTab () {
        if (this.#openedTabIdx != null) return this.#tabContent[this.#openedTabIdx];
        return null;
    }

    /**
     * Creates and returns a new instance of a MenuContainer
     * @returns {MenuContainer}
     */
    static new() {
        /** @type {MenuContainer} */
        const el = super.new();
        el.classList.add('menu-container');
        return el;
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.#closeButton.removeEventListener('mousedown', this.#onCloseMouseDown.bounded(this));
        this.#closeButton.removeEventListener('click', this.#onCloseClick.bounded(this));
        this.#expandButton.removeEventListener('mousedown', this.#onExpandedToggleMouseDown.bounded(this));
        this.#expandButton.removeEventListener('click', this.#onExpandedToggleClick.bounded(this));
    }

    connectedCallback() {
        super.connectedCallback();
        this.#closeButton.addEventListener('mousedown', this.#onCloseMouseDown.bounded(this));
        this.#closeButton.addEventListener('click', this.#onCloseClick.bounded(this));
        this.#expandButton.addEventListener('mousedown', this.#onExpandedToggleMouseDown.bounded(this));
        this.#expandButton.addEventListener('click', this.#onExpandedToggleClick.bounded(this));
    }

    _setup() {
        super._setup();

        this.#header = document.createElement('div');
        this.#header.classList.add('menu-container__header');
        this.appendChild(this.#header);

        this.#menu = ListSelector.new();
        this.#menu.classList.add('menu-container__menu');
        this.#header.appendChild(this.#menu);
        this.#menu.setLayoutType('horizontal');
        this.#menu.setSelectionHandler((text, idx) => this.openTabView(text, idx));

        this.#expandButton = document.createElement('h4');
        this.#expandButton.classList.add('menu-container__header-button');
        this.#expandButton.textContent = '<|>';
        this.#expandButton.style.display = 'none';
        this.#header.appendChild(this.#expandButton);

        this.#closeButton = document.createElement('h4');
        this.#closeButton.classList.add('menu-container__header-button');
        this.#closeButton.textContent = 'X';
        this.#closeButton.style.display = 'none';
        this.#header.appendChild(this.#closeButton);

        this.#mainContainer = document.createElement('div');
        this.#mainContainer.classList.add('menu-container__main-container');
        this.appendChild(this.#mainContainer);

        this.#sidePanel = ResizableView.new();
        this.#sidePanel.classList.add('menu-container__side-panel');
        this.#sidePanel.style.display = 'none';
        this.#mainContainer.appendChild(this.#sidePanel);
        this.#sidePanel.setResizeHandleLocations(['left']);

        this.contentView = document.createElement('div');
        this.contentView.classList.add('menu-container__content-container');
        this.#mainContainer.appendChild(this.contentView);

        // TODO: move this logic
        this.setDragHandles(this.#header, this.#menu)
    }

    /**
     * Called when the close button is mouse downed by the user
     * @param {MouseEvent} ev
     */
    #onCloseMouseDown(ev) { ev.stopPropagation(); }

    /**
     * Called when the close button is clicked by the user
     * @param {MouseEvent} ev
     */
    #onCloseClick(ev) {
        ev.stopPropagation();

        if (this.#onCloseHandler)
            this.#onCloseHandler()
    }

    /**
     * Called when the expand toggle button is mouse downed by the user
     * @param {MouseEvent} ev
     */
    #onExpandedToggleMouseDown(ev) { ev.stopPropagation(); }

    /**
     * Called when the expand toggle button is clicked by the user
     * @param {MouseEvent} ev
     */
    #onExpandedToggleClick(ev) {
        ev.stopPropagation();

        if (this.#onExpandedToggleHandler) {
            this.#onExpandedToggleHandler(!this.#isExpanded);
            this.#isExpanded = !this.#isExpanded;
            this.#expandButton.textContent = this.#isExpanded ? '>|<' : '<|>';
        }
    }

    /**
     * Sets an event handler callback for when this tab view is closed
     * @param {(() => void)|'default'} handle
     */
    setOnCloseHandler(handle) {
        if (handle === 'default')
            this.#onCloseHandler = () => { this.remove() }
        else
            this.#onCloseHandler = handle;
        this.#closeButton.style.display = 'inline-block';
    }

    /**
     * Sets an event handler callback for when this tab view is expanded
     * @param {((isExpanded: boolean) => void)|'default'} handle
     */
    setOnExpandedToggleHandler(handle) {
        if (handle === 'default')
            this.#onExpandedToggleHandler = () => {
                // TODO: needs implementing
            }
        else
            this.#onExpandedToggleHandler = handle;
        this.#expandButton.style.display = 'inline-block';
    }

    /**
     * Opens split view for selected tab item
     * @param {string} title
     * @param {number} idx
     */
    openTabView(title, idx) {
        if (idx < 0 || idx >= this.#tabContent.length)
            return;
        if (this.#openedTabIdx != null) {
            const oldOpenedTabIdx = this.#openedTabIdx
            this.closeCurrTabView();
            this.#openedTabIdx = idx >= oldOpenedTabIdx ? idx + 1 : idx;
        }
        else
            this.#openedTabIdx = idx;

        const selectedTab = this.#tabContent[this.#openedTabIdx];
        this.#menu.removeItemAtIndex(this.#openedTabIdx);
        this.#openedTabName = title;
        this.#sidePanel.appendChild(selectedTab);
        this.#sidePanel.style.display = 'block';

        if (this.#defaultToFullscreenTab)
            this.toggleCurrTabViewFullscreen();

        this.onDidOpenTab(selectedTab, this.#openedTabName, this.#openedTabIdx);
    }

    /**
     * Closes the current tab that is open (if any)
     */
    closeCurrTabView() {
        if (this.#openedTabIdx == null)
            return;

        const openedTab = this.#tabContent[this.#openedTabIdx]

        this.onWillCloseTab(openedTab, this.#openedTabName, this.#openedTabIdx);

        if (this.#isCurrTabFullscreen) {
            this.toggleCurrTabViewFullscreen();
            this.#defaultToFullscreenTab = true;
        }
        else
            this.#defaultToFullscreenTab = false;

        openedTab.remove();
        this.#menu.insertItemAtIndex(this.#openedTabName, this.#openedTabIdx);

        this.#sidePanel.style.display = 'none';

        this.onDidCloseTab(openedTab, this.#openedTabName, this.#openedTabIdx);
        this.#openedTabIdx = null;
        this.#openedTabName = null;
    }

    /**
     * Toggles the fullscreen view mode for the currently opened tab view
     */
    toggleCurrTabViewFullscreen() {
        if (this.#openedTabIdx == null)
            return;

        if (this.#isCurrTabFullscreen) {
            // Exit fullscreen tab
            const [ogHeaderDisplay, ogContentContainerDisplay, ogSidePanelWidth, ogSidePanelMaxWidth, ogSidePanelBorder] =
                this.__cache_toggleCurrTabViewFullscreen;
            this.#header.style.display = ogHeaderDisplay;
            this.contentView.style.display = ogContentContainerDisplay;
            this.#sidePanel.style.width = ogSidePanelWidth;
            this.#sidePanel.style.maxWidth = ogSidePanelMaxWidth;
            this.#sidePanel.style.borderLeftWidth = ogSidePanelBorder;
            this.#sidePanel.enableResizing();
        }
        else {
            // Enter fullscreen tab
            // Cache current style properties that are about to change
            this.__cache_toggleCurrTabViewFullscreen = [
                this.#header.style.display,
                this.contentView.style.display,
                this.#sidePanel.style.width,
                this.#sidePanel.style.maxWidth,
                this.#sidePanel.style.borderLeftWidth
            ]

            this.#header.style.display = 'none';
            this.contentView.style.display = 'none';
            this.#sidePanel.style.maxWidth = '100%';
            this.#sidePanel.style.width = '100%';
            this.#sidePanel.style.borderLeftWidth = '0';
            this.#sidePanel.disableResizing();
        }
        this.#isCurrTabFullscreen = !this.#isCurrTabFullscreen;
    }

    /**
     * Updates the color scheme of the menu container
     * @param {'bad'|'caution'|''} colorScheme
     */
    setColorScheme(colorScheme) {

        let colorShift = 'var(--app-color)';

        switch (colorScheme) {
            case 'bad': colorShift = 'var(--destructive-color)'; break;
            case 'caution': colorShift = 'var(--warning-color)'; break;
        }

        this.style.borderColor = colorShift;
        this.#sidePanel.style.borderLeftColor = colorShift;
        this.#header.style.borderColor = colorShift;
        this.#closeButton.style.color = colorShift;
        this.#expandButton.style.color = colorShift;
        this.#menu.setColorScheme(colorScheme);
    }

    /**
     * Sets the title of the menu container
     * @param {string} text
     */
    setTitle(text) {
        this.#menu.setTitle(text);
    }

    /**
     * Adds a tab option after the title of the menu container
     * @param {string} text
     * @param {TabView} tabView
     */
    addTab(text, tabView) {
        this.#menu.appendItem(text);
        tabView.style.width = '100%';
        tabView.style.height = '100%';
        tabView.style.border = 'none';
        tabView.contentView.scrollBar.remove();
        tabView.contentView.scrollBar = null;
        tabView.setOnCloseHandler(this.closeCurrTabView.bind(this));
        tabView.setOnExpandedToggleHandler((_) => this.toggleCurrTabViewFullscreen());
        this.#tabContent.push(tabView);
    }
}