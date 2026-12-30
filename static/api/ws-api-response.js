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

import { SettingsManager } from "../core/settings-manager.js";
import { WsServerMessage } from "./ws-server-message.js";
import { HttpServerResponse } from "./http-server-response.js";

/**
 * @template T
 */
export class WsApiResponse {
    /**
     * @typedef DeferredWsCommunique
     * @property {Promise<WsServerMessage>} promise
     * @property {(data: WsServerMessage) => void} resolve
     * @property {(reason: Error) => void} reject
     */

    /**
     * @type {URL}
     * @readonly
     */
    url;

    /**
     * @type {string[]}
     */
    protocols;

    /**
     * @type {(obj: any) => T}
     */
    serializeFn;

    /**
     * @type {number}
     * @readonly
     */
    nConns;

    /**
     * @type {number}
     */
    retryAttempts;

    /**
     * @type {WebSocket[]}
     * @readonly
     */
    sockets;

    /**
     * (this array really behaves more like a stack under the hood - in this class - FYI)
     * @type {WsServerMessage[]}
     */
    #sendQueue;

    /**
     * @type {Map<number, {message: WsServerMessage, deferredComm: DeferredWsCommunique}>}
     */
    #pendingRequests;


    /**
     * @type {Map<number, DeferredWsCommunique>}
     */
    #busResPromQueues;

    /**
     * @type {number}
     */
    #currMsgNo;

    /**
     * (tracking for round-robin based load balancing across sockets)
     * @type {number}
     */
    #currSocketIdx = 0;

    /**
     * @type {boolean}
     */
    #reauthFlag = false

    /**
     * @type {(rawEvent: Event) => void}
     */
    onOpen = (rawEvent) => {};

    /**
     * @type {(data: WsServerMessage<T>, rawEvent: MessageEvent) => void}
     */
    onMessage = (data, rawEvent) => {};

    /**
     * @type {(error: string, rawEvent: Event) => void}
     */
    onError = (error, rawEvent) => {};

    /**
     * @type {(rawEvent: CloseEvent) => void}
     */
    onClose = (rawEvent) => {};

    /**
     * @returns {number}
     */
    get nActiveConns () { return this.sockets.length; }

    /**
     * @returns {number}
     */
    get nFailedConns () { return this.nConns - this.sockets.length; }

    /**
     * @constructor
     * @param {URL} url - The WebSocket server URL
     * @param {string[]} protocols
     * @param {(obj: any) => T} serializeFn
     * @param {number} nConns - Number of WebSocket connections to manage
     * @param {number} retryAttempts - Number of retries for failed messages
     */
    constructor(url, protocols, serializeFn, nConns = SettingsManager.nWebsocketConns, retryAttempts = 3) {
        this.url = url;
        this.protocols = protocols;
        this.serializeFn = serializeFn;
        this.nConns = nConns;
        this.retryAttempts = retryAttempts;
        this.sockets = [];
        this.#sendQueue = [];
        this.#pendingRequests = new Map();
        this.#busResPromQueues = new Map();
        this.#currMsgNo = 0;
        for (let i = 0; i < this.nConns; i++) this.#createSocket(i);  // initialize connections
    }

    /**
     * Creates a single WebSocket connection
     * @param {number} index - Connection index
     * @param {boolean} reauthFlag
     * @private
     */
    #createSocket(index, reauthFlag = false) {
        const socket = new WebSocket(this.url, this.protocols);

        socket.onopen = (event) => this.#onOpen(socket, event, reauthFlag);
        socket.onmessage = (event) => this.#onMessage(socket, event);
        socket.onerror = (event) => this.#onError(socket, event);
        socket.onclose = (event) => this.#onClose(socket, event)

