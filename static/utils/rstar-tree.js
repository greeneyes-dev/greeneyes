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

// rstar-tree.js (with reinsertion toggle)

/**
 * @template T
 * @typedef {number|string|Date} RTreeComparableType
 */

function compareVals(a, b) {
    if (typeof a === "string" && typeof b === "string") return a.localeCompare(b);
    if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
    return /** @type {number} */(a) - /** @type {number} */(b);
}

function expandBBoxPoint(bbox, point) {
    return bbox.map(([min, max], i) => {
        const p = point[i];
        const newMin = compareVals(p, min) < 0 ? p : min;
        const newMax = compareVals(p, max) > 0 ? p : max;
        return [newMin, newMax];
    });
}

function expandBBox(bbox, other) {
    return bbox.map(([min, max], i) => {
        const [omin, omax] = other[i];
        const newMin = compareVals(omin, min) < 0 ? omin : min;
        const newMax = compareVals(omax, max) > 0 ? omax : max;
        return [newMin, newMax];
    });
}

function bboxArea(bbox) {
    let area = 1;
    for (const [min, max] of bbox) {
        if (typeof min === "string" || typeof max === "string") {
            area *= max.toString().charCodeAt(0) - min.toString().charCodeAt(0) + 1;
        } else {
            const nmin = min instanceof Date ? min.getTime() : /** @type {number} */(min);
            const nmax = max instanceof Date ? max.getTime() : /** @type {number} */(max);
            area *= Math.max(1, nmax - nmin);
        }
    }
    return area;
}

function bboxIntersects(a, b) {
    for (let i = 0; i < a.length; i++) {
        const [amin, amax] = a[i];
        const [bmin, bmax] = b[i];
        if (compareVals(amax, bmin) < 0 || compareVals(bmax, amin) < 0) return false;
    }
    return true;
}

/**
 * @template T
 */
class RStarNode {
    constructor(leaf, k) {
        this.leaf = leaf;
        this.children = [];
        this.entries = [];
        this.positions = [];
        this.bbox = Array.from({ length: k }, () => [Infinity, -Infinity]);
        this.parent = null;
    }
}

/**
 * @template T
 */
export class RStarTree {
    #k;
    #root;
    #maxEntries;
    #minEntries;
    #useReinsertion;
    #reinsertedLevels;

    /**
     * @param {number} k
     * @param {number} [maxEntries=16]
     * @param {{useReinsertion?: boolean}} [opts]
     */
    constructor(k, maxEntries = 16, opts = {}) {
        this.#k = k;
        this.#root = new RStarNode(true, k);
        this.#maxEntries = maxEntries;
        this.#minEntries = Math.floor(maxEntries * 0.4);
        this.#useReinsertion = opts.useReinsertion ?? false;
        this.#reinsertedLevels = new Set();
    }

    insert(data, pos) {
        const leaf = this.#chooseSubtree(this.#root, pos);
        leaf.entries.push(data);
        leaf.positions.push(pos);
        if (leaf.entries.length === 1) {
            leaf.bbox = pos.map(v => [v, v]);
        } else {
            leaf.bbox = expandBBoxPoint(leaf.bbox, pos);
        }
        this.#adjustTree(leaf, 0);
        this.#reinsertedLevels.clear(); // reset after each top-level insert
    }

    windowSearch(win) {
        const results = [];
        this.#windowSearch(this.#root, win, results);
        return results;
    }

