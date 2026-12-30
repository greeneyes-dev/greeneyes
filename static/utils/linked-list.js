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

/** @template K */
export class ListNode {
    /** @type {K} */
    data;
    /** @type {ListNode<K>|null} */
    next;

    /**
     * @param {K} data
     * @param {ListNode<K>|null} [next=null]
     */
    constructor(data, next = null) {
        this.data = data;
        this.next = next;
    }
}

/**
 * Singly Linked List implementation
 * @template T
 */
export class LinkedList {

    /** @type {ListNode<T>|null} */
    #head;
    /** @type {ListNode<T>|null} */
    #tail;
    /** @type {number} */
    #size;

    constructor() {
        this.#head = null;
        this.#tail = null;
        this.#size = 0;
    }

    /** @returns {number} */
    get size() {
        return this.#size;
    }

    /** @returns {ListNode<T>|null} */
    get head() {
        return this.#head;
    }

    /** @returns {ListNode<T>|null} */
    get tail() {
        return this.#tail;
    }

    /**
     * Append a new node with given data to the end of the list
     * @param {T} data
     */
    append(data) {
        const newNode = new ListNode(data);
        if (!this.#head) {
            this.#head = newNode;
            this.#tail = newNode;
        } else {
            this.#tail.next = newNode;
            this.#tail = newNode;
        }
        this.#size++;
    }

    /**
     * Prepend a new node with given data to the start of the list
     * @param {T} data
     */
    prepend(data) {
        const newNode = new ListNode(data, this.#head);
        this.#head = newNode;
        if (!this.#tail) this.#tail = newNode;
        this.#size++;
    }

    /**
     * Remove and return the head node of the list
     * @returns {ListNode<T>|null}
     */
    shift() {
        if (!this.#head) return null;

        const removed = this.#head;
        this.#head = this.#head.next;
        if (!this.#head) this.#tail = null;
        this.#size--;
        return removed;
    }

    /**
     * Remove and return the tail node of the list
     * @returns {ListNode<T>|null}
     */
    pop() {
        if (!this.#head) return null;
        if (this.#head === this.#tail) {
            const removed = this.#head;
            this.#head = null;
            this.#tail = null;
            this.#size = 0;
            return removed;
        }

        let prev = this.#head;
        let curr = this.#head.next;
        while (curr && curr !== this.#tail) {
            prev = curr;
            curr = curr.next;
        }

        const removed = this.#tail;
        prev.next = null;
        this.#tail = prev;
        this.#size--;
        return removed;
    }

    /**
     * Remove and return the first node with matching data
     * @param {T} data
     * @returns {ListNode<T>|null}
     */
    remove(data) {
        if (!this.#head) return null;

        if (this.#head.data === data) {
            const removed = this.#head;
            this.#head = this.#head.next;
            if (!this.#head) this.#tail = null;
            this.#size--;
            return removed;
        }

        let prev = this.#head;
        let curr = this.#head.next;
        while (curr) {
            if (curr.data === data) {
                prev.next = curr.next;
                if (curr === this.#tail) this.#tail = prev;
                this.#size--;
                return curr;
            }
            prev = curr;
            curr = curr.next;
        }
        return null;
    }

    /**
     * Find the first node with matching data
     * @param {T} data
     * @returns {ListNode<T>|null}
     */
    find(data) {
        let curr = this.#head;
        while (curr) {
            if (curr.data === data) return curr;
            curr = curr.next;
        }
        return null;
    }

    /**
     * Traverse the list, calling visitFn for each node
     * @param {(node: ListNode<T>) => boolean|void} visitFn (return false to stop)
     */
    traverse(visitFn) {
        let curr = this.#head;
        while (curr) {
            if (visitFn(curr) === false) break;
            curr = curr.next;
        }
    }

    /**
     * Convert list to array of data values
     * @returns {T[]}
     */
    toArray() {
        const result = [];
        let curr = this.#head;
        while (curr) {
            result.push(curr.data);
            curr = curr.next;
        }
        return result;
    }
}
