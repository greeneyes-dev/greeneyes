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
 * Class for handling number/date-ish values with unified formatting.
 */
class Numberish {
    /** @typedef {'generic'|'timestamp'|'duration'} NumberishType */
    /** @typedef {number|Date|string} NumberishParsable */

    // TODO: Make units editable in the UI to turn off certain units when desired
    static TimeUnit = Object.freeze({
        ns:  { factor: 0.000001,       label: 'ns',   description: 'nanoseconds' },
        μs:  { factor: 0.001,          label: 'μs',   description: 'microseconds' },
        us:  { factor: 0.001,          label: 'μs',   description: 'microseconds' }, // ASCII fallback
        ms:  { factor: 1,              label: 'ms',   description: 'milliseconds' },
        s:   { factor: 1000,           label: 's',    description: 'seconds' },
        min: { factor: 60_000,         label: 'min',  description: 'minutes' },
        hr:  { factor: 3_600_000,      label: 'hr',   description: 'hours' },
        day: { factor: 86_400_000,     label: 'day',  description: 'days' },
        wk:  { factor: 604_800_000,    label: 'wk',   description: 'weeks' },
        yr:  { factor: 31_557_600_000, label: 'yr',   description: 'years' } // 365.25 days TODO: double check
    });

    static SIUnit = Object.freeze({
        n:  { factor: 1e-9,  label: 'n',  description: 'nanos' },
        μ:  { factor: 1e-6,  label: 'μ',  description: 'micros' }, // SI micro
        u:  { factor: 1e-6,  label: 'μ',  description: 'micros' }, // ASCII fallback
        m:  { factor: 1e-3,  label: 'm',  description: 'millis' },
        k:  { factor: 1e3,   label: 'k',  description: 'kilos' },
        M:  { factor: 1e6,   label: 'M',  description: 'megas' },
        G:  { factor: 1e9,   label: 'G',  description: 'gigas' },
        T:  { factor: 1e12,  label: 'T',  description: 'teras' }
    });

    /** @type {number} */
    value;

    /** @type {NumberishType} */
    type;

    /** @type {{digits: number|undefined, dateStyle: string|undefined}} */
    format;

    /**
     * @param {NumberishParsable|Numberish} value
     * @param {NumberishType} type
     * @param {{digits: number|undefined, dateStyle: string|undefined}} [format]
     */
    constructor(value, type, format = {}) {
        this.value = Numberish.unwrap(value);
        this.format = format;
        this.type = type;
    }

    // --- Static API ---

    /**
     * Create a Numberish from a value.
     * @param {NumberishParsable|Numberish} value
     * @returns {Numberish}
     * @throws {Error}
     */
    static from(value) {
        const rawValue = Numberish.unwrap(value);
        const [numericalValue, numericalType] = Numberish.parse(rawValue)
        return new Numberish(numericalValue, numericalType);
    }

    /**
     * Set digit precision and/or date style, then returns a formatter function.
     * @param {{digits: number|undefined, dateStyle: string|undefined}} options
     * @returns {(val: NumberishParsable|Numberish) => Numberish}
     */
    static format(options) {
        return (val) => {
            const rawValue = Numberish.unwrap(val)
            const [numVal, numType] = Numberish.parse(rawValue);
            return new Numberish(numVal, numType, options)
        };
    }

    /**
     * Compute the difference between two values.
     * @param {NumberishParsable|Numberish} a
     * @param {NumberishParsable|Numberish} b
     * @returns {Numberish}
     */
    static diff(a, b) {
        const [av, at] = Numberish.parse(a);
        const [bv, bt] = Numberish.parse(b);
        const nv = Math.abs(av - bv);
        const nt = a instanceof Numberish ? a.type : (b instanceof Numberish ? b.type : at);
        const nf = a instanceof Numberish ? a.format : (b instanceof Numberish ? b.format : {});
        return new Numberish(nv, nt, nf);
    }

    /**
     * Get the numeric representation of a value, and infer its type
     * @param {NumberishParsable} rawValue
     * @returns {[number, NumberishType]} value, type
     * @throws {Error}
     */
    static parse(rawValue) {

        if (rawValue instanceof Numberish)
            return [rawValue.value, rawValue.type]

        if (rawValue instanceof Date)
            return [rawValue.getTime(), 'timestamp'];

        if (typeof rawValue === 'number')
            return [rawValue, 'generic'];

        if (typeof rawValue !== 'string')
            throw Error(`Numberish cannot parse type: ${typeof rawValue}`)

        return Numberish.#parseString(rawValue)
    }

