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

// Add a loading indicator to the element
if (typeof Element !== "undefined")
    Element.prototype.showLoadingIndicator = function () {
        // Prevent duplicate loading indicators
        if (this.querySelector('.loading-indicator')) return;

        // Create the loading indicator container
        const loadingIndicator = document.createElement('div');
        loadingIndicator.classList.add('loading-indicator');
        loadingIndicator.style.fontStyle = 'italic';
        loadingIndicator.style.display = 'block';
        loadingIndicator.style.position = 'relative';
        loadingIndicator.style.margin = 'auto';

        // Add the text and the animated dots
        loadingIndicator.innerHTML = `Loading<span class="dots">...</span>`;

        // Append the loading indicator to the element
        this.appendChild(loadingIndicator);

        // Start the animation for the dots
        let dots = 0;
        const dotElement = loadingIndicator.querySelector('.dots');
        loadingIndicator.animationInterval = setInterval(() => {
            dots = (dots + 1) % 4; // Cycle between 0, 1, 2, 3 dots
            dotElement.textContent = '.'.repeat(dots);
        }, 500);
    };

// Remove the loading indicator from the element
if (typeof Element !== "undefined")
    Element.prototype.hideLoadingIndicator = function () {
        const loadingIndicator = this.querySelector('.loading-indicator');
        if (loadingIndicator) {
            // Clear the animation interval
            clearInterval(loadingIndicator.animationInterval);

            // Remove the loading indicator
            this.removeChild(loadingIndicator);
        }
    };

Date.prototype.addInterval = function (interval) {
    const timeUnit = interval.slice(-1); // Get the unit (e.g., 'd', 'y', etc.)
    const timeValue = parseInt(interval.slice(0, -1), 10); // Get the numeric part

    if (isNaN(timeValue)) {
        throw new Error("Invalid time value");
    }

    switch (timeUnit) {
        case 'd': // Days
            this.setDate(this.getDate() + timeValue);
            break;
        case 'h': // Hours
            this.setHours(this.getHours() + timeValue);
            break;
        case 'm': // Minutes
            this.setMinutes(this.getMinutes() + timeValue);
            break;
        case 's': // Seconds
            this.setSeconds(this.getSeconds() + timeValue);
            break;
        case 'y': // Years
            this.setFullYear(this.getFullYear() + timeValue);
            break;
        case 'M': // Months
            this.setMonth(this.getMonth() + timeValue);
            break;
        default:
            throw new Error("Invalid time unit");
    }

    return this; // Return the modified date object
};

if (typeof Element !== "undefined") {
    Element.prototype.getRelativeBoundingClientRect = function () {
        // Get the bounding rect of the element and its parent
        const elementRect = this.getBoundingClientRect();
        const parentRect = this.parentElement?.getBoundingClientRect();

        // If the element has no parent, return its own rect
        if (!parentRect) {
            return elementRect;
        }

        // Calculate the relative rect
        return {
            top: elementRect.top - parentRect.top,
            left: elementRect.left - parentRect.left,
            bottom: elementRect.bottom - parentRect.top,
            right: elementRect.right - parentRect.left,
            width: elementRect.width,
            height: elementRect.height,
            x: elementRect.x - parentRect.x,
            y: elementRect.y - parentRect.y,
        };
    }

    /** @type {(relativeToElem: Element) => DOMRect} */
    Element.prototype.getClientRectRelativeTo = function (relativeToElem) {
        const targetRect = this.getBoundingClientRect();
        const baseRect = relativeToElem.getBoundingClientRect();

        return new DOMRect(
            targetRect.left - baseRect.left,
            targetRect.top - baseRect.top,
            targetRect.width,
            targetRect.height
        );
    }
}

/**
 * Calculates the relative time difference between two Date objects.
 * @param {Date} t2 - Second date
 * @param {boolean} precise - Whether to include sub-second precision
 * @returns {string} - Formatted relative time difference
 */
Date.prototype.timeDiff = function (t2, precise = false) {
    const diffInMs = Math.abs(this - t2); // Always positive

    const units = [
        { label: 'yr', value: 60 * 60 * 24 * 365 * 1000 }, // Years
        { label: 'mo', value: 60 * 60 * 24 * 30 * 1000 },  // Months (approx)
        { label: 'd', value: 60 * 60 * 24 * 1000 },        // Days
        { label: 'hr', value: 60 * 60 * 1000 },           // Hours
        { label: 'min', value: 60 * 1000 },               // Minutes
        { label: 'sec', value: 1000 }                     // Seconds
    ];

    if (precise) {
        units.push(
            { label: 'ms', value: 1 },        // Milliseconds
            { label: 'µs', value: 1e-3 },     // Microseconds
            { label: 'ns', value: 1e-6 }      // Nanoseconds
        );
    }

    for (const unit of units) {
        const count = Math.floor(diffInMs / unit.value);
        if (count > 0) {
            return `${count}${unit.label}`;
        }
    }

    return precise ? "0ns" : "0sec"; // If the difference is extremely small
}


Date.prototype.timeUntil = function (precise = false) {
    const now = new Date();
    if (this < now) {
        throw new Error("Target date is older than reference date");
    }
    return this.timeDiff(now, precise);
};

/**
 * Converts the string to title case
 * @returns {string}
 */
String.prototype.toTitleCase = function () {
    return this
        .toLowerCase()
        .replace(/\b\w/g, char => char.toUpperCase());
};


/**
 * Converts the string into dash case
 * @returns {string}
 */
