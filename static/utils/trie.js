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

/**
 * @template T
 */
class TrieNode {

    /** @type {string} */
    val;

    /** @type {T | null} */
    info;

    /** @type {Map<string, TrieNode>} */
    edges = new Map();

    /** @type {string} */
    fullWord = '';

    /** @type {number} */
    reuseCount = 0;

    /** @type {Array<string>} */
    customPseudonyms;

    /**
     * @constructor
     * @param {string} val
     * @param {T | null} [info=null]
     */
    constructor(val, info = null) {
        this.val = val;
        this.info = info;
    }
}

/**
 * @template T
 */
export class Trie {

    /** @type {TrieNode<T>} */
    #root = new TrieNode("");

    /**
     * @constructor
     * @param {{word: string, info: unknown, pseudonyms: string[]}[]} [data=[]]
     */
    constructor(data = []) {
        data.forEach(x => this.addWord(x.word, x.info, x.pseudonyms))
    }

    /**
     * Sets a new word as part of the trie (duplicates will be overwritten)
     * @param {string} word
     * @param {T | null} [info=null]
     * @param {string[]} [pseudonyms=[]]
     */
    addWord(word, info = null, pseudonyms = []) {
        if (!word) return;

        const autoPseudonyms = this.#resolveAutoPseudonyms(word);

        /** @type {TrieNode} */
        let rootWordEndNode = null;

        /** @type {TrieNode} */
        let prevWordEndCharNode = null;

        for (let i = -1; i < autoPseudonyms.length + pseudonyms.length; i++) {
            const currStr = i < 0 ? word : (autoPseudonyms[i] ?? pseudonyms[i - autoPseudonyms.length]);
            if (!currStr) continue;

            const isRootWord = i < 0;
            const isAutoPseudonym = !isRootWord && i < autoPseudonyms.length;
            const isCustomPseudonym = !isRootWord && !isAutoPseudonym;

            /** @type {TrieNode} */
            let currCharNode = this.#root;

            /** @type {TrieNode} */
            let firstCharNode = null;

            for (let j = 0; j < currStr.length; j++) {
                const char = currStr[j].toLowerCase();
                const isFullWordYet = isRootWord && j >= currStr.length - 1;
                const oldCharNode = currCharNode.edges.get(char);

                if (oldCharNode) {
                    oldCharNode.reuseCount++;

                    if (oldCharNode.fullWord && isFullWordYet)
                        this.removeWord(currStr);  // deduplicate this word

                    oldCharNode.fullWord = oldCharNode.fullWord || (isFullWordYet ? currStr : '');
                    oldCharNode.info = isFullWordYet ? info : oldCharNode.info;
                    currCharNode = oldCharNode;
                }
                else {
                    const newCharNode = new TrieNode(char, isFullWordYet ? info : null);
                    newCharNode.fullWord = (isFullWordYet ? currStr : '');
                    currCharNode.edges.set(char, newCharNode);
                    currCharNode = newCharNode;
                }

                if (!firstCharNode) firstCharNode = currCharNode;
            }

            if (isRootWord) {
                rootWordEndNode = currCharNode;
            }
            else if (isAutoPseudonym) {
                prevWordEndCharNode?.edges.set(firstCharNode.val, firstCharNode);
                prevWordEndCharNode = currCharNode;

                if (i + 1 >= autoPseudonyms.length)
                    currCharNode.edges.set(word, rootWordEndNode);
            }
            else if (isCustomPseudonym) {
                currCharNode.edges.set(word, rootWordEndNode);
                if (rootWordEndNode?.customPseudonyms) rootWordEndNode?.customPseudonyms.push(currStr);
                else if (rootWordEndNode) rootWordEndNode.customPseudonyms = [currStr]
            }
        }
    }

    /**
     * Removes the provided word from the trie
     * @param {string} word
     */
    removeWord(word) {
        const wordEndNode = this.getNode(word);
        if (!wordEndNode) return;

        const pseudonyms = [...wordEndNode.customPseudonyms ?? [], ...this.#resolveAutoPseudonyms(word)];

        for (let i = -1; i < pseudonyms.length; i++) {
            const currStr = i < 0 ? word : pseudonyms[i];
            let currCharNode = this.#root;

            for (let j = 0; j < currStr.length; j++) {
                const char = currStr[j].toLowerCase();
                const nextCharNode = currCharNode.edges.get(char);

                if (!nextCharNode)
                    break;

                if (nextCharNode.reuseCount <= 0) {
                    currCharNode.edges.delete(char)
                    break;
                }

                nextCharNode.reuseCount--;
                currCharNode = nextCharNode
            }
        }

        wordEndNode.fullWord = '';
    }

    /**
     * Walks the node path for the provided string and returns the node
     * @param {string} path
     * @returns {TrieNode<T> | null}
     */
    getNode(path) {
        let curr = this.#root;

        for (let i = 0; i < path.length; i++) {
            const char = path[i].toLowerCase();
            curr = curr.edges.get(char);
            if (!curr) return null;
        }

        return curr;
    }

    /**
     * Returns a list of the full words that stem from the provided prefix
     * @param {string} prefix
     * @param {number} [lim=0]
     * @returns {{word: string, info: T | null}[]}
     */
    exploreWords(prefix, lim = 0) {
        let start = this.#root;

        for (const char of prefix.toLowerCase()) {
            start = start.edges.get(char);
            if (!start) return [];
        }

        /** @type {{word: string, info: unknown}[]} */
        const wordResults = [];
        const visited = new Set();
        const pathStack = [{ node: start, word: prefix.toLowerCase() }];

        while (pathStack.length > 0) {
            if (lim && lim <= wordResults.length) return wordResults;

            const { node, word } = pathStack.pop();

            if (visited.has(node)) continue;
            visited.add(node);

            if (node.fullWord)
                wordResults.push({ word: node.fullWord, info: node.info });

            for (const edge of node.edges.values())
                pathStack.push({ node: edge, word: word + edge.val });
        }

        return wordResults;
    }


    /**
     * Resolves and returns a list of sub-words/customPseudonyms from the provided word based on its casing/convention
     * @param {string} word
     * @returns {string[]}
     */
    #resolveAutoPseudonyms(word) {
        if (typeof word !== 'string' || word.length === 0) return [];

        return word
            // Replace delimiters (underscore, dash, dot, space) with a single space
            .replace(/[_\-.\s]+/g, ' ')
            // Insert space between lowercase->uppercase transitions (camelCase / PascalCase)
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            // Insert space between uppercase-to-uppercase-lowercase (like HTTPServer)
            .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
            // Normalize everything to lowercase
            .toLowerCase()
            // Split on spaces and filter empties
            .split(' ')
            // Ignore first subword
            .slice(1)
            // Ignore one char pseudos
            .filter(w => w.length > 1)
            .filter(Boolean);
    }
}

// function intToChar(n) {
//     if (n < 1 || n > 0x10FFFF) {
//         throw new RangeError("Out of range (1–1,114,112)");
//     }
//     return String.fromCodePoint(n - 1); // shift to 0–1,114,111
// }
//
// console.log(intToChar(1));        // "\u0000"
// console.log(intToChar(65_536));   // surrogate pair char
// console.log(intToChar(1_114_112));// last valid char U+10FFFF
