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
 * Trys to decode a Date from the provided data
 * @param {unknown} data
 * @throws {Error}
 * @returns {Date}
 */
export function decodeDate(data) {
    if (data instanceof Date)
        return data;

    if (typeof data === "string" || typeof data === "number") {
        data = new Date(data);

        if (isNaN(data.getTime()))
            throw Error(`Invalid date format found (expected ISO formatted string or unix epoch timestamp`);
    }
    else {
        throw Error(`Could not parse date value from type '${typeof data}'`);
    }

    return data;
}

/**
 * Trys to decode bytes (Uint8Array) from the provided data
 * @param {unknown} data
 * @throws {Error}
 * @returns {Uint8Array}
 */
export function decodeBytes(data) {
    if (data instanceof Uint8Array)
        return data;

    if (typeof data === "string") {
        try { return base64ToUint8Array(data); }
        catch (e) { throw Error('Cannot decode bytes from a non Base64 encoded string') }
    }

    throw Error(`Cannot decode bytes from type '${typeof data}'`);
}

/**
 * Takes a Uint8Array and converts it to the proper typed array based on the dtype parameter
 * @param {Uint8Array} byteArray
 * @param {string} dtype
 * @returns {TypedArray}
 * @throws {Error}
 */
export function decodeTypedArray(byteArray, dtype) {
    // Safely align the buffer for 64-bit access
    const alignedBuffer = (byteArray.byteOffset === 0 && byteArray.byteLength % 8 === 0)
        ? byteArray.buffer
        : byteArray.slice().buffer;

    switch (dtype) {
        case 'int8': return new Int8Array(byteArray.buffer, byteArray.byteOffset, byteArray.byteLength);
        case 'uint8': return byteArray;
        case 'int16': return new Int16Array(byteArray.buffer, byteArray.byteOffset, byteArray.byteLength / 2);
        case 'uint16': return new Uint16Array(byteArray.buffer, byteArray.byteOffset, byteArray.byteLength / 2);
        case 'int32': return new Int32Array(byteArray.buffer, byteArray.byteOffset, byteArray.byteLength / 4);
        case 'uint32': return new Uint32Array(byteArray.buffer, byteArray.byteOffset, byteArray.byteLength / 4);
        case 'float32': return new Float32Array(byteArray.buffer, byteArray.byteOffset, byteArray.byteLength / 4);
        case 'float64': return new Float64Array(byteArray.buffer, byteArray.byteOffset, byteArray.byteLength / 8);
        case 'int64': return new BigInt64Array(alignedBuffer);
        case 'uint64': return new BigUint64Array(alignedBuffer);
        default: throw new Error(`Could not decode tensor due to encountering an unknown underlying data 
             type '${dtype}'`);
    }
}

/**
 * Takes any TypedArray and converts it into a Uint8Array representation
 * along with its corresponding dtype string.
 * @param {TypedArray} arr
 * @returns {{ byteArray: Uint8Array, dtype: string }}
 * @throws {Error}
 */
export function encodeTypedArray(arr) {
    let dtype;
    switch (true) {
        case arr instanceof Int8Array: dtype = 'int8'; break;
        case arr instanceof Uint8Array: dtype = 'uint8'; break;
        case arr instanceof Int16Array: dtype = 'int16'; break;
        case arr instanceof Uint16Array: dtype = 'uint16'; break;
        case arr instanceof Int32Array: dtype = 'int32'; break;
        case arr instanceof Uint32Array: dtype = 'uint32'; break;
        case arr instanceof Float32Array: dtype = 'float32'; break;
        case arr instanceof Float64Array: dtype = 'float64'; break;
        case arr instanceof BigInt64Array: dtype = 'int64'; break;
        case arr instanceof BigUint64Array: dtype = 'uint64'; break;
    }

    // Convert to a Uint8Array view of the same underlying buffer
    const byteArray = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    return { byteArray, dtype };
}



/**
 * Converts a base64 encoded string to a Uint8Array
 * @param {string} base64Str
 * @throws {Error}
 * @returns {Uint8Array}
 */
export function base64ToUint8Array(base64Str) {
    // Check for baseline fromBase64 method
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(base64Str);
    return Uint8Array.from(atob(base64Str), c => c.charCodeAt(0));
}

/**
 * Converts a Uint8Array to a Base64-encoded string.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function uint8ArrayToBase64(bytes) {
    // Check for baseline toBase64 method
    if (typeof bytes.toBase64 === 'function') return bytes.toBase64();

    // Convert binary data to a binary string (1 char per byte)
    let binary = '';
    const chunkSize = 0x8000; // 32 KB chunk (avoid call stack limits)
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode(...chunk);
    }
    // Encode binary string as base64
    return btoa(binary);
}


/**
 * Decodes raw image bytes into an HTML canvas element.
 * @param {Uint8Array} rawBytes
 * @param {number} width
 * @param {number} height
 * @param {'L' | 'RGB' | 'RGBA'} mode
 * @returns {HTMLCanvasElement}
 */
export function decodeRawImage(rawBytes, width, height, mode) {
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.aspectRatio = `${width} / ${height}`;
    canvas.style.display = 'block';

    const dpr = window.devicePixelRatio / 2;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const imageData = ctx.createImageData(width, height);
    const data = imageData.data;
    const channels = mode.length;

    for (let i = 0, j = 0; i < rawBytes.length; i += channels, j += 4) {
        const r = rawBytes[i];
        const g = channels >= 2 ? rawBytes[i + 1] : r;
        const b = channels >= 3 ? rawBytes[i + 2] : r;
        const a = channels === 4 ? rawBytes[i + 3] : 255;
        data[j] = r; data[j + 1] = g; data[j + 2] = b; data[j + 3] = a;
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas;
}

