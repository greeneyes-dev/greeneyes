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
export class WsServerMessage {

    /**
     * @type {string}
     */
    project;

    /**
     * @type {number}
     */
    instance;

    /**
     * @type {number}
     */
    api_opcode;

    /**
     * @type {number}
     */
    msg_no;

    /**
     * @type {T[] | null}
     */
    data;

    /**
     * @type {object}
     */
    info;

    /**
     * WebSocket opcodes
     */
    static WS_OPCODE_CONT = 0x0;
    static WS_OPCODE_TEXT = 0x1;
    static WS_OPCODE_BINARY = 0x2;
    static WS_OPCODE_CLOSE = 0x8;
    static WS_OPCODE_PING = 0x9;
    static WS_OPCODE_PONG = 0xA;

    /**
     * API opcodes
     */
    static API_OPCODE_CLOSE = 0x0;
    static API_OPCODE_INSERT_DATA = 0x1;
    static API_OPCODE_UPDATE_STATE = 0x2;
    static API_OPCODE_PASSTHROUGH = 0x3;
    static API_OPCODE_SUBSCRIPTION = 0x4;
    static API_OPCODE_CAPTURE = 0x5;
    static API_OPCODE_ALERT = 0x6;
    static API_OPCODE_ACK = 0x7;
    static API_OPCODE_PING = 0x8;
    static API_OPCODE_HELLO = 0x9;
    static API_OPCODE_DISCOVERY = 0xA;
    static API_OPCODE_BUSMSG = 0xB;


    /**
     * @constructor
     * @param {string} project
     * @param {number} instance
     * @param {number} api_opcode
     * @param {number} msg_no
     * @param {T[] | null} data
     * @param {object} info
     */
    constructor(project, instance, api_opcode, msg_no = NaN, data = null,
                info = {}) {
        this.project = project;
        this.instance = instance;
        this.api_opcode = api_opcode;
        this.msg_no = msg_no;
        this.data = data;
        this.info = info;
    }

    /**
     * @returns {{ip_addr: string, type: string}}
     */
    getSenderInfo() {
        const sender = this.info['sender'];
        return {ip_addr: sender?.ip_addr ?? "???", type: sender?.type ?? "???"}
    }

    /**
     * @returns {AlertInfo | null}
     */
    getAlertInfo() {
        try {
            return AlertInfo.from(this.info.alert)
        }
        catch {
            return null;
        }
    }

    /**
     * @param {AlertInfo} alertInfo
     */
    setAlertInfo({msg, is_err}) {
        this.info.alert = new AlertInfo(msg, is_err);
    }

    /**
     * @returns {CaptureInfo | null}
     */
    getCaptureInfo() {
        try {
            return CaptureInfo.from(this.info.capture)
        }
        catch {
            return null;
        }
    }

    /**
     * @param {CaptureInfo} capInfo
     */
    setCaptureInfo({id, channels, hold, canceled}) {
        this.info.capture = new CaptureInfo(id, channels, hold, canceled);
    }

    /**
     * @returns {BusmsgInfo | null}
     */
    getBusmsgInfo() {
        try {
            return BusmsgInfo.from(this.info.busmsg)
        }
        catch {
            return null;
        }
    }

    /**
     * @param {BusmsgInfo} capInfo
     */
    setBusmsgInfo({text, code, dest, n_routes}) {
        this.info.busmsg = new BusmsgInfo(text, code, dest, n_routes);
    }

    /**
     * @returns {SubscriptionInfo | null}
     */
    getSubscriptionInfo() {
        try {
            return SubscriptionInfo.from(this.info.subscription);
        } catch (error) {
            return null;
        }
    }

    /**
     * @param {SubscriptionInfo} subInfo
     */
    setSubscriptionInfo({id, channels, aggregation, order_by, filters, canceled}) {
        this.info.subscription = new SubscriptionInfo(id, channels, aggregation, order_by, filters, canceled)
    }

    /**
     * @returns {number | null}
     */
    getSubscriptionId() {
        const subInfo = this.getSubscriptionInfo();
        return subInfo ? subInfo.id : this.info["subscription_id"] || null;
    }