        this.sockets[index] = socket;
    }

    /**
     * Internal handler for when a socket connection is opened
     * @param {WebSocket} ws
     * @param {Event} ev
     * @param {boolean} reauthFlag
     */
    #onOpen(ws, ev, reauthFlag) {

        // Check if there are any messages in the send queue that are waiting to be sent over the wire
        if (this.#sendQueue.length > 0) {

            // Dequeue all pending messages and send them through THIS websocket
            // (other sockets - if any - may be created at this point, but not open yet)
            const wsIdx = this.sockets.findIndex(val => ws === val)
            let msg = this.#sendQueue.pop();  // don't care about send order here (and pop is more efficient)

            while (msg) {
                this.#currSocketIdx = wsIdx;  // point curr socket idx to this websocket (round-robin be damned here)
                this.send(msg);  // ignore promise here as this should have been called and handled externally
                msg = this.#sendQueue.pop();
            }
        }

        // Only alert higher level entities of the open event if not handling a re-authentication hand off
        if (!reauthFlag) this.onOpen(ev);
    }

    /**
     * Internal handler for when a socket connection receives a message
     * @param {WebSocket} ws
     * @param {MessageEvent} ev
     */
    #onMessage(ws, ev) {
        let serverMsg;

        try {
            // Decode message from server
            serverMsg = JSON.parse(ev.data);
            serverMsg = WsServerMessage.from(serverMsg);
        }
        catch (e) {
            this.onError(`Received malformed response from server. Trace: ${e.message}`, ev)
            return;
        }

        // Check if this message is a welcome message (if so lower reauth flag)
        if (serverMsg.api_opcode === WsServerMessage.API_OPCODE_HELLO)
            this.#reauthFlag = false;

        const possiblePendingReq = this.#pendingRequests.get(serverMsg.msg_no);
        if (possiblePendingReq) this.#pendingRequests.delete(serverMsg.msg_no);

        const possibleDeferredBusCommunique = possiblePendingReq
            ? null
            : this.#busResPromQueues.get(serverMsg.msg_no);

        try {
            // Serialize data inside message if applicable
            if (Array.isArray(serverMsg.data))
                serverMsg.data = serverMsg.data.map(item => this.serializeFn(item));
            else if (typeof serverMsg.data === "object" && serverMsg.data != null)
                serverMsg.data  = this.serializeFn(serverMsg.data);

        }
        catch (e) {
            // Check if this message is a response to a send call from the client
            if (possiblePendingReq) {
                possiblePendingReq.deferredComm.reject(e);
            }
            // Check if this message is bus communique that the client is waiting on
            else if (possibleDeferredBusCommunique) {
                possibleDeferredBusCommunique.reject(e);
            }
            else {
                this.onError(`Received malformed response from server. Trace: ${e.message}`, ev)
            }
            return;
        }

        // Check if this message is a response to a send call from the client
        if (possiblePendingReq) {
            possiblePendingReq.deferredComm.resolve(serverMsg);
            return;
        }
        // Check if this message is bus communique that the client is waiting on
        else if (possibleDeferredBusCommunique) {
            possibleDeferredBusCommunique.resolve(serverMsg);
            return;
        }

        this.onMessage(serverMsg, ev);
    }

    /**
     * Internal handler for when a socket connection experiences an error
     * @param {WebSocket} ws
     * @param {Event} ev
     */
    #onError(ws, ev) {
        this.onError(ev.type, ev)
    }

    /**
     * Internal handler for when a socket connection is closed
     * @param {WebSocket} ws
     * @param {CloseEvent} ev
     */
    #onClose(ws, ev) {

        // Check to see if connection was closed due to being unauthorized. If so, and the client posses a refresh
        // token, try to obtain a new access token
        if (ev.code === 4401 && SettingsManager.refreshToken && !this.#reauthFlag) {

            // Raise re-auth flag to avoid infinite reauth loops
            this.#reauthFlag = true;

            // Place any pending messages in the send queue so they are not dropped/lost during re-authentication
            // hand-off (send order shouldn't matter on the web client side FYI)
            for (const req of this.#pendingRequests.values()) this.#sendQueue.push(req.message);

            // This websocket was closed due to an unauthorized transmission. Close all other websockets (if any) since
            // they too will eventually encounter the same problem, and then reopen them same as this connection
            this.sockets.forEach(sock => {
                [sock.onopen, sock.onmessage, sock.onerror, sock.onclose] = [null, null, null, null]  // remove handles
                if (sock !== ws) sock.close(4401, 'needs re-authorization');
            });
            this.sockets = [];  // clear (forget about) old websockets

            // TODO: write some logic to prevent an infinite reauth loop
            // Make a re-authentication request (and return)
            return this.#makeReauthRequest(this.url.origin, SettingsManager.refreshToken)
                .then(newAccessToken => {

                    // Update settings with new access token
                    SettingsManager.accessToken = newAccessToken;

                    // Replace old access token with new one in the original protocol header
                    this.protocols[this.protocols.length - 1] = newAccessToken;

                    // Reestablish brand new websocket connections
                    for (let i = 0; i < this.nConns; i++) this.#createSocket(i, true);

                })
                .catch(err => {

                    // Could not reauthenticate with server
                    this.onClose(ev);
                })
        }

        // Remove this websocket from the pool
        const wsIdx = this.sockets.findIndex(val => ws === val)
        this.sockets.splice(wsIdx);

        this.onClose(ev);
    }

    /**
     * @param {string} originUrl
     * @param {string} refreshToken
     * @returns {Promise<string>}
     */
    #makeReauthRequest(originUrl, refreshToken) {
        const url = new URL(`${originUrl.replace('ws', 'http')}/reauthenticate`);
        const headers = {'Content-Type': 'text/plain'};
        const params = {method: 'POST', headers: headers, body: refreshToken};

        return fetch(url, params)
            .then(response => {

                return response.json()
                    .then(resJson => {

                        const serverRes = HttpServerResponse.from(resJson);
                        if (response.status === 200)
                            return serverRes.data;  // new access token
                        else
                            throw Error(serverRes.message);
                    })
                    .catch(err => {
                        throw err;
                    })
            })
            .catch(err => {
                throw err;
            })
    }

    /**
     * @param {() => void} onTimeout
     * @param {number} timeout
     * @returns {DeferredWsCommunique}
     */
    #makeDeferredPromiseWithTimeout(onTimeout, timeout) {
        // Create a deferred promise and put the resolve/reject handles in the pending requests map
        const {promise, resolve: innerResolve, reject: innerReject} = Promise.withResolvers();

        // Set a timeout handler to call reject on the deferred promise and clean up the request in the event that a
        // response is not received within the provided timeout duration
        const timeoutId = setTimeout(() => {
            onTimeout();
            innerReject(new Error(`request timed out after ${timeout / 1000}s`));
        }, timeout);

        // Swizzle the resolve and reject handles so that they cancel the scheduled timeout when called
        const outerResolve = (...args) => { clearTimeout(timeoutId); innerResolve(...args); };
        const outerReject = (...args) => { clearTimeout(timeoutId); innerReject(...args); };

        // Return promise to the caller for handling response/error
        /** @type {DeferredWsCommunique} */
        return {promise, resolve: outerResolve, reject: outerReject}
    }

    /**
     * Sends a message through an available WebSocket connection
     * @param {WsServerMessage} message - The message to send
     * @param {number} timeout
     * @returns {Promise<WsServerMessage>}
     */
    send(message, timeout) {

        // Get socket
        const sock = this.sockets[this.#currSocketIdx];

        // Check if this message is already listed as a pending request, if so, try (re)sending it over the current sock
        // and do not proceed further or put in the send queue
        if (this.#pendingRequests.has(message.msg_no)) {
            if (sock && sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(message))
            return this.#pendingRequests.get(message.msg_no).promise;
        }

        // Set message number for this message for tracking purposes
        message.msg_no = this.#currMsgNo;

        // Send message through websocket if possible; otherwise, push this message into the send queue to wait for
        // a websocket to open
        if (sock && sock.readyState === WebSocket.OPEN)
            sock.send(JSON.stringify(message));
        else
            this.#sendQueue.push(message);

        // Decrement the currMsgNo rather than increment it as to not confuse proactive messages with reactive messages
        this.#currMsgNo -= 1;

        // Rotate current socket index for load balancing purposes
        this.#currSocketIdx = (this.#currSocketIdx + 1) % this.sockets.length;

        // Create a deferred communique and put the resolve/reject handles in the pending requests map
        let deferredComm = this.#makeDeferredPromiseWithTimeout(() =>
            this.#pendingRequests.delete(message.msg_no), timeout);

        this.#pendingRequests.set(message.msg_no, {message, deferredComm});

        // Return promise to the caller for handling response/error
        return deferredComm.promise;
    }

    /**
     * @param {WsServerMessage} message
     * @param {number} timeout
     * @returns {AsyncGenerator<WsServerMessage | Error, void, void>}
     */
    async *bus(message, timeout) {

        // Define function that replenishes the bus response queue with a promise that can be waited on
        const replenishBusResponsePromiseQueue = () => {

            // Create a deferred communique promise that will be resolved when a bus response is received
            let deferredComm = this.#makeDeferredPromiseWithTimeout(() =>
                this.#busResPromQueues.delete(message.msg_no), timeout);

            this.#busResPromQueues.set(message.msg_no, deferredComm);
        }

        // Send the bus message and await initial acknowledgement from server
        const serverAck = this.send(message, timeout);  // note: this also updates the msg_no property on message obj

        // Register the first promise in the bus response promise queue immediately after sending the initial bus
        // message in order to insure we don't miss any bus responses in case the server ack arrives after the first
        // bus response is received (though highly unlikely)
        replenishBusResponsePromiseQueue();

        yield await serverAck;  // yield server ack before later bus responses

        // Keep track of a message counter and the number of bus routes so we know when to break the generator
        let msgCount = 0;
        let nBusRoutes = 0;

        // Start yielding bus responses as they come in
        while (true) {
            try {
                const res = await this.#busResPromQueues.get(message.msg_no).promise;
                yield res;

                const busMsgInfo = res.getBusmsgInfo();
                if (busMsgInfo) nBusRoutes = busMsgInfo.n_routes
            }
            catch (e) {
                yield e;
            }

            msgCount++;

            // Check if we should continue waiting for bus responses
            if (msgCount < nBusRoutes) replenishBusResponsePromiseQueue();
            else break;
        }

        // Cleanup
        this.#busResPromQueues.delete(message.msg_no);
    }


    close() {
        // TODO
    }
}
