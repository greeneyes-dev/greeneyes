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

import * as Extensions from '../utils/extensions.js';  // Ensure extensions are always loaded at the top level
import * as Reusables from '../reusables/__index__.js';
import { TelemetryMenuController } from "../subareas/telemetry-menu.controller.js";
import { UrlHelper } from '../utils/__index__.js';
import { SettingsManager } from "../core/settings-manager.js";
import { HTTPClientAPI } from "../api/http-client-api.js";
import {Project, Instance, Datum, Widget} from "../objs/__index__.js";
import {TabView} from "../reusables/__index__.js";
import {TelemetryManager} from "../core/telemetry-manager.js";
import {TelemetryStatusBarController} from "../subareas/telemetry-status-bar.controller.js";
import {TelemetryToolBarController} from "../subareas/telemetry-tool-bar.controller.js";
import {WsServerMessage, SubscriptionInfo} from "../api/ws-server-message.js";
import {SubscriptionAdapter} from "../core/subscription-adapter.js";
import {BaseTelemetryWidgetController} from "../abc/base-telemetry-widget.controller.js";
import * as TelemetryWidgets from "../telemetry-widgets/__index__.js";
import {GeelCore} from "../core/geel-core.js";
import { CustomLayoutContainer } from "../reusables/__index__.js";
import { AsciiBox, PromptView } from "../reusables/__index__.js";
import {BaseViewController} from "../abc/base-view-controller.js";
import {TelemetryView} from "./telemetry.view.js";
import {ArgParser} from "../utils/__index__.js";
import * as Subareas from "../subareas/__index__.js";


/**
 * @extends {BaseViewController<TelemetryView>}
 */
export class TelemetryViewController extends BaseViewController {

    /** @type {TelemetryManager} */
    telManager;

    /** @type {Project|null} */
    project = null;

    /** @type {Instance|null} */
    instance = null;

    /** @type {TelemetryMenuController} */
    mainMenu;

    /** @type {TelemetryStatusBarController} */
    statusBar;

    /** @type {TelemetryToolBarController} */
    toolBar;

    /** @type {BaseTelemetryWidgetController[]} */
    widgets;

    /** @type {Map<number, SubscriptionAdapter>} */
    subscriptions;

    /** @type {Map<number, Set<number>>} */
    widgetSubscriptions;

    constructor() {
        super(TelemetryView.new());
        this.widgets = [];
        this.subscriptions = new Map();
        this.widgetSubscriptions = new Map();

        // Apply appearance settings immediately
        SettingsManager.colorScheme = SettingsManager.colorScheme;
        SettingsManager.fontSize = SettingsManager.fontSize;
    }

    _onViewDidFinishSetup() {
        super._onViewDidFinishSetup();

        // TODO: Remove null coalesce defaults
        // Scan url for project and instance parameters
        const winUrlParser = new UrlHelper(window.location.href)
        const projName = winUrlParser.getPathVar('projects') ?? 'p1';
        const instId = winUrlParser.getPathVar('instances') ?? 2;

        let projCheckCompleted = projName == null;
        let instCheckCompleted = projName == null || instId == null;

        if (projName != null)
            HTTPClientAPI.getProject(projName)
                .onData(project => {
                    projCheckCompleted = true;
                    this.project = project;
                    if (instCheckCompleted) this.#setup();
                })
                .onError((msg, code) => {
                    projCheckCompleted = true;
                    if (instCheckCompleted) this.#setup();
                })

        if (projName != null && instId != null)
            HTTPClientAPI.getInstance(projName, instId)
                .onData(instance => {
                    instCheckCompleted = true;
                    this.instance = instance;
                    if (projCheckCompleted) this.#setup();
                })
                .onError((msg, code) => {
                    instCheckCompleted = true;
                    if (projCheckCompleted) this.#setup();
                })

        if (projCheckCompleted && instCheckCompleted)
            this.#setup();
    }

    #setup() {

        if (!this.project || !this.instance) {
            // TODO: make better
            alert('Project or Instance not found. Returning to origin.');
            window.location.href = window.location.origin;
            return;
        }

        this.statusBar = new TelemetryStatusBarController(2 * 1000);
        this.statusBar.delegate = new WeakRef(this);
        this.view.header.appendChild(this.statusBar.view);

        this.toolBar = new TelemetryToolBarController();
        this.toolBar.delegate = new WeakRef(this);
        this.view.header.appendChild(this.toolBar.view);
        this.toolBar.view.projectSelector.setTitle('PROJECT');
        this.toolBar.view.projectSelector.setItems([this.project.name]);
        this.toolBar.view.projectSelector.setSelectedIndex(0);
        this.toolBar.view.instanceSelector.setTitle('INSTANCE');
        this.toolBar.view.instanceSelector.setItems([`${this.instance.name} (${this.instance.iteration})`]);
        this.toolBar.view.instanceSelector.setSelectedIndex(0);