String.prototype.toDashCase = function () {
    if (this.length <= 1) return this.toLowerCase();
    let buff = "";

    for (let i = 0; i < this.length - 1; i++) {
        const currChar = this[i];
        const nextChar = this[i + 1];
        const currCase = currChar.toLowerCase() === currChar ? 'lower' : 'upper';
        const nextCase = nextChar.toLowerCase() === nextChar ? 'lower' : 'upper';

        if (currCase === 'lower' && nextCase === 'upper') {
            buff += currChar;
            buff += '-';
        }
        else if (currCase === 'upper' && nextCase === 'lower' && buff && buff[buff.length - 1] !== '-') {
            buff += '-';
            buff += currChar;
        }
        else {
            buff += currChar;
        }
    }

    buff += this[this.length - 1];
    return buff.toLowerCase();
}


/**
 * Removes the minimum shared leading whitespace from each line in a multiline string.
 * Preserves relative indentation and line breaks.
 *
 * @function dedent
 * @memberof String
 * @returns {string} A dedented version of the original string
 *
 * @example
 * const str = `
 *     line one
 *     line two
 * `;
 * console.log(str.dedent());
 * // Outputs:
 * // line one
 * // line two
 */
String.prototype.dedent = function () {
    const lines = this.split('\n');

    // Find minimum indentation (ignore empty or whitespace-only lines)
    const minIndent = Math.min(
        ...lines
            .filter(line => line.trim())
            .map(line => line.match(/^ */)[0].length)
    );

    return lines.map(line => line.slice(minIndent)).join('\n');
};



/**
 * Custom method that works like 'bind' does, only, unlike bind, a new reference is only created the first time it's
 * called. Subsequent calls with the same 'thisArg' will return a previously cached function reference.
 * @param thisArg
 * @param {...unknown} supplementalArgs
 * @returns {(function(...[*]): (*|undefined))|*}
 */
Function.prototype.bounded = function (thisArg, ...supplementalArgs) {
    if (typeof this !== 'function') {
        throw new TypeError("Function.prototype.bounded can only be called on functions");
    }

    // Check if function already has a weak reference stored
    if (!this.__weakBoundMap) {
        Object.defineProperty(this, '__weakBoundMap', {
            value: new WeakMap(),
            enumerable: false,
            configurable: false,
            writable: false
        });
    }

    // If a weakly bound version of this function exists, return it
    if (this.__weakBoundMap.has(thisArg)) {
        return this.__weakBoundMap.get(thisArg);
    }

    // Create a WeakRef to store `thisArg`
    const weakThisArg = new WeakRef(thisArg);

    // Create the bound function
    const boundFn = (...args) => {
        const strongThisArg = weakThisArg.deref();
        if (strongThisArg) {
            return this.apply(strongThisArg, [...args, ...supplementalArgs]);
        }
    };

    // Store the bound function in the function's internal WeakMap
    this.__weakBoundMap.set(thisArg, boundFn);

    return boundFn;
};


// Promise.withResolvers polyfill
// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/withResolvers
if (typeof Promise.withResolvers !== "function") {
    Promise.withResolvers = function () {
        let resolve, reject;
        const promise = new Promise((res, rej) => {
            resolve = res;
            reject = rej;
        });

        return { promise, resolve, reject };
    };
}


/**
 * Binary search extension for arrays (assumes array is sorted in ascending order and consists of elements that can be
 * meaningfully compared to one another)
 * @param {unknown} x
 * @param {string | null} attr (optional attribute of search element to use as the compare value if the search
 *                                   element is an object - defaults to null which uses the search element itself
 *                                   as the compare value)
 * @returns {number} (index - this is negative number/index indicating where it should be inserted if not found with
 *                    an offset of -1)
 */
Array.prototype.binarySearch = function (x, attr = null) {

    if (this.length === 0)
        return -1;

    let [min, max] = [0, this.length];
    let [pMin, pMax] = [min, max];
    let mid = 0;

    while (max - min >= 1) {
        mid = Math.floor((min + max) / 2);
        const midVal = (attr ? this[mid][attr] : this[mid]);
        const xVal = (attr ? x[attr] : x);

        if (midVal > xVal) {
            if (max === mid) break;
            max = mid;
        }
        else if (midVal < xVal) {
            if (min === mid) break;
            min = mid;
        }
        else if (midVal === xVal)
            return mid

        if (max <= mid && midVal === xVal)
            return mid;

        if (pMin === min && pMax === max)
            throw Error('Binary search was about to enter infinite loop. This likely means one or more elements in the'
                        + ' array have different properties than the search value and cannot be properly compared')

        pMin = min;
        pMax = max;
    }

    return -mid - 1;
}

/**
 * Binary (search+) insert extension for arrays (assumes array is sorted in ascending order and consists of elements
 * that can be meaningfully compared to one another). This is an in-place operation.
 * @param {unknown} x
 * @param {string | null} attr (optional attribute of insert element to use as the compare value if the insert
 *                                   element is an object - defaults to null which uses the insert element itself
 *                                   as the compare value)
 */
Array.prototype.binaryInsert = function (x, attr = null) {

    if (this.length === 0)
        return this.push(x);

    const idx = this.binarySearch(x, attr);

    if (idx < 0) {
        let insertIdx = -idx - 1;
        const insertVal = (attr ? this[insertIdx][attr] : this[insertIdx]);
        const xVal = (attr ? x[attr] : x);
        insertIdx = xVal > insertVal ? insertIdx + 1 : insertIdx;
        this.splice(insertIdx, 0, x);
    }
    else {
        this.splice(idx, 0, x)
    }
}


/**
 * Determines whether two arrays are equal by comparing their elements in order (shallow operation).
 *
 * @param {Array} a - The first array to compare.
 * @param {Array} b - The second array to compare.
 * @returns {boolean} `true` if the arrays are the same length and each element is strictly equal (`===`); otherwise, `false`.
 */
Array.equals = function(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
};