    /**
     * @param {number} id
     */
    setSubscriptionId(id) {
        this.info["subscription_id"] = id;
    }

    /**
     * @param {object} obj
     * @returns {WsServerMessage}
     */
    static from(obj) {
        let deserializationErrorMsg = 'Could not deserialize ServerWsMessage object from provided object. ' +
            'Reason: object is missing "{field_name}" field or "{field_name}" is not a valid {field_type}';

        if (!('project' in obj && typeof obj['project'] === "string"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'project')
                    .replace('{field_type}', 'string')
            );

        if (!('instance' in obj && typeof obj['instance'] === "number"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'instance')
                    .replace('{field_type}', 'number')
            );

        if (!('api_opcode' in obj && typeof obj['api_opcode'] === "number"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'api_opcode')
                    .replace('{field_type}', 'number')
            );

        if (!('msg_no' in obj && typeof obj['msg_no'] === "number"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'msg_no')
                    .replace('{field_type}', 'number')
            );

        if ('data' in obj && obj['data'] !== null && !Array.isArray(obj['data']))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'data')
                    .replace('{field_type}', 'array | null')
            );

        if (!('info' in obj && typeof obj['info'] === "object" && obj['info'] !== null))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'info')
                    .replace('{field_type}', 'object')
            );

        return new WsServerMessage(
            obj['project'],
            obj['instance'],
            obj['api_opcode'],
            obj['msg_no'],
            obj['data'],
            obj['info']
        );
    }
}


export class SubscriptionInfo {
    /**
     * @type {number}
     */
    id;

    /**
     * @type {string[]}
     */
    channels;

    /**
     * @type {string}
     */
    aggregation;

    /**
     * @type {string | number}
     */
    order_by;

    /**
     * @type {[string | number, string, any][]}
     */
    filters;

    /**
     * @type {boolean}
     */
    canceled;

    /**
     * @constructor
     * @param {number} id
     * @param {string[]} channels
     * @param {string} aggregation
     * @param {string | number} order_by
     * @param {[string | number, string, any][]} filters
     * @param {boolean} canceled
     */
    constructor(id, channels, aggregation, order_by, filters, canceled) {
        this.id = id;
        this.channels = channels;
        this.aggregation = aggregation;
        this.order_by = order_by;
        this.filters = filters;
        this.canceled = canceled;
    }

    /**
     * @param {object} obj
     * @returns {SubscriptionInfo}
     * @throws {Error} If object properties do not conform to expected types
     */
    static from(obj) {
        let deserializationErrorMsg = 'Could not deserialize SubscriptionInfo object from provided object. ' +
            'Reason: object is missing "{field_name}" field or "{field_name}" is not a valid {field_type}';

        if (!('id' in obj && typeof obj['id'] === "number"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'id')
                    .replace('{field_type}', 'number')
            );

        if (!('channels' in obj && Array.isArray(obj['channels']) && obj['channels'].every(ch => typeof ch === "string")))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'channels')
                    .replace('{field_type}', 'array of strings')
            );

        if (!('aggregation' in obj && typeof obj['aggregation'] === "string"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'aggregation')
                    .replace('{field_type}', 'string')
            );

        if (!('order_by' in obj && (typeof obj['order_by'] === "string" || typeof obj['order_by'] === "number")))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'order_by')
                    .replace('{field_type}', 'string | number')
            );

        if (!('filters' in obj && Array.isArray(obj['filters'])))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'filters')
                    .replace('{field_type}', 'array')
            );

        if (!('canceled' in obj && typeof obj['canceled'] === "boolean"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'canceled')
                    .replace('{field_type}', 'boolean')
            );

        return new SubscriptionInfo(
            obj['id'],
            obj['channels'],
            obj['aggregation'],
            obj['order_by'],
            obj['filters'],
            obj['canceled']
        );
    }
}



export class CaptureInfo {
    /**
     * @type {number}
     */
    id;

    /**
     * @type {string[]}
     */
    channels;

    /**
     * @type {boolean}
     */
    hold;

