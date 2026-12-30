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

import { BaseReusableElement } from "../abc/base-reusable-element.js";

export class TableView extends BaseReusableElement {
    /**
     * @callback RowSelectionHandler
     * @param {Object|Array} rowData - The data for the selected row.
     * @param {number} rowIndex - The index of the selected row.
     */
    /**
     * @callback RowActionHandler
     * @param {Object|Array} rowData - The data for the row where the action occurred.
     * @param {number} rowIndex - The index of the row where the action occurred.
     * @param {string} action - The name of the action.
     */

    /**
     * @type {RowSelectionHandler|null}
     */
    #rowSelectionHandler = null;

    /**
     * @type {string[]}
     */
    #headers = [];

    /**
     * @type {Object[]|Array[]}
     */
    #rows = [];

    /**
     * @type {Object[]} Array of actions, each with `label`, `destructive`, and `callback`.
     */
    #actions = [];

    /**
     * @type {'horizontal'|'vertical'}
     */
    #headerLayout;

    /**
     * @type {'borders'|'borderless'}
     */
    #tableStyle;

    /**
     * Creates and returns an instance of a TableView.
     * @param {'horizontal'|'vertical'} headerLayout
     * @param {'borders'|'borderless'} tableStyle
     * @returns {TableView}
     */
    static new(headerLayout = 'horizontal', tableStyle = 'borders') {
        /** @type {TableView} */
        const el = super.new();
        el.classList.add('table-view');
        el.#headerLayout = headerLayout;
        el.#tableStyle = tableStyle;
        return el;
    }

    connectedCallback() {
        super.connectedCallback();
        this.render();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    /**
     * Sets the headers for the table.
     * @param {string[]} headers - Array of column headers.
     */
    setHeaders(headers) {
        this.#headers = headers;
        this.render();
    }

    /**
     * Sets the rows for the table.
     * @param {Object[]|Array[]} rows - Array of objects where keys match header names.
     */
    setRows(rows) {
        this.#rows = rows;
        this.render();
    }

    /**
     * Adds an action button to each row.
     * @param {string} label - The label for the button.
     * @param {boolean} destructive - Is this action destructive?
     * @param {RowActionHandler} callback - The function to execute when the button is clicked.
     */
    addRowAction(label, destructive, callback) {
        this.#actions.push({ label, destructive, callback });
        this.render();
    }

    /**
     * Sets a callback to handle row selection events.
     * @param {RowSelectionHandler} handler - The callback function for row selection.
     */
    setRowSelectionHandler(handler) {
        this.#rowSelectionHandler = handler;
    }

    /**
     * Renders the table based on current headers, rows, and actions.
     */
    render() {
        this.innerHTML = ''; // Clear existing content

        // Create table element
        const table = document.createElement('table');
        table.classList.add('table-view__table');

        // Render table headers
        if (this.#headers.length > 0) {
            const thead = document.createElement('thead');
            const headerRow = document.createElement('tr');
            headerRow.classList.add('table-view__header-row');

            this.#headers.forEach(header => {
                const th = document.createElement('th');
                th.textContent = header;
                th.classList.add('table-view__header-row__cell');
                if (this.#tableStyle === 'borderless') th.style.border = 'none';
                headerRow.appendChild(th);
            });

            thead.appendChild(headerRow);
            table.appendChild(thead);
        }

        // Render table rows
        const tbody = document.createElement('tbody');
        this.#rows.forEach((row, rowIndex) => {

            const tr = document.createElement('tr');
            tr.classList.add('table-view__row');
            tr.dataset.index = rowIndex;

            // Add data cells
            if (Array.isArray(row)) {
                row.forEach((colVal, i) => {
                    if (this.#headers.length > 0 && i >= this.#headers.length) return;
                    const td = document.createElement('td');
                    td.textContent = colVal == null ? '' : colVal; // Match keys to headers
                    td.classList.add('table-view__row__cell');
                    if (i === 0 && this.#headerLayout === 'vertical') td.style.fontWeight = 'bold';
                    if (this.#tableStyle === 'borderless') td.style.border = 'none';
                    tr.appendChild(td);
                });
            }
            else {
                this.#headers.forEach(header => {
                    const td = document.createElement('td');
                    td.textContent = row[header] == null ? '' : row[header]; // Match keys to headers
                    td.classList.add('table-view__row__cell');
                    tr.appendChild(td);
                });
            }

            // Add action buttons
            if (this.#actions.length > 0) {
                const td = document.createElement('td');
                td.classList.add('table-view__row__action-cell');

                this.#actions.forEach(action => {
                    const button = document.createElement('a');
                    button.textContent = action.label;
                    button.classList.add('table-view__row__action-cell__button');

                    if (action.destructive === true)
                        button.classList.add('table-view__row__action-cell__button--destructive');

                    button.addEventListener('click', (e) => {
                        e.stopPropagation(); // Prevent triggering row selection
                        action.callback(row, rowIndex, action.label);
                    });
                    td.appendChild(button);
                });

                tr.appendChild(td);
            }

            // Handle row selection
            tr.addEventListener('click', () => {
                if (this.#rowSelectionHandler) {
                    this.#rowSelectionHandler(row, rowIndex);
                }
            });

            tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        this.appendChild(table);
    }

    /**
     * Adds a new row to the table.
     * @param {Object|Array} row - An object where keys match header names, or an array where each element is a column.
     */
    addRow(row) {
        this.#rows.push(row);
        this.render();
    }

    /**
     * Clears all rows from the table.
     */
    clearRows() {
        this.#rows = [];
        this.render();
    }

    /**
     * Sets whether this table has an error associated with it - turns red
     * @param {boolean} hasError
     */
    setHasError(hasError) {
        if (hasError)
            this.classList.add('table-view--error');
        else
            this.classList.remove('table-view--error');
    }

    /**
     * Sets whether this table has an warning associated with it - turns yellow
     * @param {boolean} hasWarning
     */
    setHasWarning(hasWarning) {
        if (hasWarning)
            this.classList.add('table-view--warning');
        else
            this.classList.remove('table-view--warning');
    }
}