    /**
     * String only version of Numberish.parse
     * @param {string} rawStr
     * @returns {[number, NumberishType]} value, type
     * @throws {Error}
     */
    static #parseString(rawStr) {
        const str = rawStr.trim();

        let pos = 0;
        let stage = 'sig';
        let hasFp = false;
        let sig = '';
        let exp = '';
        let unit = '';

        while (pos < str.length) {
            const c = str[pos];

            if (c === ' ') {
                pos++;
                continue;
            }

            if (stage === 'sig') {
                if ((c === '-' || c === '+') && sig.length !== 0) break;
                if (c === '.' && hasFp) break;
                if (isNaN(c) && c !== '-' && c !== '+' && c !== '.') stage = 'exp';
                hasFp = c === '.';
            }

            if (stage === 'exp') {
                if (c.toLowerCase() !== 'e' && exp.length === 0) {stage = 'unit'; continue;}
                if ((c === '+' || c === '-') && exp.length > 1) break;
                if (isNaN(c) && exp.length === 1 && c !== '+' && c !== '-') break;
                if (isNaN(c) && exp.length === 2 && (exp[1] === '+' || exp[1] === '-')) break;
                if (isNaN(c) && exp.length >= 2) stage = 'unit';
            }

            if (stage === 'unit') {
                if (c.toLowerCase() === 'e') break;
                if (!isNaN(c)) break;
            }

            if (stage === 'sig') sig += c;
            if (stage === 'exp') exp += c;
            if (stage === 'unit') unit += c;

            pos++;
        }

        sig = parseFloat(sig + exp);

        if (isNaN(sig) || pos < str.length || (exp && isNaN(exp[exp.length - 1])))
            throw Error(`Numberish.#parse: cannot parse string: '${str}'`)

        if (unit) {
            if (Numberish.SIUnit.hasOwnProperty(unit))
                return [Numberish.SIUnit[unit].factor * sig, 'generic'];
            else if (Numberish.TimeUnit.hasOwnProperty(unit))
                return [Numberish.TimeUnit[unit].factor * sig, 'duration'];
            throw Error(`Numberish.#parse: unknown unit or scale found ${unit}`)
        }

