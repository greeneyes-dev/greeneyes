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

import { TabView } from "./tab-view.js";
import {ScrollBar} from "./scroll-bar.js";
import {BaseReusableElement} from "../abc/base-reusable-element.js";

export class LogViewer extends TabView {

    /** @type {Text} */
    #textNode = document.createTextNode("");

    /** @type {string} */
    #writeBuffer = "";

    /** @type {boolean} */
    #flushPending = false;

    /** @type {number} */
    #maxChars = 100_000;  // ~0.5MB window

    /** @type {boolean} */
    #autoScroll = true;

    /**
     * Creates and returns an instance of a LogViewer
     * @returns {LogViewer}
     */
    static new() {
        /** @type {LogViewer} */
        const el = super.new();
        el.classList.add("log-viewer");
        return el;
    }

    // --- COMPONENT LIFECYCLE -------------------------------------------------

    connectedCallback() {
        super.connectedCallback();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    // --- INTERNAL SETUP ------------------------------------------------------

    _setup() {
        super._setup();  // TabView might already do this


        // this.scrollBar = ScrollBar.new('vertical');
        // this.contentView.prepend(this.scrollBar);

        // Reset and attach the single ultra-fast text node
        this.#textNode = document.createTextNode("");
        this.contentView.appendChild(this.#textNode);
    }

    // --- PUBLIC API ----------------------------------------------------------

    /**
     * Appends a new log line to the viewer.
     * @param {string} category
     * @param {string} message
     * @param {'info'|'warn'|'error'|'debug'|null} severity
     */
    append(category, message, severity = null) {
        const ts = new Date().toISOString();
        const line = this.#format(category, message, ts, severity);

        this.#writeBuffer += line;

        if (!this.#flushPending) {
            this.#flushPending = true;
            requestAnimationFrame(() => this.#flush());
        }
    }

    /**
     * Clears the log
     */
    clear() {
        this.#textNode.data = "";
    }

    // --- INTERNAL LOGIC ------------------------------------------------------


    #flush() {
        let chunk = this.#writeBuffer;
        this.#writeBuffer = "";
        this.#flushPending = false;

        // ---- 1) Trim the write buffer BEFORE we append it ----
        // This prevents giant megastrings from ever being concatenated.
        const maxChunk = 100_000;
        if (chunk.length > maxChunk) {
            chunk = chunk.slice(chunk.length - maxChunk);
        }

        // ---- 2) Append trimmed chunk to the live buffer ----
        this.#textNode.data += chunk;

        // ---- 3) Trim the final displayed buffer to rolling window ----
        const len = this.#textNode.data.length;
        if (len > this.#maxChars) {
            this.#textNode.data =
                this.#textNode.data.slice(len / 2);
        }

        // ---- 4) Autoscroll ----
        if (this.#autoScroll) {
            this.contentView.scrollTop = this.contentView.scrollHeight;
        }
    }


    /**
     * Apply optional severity coloring.
     */
    #format(cat, msg, ts, severity) {
        switch (severity) {
            case "error":
                return `[${ts}] <span class="log-error">${cat} ${msg}</span>\n`;
            case "warn":
                return `[${ts}] <span class="log-warn">${cat} ${msg}</span>\n`;
            case "info":
                return `${cat} ${msg} [${ts}]\n`;
            case "debug":
                return `[${ts}] <span class="log-debug">${cat} ${msg}</span>\n`;
            default:
                return `${cat} ${msg} [${ts}]\n`;
        }
    }
}