        // Icon
        this.view.sysBoard.insertCell(this.view.icon, 0.333, 1.0, 0.55);

        // Main menu
        this.mainMenu = new TelemetryMenuController(this.project, this.instance);
        this.view.sysBoard.insertCell(this.mainMenu.view, 0.666, 1.0, 0.55);
        this.mainMenu.showDirectoryPanel();

        // Channel log
        this.view.sysBoard.insertCell(this.view.channelLog, 0.5, 0.5, 0.75);

        // Event log
        // this.view.appendChild(this.view.eventLog);
        // this.view.eventLog.style.position = 'fixed';
        // this.view.eventLog.style.top = 0 + 'px';
        // this.view.eventLog.style.right = 0 + 'px';
        // this.view.eventLog.style.width = 200 + 'px';
        // this.view.eventLog.style.height = 200 + 'px';
        this.view.sysBoard.insertCell(this.view.eventLog, 0.5, 0.5, 0.75, 3, 1);
        this.view.eventLog.contentView.setVirtualChildrenEnabled(true);

        // Bus terminal
        this.view.sysBoard.insertCell(this.view.busTerminal, 0.5, 1.0, 0.75);
        this.view.busTerminal.writeInfo("Use this window to send messages to any connected telemetry sources");

        const BUS_TERMINAL_HELP = `
            Input format:
              --text &lt;MSG_TEXT&gt; [--code &lt;MSG_CODE&gt;] [--dest &lt;MSG_DEST&gt;]
              
            Argument details:
              --text  Required. The message text to send. 
                      Wrap in quotes for multi-word inputs)
              --code  Optional. A message code identifier. 
                      Can be any string or number)
              --dest  Optional. Target IP address. 
                      If omitted, broadcasts to all connected
                      telemetry sources.
                      
            Input examples:
              --text "A test message" --code 100 --dest 192.168.1.42
              --text 64 --code "update counter"
              --text ping
              
            `.dedent().replaceAll('\n', '<br>');


        this.view.busTerminal.write(BUS_TERMINAL_HELP);
        this.view.busTerminal
            .prompt("Send message")
            .response(async (userInput) => {

                if (this.telManager.stats.nActiveConns === 0) {
                    this.view.busTerminal.writeError("Connection not found");
                    return;
                }

                const rawArgs = ArgParser.parse(userInput);
                const msgArgs = {text: rawArgs['text'] ?? '', code: rawArgs['code'] ?? '',
                                 dest: rawArgs['dest'] ?? '', n_routes: rawArgs['dest'] ? 1 : 0};

                const busMsg = new WsServerMessage(this.project.name, this.instance.id, WsServerMessage.API_OPCODE_BUSMSG);
                busMsg.setBusmsgInfo(msgArgs);
                this.view.busTerminal.write("Relaying message to server...");

                for await (const busRes of this.telManager.bus(busMsg)) {
                    if (busRes instanceof Error)
                        this.view.busTerminal.writeWarning(busRes.message);

                    if (!(busRes instanceof WsServerMessage))
                        continue;

                    if (busRes.api_opcode === WsServerMessage.API_OPCODE_ACK)
                        this.view.busTerminal.write("Server relaying message to telemetry source(s)...")

                    if (busRes.api_opcode === WsServerMessage.API_OPCODE_ALERT)
                        this.view.busTerminal.writeError(busRes.getAlertInfo().msg)

                    if (busRes.api_opcode !== WsServerMessage.API_OPCODE_BUSMSG)
                        continue; // idfk - safegaurd

                    const busResInfo = busRes.getBusmsgInfo();
                    const busResSender = busRes.getSenderInfo();

                    this.view.busTerminal.write(`[${busResSender.ip_addr}] [response: "${busResInfo.text}"]`)
                }

                this.view.busTerminal.write("EOT");
            });

        // User board
        this.view.usrBoard.onDidUpdateCellLayout = this.updateWidgetForLayoutChanges.bind(this);

        HTTPClientAPI.getWidgets(this.project.name, this.instance.id, null, {order_by: 'abs_pos'})
            .onData(widgets => {
                let subsectOffset = 0;

                widgets.forEach((x, i) => {
                    const widgetController = this.createWidget(x);
                    widgetController.delegate = this;
                    this.widgets.push(widgetController);

                    const pos = [x.rel_width, x.rel_height, x.abs_height, x.abs_pos + subsectOffset, x.rel_pos];
                    subsectOffset += this.view.usrBoard.insertCell(widgetController.view, ...pos);
                    widgetController.buildWidget();
                });
            })
            .onError(err => {
                // TODO: ...
            })