        return [sig, 'generic']
    }

    /**
     * Strip to core value (Date or number).
     * @param {NumberishParsable|Numberish} val
     * @returns {NumberishParsable}
     */
    static unwrap(val) {
        return val instanceof Numberish ? val.value : val;
    }

    // --- Instance API ---

    /**
     * Compute the difference from this value to another.
     * @param {Numberish|number|Date} other
     * @returns {Numberish}
     */
    diff(other) {
        return Numberish.diff(this, other);
    }

    /**
     * Set digit precision and return a new instance.
     * @param {number} digits
     * @returns {Numberish}
     */
    digits(digits) {
        return new Numberish(this.value, this.type, {...this.format, digits});
    }

    /**
     * Set digit precision and return a new instance.
     * @param {string} dateStyle
     * @returns {Numberish}
     */
    dateStyle(dateStyle) {
        return new Numberish(this.value, this.type, {...this.format, dateStyle});
    }

    // const valStr = val.toString();
    // let sigDigs = '';
    // let remDigs = '';
    // let sigStart = -1;
    // let decPos = valStr.length;
    //
    // for (let i = 0; i < valStr.length; i++) {
    //     const c = valStr[i];
    //     if (!isNaN(c) && sigDigs.length < nFmtDigs)  sigDigs += c;
    //     if (!isNaN(c) && sigDigs.length >= nFmtDigs) remDigs += c;
    //     if (c === '.')                               decPos = i;
    //     if (sigStart < 0 && sigDigs.length > 0)      sigStart = i;
    // }

    /**
     * Get the string representation of the value.
     * @returns {string}
     */
    toString() {
        if (this.type === 'timestamp') return String(this.value);  // TODO

        const timeUnits = [Numberish.TimeUnit.ns, Numberish.TimeUnit.us, Numberish.TimeUnit.ms, Numberish.TimeUnit.s,
                           Numberish.TimeUnit.min, Numberish.TimeUnit.hr, Numberish.TimeUnit.day, Numberish.TimeUnit.wk,
                           Numberish.TimeUnit.yr];
        const siUnits = [Numberish.SIUnit.n, Numberish.SIUnit.u, Numberish.SIUnit.m, {factor: 1, label: '', description: ''},
                         Numberish.SIUnit.k, Numberish.SIUnit.M, Numberish.SIUnit.G, Numberish.SIUnit.T];

        const nFmtDigs = this.format?.digits ?? 4;
        const valSign = this.value < 0 ? '-' : '';
        const absVal = Math.abs(this.value);
        const scale = this.type === 'generic' ? siUnits : timeUnits;
        const midScalePos = this.type === 'generic' ? 3 : 2;
        let currScalePos = midScalePos;
        let currScaleDir = 0;
        let unitFound = false

        while (currScalePos >= 0 && currScalePos < scale.length) {
            const currUnitInfo = scale[currScalePos];
            const currDecPosDiff = Math.ceil(Math.log10(currUnitInfo.factor) - Math.log10(absVal));
            const newScaleDir = currDecPosDiff < 0 ? 1 : -1;
            const nextUnitInfo = scale[currScalePos + newScaleDir];
            const nextDecPosDiff =  Math.ceil(Math.log10(nextUnitInfo?.factor ?? NaN) - Math.log10(absVal));
            const nextUnitClearance = Math.abs(currDecPosDiff - nextDecPosDiff);
            const canNextFitMoreSigDigs = Math.abs(nextDecPosDiff) + newScaleDir < Math.abs(currDecPosDiff)
            const preferNextUnit = nextUnitClearance < Math.abs(currDecPosDiff) || canNextFitMoreSigDigs;

            if (currDecPosDiff > -nFmtDigs && currDecPosDiff < nFmtDigs && !preferNextUnit) { unitFound = true; break; }
            if (currScaleDir !== 0 && newScaleDir !== currScaleDir) break;

            currScaleDir = newScaleDir;
            currScalePos += newScaleDir;
        }

        if (unitFound) {
            const unitInfo = scale[currScalePos];
            let sig = absVal * (1 / unitInfo.factor);
            const precision = Math.round(Math.max(Math.min(nFmtDigs - Math.log10(sig), nFmtDigs), 0));

            if (precision >= 0) {
                const roundMul = Math.pow(10, precision - 1);
                sig = Math.round((sig + Number.EPSILON) * roundMul) / roundMul
            }
            return `${valSign}${sig}${unitInfo.label}`
        }
        else {
            // Use scientific notation to display num
            const midUnitInfo = scale[midScalePos];
            const exp = Math.ceil(Math.log10(absVal)) - 1;
            const expSign = exp < 0 ? '-' : '+';
            let sig = absVal / Math.pow(10, exp);
            const roundMul = Math.pow(10, nFmtDigs - 1);
            sig = Math.round((sig + Number.EPSILON) * roundMul) / roundMul
            return `${valSign}${sig}e${expSign}${Math.abs(exp)}${midUnitInfo.label}`;
        }
    }
}

// scale (generic)
console.log( Numberish.from(' 1 999 999 999').digits(9).toString() );    // "2G"
console.log( Numberish.from('10 000 000').digits(4).toString() );        // "10M"
console.log( Numberish.from('9999').digits(5).toString() );               // "999"
console.log( Numberish.from('1500').digits(3).toString() );              // "1.5k"
console.log( Numberish.from('0.0000123').digits(3).toString() );         // "12.3μ"
console.log( Numberish.from('-2 500 000').digits(3).toString() );        // "-2.5M"
console.log( Numberish.from('1G').digits(4).toString() );                // "1G"

// duration (ms base)
console.log( Numberish.from('-100 000 000s').digits(5).toString() );     // "-3.169yr"
console.log( Numberish.from('750ms').digits(3).toString() );             // "750ms"
console.log( Numberish.from('1234ms').digits(4).toString() );            // "1.234s"
console.log( Numberish.from('0.5s').digits(4).toString() );              // "500ms"
console.log( Numberish.from('99min').digits(3).toString() );             // "1.5hr"
console.log( Numberish.from('3600000ms').digits(3).toString() );         // "1hr"



// console.log(Numberish.#parse('1w-3'))
// console.log(isNaN('-'))
