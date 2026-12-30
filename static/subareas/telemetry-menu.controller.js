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

import * as Reusables from '../reusables/__index__.js'
import {HTTPClientAPI} from "../api/http-client-api.js";
import * as SchemaObj from "../objs/__index__.js"
import {AccessKey} from "../objs/__index__.js"
import {SettingsManager} from "../core/settings-manager.js";
import {BaseViewController} from "../abc/base-view-controller.js";
import {TelemetryMenuView} from "./telemetry-menu.view.js";
import {AsciiBox} from "../reusables/__index__.js";

/**
 * @extends {BaseViewController<TelemetryMenuView>}
 */
export class TelemetryMenuController extends BaseViewController {

    /**
     * @type (HTMLElement}
     */
    icon;

    /**
     * @type (Reusables.ResizableView}
     */
    panel;

    /**
     * @type {string[]}
     */
    #directoryList;

    /**
     * @type {SchemaObj.Project|null}
     */
    #currProj;

    /**
     * @type {SchemaObj.Instance|null}
     */
    #currInst;

    /**
     * @type {SchemaObj.Project[]}
     */
    #currProjList;

    /**
     * @type {SchemaObj.Instance[]}
     */
    #currInstList;


    /**
     *
     * @constructor
     * @param {SchemaObj.Project|null} proj
     * @param {SchemaObj.Instance|null} inst
     */
    constructor(proj, inst) {
        super(TelemetryMenuView.new());
        this.#currProj = proj;
        this.#currInst = inst;
        this.#currProjList = [];
        this.#currInstList = [];

        this.#directoryList = ['Client Settings', 'Server Management', 'Info', 'Help'];
        if (proj) this.#directoryList.unshift('Project Management');

        this.view.classList.add('telemetry-menu');

        this.icon = AsciiBox.new();
        this.icon.classList.add('telemetry-menu__image');
        this.icon.scalingFactor = 1.6;
        this.view.appendChild(this.icon);
        this.icon.loadFromTextFile('../static/assets/ascii-logo.txt');

        this.panel = document.createElement('div'); //Reusables.ResizableView.new();
        this.panel.classList.add('telemetry-menu__panel');
        this.view.appendChild(this.panel);

        if (proj && inst) {
            this.icon.remove()
            this.panel.style.width = '80%';
        }
        else {
            this.panel.style.width = '50%';
        }
    }

    /**
     * Removes all current children from the panel
     */
    clearPanel() {

        // Method to get all the child elements of the panel while ignoring the resize handles
        const getPanelChildren = () => {
            return [...this.panel.children].filter(el => !el.classList.contains('resizable-view__resize-handle'));
        }

        while (getPanelChildren().length > 0)
            for (const child of getPanelChildren()) child.remove();

        // TODO: remove this garb
        this.panel.style.top = '0';
    }