    #chooseSubtree(node, pos) {
        if (node.leaf) return node;
        let best = null, bestEnlargement = Infinity;
        for (const child of node.children) {
            const oldArea = bboxArea(child.bbox);
            const newArea = bboxArea(expandBBoxPoint(child.bbox, pos));
            const enlargement = newArea - oldArea;
            if (enlargement < bestEnlargement) {
                bestEnlargement = enlargement;
                best = child;
            }
        }
        return this.#chooseSubtree(best, pos);
    }

    #adjustTree(node, level) {
        while (node) {
            this.#tighten(node);

            const overflown = node.entries.length > this.#maxEntries || node.children.length > this.#maxEntries;
            if (overflown) {
                if (this.#useReinsertion && !this.#reinsertedLevels.has(level)) {
                    this.#reinsertedLevels.add(level);
                    this.#reinsert(node, level);
                } else {
                    const split = this.#splitNode(node);
                    if (!node.parent) {
                        const newRoot = new RStarNode(false, this.#k);
                        newRoot.children.push(node, split);
                        node.parent = newRoot;
                        split.parent = newRoot;
                        this.#root = newRoot;
                    } else {
                        node.parent.children.push(split);
                        split.parent = node.parent;
                    }
                }
            }
            node = node.parent;
            level++;
        }
    }

    #tighten(node) {
        if (node.leaf) {
            if (node.positions.length === 0) return;
            let bbox = node.positions[0].map(v => [v, v]);
            for (let i = 1; i < node.positions.length; i++) {
                bbox = expandBBoxPoint(bbox, node.positions[i]);
            }
            node.bbox = bbox;
        } else {
            let bbox = node.children[0].bbox;
            for (let i = 1; i < node.children.length; i++) {
                bbox = expandBBox(bbox, node.children[i].bbox);
            }
            node.bbox = bbox;
        }
    }

    #splitNode(node) {
        const entries = node.leaf
            ? node.positions.map((p, i) => ({ pos: p, data: node.entries[i] }))
            : node.children.map(c => ({ bbox: c.bbox, child: c }));

        const [group1, group2] = this.#quadraticSplit(entries, node.leaf);

        const newNode = new RStarNode(node.leaf, this.#k);

        if (node.leaf) {
            node.entries = group1.map(e => e.#data);
            node.positions = group1.map(e => e.pos);
            newNode.entries = group2.map(e => e.#data);
            newNode.positions = group2.map(e => e.pos);
        } else {
            node.children = group1.map(e => e.child);
            newNode.children = group2.map(e => e.child);
            for (const child of newNode.children) child.parent = newNode;
        }

        this.#tighten(node);
        this.#tighten(newNode);

        return newNode;
    }

    #quadraticSplit(entries, leaf) {
        let maxWaste = -Infinity;
        let seed1 = null, seed2 = null;
        for (let i = 0; i < entries.length; i++) {
            for (let j = i + 1; j < entries.length; j++) {
                const e1 = entries[i], e2 = entries[j];
                const bbox1 = leaf ? e1.pos.map(v => [v, v]) : e1.bbox;
                const bbox2 = leaf ? e2.pos.map(v => [v, v]) : e2.bbox;
                const combined = expandBBox(bbox1, bbox2);
                const waste = bboxArea(combined) - bboxArea(bbox1) - bboxArea(bbox2);
                if (waste > maxWaste) {
                    maxWaste = waste;
                    seed1 = e1;
                    seed2 = e2;
                }
            }
        }
        const group1 = [seed1];
        const group2 = [seed2];
        const remaining = entries.filter(e => e !== seed1 && e !== seed2);

        while (remaining.length) {
            const e = remaining.pop();
            const bbox1 = group1.reduce((bb, x) => expandBBox(bb, leaf ? x.pos.map(v => [v, v]) : x.bbox),
                leaf ? group1[0].pos.map(v => [v, v]) : group1[0].bbox);
            const bbox2 = group2.reduce((bb, x) => expandBBox(bb, leaf ? x.pos.map(v => [v, v]) : x.bbox),
                leaf ? group2[0].pos.map(v => [v, v]) : group2[0].bbox);
            const enlarge1 = bboxArea(expandBBox(bbox1, leaf ? e.pos.map(v => [v, v]) : e.bbox)) - bboxArea(bbox1);
            const enlarge2 = bboxArea(expandBBox(bbox2, leaf ? e.pos.map(v => [v, v]) : e.bbox)) - bboxArea(bbox2);
            if (enlarge1 < enlarge2) group1.push(e); else group2.push(e);
        }

        return [group1, group2];
    }

    #reinsert(node, level) {
        // compute center of node
        const center = node.bbox.map(([min, max]) => {
            const vmin = min instanceof Date ? min.getTime() : (typeof min === "string" ? min.charCodeAt(0) : min);
            const vmax = max instanceof Date ? max.getTime() : (typeof max === "string" ? max.charCodeAt(0) : max);
            return (vmin + vmax) / 2;
        });

        // distance function
        const distFn = (p) => {
            return p.reduce((acc, val, i) => {
                const vi = val instanceof Date ? val.getTime() : (typeof val === "string" ? val.charCodeAt(0) : val);
                return acc + Math.abs(vi - center[i]);
            }, 0);
        };

        // sort entries by distance
        const indexed = node.leaf
            ? node.positions.map((p, i) => ({ pos: p, data: node.entries[i], dist: distFn(p) }))
            : node.children.map(c => ({ child: c, bbox: c.bbox, dist: distFn(c.bbox.map(([min, max]) => min)) }));

        indexed.sort((a, b) => b.dist - a.dist); // farthest first

        // remove ~30%
        const nRemove = Math.floor(indexed.length * 0.3);
        const removed = indexed.splice(0, nRemove);

        if (node.leaf) {
            node.entries = indexed.map(e => e.#data);
            node.positions = indexed.map(e => e.pos);
        } else {
            node.children = indexed.map(e => e.child);
        }
        this.#tighten(node);

        // reinsert removed entries manually (avoid infinite loop)
        for (const e of removed) {
            if (node.leaf) {
                const leaf = this.#chooseSubtree(this.#root, e.pos);
                leaf.entries.push(e.#data);
                leaf.positions.push(e.pos);
                this.#adjustTree(leaf, 0);
            } else {
                const subtree = e.child;
                subtree.parent = null;
                const dest = this.#chooseSubtree(this.#root, subtree.bbox.map(([min]) => min));
                dest.children.push(subtree);
                subtree.parent = dest;
                this.#adjustTree(dest, 0);
            }
        }
    }


    #windowSearch(node, win, results) {
        if (!bboxIntersects(node.bbox, win)) return;
        if (node.leaf) {
            for (let i = 0; i < node.entries.length; i++) {
                const pos = node.positions[i];
                let inside = true;
                for (let d = 0; d < this.#k; d++) {
                    if (compareVals(pos[d], win[d][0]) < 0 || compareVals(pos[d], win[d][1]) > 0) {
                        inside = false; break;
                    }
                }
                if (inside) results.push(node.entries[i]);
            }
        } else {
            for (const child of node.children) {
                this.#windowSearch(child, win, results);
            }
        }
    }
}