    /**
     * @type {boolean}
     */
    canceled;

    /**
     * @constructor
     * @param {number} id
     * @param {string[]} channels
     * @param {boolean} hold
     * @param {boolean} canceled
     */
    constructor(id, channels, hold, canceled) {
        this.id = id;
        this.channels = channels;
        this.hold = hold;
        this.canceled = canceled;
    }

    /**
     * @param {object} obj
     * @returns {CaptureInfo}
     * @throws {Error} If object properties do not conform to expected types
     */
    static from(obj) {
        let deserializationErrorMsg = 'Could not deserialize CaptureInfo object from provided object. ' +
            'Reason: object is missing "{field_name}" field or "{field_name}" is not a valid {field_type}';

        if (!('id' in obj && typeof obj['id'] === "number"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'id')
                    .replace('{field_type}', 'number')
            );

        if (!('channels' in obj && Array.isArray(obj['channels']) && obj['channels'].every(ch => typeof ch === "string")))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'channels')
                    .replace('{field_type}', 'array of strings')
            );

        if (!('hold' in obj && typeof obj['hold'] === "boolean"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'hold')
                    .replace('{field_type}', 'boolean')
            );

        if (!('canceled' in obj && typeof obj['canceled'] === "boolean"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'canceled')
                    .replace('{field_type}', 'boolean')
            );

        return new CaptureInfo(
            obj['id'],
            obj['channels'],
            obj['hold'],
            obj['canceled']
        );
    }
}


export class AlertInfo {
    /**
     * @type {string}
     */
    msg;

    /**
     * @type {boolean}
     */
    is_err;

    /**
     * @constructor
     * @param {string} msg
     * @param {boolean} is_err
     */
    constructor(msg, is_err) {
        this.msg = msg;
        this.is_err = is_err;
    }

    /**
     * @param {object} obj
     * @returns {AlertInfo}
     * @throws {Error} If object properties do not conform to expected types
     */
    static from(obj) {
        let deserializationErrorMsg = 'Could not deserialize AlertInfo object from provided object. ' +
            'Reason: object is missing "{field_name}" field or "{field_name}" is not a valid {field_type}';

        if (!('msg' in obj && typeof obj['text'] === "string"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'msg')
                    .replace('{field_type}', 'string')
            );

        if (!('is_err' in obj && typeof obj['is_err'] === "boolean"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'is_err')
                    .replace('{field_type}', 'boolean')
            );

        return new AlertInfo(obj['text'], obj['is_err']);
    }
}

export class BusmsgInfo {
    /**
     * @type {string}
     */
    text;

    /**
     * @type {string}
     */
    code;

    /**
     * @type {string}
     */
    dest;

    /**
     * @type {number}
     */
    n_routes;

    /**
     * @constructor
     * @param {string} text
     * @param {string} code
     * @param {string} dest
     * @param {number} n_routes
     */
    constructor(text, code, dest, n_routes) {
        this.text = text;
        this.code = code;
        this.dest = dest;
        this.n_routes = n_routes;
    }

    /**
     * @param {object} obj
     * @returns {BusmsgInfo}
     * @throws {Error} If object properties do not conform to expected types
     */
    static from(obj) {
        let deserializationErrorMsg = 'Could not deserialize BusmsgInfo object from provided object. ' +
            'Reason: object is missing "{field_name}" field or "{field_name}" is not a valid {field_type}';

        if (!('text' in obj && typeof obj['text'] === "string"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'text')
                    .replace('{field_type}', 'string')
            );

        if (!('code' in obj && typeof obj['code'] === "string"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'code')
                    .replace('{field_type}', 'string')
            );

        if (!('dest' in obj && typeof obj['dest'] === "string"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'dest')
                    .replace('{field_type}', 'string')
            );

        if (!('n_routes' in obj && typeof obj['n_routes'] === "number"))
            throw Error(
                deserializationErrorMsg
                    .replace('{field_name}', 'n_routes')
                    .replace('{field_type}', 'string')
            );

        return new BusmsgInfo(obj['text'], obj['code'], obj['dest'], obj['n_routes']);
    }
}