    /**
     * Toggles between fullscreen panel (hides icon) and half screen panel (shares space equally with icon)
     * @param {boolean} isExpanded
     */
    toggleExpandPanel(isExpanded) {
        if (isExpanded) {
            this.icon.style.display = 'none';
            this.panel.style.width = '100%';
        }
        else {
            this.icon.style.display = 'block';
            this.panel.style.width = (this.#currProj && this.#currInst) ? '80%' : '50%';
        }
    }

    // region Directory Panel
    /**
     * Opens directory panel
     */
    showDirectoryPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const directoryListSelector = Reusables.ListSelector.new();
        directoryListSelector.classList.add('telemetry-menu__panel__settings-list');
        this.panel.appendChild(directoryListSelector);
        directoryListSelector.setLayoutType('vertical');
        directoryListSelector.setTitle('DIRECTORY');
        directoryListSelector.appendItems(this.#directoryList);
        directoryListSelector.setSelectionHandler((item, idx) => {
            if (item === 'Project Management') this.showDirectoryProjectManagementPanel();
            else if (item === 'Client Settings') this.showDirectoryClientSettingsPanel();
            else if (item === 'Server Management') this.showDirectoryServerManagementPanel();
            else if (item === 'Info') this.showDirectoryInfoPanel();
            else if (item === 'Help') this.showDirectoryHelpPanel();
        })

        if (!this.#currProj) {

            const returnButton = Reusables.Button.new('RETURN TO PROJECT SELECTION');
            returnButton.classList.add('telemetry-menu__panel__button');
            returnButton.style.position = 'absolute';
            returnButton.style.right = 'var(--app-padding)';
            returnButton.style.bottom = 'var(--app-padding)';
            this.panel.appendChild(returnButton);
            returnButton.setOnClickHandler(() => this.showSelectProjectPanel())
        }
        else if (!this.#currInst) {

            const returnButton = Reusables.Button.new('RETURN TO INSTANCE SELECTION');
            returnButton.classList.add('telemetry-menu__panel__button');
            returnButton.style.position = 'absolute';
            returnButton.style.right = 'var(--app-padding)';
            returnButton.style.bottom = 'var(--app-padding)';
            this.panel.appendChild(returnButton);
            returnButton.setOnClickHandler(() => this.showInstanceSelectionPanel())
        }
    }
    // endregion

    // region Select Project Panel
    /**
     * Opens the select project panel
     */
    showSelectProjectPanel() {
        this.clearPanel();
        this.panel.style.padding = 'var(--app-padding)';
        this.panel.style.overflowY = 'auto';
        // TODO: remove this garb
        this.panel.style.top = 'calc(var(--app-padding) * 2)';


        const welcMsg = document.createElement('p');
        welcMsg.classList.add('telemetry-menu__panel__item');
        welcMsg.textContent = 'Welcome to Green Eyes. Select a project below to get started:';
        this.panel.appendChild(welcMsg);

        const projListSelector = Reusables.ListSelector.new();
        projListSelector.classList.add('telemetry-menu__panel__proj-list');
        this.panel.appendChild(projListSelector);
        projListSelector.setLayoutType('grid');
        projListSelector.setSelectionHandler((item, idx) => {
            // TODO: navigate to project url here
            this.#currProj = this.#currProjList[idx];
            window.location.href = `${window.location.origin}/projects/${this.#currProj.name}/menu`
            // this.showInstanceSelectionPanel();
        });

        const projListSelectorMsg = document.createElement('p');
        projListSelectorMsg.style.paddingLeft = 'var(--app-padding)';
        projListSelectorMsg.style.fontStyle = 'italic';
        projListSelectorMsg.textContent = '(NO PROJECTS FOUND)';

        // Fetch projects under this server and update the project list selector items
        projListSelector.showLoadingIndicator();
        HTTPClientAPI.getProjects(null, {order_by: 'name'})
            .onData(projects => {
                projListSelector.hideLoadingIndicator();
                this.#currProjList = projects;
                if (projects.length === 0) projListSelector.appendChild(projListSelectorMsg);
                else projListSelector.appendItems(projects.map(p => p.name));
            })
            .onError((errMsg, errCode) => {
                projListSelector.hideLoadingIndicator();
                projListSelectorMsg.style.color = 'var(--destructive-color)';
                projListSelectorMsg.textContent = `(${errCode ? errCode + ' - ' : ''}${errMsg})`;
                projListSelector.appendChild(projListSelectorMsg);
            });

        const welcMsg2 = document.createElement('p');
        welcMsg2.classList.add('telemetry-menu__panel__item');
        welcMsg2.textContent = 'OR';
        this.panel.appendChild(welcMsg2);

        const createProjButton = Reusables.Button.new('CREATE NEW PROJECT');
        createProjButton.classList.add('telemetry-menu__panel__button');
        this.panel.appendChild(createProjButton);
        createProjButton.setOnClickHandler(() => this.showCreateProjectPanel())

        const settingsButton = Reusables.Button.new('GO TO SETTINGS');
        settingsButton.classList.add('telemetry-menu__panel__button');
        this.panel.appendChild(settingsButton);
        settingsButton.setOnClickHandler(() => this.showDirectoryPanel())
    }
    // endregion

    // region Select Instance Panel
    /**
     * Opens the select instance panel
     */
    showInstanceSelectionPanel() {
        this.clearPanel();
        this.panel.style.padding = 'var(--app-padding)';
        this.panel.style.overflowY = 'auto';
        // TODO: remove this garb
        this.panel.style.top = 'calc(var(--app-padding) * 2)';


        const instructionMsg = document.createElement('p');
        instructionMsg.classList.add('telemetry-menu__panel__item');
        instructionMsg.style.marginTop = 'var(--app-padding)';
        instructionMsg.textContent = 'Select an instance below to view an existing instance under this project:';
        this.panel.appendChild(instructionMsg);

        const instListSelector = Reusables.ListSelector.new();
        instListSelector.classList.add('telemetry-menu__panel__proj-list');
        this.panel.appendChild(instListSelector);
        instListSelector.setLayoutType('grid');
        instListSelector.setSelectionHandler((item, idx) => {
            // TODO: navigate to instance page
            this.#currInst = this.#currInstList[idx];
            window.location.href = `${window.location.origin}/projects/${this.#currProj.name}/instances/${this.#currInst.id}/telemetry`
            // this.showDirectoryPanel();
        });

        const instListSelectorMsg = document.createElement('p');
        instListSelectorMsg.style.paddingLeft = 'var(--app-padding)';
        instListSelectorMsg.style.fontStyle = 'italic';
        instListSelectorMsg.textContent = '(NO INSTANCES FOUND)';

        // Fetch the instances under the current project and update the instance list selector items
        instListSelector.showLoadingIndicator();
        HTTPClientAPI.getInstances(this.#currProj?.name, null, {order_by: 'name'})
            .onData(instances => {
                instListSelector.hideLoadingIndicator();
                this.#currInstList = instances;
                if (instances.length === 0) instListSelector.appendChild(instListSelectorMsg);
                else instListSelector.appendItems(instances.map(i => `${i.name}(${i.iteration})`));
            })
            .onError((errMsg, errCode) => {
                instListSelector.hideLoadingIndicator();
                instListSelectorMsg.style.color = 'var(--destructive-color)';
                instListSelectorMsg.textContent = `(${errCode ? errCode + ' - ' : ''}${errMsg})`;
                instListSelector.appendChild(instListSelectorMsg);
            });

        const welcMsg2 = document.createElement('p');
        welcMsg2.classList.add('telemetry-menu__panel__item');
        welcMsg2.textContent = 'OR';
        this.panel.appendChild(welcMsg2);

        const createInstButton = Reusables.Button.new('LAUNCH NEW INSTANCE');
        createInstButton.classList.add('telemetry-menu__panel__button');
        this.panel.appendChild(createInstButton);
        createInstButton.setOnClickHandler(() => this.showCreateInstancePanel())

        const settingsButton = Reusables.Button.new('GO TO SETTINGS');
        settingsButton.classList.add('telemetry-menu__panel__button');
        this.panel.appendChild(settingsButton);
        settingsButton.setOnClickHandler(() => this.showDirectoryPanel())
    }
    // endregion

    // region Create Project Panel
    /**
     * Opens the create project panel
     */
    showCreateProjectPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';


        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle('NEW PROJECT');
        promptView.setOnCloseHandler(() => { this.showSelectProjectPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this))

        promptView.oldPrompt('Enter new project name', (function nameProj (projName) {
            const newProj = new SchemaObj.Project(null, projName.trim(), null);

            HTTPClientAPI.createProject(newProj)
                .onData(newProj => {
                    promptView.setTitle(`NEW PROJECT (${newProj.name})`);

                    const openProjQuestion = 'Would you like to open this project now? (y/n)';
                    promptView.oldPrompt(openProjQuestion, (function openProj(input) {

                        if (input.toLowerCase() === 'y') {
                            window.location.href = `${window.location.origin}/projects/${this.#currProj.name}/menu`
                            this.#currProj = newProj;
                        }
                        else if (input.toLowerCase() === 'n') promptView.close();
                        else return[`Invalid response, please try again. ${openProjQuestion}`, openProj.bind(this)];

                    }).bind(this))
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to create new project: ${msg}`);

                    const retryQuestion = 'Would you like to retry creating this project? (y/n)';
                    promptView.oldPrompt(retryQuestion, (function retryNameProj(input) {

                        if (input.toLowerCase() === 'y') nameProj.bind(this)(projName);
                        else if (input.toLowerCase() === 'n') return ['Enter new project name', nameProj.bind(this)]
                        else  return [`Invalid response, please try again. ${retryQuestion}`, retryNameProj.bind(this)];

                    }).bind(this))
                })
        }).bind(this))
    }
    // endregion

    // region Create Instance Panel
    /**
     * Opens the create instance panel
     */
    showCreateInstancePanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle('NEW INSTANCE')
        promptView.setOnCloseHandler(() => { this.showInstanceSelectionPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this))

        promptView.oldPrompt('Enter new instance name', (function nameInst (instName) {
            const persistentPromptMsg = 'A persistent instance is an instance that will not be deleted if an ' +
                'instance with the  same name is created under the same project. Would you like this to be a ' +
                'persistent instance? (y/n)';

            return [persistentPromptMsg, (function setPersistentInst (isPersistent) {

                if (isPersistent.toLowerCase() !== 'y' && isPersistent.toLowerCase() !== 'n')
                    return[`Invalid response, please try again. ${persistentPromptMsg}`, setPersistentInst.bind(this)];

                const newInst = new SchemaObj.Instance(
                    null, instName.trim(), null, isPersistent.toLowerCase() === 'y',
                    false, null
                );

                HTTPClientAPI.createInstance(this.#currProj.name, newInst)
                    .onData(newInst => {
                        promptView.setTitle(`NEW INSTANCE (${newInst.name})`);

                        const openInstQuestion = 'Would you like to launch this instance now? (y/n)';
                        promptView.oldPrompt(openInstQuestion, (function launchInst(input) {

                            // TODO: navigate to instance url
                            if (input.toLowerCase() === 'y') {
                                window.location.href = `${window.location.origin}/projects/${this.#currProj.name}/instances/${newInst.id}/telemetry`
                            }
                            else if (input.toLowerCase() === 'n') promptView.close();
                            else return[`Invalid response, please try again. ${openInstQuestion}`, launchInst.bind(this)];
                        }).bind(this))
                    })
                    .onError((msg, code) => {
                        promptView.writeError(`Encountered error while trying to create new project: ${msg}`);

                        const retryQuestion = 'Would you like to retry creating this instance? (y/n)';
                        promptView.oldPrompt(retryQuestion, (function retryNameInst(input) {

                            if (input.toLowerCase() === 'y') setPersistentInst.bind(this)(isPersistent);
                            else if (input.toLowerCase() === 'n') return ['Enter new instance name', nameInst.bind(this)];
                            else return [`Invalid response, please try again. ${retryQuestion}`, retryNameInst.bind(this)];
                        }).bind(this))
                    })
            }).bind(this)]
        }).bind(this))
    }
    // endregion

    // region Delete Project Panel
    /**
     * Opens the delete project panel
     * @param {() => void} returnPanelCall
     * @param {string} proj
     */
    showDeleteProjectPanel(proj, returnPanelCall) {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';


        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle(`DELETE PROJECT (${proj})`);
        promptView.setOnCloseHandler(() => { returnPanelCall(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        promptView.writeWarning("WARNING: you are about to delete this project, all of the instances under" +
            " this project, and any telemetry data collected under this project's instances. This action cannot" +
            " be undone");

        const deleteProjQuestion = 'Are you sure you want to delete this project? (y/n)';

        promptView.oldPrompt(deleteProjQuestion, (function deleteProj (shouldDeleteProj) {

            if (shouldDeleteProj.toLowerCase() === 'n') {
                promptView.close();
                return;
            }
            else if (shouldDeleteProj.toLowerCase() !== 'y')
                return[`Invalid response, please try again. ${deleteProjQuestion}`, deleteProj.bind(this)];

            HTTPClientAPI.deleteProject(proj)
                .onData(_ => {
                    promptView.writeInfo(`Project, '${proj}' has successfully been deleted`)
                    promptView.writeInfo(`This window can now be closed`)
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to delete project: ${msg}`);

                    const retryQuestion = 'Would you like to retry deleting this project? (y/n)';
                    promptView.oldPrompt(retryQuestion, (function retryDeleteProj(input) {

                        if (input.toLowerCase() === 'y') deleteProj.bind(this)(proj);
                        else if (input.toLowerCase() === 'n') promptView.close();
                        else  return [`Invalid response, please try again. ${retryQuestion}`, retryDeleteProj.bind(this)];

                    }).bind(this))
                })
        }).bind(this))
    }
    // endregion

    // region Delete Instance Panel
    /**
     * Opens the delete instance panel
     * @param {string} proj
     * @param {number} instId
     * @param {string} instName
     * @param {() => void} returnPanelCall
     */
    showDeleteInstancePanel(proj, instId, instName, returnPanelCall) {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';


        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle(`DELETE INSTANCE (${instName})`);
        promptView.setOnCloseHandler(() => { returnPanelCall(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        promptView.writeWarning('WARNING: you are about to delete this instance, and any telemetry data' +
            ' collected under it. This action cannot be undone');

        const deleteInstQuestion = 'Are you sure you want to delete this instance? (y/n)';

        promptView.oldPrompt(deleteInstQuestion, (function deleteInst (shouldDeleteInst) {

            if (shouldDeleteInst.toLowerCase() === 'n') {
                promptView.close();
                return;
            }
            else if (shouldDeleteInst.toLowerCase() !== 'y')
                return[`Invalid response, please try again. ${deleteInstQuestion}`, deleteInst.bind(this)];

            HTTPClientAPI.deleteInstance(proj, instId)
                .onData(_ => {
                    promptView.writeInfo(`Instance, '${instName}' has successfully been deleted`)
                    promptView.writeInfo(`This window can now be closed`)
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to delete instance: ${msg}`);

                    const retryQuestion = 'Would you like to retry deleting this instance? (y/n)';
                    promptView.oldPrompt(retryQuestion, (function retryDeleteInst(input) {

                        if (input.toLowerCase() === 'y') deleteInst.bind(this)(instId);
                        else if (input.toLowerCase() === 'n') promptView.close();
                        else  return [`Invalid response, please try again. ${retryQuestion}`, retryDeleteInst.bind(this)];

                    }).bind(this))
                })
        }).bind(this))
    }
    // endregion

    // region Directory - Project Management Panel
    /**
     * Opens the Directory > Project Management panel
     * @param {string} proj
     */
    showDirectoryProjectManagementPanel(proj) {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';


        const tabView = Reusables.TabView.new();
        tabView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(tabView);
        tabView.setTitle(`DIRECTORY  >  PROJECT MANAGEMENT (${proj})`);
        tabView.setOnCloseHandler(() => { this.showDirectoryPanel(); this.toggleExpandPanel(false);});
        tabView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        // region Share
        const shareSectHeading = document.createElement('h4');
        shareSectHeading.classList.add('telemetry-menu__panel__item');
        shareSectHeading.style.marginBottom = 'var(--app-padding)';
        shareSectHeading.textContent = 'SHARE';
        tabView.contentView.appendChild(shareSectHeading);

        const shareMsg = document.createElement('p');
        shareMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        shareMsg.textContent = 'Create a link to share this project with others (this link will only work on other' +
            ' devices if server visibility is public):';
        tabView.contentView.appendChild(shareMsg);

        const shareButtonText = 'GENERATE SHARE LINK';
        const shareButton = Reusables.Button.new(shareButtonText);
        shareButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        shareButton.style.display = 'block';
        shareButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        shareButton.style.marginBottom = 'calc(var(--app-padding) * 2)';
        tabView.contentView.appendChild(shareButton);
        shareButton.setOnClickHandler(() => {
            shareButton.showLoadingIndicator();

            HTTPClientAPI.generateShareToken(proj)
                .onData(token => {
                    shareButton.hideLoadingIndicator();
                    tabView.querySelector('.telemetry-menu__panel__item--share-proj-err-text')?.remove()

                    const shareUrl = `${window.location.origin}/projects/${proj}?access_token=${token}`;
                    const copyLinkContainer = Reusables.CopyTextContainer.new();
                    copyLinkContainer.classList.add(
                        'telemetry-menu__panel__button',
                        'telemetry-menu__panel__item--indented'
                    );
                    copyLinkContainer.style.marginLeft = 'calc(var(--app-padding) * 3)';
                    copyLinkContainer.style.marginBottom = 'var(--app-padding)';
                    tabView.contentView.insertBefore(copyLinkContainer, shareButton);
                    copyLinkContainer.setTitle('Project Share Link:')
                    copyLinkContainer.setText(shareUrl);
                    shareButton.remove();
                    shareMsg.remove();
                })
                .onError((msg, code) => {
                    shareButton.hideLoadingIndicator();
                    tabView.querySelector('.telemetry-menu__panel__item--share-proj-err-text')?.remove()

                    const errText = `Unable to create share link for project. Reason: ${msg}`;
                    const errMsgEl = document.createElement('p');
                    errMsgEl.classList.add(
                        'telemetry-menu__panel__item',
                        'telemetry-menu__panel__item--indented',
                        'telemetry-menu__panel__item--share-proj-err-text'
                    );
                    errMsgEl.style.color = 'var(--destructive-color)';
                    errMsgEl.textContent = errText;
                    tabView.contentView.insertBefore(errMsgEl, shareButton);
                })
        });
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Disk Memory Usage
        const diskMemorySectHeading = document.createElement('h4');
        diskMemorySectHeading.classList.add('telemetry-menu__panel__item');
        diskMemorySectHeading.style.marginBottom = 'var(--app-padding)';
        diskMemorySectHeading.textContent = 'DISK MEMORY';
        tabView.contentView.appendChild(diskMemorySectHeading);

        const memoryTableMsg = document.createElement('p');
        memoryTableMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        memoryTableMsg.textContent = 'Project disk memory usage overview:';
        tabView.contentView.appendChild(memoryTableMsg);

        const memoryTable = Reusables.TableView.new();
        const memoryTableHeaders = ['Instances Count', 'Total Space Used (MiB)'];
        memoryTable.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(memoryTable);
        memoryTable.setHeaders(memoryTableHeaders);
        memoryTable.showLoadingIndicator();

        const memoryBreakoutTableMsg = document.createElement('p');
        memoryBreakoutTableMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        memoryBreakoutTableMsg.textContent = 'Disk memory usage breakdown by project instances:';
        tabView.contentView.appendChild(memoryBreakoutTableMsg);

        const memoryBreakoutTable = Reusables.TableView.new();
        const memoryBreakoutTableHeaders = ['Instance', 'Size (MiB)'];
        memoryBreakoutTable.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(memoryBreakoutTable);
        memoryBreakoutTable.setHeaders(memoryBreakoutTableHeaders);
        memoryBreakoutTable
            .addRowAction('DELETE', true, (data, index, action) =>
                this.showDeleteInstancePanel(proj, data[2], data[0], this.showDirectoryProjectManagementPanel.bind(this, proj)));

        memoryBreakoutTable.showLoadingIndicator();

        HTTPClientAPI.getDiskUsage({deleted: false, project: proj}, {order_by: "name"})
            .onData(data => {
                memoryTable.hideLoadingIndicator();
                memoryBreakoutTable.hideLoadingIndicator();

                data.projects.forEach(p => memoryTable.addRow([p.instances, p.size_bytes / 1024 / 1024]));

                data.instances.forEach(i => memoryBreakoutTable
                    .addRow([i.instance_name, i.size_bytes / 1024 / 1024, i.instance_id]));

            })
            .onError((err, code) => {
                memoryTable.hideLoadingIndicator();
                memoryBreakoutTable.hideLoadingIndicator();

                [memoryTable, memoryBreakoutTable].forEach(table => {

                    const errMsg = document.createElement('p');
                    errMsg.style.color = 'var(--destructive-color)';
                    errMsg.textContent = `(Failed to load disk memory usage data for project. Reason: ${err})`;
                    table.appendChild(errMsg)
                })
            })
        //endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Other
        const otherSectHeading = document.createElement('h4');
        otherSectHeading.classList.add('telemetry-menu__panel__item');
        otherSectHeading.style.marginBottom = 'var(--app-padding)';
        otherSectHeading.textContent = 'OTHER';
        tabView.contentView.appendChild(otherSectHeading);

        const deleteProjMsg = document.createElement('p');
        deleteProjMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        deleteProjMsg.textContent = 'Delete this project:';
        tabView.contentView.appendChild(deleteProjMsg);

        const deleteProjButton = Reusables.Button.new('DELETE PROJECT', 'caution');
        deleteProjButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        deleteProjButton.style.display = 'block';
        deleteProjButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        deleteProjButton.style.marginBottom = 'calc(var(--app-padding) * 2)';
        tabView.contentView.appendChild(deleteProjButton);
        deleteProjButton.setOnClickHandler(() =>
            this.showDeleteProjectPanel(proj, this.showDirectoryProjectManagementPanel.bind(this, proj)));
        // endregion


    }
    // endregion

    // region Directory - Client Settings Panel
    /**
     * Opens the Directory > Client Settings Panel
     */
    showDirectoryClientSettingsPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const tabView = Reusables.TabView.new();
        tabView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(tabView);
        tabView.setTitle('DIRECTORY > CLIENT SETTINGS')
        tabView.setOnCloseHandler(() => { this.showDirectoryPanel(); this.toggleExpandPanel(false);});
        tabView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        // region Authorization
        const authSectHeading = document.createElement('h4');
        authSectHeading.classList.add('telemetry-menu__panel__item');
        authSectHeading.style.marginBottom = 'var(--app-padding)';
        authSectHeading.textContent = 'AUTHORIZATION';
        tabView.contentView.appendChild(authSectHeading);

        const activeAuthTable = Reusables.TableView.new('horizontal', 'borderless');
        activeAuthTable.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        activeAuthTable.style.border = '1px solid var(--app-green)';
        activeAuthTable.style.marginLeft = 'calc(var(--app-padding) * 3)';
        activeAuthTable.style.marginBottom = 'var(--app-padding)';
        activeAuthTable.style.textAlign = 'left';

        if (SettingsManager.accessKey) {

            const key = SettingsManager.accessKey;
            const activeKeyTableHeaders = ['Active Access Key:', ' ', ' ', ' '];
            const activeKeyTableFooters = ['(name)', '(role)', '(project scope)', '(expires)'];
            tabView.contentView.appendChild(activeAuthTable);
            activeAuthTable.setHeaders(activeKeyTableHeaders);
            activeAuthTable.addRow([key.name, key.roleFriendly, key.projectScopeFriendly, key.expiresFriendly]);
            activeAuthTable.addRow(activeKeyTableFooters);

            const keyIsExpired = key.expires ? key.expires < new Date() : false;
            if (keyIsExpired) {
                activeAuthTable.setHasError(true);
                activeAuthTable.style.borderColor = 'var(--destructive-color)';
                activeAuthTable.addRow(['--THIS ACCESS KEY HAS EXPIRED--']);
            }
            else {
                HTTPClientAPI.echoDecodedToken(SettingsManager.refreshToken)
                    .onError((msg, code) => {
                        if (code === 401 || code === 400) {
                            activeAuthTable.setHasWarning(true);
                            activeAuthTable.style.borderColor = 'var(--warning-color)';
                            activeAuthTable.addRow(['--ACCESS KEY RE-ENTRY REQUIRED--'])
                        }
                    })
            }

            const revokeAuthMsg = document.createElement('p');
            revokeAuthMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
            revokeAuthMsg.textContent = 'Revoke client authorization status:';
            tabView.contentView.appendChild(revokeAuthMsg);

            const revokeAuthButton = Reusables.Button.new('FORGET ACCESS KEY');
            revokeAuthButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
            revokeAuthButton.style.display = 'block';
            revokeAuthButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
            tabView.contentView.appendChild(revokeAuthButton);
            revokeAuthButton.setOnClickHandler(() => {

                if (SettingsManager.accessToken) HTTPClientAPI.unauthenticate(SettingsManager.accessToken)
                if (SettingsManager.refreshToken) HTTPClientAPI.unauthenticate(SettingsManager.refreshToken)
                SettingsManager.accessKey = null;
                SettingsManager.accessToken = null;
                SettingsManager.refreshToken = null;
                this.showDirectoryClientSettingsPanel();
            })
        }
        else if (SettingsManager.accessToken) {

            const token = SettingsManager.accessToken;
            const activeTokenTableHeaders = ['Active Access Token:'];
            activeAuthTable.style.wordBreak = 'break-word';
            tabView.contentView.appendChild(activeAuthTable);
            activeAuthTable.setHeaders(activeTokenTableHeaders);
            activeAuthTable.addRow([token]);
            activeAuthTable.showLoadingIndicator();

            HTTPClientAPI.echoDecodedToken(token)
                .onData(data => {
                    activeAuthTable.hideLoadingIndicator();

                    const notAKey = new AccessKey(
                        null,
                        data.sub,
                        data.user_claims.role,
                        data.user_claims.project_scope,
                        '',
                        data.exp ? new Date(data.exp * 1000) : null,
                        null
                    );

                    activeAuthTable.addRow([
                        notAKey.name
                        + ' | ' + notAKey.roleFriendly
                        + ' | ' + notAKey.projectScopeFriendly
                        + ' | ' + notAKey.expiresFriendly
                    ]);

                })
                .onError((err, code) => {
                    activeAuthTable.hideLoadingIndicator();

                    if (code === 401) {
                        activeAuthTable.setHasError(true);
                        activeAuthTable.style.borderColor = 'var(--destructive-color)';
                        activeAuthTable.addRow(['--THIS ACCESS TOKEN IS INVALID--']);
                    }
                })
        }

        const addAuthMsg = document.createElement('p');
        addAuthMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(addAuthMsg);

        if (SettingsManager.accessKey) addAuthMsg.textContent = 'Reset client authorization status:';
        else if (SettingsManager.accessToken) addAuthMsg.textContent = 'Reset client authorization status:';
        else addAuthMsg.textContent = 'Add client authorization status:'

        const addAuthButton = Reusables.Button.new('ENTER ACCESS KEY');
        addAuthButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        addAuthButton.style.display = 'block';
        addAuthButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        addAuthButton.style.marginBottom = 'calc(var(--app-padding) * 2)';
        tabView.contentView.appendChild(addAuthButton);
        addAuthButton.setOnClickHandler(() => this.showEnterAccessKeyPanel())
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Appearance
        const appearanceSectHeading = document.createElement('h4');
        appearanceSectHeading.classList.add('telemetry-menu__panel__item');
        appearanceSectHeading.style.marginBottom = 'var(--app-padding)';
        appearanceSectHeading.textContent = 'APPEARANCE';
        tabView.contentView.appendChild(appearanceSectHeading);

        const colorSchemeMsg = document.createElement('p');
        colorSchemeMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        colorSchemeMsg.textContent = 'Adjust color scheme (if you must):';
        tabView.contentView.appendChild(colorSchemeMsg);

        const colorSchemeDds = Reusables.DropDownSelector.new();
        colorSchemeDds.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(colorSchemeDds);
        colorSchemeDds.setTitle('COLOR SCHEME');
        colorSchemeDds.setItems(SettingsManager.ColorScheme.enumerated().map(x => x.displayName));
        colorSchemeDds.setSelectedIndex(SettingsManager.colorScheme.order);
        colorSchemeDds.setSelectionHandler((item, idx) => {
            SettingsManager.colorScheme = SettingsManager.ColorScheme.atIndex(idx);
        })

        const fontSizeMsg = document.createElement('p');
        fontSizeMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        fontSizeMsg.textContent = 'Adjust font size:';
        tabView.contentView.appendChild(fontSizeMsg);

        const fontSizeDds = Reusables.DropDownSelector.new();
        fontSizeDds.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(fontSizeDds);
        fontSizeDds.setTitle('FONT SIZE');
        fontSizeDds.setItems(SettingsManager.FontSize.enumerated().map(x => x.displayName));
        fontSizeDds.setSelectedIndex(SettingsManager.fontSize.order);
        fontSizeDds.setSelectionHandler((item, idx) => {
            SettingsManager.fontSize = SettingsManager.FontSize.atIndex(idx);
        })
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Memory
        const memorySectHeading = document.createElement('h4');
        memorySectHeading.classList.add('telemetry-menu__panel__item');
        memorySectHeading.style.marginBottom = 'var(--app-padding)';
        memorySectHeading.textContent = 'VOLATILE MEMORY';
        tabView.contentView.appendChild(memorySectHeading);

        const teleBufferMsg = document.createElement('p');
        teleBufferMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        teleBufferMsg.textContent = 'Adjust the max amount of memory allowed to be used in the client for' +
            ' buffering telemetry data (value is capped by browser/environment settings):';
        tabView.contentView.appendChild(teleBufferMsg);

        const teleBufferInput = Reusables.InputField.new();
        teleBufferInput.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(teleBufferInput);
        teleBufferInput.setTitle('TELEMETRY DATA BUFFER SIZE (KB)');
        teleBufferInput.setFieldValue(SettingsManager.telemetryDataBufferSize.toString());
        teleBufferInput.setOnValueUpdatedHandler((newVal) => {
            if (/^[0-9]+$/.test(newVal) === false)
                return 'Input must be a valid, non-negative integer';
            SettingsManager.telemetryDataBufferSize = parseInt(newVal);
        })

        const eventLogBufferMsg = document.createElement('p');
        eventLogBufferMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        eventLogBufferMsg.textContent = 'Adjust the max amount of memory allowed to be used in the client for' +
            ' storing data in the event log (value is capped by browser/environment settings):';
        tabView.contentView.appendChild(eventLogBufferMsg);

        const eventLogBufferInput = Reusables.InputField.new();
        eventLogBufferInput.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(eventLogBufferInput);
        eventLogBufferInput.setTitle('EVENT LOG BUFFER SIZE (KB)');
        eventLogBufferInput.setFieldValue(SettingsManager.eventLogBufferSize.toString());
        eventLogBufferInput.setOnValueUpdatedHandler((newVal) => {
            if (/^[0-9]+$/.test(newVal) === false)
                return 'Input must be a valid, non-negative integer';
            SettingsManager.eventLogBufferSize = parseInt(newVal);
        })
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Networking
        const networkingSectHeading = document.createElement('h4');
        networkingSectHeading.classList.add('telemetry-menu__panel__item');
        networkingSectHeading.style.marginBottom = 'var(--app-padding)';
        networkingSectHeading.textContent = 'NETWORKING';
        tabView.contentView.appendChild(networkingSectHeading);

        const wsConnsMsg = document.createElement('p');
        wsConnsMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        wsConnsMsg.textContent = 'Adjust the number of WebSocket connections used by the client ' +
            '(note: one WebSocket connection is usually more than enough for most purposes, but if you are handling' +
            ' large amounts of data, and you are noticing some latency with incoming data, you may try increasing ' +
            'this number to increase data throughput to the client. ' +
            'Also note that if this number exceeds the max amount of connections allowed by the browser/environment,' +
            ' the number of connections opened over the max limit will fail safely):';
        tabView.contentView.appendChild(wsConnsMsg);

        const wsConnsInput = Reusables.InputField.new();
        wsConnsInput.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(wsConnsInput);
        wsConnsInput.setTitle('NUMBER OF WEBSOCKET CONNECTIONS');
        wsConnsInput.setFieldValue(SettingsManager.nWebsocketConns.toString());
        wsConnsInput.setOnValueUpdatedHandler((newVal) => {
            if (/^[0-9]+$/.test(newVal) === false)
                return 'Input must be a valid, non-negative integer';
            SettingsManager.nWebsocketConns = parseInt(newVal);
        })
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Other
        const otherSectHeading = document.createElement('h4');
        otherSectHeading.classList.add('telemetry-menu__panel__item');
        otherSectHeading.style.marginBottom = 'var(--app-padding)';
        otherSectHeading.textContent = 'OTHER';
        tabView.contentView.appendChild(otherSectHeading);

        const restoreSettingsMsg = document.createElement('p');
        restoreSettingsMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        restoreSettingsMsg.textContent = 'Clear client settings cache and restore default client settings:';
        tabView.contentView.appendChild(restoreSettingsMsg);

        const restoreSettingsButton = Reusables.Button.new('RESTORE DEFAULT CLIENT SETTINGS');
        restoreSettingsButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        restoreSettingsButton.style.display = 'block';
        restoreSettingsButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        restoreSettingsButton.style.marginBottom = 'calc(var(--app-padding) * 2)'
        tabView.contentView.appendChild(restoreSettingsButton);
        restoreSettingsButton.setOnClickHandler(() => {
            SettingsManager.clear();

            // Apply default appearance settings
            SettingsManager.colorScheme = SettingsManager.colorScheme;
            SettingsManager.fontSize = SettingsManager.fontSize;
            this.showDirectoryClientSettingsPanel();
        })
        // endregion
    }
    // endregion

    // region Directory - Server Management Panel
    /**
     * Opens the Directory > Server Management panel
     */
    showDirectoryServerManagementPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const tabView = Reusables.TabView.new();
        tabView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(tabView);
        tabView.setTitle('DIRECTORY > SERVER MANAGEMENT')
        tabView.setOnCloseHandler(() => { this.showDirectoryPanel(); this.toggleExpandPanel(false);});
        tabView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        // region Server Info
        const serverInfoMsg = document.createElement('h4');
        serverInfoMsg.classList.add('telemetry-menu__panel__item');
        serverInfoMsg.style.marginBottom = 'var(--app-padding)';
        serverInfoMsg.textContent = 'SERVER INFO';
        tabView.contentView.appendChild(serverInfoMsg);

        const serverInfoTable = Reusables.TableView.new('vertical', 'borderless');
        const serverInfoTableHeaders = ['PARAM', 'VALUE'];
        serverInfoTable.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(serverInfoTable);
        serverInfoTable.showLoadingIndicator();

        // Fetch server info
        HTTPClientAPI.getServerInfo()
            .onData((data, res) => {
                serverInfoTable.hideLoadingIndicator();

                serverInfoTable.setRows([
                    ['Web Server:', data.web_server ?? res.headers.get('Server')],
                    ['Visibility:', data.visibility],
                    ['Authorization Required:', data.authorization_required],
                    ['Bind IP Address:', data.bind_ip_address],
                    ['Bind Port:', data.bind_port],
                    ['Private IP Address:', data.private_ip_address],
                    ['Public IP Address:', data.public_ip_address],
                    ['SQLite Version:', data.sqlite_version],
                    ['Python Version:', data.python_version],
                    ['Disk Storage Location:', data.disk_storage_location]
                ])
            })
            .onError((err, code) => {
                serverInfoTable.hideLoadingIndicator();

                const errMsg = document.createElement('p');
                errMsg.style.color = 'var(--destructive-color)';
                errMsg.textContent = `(Failed to fetch server info. Reason: ${err})`;
                serverInfoTable.appendChild(errMsg);
            })
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Disk Memory
        const diskMemorySectHeading = document.createElement('h4');
        diskMemorySectHeading.classList.add('telemetry-menu__panel__item');
        diskMemorySectHeading.style.marginBottom = 'var(--app-padding)';
        diskMemorySectHeading.textContent = 'DISK MEMORY';
        tabView.contentView.appendChild(diskMemorySectHeading);

        const memoryUsageTotalsMsg = document.createElement('p');
        memoryUsageTotalsMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        memoryUsageTotalsMsg.textContent = 'Overview of disk memory usage:';
        tabView.contentView.appendChild(memoryUsageTotalsMsg);

        const memoryUsageTotalsTable = Reusables.TableView.new();
        const memoryUsageTotalsTableHeaders = ['Project Count', 'Instances Count', 'Total Space Used (MiB)'];
        memoryUsageTotalsTable.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(memoryUsageTotalsTable);
        memoryUsageTotalsTable.setHeaders(memoryUsageTotalsTableHeaders);
        memoryUsageTotalsTable.showLoadingIndicator();

        const memoryUsageBreakoutMsg = document.createElement('p');
        memoryUsageBreakoutMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        memoryUsageBreakoutMsg.textContent = 'Disk memory usage breakdown by project:';
        tabView.contentView.appendChild(memoryUsageBreakoutMsg);

        const memoryUsageBreakoutTable = Reusables.TableView.new();
        const memoryUsageBreakoutTableHeaders = ['Project', 'Number of Instances', 'Size (MiB)'];
        memoryUsageBreakoutTable.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(memoryUsageBreakoutTable);
        memoryUsageBreakoutTable.setHeaders(memoryUsageBreakoutTableHeaders);
        memoryUsageBreakoutTable
            .addRowAction('MANAGE', false, (data, index, action) =>
                this.showDirectoryProjectManagementPanel(data['Project']))
        memoryUsageBreakoutTable
            .addRowAction('DELETE', true, (data, index, action) =>
                this.showDeleteProjectPanel(data['Project'], this.showDirectoryServerManagementPanel.bind(this)));

        memoryUsageBreakoutTable.showLoadingIndicator();

        HTTPClientAPI.getDiskUsage({deleted: false}, {order_by: "name"})
            .onData(data => {
                memoryUsageTotalsTable.hideLoadingIndicator();
                memoryUsageBreakoutTable.hideLoadingIndicator();

                const agg = data.aggregate;
                const totalsHeaders = memoryUsageTotalsTableHeaders;
                const totalsRow = [agg.project_count, agg.instances_count, agg.db_size_bytes / 1024 / 1024];
                memoryUsageTotalsTable
                    .addRow(Object
                        .fromEntries(totalsHeaders
                            .map((x, i) => [x, totalsRow[i]])));

                const projHeaders = memoryUsageBreakoutTableHeaders;
                const projRow = (projData) => [projData.project, projData.instances, projData.size_bytes / 1024 / 1024];
                data.projects
                    .forEach((projData, i) => memoryUsageBreakoutTable
                        .addRow(Object
                            .fromEntries(projHeaders
                                .map((x, j) => [x, projRow(projData)[j]]))))

            })
            .onError((err, code) => {
                memoryUsageTotalsTable.hideLoadingIndicator();
                memoryUsageBreakoutTable.hideLoadingIndicator();

                [memoryUsageTotalsTable, memoryUsageBreakoutTable].forEach(table => {

                    const errMsg = document.createElement('p');
                    errMsg.style.color = 'var(--destructive-color)';
                    errMsg.textContent = `(Failed to load disk memory usage data. Reason: ${err})`;
                    table.appendChild(errMsg)
                })
            })

        const vacuumDatabaseMsg = document.createElement('p');
        vacuumDatabaseMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        vacuumDatabaseMsg.textContent = 'Perform clean up (VACUUM) on database; release unused memory:';
        tabView.contentView.appendChild(vacuumDatabaseMsg);

        const vacuumDatabaseButton = Reusables.Button.new('VACUUM DATABASE', null);
        vacuumDatabaseButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        vacuumDatabaseButton.style.display = 'block';
        vacuumDatabaseButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        tabView.contentView.appendChild(vacuumDatabaseButton);
        vacuumDatabaseButton.setOnClickHandler(() => this.showVacuumDatabasePanel())

        const restoreDatabaseMsg = document.createElement('p');
        restoreDatabaseMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        restoreDatabaseMsg.textContent = 'Delete the current database and create a new, empty database in its place:';
        tabView.contentView.appendChild(restoreDatabaseMsg);

        const restoreDatabaseButton = Reusables.Button.new('RESTORE DATABASE', 'caution');
        restoreDatabaseButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        restoreDatabaseButton.style.display = 'block';
        restoreDatabaseButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        restoreDatabaseButton.style.marginBottom = 'calc(var(--app-padding) * 2)';
        tabView.contentView.appendChild(restoreDatabaseButton);
        restoreDatabaseButton.setOnClickHandler(() => this.showRestoreDatabasePanel())
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Access Control
        const accessControlHeading = document.createElement('h4');
        accessControlHeading.classList.add('telemetry-menu__panel__item');
        accessControlHeading.style.marginBottom = 'var(--app-padding)';
        accessControlHeading.textContent = 'ACCESS CONTROL';
        tabView.contentView.appendChild(accessControlHeading);

        const keyManageMsg = document.createElement('p');
        keyManageMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        keyManageMsg.textContent = 'Available access keys:';
        tabView.contentView.appendChild(keyManageMsg);

        const keyManageTable = Reusables.TableView.new();
        const keyManageTableHeaders = ['Name', 'Key Hash', 'Role', 'Project Scope', 'Expires'];
        keyManageTable.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        tabView.contentView.appendChild(keyManageTable);
        keyManageTable.setHeaders(keyManageTableHeaders);
        keyManageTable
            .addRowAction('REVOKE/DELETE', false, (data, index, action) =>
                this.showDeleteAccessKeyPanel(data[0]));

        keyManageTable.showLoadingIndicator();

        HTTPClientAPI.getAccessKeys({order_by: "name"})
            .onData(data => {
                keyManageTable.hideLoadingIndicator();

                const keyRows = data.map(key => [
                    key.name,
                    key.codeFriendly,
                    key.roleFriendly,
                    key.projectScopeFriendly,
                    key.expiresFriendly,
                    key.id
                ]);

                keyManageTable.setRows(keyRows);

            })
            .onError((err, code) => {
                keyManageTable.hideLoadingIndicator();

                const errMsg = document.createElement('p');
                errMsg.style.color = 'var(--destructive-color)';
                errMsg.textContent = `(Failed to load available access keys. Reason: ${err})`;
                keyManageTable.appendChild(errMsg)
            })

        const createKeyMsg = document.createElement('p');
        createKeyMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        createKeyMsg.textContent = 'Create a new access key:';
        tabView.contentView.appendChild(createKeyMsg);

        const createKeyButton = Reusables.Button.new('CREATE ACCESS KEY', null);
        createKeyButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        createKeyButton.style.display = 'block';
        createKeyButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        tabView.contentView.appendChild(createKeyButton);
        createKeyButton.setOnClickHandler(() => this.showCreateAccessKeyPanel())

        const cleanKeysMsg = document.createElement('p');
        cleanKeysMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        cleanKeysMsg.textContent = 'Clean up and remove all expired access keys:';
        tabView.contentView.appendChild(cleanKeysMsg);

        const cleanKeysButton = Reusables.Button.new('DELETE EXPIRED KEYS', null);
        cleanKeysButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        cleanKeysButton.style.display = 'block';
        cleanKeysButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        cleanKeysButton.style.marginBottom = 'calc(var(--app-padding) * 2)';
        tabView.contentView.appendChild(cleanKeysButton);
        cleanKeysButton.setOnClickHandler(() => this.showCleanupAccessKeysPanel());
        // endregion

        tabView.contentView.appendChild(document.createElement('hr'));

        // region Other
        const otherSectHeading = document.createElement('h4');
        otherSectHeading.classList.add('telemetry-menu__panel__item');
        otherSectHeading.style.marginBottom = 'var(--app-padding)';
        otherSectHeading.textContent = 'OTHER';
        tabView.contentView.appendChild(otherSectHeading);

        const killServerMsg = document.createElement('p');
        killServerMsg.classList.add('telemetry-menu__panel__item', 'telemetry-menu__panel__item--indented');
        killServerMsg.textContent = 'Shutdown this server instance:';
        tabView.contentView.appendChild(killServerMsg);

        const killServerButton = Reusables.Button.new('KILL SERVER', 'caution');
        killServerButton.classList.add('telemetry-menu__panel__button', 'telemetry-menu__panel__item--indented');
        killServerButton.style.display = 'block';
        killServerButton.style.marginLeft = 'calc(var(--app-padding) * 3)';
        killServerButton.style.marginBottom = 'calc(var(--app-padding) * 2)';
        tabView.contentView.appendChild(killServerButton);
        killServerButton.setOnClickHandler(() => this.showKillServerPanel());
        // endregion

    }
    // endregion

    // region Vacuum Database Panel
    /**
     * Opens the vacuum database panel
     */
    showVacuumDatabasePanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle('VACUUM DATABASE');
        promptView.setOnCloseHandler(() => { this.showDirectoryServerManagementPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        promptView.writeInfo('Vacuuming database...');

        (function vacuum() {
            HTTPClientAPI.vacuumDatabase()
                .onData(_ => {
                    promptView.writeInfo(`The database has been successfully vacuumed`)
                    promptView.writeInfo(`This window can now be closed`)
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to vacuum database: ${msg}`);

                    const retryQuestion = 'Would you like to retry vacuuming the database? (y/n)';
                    promptView.oldPrompt(retryQuestion, (function retryVacuum(input) {

                        if (input.toLowerCase() === 'y') vacuum.bind(this)();
                        else if (input.toLowerCase() === 'n') promptView.close();
                        else return [`Invalid response, please try again. ${retryQuestion}`, retryVacuum.bind(this)];

                    }).bind(this))
                })
        })()
    }
    // endregion

    // region Restore Database Panel
    /**
     * Opens the Restore Database panel
     */
    showRestoreDatabasePanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle('RESTORE DATABASE');
        promptView.setOnCloseHandler(() => { this.showDirectoryServerManagementPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        promptView.writeWarning('WARNING: you are about to delete all of your projects, instances, ' +
            'access keys, and telemetry data. This action cannot be undone')

        const restoreDbQuestion = 'Are you sure you want to restore the database? (y/n)';

        promptView.oldPrompt(restoreDbQuestion, (function restoreDb (shouldRestoreDb) {

            if (shouldRestoreDb.toLowerCase() === 'n') {
                promptView.close();
                return;
            }
            else if (shouldRestoreDb.toLowerCase() !== 'y')
                return[`Invalid response, please try again. ${restoreDbQuestion}`, restoreDb.bind(this)];

            HTTPClientAPI.restoreDatabase()
                .onData(_ => {
                    promptView.writeInfo('The database has been successfully restored')
                    promptView.writeInfo(`This window can now be closed`)
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to restore the database: ${msg}`);

                    const retryQuestion = 'Would you like to retry restoring the database? (y/n)';
                    promptView.oldPrompt(retryQuestion, (function retryRestoreDb(input) {

                        if (input.toLowerCase() === 'y') restoreDb.bind(this)(proj);
                        else if (input.toLowerCase() === 'n') promptView.close();
                        else  return [`Invalid response, please try again. ${retryQuestion}`, retryRestoreDb.bind(this)];

                    }).bind(this))
                })
        }).bind(this))
    }
    // endregion

    // region Create Access Key Panel
    /**
     * Opens the create access code panel
     */
    showCreateAccessKeyPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle(`CREATE ACCESS KEY`);
        promptView.setOnCloseHandler(() => { this.showDirectoryServerManagementPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        const nameQuestion = 'Enter name for new access key (spaces not allowed)';
        promptView.oldPrompt(nameQuestion, (function setKeyName (keyName) {
            keyName = keyName.trim();

            if (keyName.includes(' '))
                return [`Name contains spaces. Please try again. ${nameQuestion}`, setKeyName.bind(this)]

            const roleQuestion = 'Enter role for new access key (admin/read-write/read-only)';
            return [roleQuestion, (function setKeyRole (keyRole) {
                keyRole = keyRole.trim();

                if (keyRole.toLowerCase() === 'admin') keyRole = SchemaObj.AccessKey.ROLE_TYPE_ADMIN;
                else if (keyRole.toLowerCase() === 'read-write') keyRole = SchemaObj.AccessKey.ROLE_TYPE_READWRITE;
                else if (keyRole.toLowerCase() === 'read-only') keyRole = SchemaObj.AccessKey.ROLE_TYPE_READONLY;
                else return [`Invalid response, please try again. ${roleQuestion}`, setKeyRole.bind(this)]

                const scopeQuestion = 'Enter a project name for new access key if you want to limit access for' +
                    ' this key to a particular project. If you do not want to restrict access for this key to a' +
                    ' particular project, press ENTER to continue (multiple projects not allowed)';
                return [scopeQuestion, (function setKeyScope (keyScope) {
                    keyScope = keyScope.trim();

                    const durationQuestion = 'Enter a time duration for how long the new access key is usable for' +
                        ' before it expires and can no longer be used. If you want this key to live forever, press' +
                        ' ENTER to continue (#h/#d/#y | where: #=number, h=hours, d=days, y=years | example: "1d")';
                    return [durationQuestion, (function setExpires (keyDuration) {
                        keyDuration = keyDuration.trim();

                        let currDate = new Date();
                        let keyExpireDate = null;

                        if (keyDuration) {
                            try { keyExpireDate = currDate.addInterval(keyDuration) }
                            catch { return [`Invalid response, please try again. ${durationQuestion}`, setExpires.bind(this)] }
                        }

                        const newKey = new AccessKey(
                            null,
                            keyName,
                            parseInt(keyRole),
                            keyScope ? keyScope : null,
                            '',
                            keyExpireDate,
                            currDate
                        );

                        HTTPClientAPI.createAccessKey(newKey)
                            .onData(data => {
                                promptView.writeInfo(`New access key, '${keyName}' created`)
                                promptView.writeInfo(`Access key credential: '${data.name} ${data.code}'`)
                                promptView.writeWarning(
                                    'The above access key credential will not be visible again. Be sure to' +
                                    ' copy it to a safe location'
                                )
                                promptView.writeInfo('This window can be closed when finished')
                            })
                            .onError((msg, code) => {
                                promptView.writeError(`Encountered error while trying to create access key: ${msg}`);

                                const retryQuestion = 'Would you like to retry creating this access key? (y/n)';
                                promptView.oldPrompt(retryQuestion, (function retryCreate(input) {

                                    if (input.toLowerCase() === 'y') setExpires.bind(this)(keyDuration);
                                    else if (input.toLowerCase() === 'n') return [nameQuestion, setKeyName.bind(this)];
                                    else return [`Invalid response, please try again. ${retryQuestion}`, retryCreate.bind(this)];

                                }).bind(this))
                            })
                    })]
                })]
            })]
        }));
    }
    // endregion

    // region Cleanup Access Keys Panel
    /**
     * Opens the cleanup access keys panel
     */
    showCleanupAccessKeysPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle('REMOVE EXPIRED ACCESS KEYS');
        promptView.setOnCloseHandler(() => { this.showDirectoryServerManagementPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        (function cleanupKeys () {
            promptView.writeInfo(`Cleaning up expired access keys...`);

            function retryPrompt() {
                const retryQuestion = 'Would you like to retry deleting all expired access keys? (y/n)';
                promptView.oldPrompt(retryQuestion, (function retryDelete(input) {

                    if (input.toLowerCase() === 'y') cleanupKeys.bind(this)();
                    else if (input.toLowerCase() === 'n') promptView.close();
                    else return [`Invalid response, please try again. ${retryQuestion}`, retryDelete.bind(this)];

                }).bind(this))
            }

            HTTPClientAPI.getAccessKeys()
                .onData(keys => {

                    let processedCount = 0;
                    let successCount = 0;
                    let failureCount = 0;

                    keys.forEach(key => {

                        if (key.expires == null || key.expires > new Date())
                            return;  // this code is not expired; don't delete

                        processedCount += 1;

                        HTTPClientAPI.deleteAccessKey(key.name)
                            .onData(_ => {
                                successCount += 1;
                                promptView.writeInfo(`Access key, '${key.name}' successfully deleted`);

                                if (successCount + failureCount === processedCount) {
                                    if (failureCount !== 0) {
                                        promptView.writeInfo(`Deleted ${successCount}/${processedCount} expired` +
                                            ` access keys`);
                                        promptView.writeInfo(`Failed to delete ${failureCount} expired access` +
                                            ` keys`);
                                        retryPrompt();
                                    }
                                    else {
                                        promptView.writeInfo(`Successfully deleted all ${processedCount} expired`
                                            + ` access keys`);
                                        promptView.writeInfo('This window can now be closed');
                                    }
                                }

                            })
                            .onError((msg, code) => {
                                failureCount += 1;
                                promptView.writeError('Encountered error while trying to delete access key,' +
                                    ` '${key.name}': ${msg}`);

                                if (successCount + failureCount === processedCount) {
                                    promptView.writeInfo(`Deleted ${successCount}/${processedCount} expired` +
                                        ` access keys`);
                                    promptView.writeInfo(`Failed to delete ${failureCount} expired access` +
                                        ` keys`);
                                    retryPrompt();
                                }
                            })
                    })

                    if (processedCount === 0) {
                        promptView.writeInfo('No expired keys found');
                        promptView.writeInfo('This window can now be closed');
                    }
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to remove expired keys: ${msg}`);
                    retryPrompt()
                })

        })();
    }
    // endregion

    // region Delete Access Key Panel
    /**
     * Opens the delete access key panel
     * @param {string} keyName
     */
    showDeleteAccessKeyPanel(keyName) {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle(`REVOKE/DELETE ACCESS KEY (${keyName})`);
        promptView.setOnCloseHandler(() => { this.showDirectoryServerManagementPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        promptView.writeInfo(`Deleting access key...`);

        (function deleteKey () {
            HTTPClientAPI.deleteAccessKey(keyName)
                .onData(_ => {
                    promptView.writeInfo(`Access key, '${keyName}' has been successfully deleted and revoked`)
                    promptView.writeInfo(`This window can now be closed`)
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to delete access key: ${msg}`);

                    const retryQuestion = 'Would you like to retry deleting this access key? (y/n)';
                    promptView.oldPrompt(retryQuestion, (function retryDelete(input) {

                        if (input.toLowerCase() === 'y') deleteKey.bind(this)();
                        else if (input.toLowerCase() === 'n') promptView.close();
                        else return [`Invalid response, please try again. ${retryQuestion}`, retryDelete.bind(this)];

                    }).bind(this))
                })
        })();
    }
    // endregion

    // region Enter Access Key Panel
    /**
     * Opens the enter access code panel
     */
    showEnterAccessKeyPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle(`AUTHENTICATE`);
        promptView.setOnCloseHandler(() => { this.showDirectoryClientSettingsPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        const keyQuestion = 'Enter access key';
        promptView.oldPrompt(keyQuestion, (function enterKeyStr (keyStr) {
            keyStr = keyStr.trim();

            const keyComponents = keyStr.split(" ");

            if (keyComponents.length !== 2)
                return [`Invalid access key entered, please try again. ${keyQuestion}`, enterKeyStr.bind(this)]

            const [keyName, keyCode] = keyComponents;

            function retryPrompt() {
                const retryQuestion = 'Would you like to retry authenticating with this access key? (y/n)';
                promptView.oldPrompt(retryQuestion, (function retryPrompt(input) {

                    if (input.toLowerCase() === 'y') enterKeyStr.bind(this)(keyStr);
                    else if (input.toLowerCase() === 'n') return [keyQuestion, enterKeyStr.bind(this)];
                    else return [`Invalid response, please try again. ${retryQuestion}`, retryPrompt.bind(this)];

                }).bind(this))
            }

            HTTPClientAPI.authenticate(keyStr)
                .onData(data => {

                    if (data instanceof AccessKey) {

                        keyStr = `${data.name} ${data.code}`;
                        promptView.writeInfo('First time authenticating with server. New, #root access key created')
                        promptView.writeInfo(`Access key credential: '${keyStr}'`)
                        promptView.writeWarning(
                            'The above access key credential will not be visible again. Be sure to' +
                            ' copy it to a safe location'
                        )

                        HTTPClientAPI.authenticate(`${data.name} ${data.code}`)
                            .onData(tokenData => {
                                data.code = '';  // BE SURE TO REMOVE ACCESS KEY CODE SO WE DON'T STORE IT IN THE CLIENT
                                if (SettingsManager.accessToken) HTTPClientAPI.unauthenticate(SettingsManager.accessToken)
                                if (SettingsManager.refreshToken) HTTPClientAPI.unauthenticate(SettingsManager.refreshToken)
                                SettingsManager.accessKey = data
                                SettingsManager.accessToken = tokenData.access_token;
                                SettingsManager.refreshToken = tokenData.refresh_token;
                                promptView.writeInfo('Successfully updated authorization status');
                                promptView.writeInfo('This window can now be closed');
                            })
                            .onError((msg, code) => {
                                const errContext = 'Encountered error while trying to validate #root access key';
                                promptView.writeError(`${errContext}: ${msg}`);
                                retryPrompt();
                            })
                    }
                    else {

                        HTTPClientAPI.getAccessKey(keyName, data.access_token)
                            .onData(accessKey => {
                                promptView.writeInfo('Access granted');
                                accessKey.code = '';  // Access key code is hashed at this point, but remove it anyway
                                if (SettingsManager.accessToken) HTTPClientAPI.unauthenticate(SettingsManager.accessToken)
                                if (SettingsManager.refreshToken) HTTPClientAPI.unauthenticate(SettingsManager.refreshToken)
                                SettingsManager.accessKey = accessKey;
                                SettingsManager.accessToken = data.access_token;
                                SettingsManager.refreshToken = data.refresh_token;
                                promptView.writeInfo('Successfully updated authorization status');
                                promptView.writeInfo('This window can now be closed');
                            })
                            .onError((msg, code) => {
                                const errContext = 'Encountered error while trying to validate access key';
                                promptView.writeError(`${errContext}: ${msg}`);
                                retryPrompt();
                            })
                    }
                })
                .onError((msg, code) => {
                    const errContext = 'Encountered error while trying to validate access key';
                    promptView.writeError(`${errContext}: ${msg}`);
                    retryPrompt();
                })
        }));
    }
    // endregion

    // region Kill Server Panel
    /**
     * Opens the kill server panel
     */
    showKillServerPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const promptView = Reusables.PromptView.new();
        promptView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(promptView);
        promptView.setTitle('TERMINATE SERVER PROCESS');
        promptView.setOnCloseHandler(() => { this.showDirectoryServerManagementPanel(); this.toggleExpandPanel(false)});
        promptView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));

        promptView.writeWarning('WARNING: you are about to shutdown this server. If this server is actively' +
            ' receiving telemetry data, this action could result in a loss of said telemetry data')

        const killServerQuestion = 'Are you sure you want to shutdown this server? (y/n)';

        promptView.oldPrompt(killServerQuestion, (function killServer (shouldKillServer) {

            if (shouldKillServer.toLowerCase() === 'n')
                return promptView.close();
            else if (shouldKillServer.toLowerCase() !== 'y')
                return[`Invalid response, please try again. ${killServerQuestion}`, killServer.bind(this)];

            HTTPClientAPI.killServer()
                .onData(_ => {
                    promptView.writeInfo('The server will be shutdown momentarily');
                    promptView.writeInfo('This tab can now be closed');
                })
                .onError((msg, code) => {
                    promptView.writeError(`Encountered error while trying to kill server process: ${msg}`);

                    const retryQuestion = 'Would you like to retry shutting down the server? (y/n)';
                    promptView.oldPrompt(retryQuestion, (function retryKillServer(input) {

                        if (input.toLowerCase() === 'y') killServer.bind(this)(shouldKillServer);
                        else if (input.toLowerCase() === 'n') promptView.close();
                        else  return [`Invalid response, please try again. ${retryQuestion}`, retryKillServer.bind(this)];

                    }).bind(this))
                })
        }).bind(this))
    }
    // endregion

    // region Directory - Info Panel
    /**
     * Opens the Directory > Info panel
     */
    showDirectoryInfoPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const tabView = Reusables.TabView.new();
        tabView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(tabView);
        tabView.setTitle('DIRECTORY > INFO')
        tabView.setOnCloseHandler(() => { this.showDirectoryPanel(); this.toggleExpandPanel(false);});
        tabView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));
    }
    // endregion

    // region Directory - Help Panel
    /**
     * Opens the Directory > Help panel
     */
    showDirectoryHelpPanel() {
        this.clearPanel();
        this.panel.style.padding = '0';
        this.panel.style.overflowY = 'hidden';

        const tabView = Reusables.TabView.new();
        tabView.classList.add('telemetry-menu__panel__tab-view');
        this.panel.appendChild(tabView);
        tabView.setTitle('DIRECTORY > HELP')
        tabView.setOnCloseHandler(() => { this.showDirectoryPanel(); this.toggleExpandPanel(false);});
        tabView.setOnExpandedToggleHandler(this.toggleExpandPanel.bind(this));
    }
    // endregion

}