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

import {SettingsManager} from "./core/settings-manager.js";

export const demoBanner = document.createElement("div");
demoBanner.id = "demo-banner";
demoBanner.style.setProperty('max-width', '900px');
demoBanner.style.setProperty('margin', '2rem auto');
demoBanner.style.setProperty('padding', '1.5rem 2rem');
demoBanner.style.setProperty('border', '1px dashed gray');
demoBanner.style.setProperty('border-radius', '6px');
demoBanner.style.setProperty('text-align', 'center');
demoBanner.innerHTML = `
<style>
    #demo-banner p {
        text-align: center;
    }
    #demo-banner a {
        color: dodgerblue;
        cursor: pointer;
    }

    #demo-banner .option-bar {
        display: flex;
        justify-content: center;   /* change to flex-end if you prefer right-aligned */
        gap: 2.5rem;
        margin-bottom: 1rem;
        margin-top: 0.25rem;
        font-size: 0.9rem;
    }

    #demo-banner .ft-list {
        text-align: left;
        max-width: 800px;
        margin: 1rem auto;
    }

    #demo-banner .ft-title {
        display: block;        
        margin-bottom: 0.25rem;
        font-style: italic;
    }
    #demo-banner .ft-desc {
        display: block;        
        margin: 0.75rem;
    }
    #demo-banner code {
        display: block;        
        margin: 0.5rem;
        margin-left: 0;
        padding: 0.3rem;
        padding-left: 0.5rem;
        line-height: 1.5rem;
        background: rgba(128, 128, 128, 0.1);
        color: var(--fg-color);
        border: 1px solid gray;
        border-radius: 4px;
    }
    #demo-banner .inline-code {
        display: inline;        
        margin: 0;
        padding: 1px;
    }
</style>

<h2 style="margin-top: 0;">Green Eyes Demo | Pre-Alpha Preview</h2>

<!-- ✨ NEW OPTION BAR -->
<div class="option-bar">
    <a id="demo-toggle-theme">Light Mode</a>
    <a id="demo-toggle-collapse">Collapse Banner</a>
    <a id="demo-open-newtab" target="_blank">Open in New Tab</a>
</div>

<h3>Preamble</h3>

<p>
    <strong>Green Eyes</strong> is a general purpose, data agnostic, pub/sub/push-style telemetry server 
    that also doubles as a web application server. The objective of Green Eyes is to provide a suite of 
    open-source tools that simplify and generalize the generation, transmission, collection, and visualization of 
    real-time (and static) data across all programming environments and technical disciplines.
</p>

<p>
    This is an early, pre-alpha, demo build of Green Eyes. The project remains under active development.
    As a result, many features in the web app are quite rough or half-implemented,
    and many features have not been implemented at all yet; however, most of the core
    features/operations in the web app are functional. This demo is best viewed from a laptop
    or desktop.
</p>

<h3>Feature Tour</h3>

<ol class="ft-list">
    <li>
        <strong class="ft-title">Launching Instances</strong>
        <span class="ft-desc">
            Starting from the <a href="${window.location.origin}">home page</a> (you may be here already), 
            scroll down to see the main menu. From the main menu, select 
            the "demo" project, then select "LAUNCH NEW INSTANCE". Specify whatever settings you 
            would like, and answer yes (y) when asked, "would you like to launch this instance now?"
        </span>
    </li>

    <li>
        <strong class="ft-title">Creating Widgets</strong>
        <span class="ft-desc">
            Looking at the dashboard for the instance that was just created, you may notice some widgets 
            have already been imported over from the "demo" project template, and a publisher is already
            working in the background to generate and transmit sample data (this is done via <i>channels</i> - see 
            "AVAILABLE CHANNELS" panel) to the new instance. As part of this tour, these details
            can be ignored for now, and you may proceed by selecting the "CREATE WIDGET" button 
            which is located along the status/toolbar region just beneath this banner, 
            then select "Line Graph". You should now see a new line graph widget at the bottom of 
            the dashboard.
        </span>
    </li>

    <li>
        <strong class="ft-title">Writing Data Expressions</strong>
        <span class="ft-desc">
            From the new line graph widget that was just created, select the "Config" tab located at the top
            of the widget window. Near the top config panel, locate the "Input Expression" text editor
            box and write the following expression into the editor:<br>
            <code>liveRandNumChan,<br>ADD(liveRandNumChan, 1000),<br>staticLinearAscChan</code>
            After updating the input expression for the line graph, go ahead and select "APPLY CHANGES"
            at the bottom of the config panel to kick off the build sequence for this widget.
        </span>
    </li>
    
    <li>
        <strong class="ft-title">Visualizing Data (Line Graphs)</strong>
        <span class="ft-desc">
            After applying the input expression to the line graph widget, within moments, you should see that 
            three line plots have been rendered onto the graph, 
            one for each channel vector mentioned in the expression; however, you may find that you need 
            to zoom and pan over the graph 
            to see all the line plots. This can be done by using the mouse wheel, and click-and-dragging
            over the graph area.<br><br>Note: plot legends have not been implemented yet, unfortunately,
            so it may be a bit difficult to identify which line plot belongs to which channel vector; 
            though, the example expression from the previous step was written in such a way to try and make 
            this relationship more obvious.
        </span>
    </li>
    
    <li>
        <strong class="ft-title">Restructuring Dashboard Layout</strong>
        <span class="ft-desc">
            Widgets, once created, can be moved and resized to make customized dashboard layouts.
            This can be done click-and-dragging over the menu bar of a given widget to move that widget
            to a different slot, and by grabbing an edge of a given widget then dragging to resize. As part
            of this feature tour, try moving the line graph widget to the top of the dashboard.
        </span>
    </li>

    <li>
        <strong class="ft-title">Bonus - Sending Messages to Publishers</strong>
        <span class="ft-desc">
            An additional tool Green Eyes offers is a publisher/instrumentation SDK 
            (only implemented as a Python library
            at the time of this writing, and not yet publicly available - initial public version will be
            available <a href="https://pypi.org/org/greeneyes-dev/">here</a> upon release). This SDK not 
            only enables any program that utilizes it to send data to a Green Eyes server in an ergonomic 
            and robust fashion, but it also enables programs to 
            receive unsolicited requests from a Green Eyes sever
            that were initiated through the web app which can be useful should the need arise to alter the 
            state or behavior of a program during runtime.
            <br><br>
            If you are following along with the feature tour, and
            looking at the dashboard of an active instance, the publisher SDK is what is actively being used to
            continuously push data to the server who, in-turn, forwards the data to this web client. 
            To send a message to this publisher, navigate to the "BUS TERMINAL" window near the top of 
            the dashboard, and input the following text into the terminal window:<br>
            <code>--code "denoiseDemo"</code>
            Upon pressing the enter/return key to send this message, and if there were not any connectivity 
            issues, you should see an indication of a successful response.
            <br><br>
            Internally, when the publisher that has been set up for this demo receives the 
            <code class="inline-code">"denoiseDemo"</code> message code, it will temporarily alter the numerical
            values that it has been sending along the <code class="inline-code">liveRandNumChan</code> channel
            such that they are all equal to <code class="inline-code">1000</code> for the next five pushes/updates.
            So, if you return to the line graph that you set up in the first steps of the feature
            tour, you should be able to observe the two line plots that represent the numerical values
            being sent along the <code class="inline-code">liveRandNumChan</code> channel (most likely the 
            green and orange lines) flatline at the <code class="inline-code">1000</code> mark on the y-axis
            for the next five x-axis intervals (relative message numbers in this case) from when the command
            was sent to the publisher.
            <br><br>
            This concludes the feature tour. If you made it this far, I would like to convey my deepest 
            thanks for your interest.
        </span>
    </li>
</ol>

<h3>Supplemental</h3>
<p>
    In an effort to keep this demo blurb short and to-the-point, many features, technical explanations, 
    design decisions/philosophies, and other implementation details were left 
    unmentioned. That being said, feel free to explore the web 
    app beyond the feature tour. Feel free to open DevTools, break things, and experiment.
    <br>
    Thank you for your interest.
    <br>
    Feedback and inquires are welcome: <a href="mailto:kayegarret@gmail.com">kayegarret@gmail.com</a>
</p>
`

