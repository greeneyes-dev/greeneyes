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

import { HTTPClientAPI } from "../api/http-client-api.js";
import { WsServerMessage } from "../api/ws-server-message.js";
import { Datum } from "../objs/datum.js";
import { estByteSize } from "../utils/__index__.js";
import {WSClientAPI} from "../api/ws-client-api.js";

export class TelemetryManager {

    /**
     * @type {string}
     */
    #proj;

    /**
     * @type {number}
     */
    #inst;

    /**
     * @type {WsApiResponse}
     */
    #telConn;

    /**
     * @type {*}
     * @readonly
     */
    stats = {
        nActiveConns: 0,
        nFailedConns: 0,
        totalThroughputMb: 0
    }

    /**
     * @type {(data: Datum[], subscriptionId: number) => void}
     */
    onRcvTel = (data, subscriptionId) => {}

    /**
     * @type {(text: WsServerMessage<null>) => void}
     */
    onRcvAlert = (msg) => {}

    /**
     * @type {(text: WsServerMessage<Datum>) => void}
     */
    onChanDiscovery = (msg) => {}

    /**
     * @type {() => void}
     */
    onConnOpened = () => {}

    /**
     * @type {(error: string) => void}
     */
    onConnError = (error) => {}

    /**
     * @type {(code: number, reason: string) => void}
     */
    onConnClosed = (error, reason) => {}


    /**
     * @constructor
     * @param {string} proj
     * @param {number} inst
     */
    constructor(proj, inst) {
        this.#proj = proj;
        this.#inst = inst;
        this.#telConn = WSClientAPI.outgoingTelemetry(proj, inst);
        this.#telConn.onOpen = (event) => this.#onConnOpened(event);
        this.#telConn.onMessage = (data, rawEvent) => this.#onConnMessage(data);
        this.#telConn.onError = (msg, event) => this.#onConnError(event);
        this.#telConn.onClose = (event) => this.#onConnClosed(event);
    }

    /**
     * @param {Event} ev
     */
    #onConnOpened(ev) {
        this.stats.nActiveConns = Math.min(this.#telConn.nConns, this.stats.nActiveConns + 1);
        this.stats.nFailedConns = Math.max(0, this.stats.nFailedConns - 1);
        this.onConnOpened();
    }

    /**
     * @param {WsServerMessage<Datum>} msg
     * @param {MessageEvent} ev
     */
    #onConnMessage(msg, ev) {

        // Inc total throughput
        this.stats.totalThroughputMb += estByteSize(msg) / 1000 / 1000

        if (msg.api_opcode === WsServerMessage.API_OPCODE_ALERT) {
            if (msg.getAlertInfo() != null) this.onRcvAlert(msg);
        }

        else if (msg.api_opcode === WsServerMessage.API_OPCODE_DISCOVERY) {
            this.onChanDiscovery(msg)
        }

        else if ([WsServerMessage.API_OPCODE_PASSTHROUGH, WsServerMessage.API_OPCODE_INSERT_DATA,
            WsServerMessage.API_OPCODE_SUBSCRIPTION].includes(msg.api_opcode)) {

            if (msg.data != null && msg.getSubscriptionId() != null)
                this.onRcvTel(msg.data, msg.getSubscriptionId());
        }

    }

    /**
     * @param {string} error
     * @param {Event} ev
     */
    #onConnError(error, ev) {
        console.error("WebSocket Error:", error);
        this.onConnError(error)
    }

    /**
     * @param {CloseEvent} ev
     */
    #onConnClosed(ev) {
        this.stats.nFailedConns = Math.min(this.#telConn.nConns, this.stats.nFailedConns + 1);
        this.stats.nActiveConns = Math.max(0, this.stats.nActiveConns - 1);
        this.onConnClosed(ev.code, ev.reason)
    }

    /**
     * @param {WsServerMessage} msg
     * @param {number} timeout
     * @returns {Promise<WsServerMessage|null>}
     */
    send (msg, timeout = 15 * 1000) {
        return this.#telConn
            ? this.#telConn.send(msg, timeout)
            : Promise.resolve(null)
    }

    /**
     * @param {WsServerMessage} msg
     * @param {number} timeout
     * @returns {AsyncGenerator<WsServerMessage|Error|null, void, void>}
     */
    async *bus (msg, timeout = 30 * 1000) {
        if (msg.api_opcode !== WsServerMessage.API_OPCODE_BUSMSG || !msg.getBusmsgInfo())
            throw Error('Only proper bus messages are allowed to ride the bus');

        if (!this.#telConn) {
            yield null;
            return
        }

        for await (const busRes of this.#telConn.bus(msg, timeout))
            yield busRes
    }

}