        // Setup telemetry manager if needed
        if (this.project && this.instance) {
            this.telManager = new TelemetryManager(this.project.name, this.instance.id);
            this.telManager.onRcvTel = this.onRcvTel;
            this.telManager.onRcvAlert = this.onRcvAlert;
            this.telManager.onChanDiscovery = this.onChanDiscovery;
            this.telManager.onConnOpened = this.onConnOpened;
            this.telManager.onConnError = this.onConnError;
            this.telManager.onConnClosed = this.onConnClosed;
        }
    }

    pipeToEventLog(cat, msg, sev) {
        this.view.eventLog.append(cat, msg, sev);
    }

    //region Widget Management
    /**
     * Creates a new widget controller and adds it to the dom
     * @param {Widget} widgetModel
     * @returns {BaseTelemetryWidgetController}
     */
    createWidget (widgetModel) {

        /** @type {BaseTelemetryWidgetController} */
        let widgetController;

        switch (widgetModel.widget_type) {
            case Widget.WIDGET_TYPE_STACK:
                widgetController = Subareas.TWStackController.from(widgetModel); break;
            case Widget.WIDGET_TYPE_TABLE:
                throw Error(`Widget type TABLE not implemented`);
            case Widget.WIDGET_TYPE_LOG:
                throw Error(`Widget type LOG not implemented`);
            case Widget.WIDGET_TYPE_LINE_GRAPH:
                widgetController = Subareas.TWLineGraphController.from(widgetModel); break;
            case Widget.WIDGET_TYPE_BAR_GRAPH:
                widgetController = Subareas.TWBarGraphController.from(widgetModel); break;
            case Widget.WIDGET_TYPE_HISTOGRAM:
                throw Error(`Widget type HISTOGRAM not implemented`);
            case Widget.WIDGET_TYPE_SCATTER_PLOT:
                throw Error(`Widget type SCATTER PLOT not implemented`);
            case Widget.WIDGET_TYPE_PIE_CHART:
                throw Error(`Widget type PIE CHART not implemented`);
            case Widget.WIDGET_TYPE_HEAT_MAP:
                throw Error(`Widget type HEAT MAP not implemented`);
            case Widget.WIDGET_TYPE_PICTOGRAPH:
                throw Error(`Widget type PICTOGRAPH not implemented`);
            case Widget.WIDGET_TYPE_GAUGE:
                widgetController = Subareas.TWGaugeController.from(widgetModel); break;
            case Widget.WIDGET_TYPE_CAPTURE:
                throw Error(`Widget type CAPTURE not implemented`);
            default:
                throw Error(`Cannot create telemetry widget - unsupported widget type: ${widgetModel.widget_type}`)
        }

        return widgetController;
    }

    /**
     * Syncs layout changes made in the client with/to the database
     * @param {MenuContainer} widgetCell
     * @param {number} cellWidthPct
     * @param {number} cellHeightPct
     * @param {number} sectHeightPct
     * @param {number} subsectIdx
     * @param {number} cellIdx
     */
    updateWidgetForLayoutChanges(widgetCell, cellWidthPct, cellHeightPct,
                                 sectHeightPct, subsectIdx, cellIdx) {

        const widgetController = this.widgets.find(x => x.view === widgetCell);
        if (!widgetController) return;

        widgetController.model.rel_width = cellWidthPct;
        widgetController.model.rel_height = cellHeightPct;
        widgetController.model.abs_height = sectHeightPct;
        widgetController.model.abs_pos = subsectIdx;
        widgetController.model.rel_pos = cellIdx;

        HTTPClientAPI.updateWidget(this.project.name, this.instance.id, widgetController.model)
            .onData(widget => {
                widgetController.model = widget;  // may have a new id
            })
            .onError(err => {
                this.pipeToEventLog('ERROR', err);
            })
    }
    //endregion

    //region Telemetry Connection Manager Events
    /**
     * @param {Datum[]} data
     * @param {number} subscriptionId
     */
    onRcvTel = (data, subscriptionId) => {

        // Route this telemetry data to the proper telemetry widget via subscription adapter map lookup
        if (this.subscriptions.has(subscriptionId)) {
            const adapter = this.subscriptions.get(subscriptionId);
            adapter.pipeTelemetryData(data);
        }

        data.forEach(chunk => {
            try {
                this.pipeToEventLog(
                    'RECV_TEL',
                    `[channel: ${chunk.channel}] [value: ${chunk.value}] [msg_no: ${chunk.channel_msg_no}]`
                    + ` [sid: ${subscriptionId}]`
                );
            }
            catch (e) {
                void 0;
            }
        });
    }

    /**
     * @param {WsServerMessage<null>} msg
     */
    onRcvAlert = (msg) => {

    }

    /**
     * @param {WsServerMessage<Datum>} msg
     */
    onChanDiscovery = (msg) => {
        const chanListSelector = this.view.channelLog.listSelector;

        msg.data.forEach(x => {
            if (!GeelCore.runtime.scopeRuntimeVariable(x)) return;
            const friendlyValType = Datum.friendlyValType(x.value_type);
            const chanNameEl = `<span style="font-weight: bold">${x.channel}</span>`;
            const valInfoEl = `<span style="background-color: rgba(var(--rgb-app-green), 0.25)">&lt;${friendlyValType}&gt;</span>`
            chanListSelector?.appendItem(chanNameEl + ' ' + valInfoEl);
        });

        this.widgets.forEach(x => {
            const wSubs = this.widgetSubscriptions.get(x.id);
            if (wSubs == null || wSubs.size === 0) x.softStartWidgetIfNeeded();
        })
    }

    /**
     */
    onConnOpened = () => {
        this.pipeToEventLog('STAT', `[connection established]`);
    }

    /**
     * @param {string} error
     */
    onConnError = (error) => {
        this.pipeToEventLog('STAT', `[connection error: ${error}]`);
    }

    /**
     * @param {number} code
     * @param {string} reason
     */
    onConnClosed = (code, reason) => {
        this.pipeToEventLog('STAT', `[connection dropped: ${code} - ${reason || 'unknown disconnect'}]`);

        // Cancel all subscriptions (client side) if there are no active connections remaining
        if (this.telManager.stats.nActiveConns === 0)
            for (const sub of this.subscriptions.values()) sub.cancelSubscriptionIfNeeded();
    }
    //endregion

    //region Telemetry Widget Delegate
    /**
     * @param {BaseTelemetryWidgetController} telemetryWidget
     * @param {string} warning
     */
    telemetryWidgetDidEncounterWarning(telemetryWidget, warning) {
        if (warning) this.statusBar.addWarning(warning, telemetryWidget.id);
        else this.statusBar.removeWarning(telemetryWidget.id);
    }

    /**
     * @param {BaseTelemetryWidgetController} telemetryWidget
     * @param {string} error
     */
    telemetryWidgetDidEncounterError(telemetryWidget, error) {
        if (error) this.statusBar.addError(error, telemetryWidget.id);
        else this.statusBar.removeError(telemetryWidget.id);
    }

    /**
     * @param {BaseTelemetryWidgetController} telemetryWidget
     */
    telemetryWidgetShouldBeSaved(telemetryWidget) {

        HTTPClientAPI.updateWidget(this.project.name, this.instance.id, telemetryWidget.model)
            .onData(widget => {
                const barError = this.statusBar.removeError(telemetryWidget.id);
                const barWarning = this.statusBar.removeWarning(telemetryWidget.id);
                telemetryWidget.model = widget;  // may have a new id
                if (barError) this.statusBar.addError(barError, telemetryWidget.id);
                if (barWarning) this.statusBar.addError(barWarning, telemetryWidget.id);
            })
            .onError(err => {
                void 0;  // ignore for now
            })
    }

    /**
     * @param {BaseTelemetryWidgetController} telemetryWidget
     */
    telemetryWidgetShouldBeDeleted(telemetryWidget) {

        // Remove any warnings or errors that might pertain to this widget
        this.statusBar.removeWarning(telemetryWidget.id);
        this.statusBar.removeError(telemetryWidget.id);

        // Remove widget from layout
        this.view.usrBoard.removeCell(telemetryWidget.view);

        // Remove widget from widget list
        const widgetNo = this.widgets.indexOf(telemetryWidget);
        if (widgetNo >= 0) this.widgets.splice(widgetNo, 1);

        HTTPClientAPI.deleteWidget(this.project.name, this.instance.id, telemetryWidget.id);
    }

    /**
     * @param {BaseTelemetryWidgetController} telemetryWidget
     * @param {SubscriptionAdapter} subscriptionAdapter
     */
    telemetryWidgetDidRequestSubscription(telemetryWidget, subscriptionAdapter) {

        const sid = subscriptionAdapter.info.id;

        const subReq = new WsServerMessage(
            this.project.name,
            this.instance.id,
            WsServerMessage.API_OPCODE_SUBSCRIPTION
        )

        subReq.setSubscriptionInfo(subscriptionAdapter.info);
        this.subscriptions.set(sid, subscriptionAdapter);
        const currWidgetSubscriptions = this.widgetSubscriptions.get(telemetryWidget.id) ?? new Set();
        currWidgetSubscriptions.add(sid);
        this.widgetSubscriptions.set(telemetryWidget.id, currWidgetSubscriptions);

        this.telManager.send(subReq)
            .then(res => {
                this.pipeToEventLog('STAT', `[subscription started] [sid: ${sid}]`);
                subscriptionAdapter.setStatusReadout("READY");
            })
            .catch(err => {
                this.subscriptions.delete(sid);
                currWidgetSubscriptions.delete(sid);
                this.pipeToEventLog('STAT', `[subscription failed to start] [sid: ${sid}] [error: ${err}]`);
                subscriptionAdapter.setStatusReadout("CONN_ERROR");
            });

        subscriptionAdapter.setStatusReadout("CONNECTING...")
    }

    /**
     * @param {BaseTelemetryWidgetController} telemetryWidget
     * @param {SubscriptionAdapter} subscriptionAdapter
     */
    telemetryWidgetDidCancelSubscriptions(telemetryWidget) {
        const wSubs = this.widgetSubscriptions.get(telemetryWidget.id);
        if (!wSubs) return;

        for (const sid of wSubs) {
            const subscriptionAdapter = this.subscriptions.get(sid);
            if (!subscriptionAdapter) continue;

            const subReq = new WsServerMessage(
                this.project.name,
                this.instance.id,
                WsServerMessage.API_OPCODE_SUBSCRIPTION
            )

            subReq.setSubscriptionInfo({...subscriptionAdapter.info, canceled: true});

            // Del
            this.subscriptions.delete(sid);
            wSubs.delete(sid);
            subscriptionAdapter.setStatusReadout("TERMINATED", true);

            // Proceed to tell server to cancel subscription if there is a connection available
            if (this.telManager.stats.nActiveConns === 0) {
                this.pipeToEventLog('STAT', `[subscription canceled] [sid: ${sid}]`);
                return;
            }

            this.telManager.send(subReq)
                .then(res => {
                    this.pipeToEventLog('STAT', `[subscription dropped] [sid: ${sid}]`);
                })
                .catch(err => {
                    this.pipeToEventLog('STAT', `[subscription hanging] [sid: ${sid}] [error: ${err}]`);
                });
        }
    }
    //endregion

    //region Status Bar Delegate
    /**
     * @param statusBar {TelemetryStatusBarController}
     * @returns Promise<ServerWsMessage>|null
     */
    statusBarDidRequestPing(statusBar) {
        return this.telManager.send(
            new WsServerMessage(
                this.project.name,
                this.instance.id,
                WsServerMessage.API_OPCODE_PING
            ),
            statusBar.refreshRate
        )
    }

    /**
     * @param statusBar {TelemetryStatusBarController}
     * @returns TelemetryStatusBarConnectionInfo|null
     */
    statusBarDidRequestConnInfo(statusBar) {

        return {
            status: this.telManager.stats.nActiveConns > 0 ? 'Connected' : 'Disconnected',
            nActiveConns: this.telManager.stats.nActiveConns,
            nFailedConns: this.telManager.stats.nFailedConns,
            totalThroughputMb: this.telManager.stats.totalThroughputMb
        }
    }
    //endregion

    //region Tool Bar Delegate
    /**
     * @param toolBar {TelemetryToolBarController}
     * @param projName {string}
     */
    toolBarDidChangeProject(toolBar, projName) {

    }

    /**
     * @param toolBar {TelemetryToolBarController}
     * @param instName {string}
     */
    toolBarDidChangeInstance(toolBar, instName) {

    }

    /**
     * @param toolBar {TelemetryToolBarController}
     * @param widgetType {number}
     */
    toolBarDidSelectNewWidget(toolBar, widgetType) {

        const widgetPos = this.widgets.reduce((acc, curr) =>
            acc > curr.model.abs_pos ? acc : curr.model.abs_pos, 0);

        const widgetModel = new Widget(null, widgetType, '', [], 0,
            widgetPos, 0, '', {}, 1.0, 1.0, 0.5, new Date());

        const widgetController = this.createWidget(widgetModel);
        widgetController.delegate = this;
        this.widgets.push(widgetController);
        this.view.usrBoard.insertCell(widgetController.view, 0.5, 1.0, 0.5);
    }
    //endregion
}