const themeToggleEl = demoBanner.querySelector("#demo-toggle-theme");
const currTheme = SettingsManager.colorScheme;

if (currTheme.displayName.startsWith('Black')) {
    themeToggleEl.textContent = 'Light Mode';
} else {
    themeToggleEl.textContent = 'Dark Mode';
}

themeToggleEl.addEventListener("click", (e) => {
    e.preventDefault();
    if (themeToggleEl.textContent === 'Light Mode') {
        themeToggleEl.textContent = 'Dark Mode';
        SettingsManager.colorScheme = SettingsManager.ColorScheme.whiteBlack;
    } else {
        themeToggleEl.textContent = 'Light Mode';
        SettingsManager.colorScheme = SettingsManager.ColorScheme.blackGreen;
    }
});

const collapseToggleEl = demoBanner.querySelector("#demo-toggle-collapse");

const collapseToggleFn = () => {
    const collapsing = collapseToggleEl.textContent === "Collapse Banner";
    const optBar = demoBanner.querySelector(".option-bar");
    let cursor = optBar.nextElementSibling;

    while (cursor) {
        if (collapsing) cursor.style.display = "none";
        else cursor.style.display = "block";
        cursor = cursor.nextElementSibling;
    }

    if (collapsing) collapseToggleEl.textContent = "Expand Banner";
    else collapseToggleEl.textContent = "Collapse Banner"
}

collapseToggleEl.addEventListener("click", (e) => {
    e.preventDefault();
    collapseToggleFn();
});

if (window.location.href !== `${window.location.origin}/menu`) {
    collapseToggleFn();
}

demoBanner.querySelector("#demo-open-newtab")
    .addEventListener("click", (e) => {
        e.preventDefault();
        console.log("open in new tab clicked");
        const html = demoBanner.outerHTML;
        const blob = new Blob([html], { type: "text/html" });
        const url = URL.createObjectURL(blob);
        window.open(url, "_blank");
    });