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

import { describe, it, expect } from 'vitest';
import { DatumCacheStore } from "../../core/datum-cache-store.__main__.js";
import {GeelFieldType} from "../../enums/geel-field-type.js";
import {DatumDatasetBuilder} from "../utils/datum-dataset-builder.js";
import {Datum, DatumArray} from "../../objs/datum.js";
import {DatumCacheStoreEventType} from "../../enums/datum-cache-store.event-type.js";
import {DatumCacheStoreAxesTranslator} from "../../core/datum-cache-store.axes.translator.js";
import {AxisDescriptorType} from "../../enums/axis-descriptor-type.js";

describe('DatumCacheStore', () => {
    const store = new DatumCacheStore({defaultDescriptorForDiscreteAxes: AxisDescriptorType.RANK_ORDER});
    /** @type {DatumCacheStoreAlertHookContext[]} */
    const alerts = [];
    /** @type {DatumCacheStoreEventType.Value[]} */
    const events = [];
    store.onAlert = (alert) => { console.log('ALERT:', alert.alertMsg); alerts.push(alert) }
    store.onStatusReadout = (status) => { console.log('STAT:', status.displayName); events.push(status) }

    const dataset = new DatumDatasetBuilder()
        .addDatums(100000, 'chan1', (datum, i) => {
            datum.value = i;
        })

    const tensor = DatumArray
        .from(dataset.channel('chan1'),
            null, 'chan1', GeelFieldType.CHANNEL);

    it('Builds', () => {
        const sample = tensor.slice(0, 1);
        store.rebuild(sample, {
            axisOverrides: [new GeelFieldType.$DIM("", -1), GeelFieldType.$VALUE]
        });
        expect(store).toBeDefined();
    });

    it('Inserts', () => {
        store.insert(tensor.slice(0, 1));
        expect(store.itemCount).toBe(1);
    });

    it('Flushes', () => {
        store.insert(tensor.slice(1, 100000));
        expect(events[events.length - 1].rawValue).toBe(DatumCacheStoreEventType.BUFFER_FLUSH.rawValue);
        console.log('Buffer:', store.memoryUsage.buffer / 1_000_000, 'Tree:', store.memoryUsage.tree / 1_000_000)
    });

    it('Finds Nearest Neighbors', () => {
        const res = store.nnQuery([50, 50]);
        const data = res.data;
        const nn = data[0];
        console.log('NN SEARCH', nn.pos);
        expect(data.length).toEqual(1);
        expect(Math.abs(nn.pos[0]) - 50).toBeLessThan(1);
        expect(Math.abs(nn.pos[1]) - 50).toBeLessThan(1);
    });

    it('Repartitions', async () => {
        store.repartition({axisOverrides: [GeelFieldType.$VALUE, GeelFieldType.CHANNEL]});
        const nnVerification = store.nnQuery([50, 'chan1']).data[0]
        expect(Math.abs(nnVerification.datum.value) - 50).toBeLessThan(2);
    });

    it('Window Searches', () => {
        const res = store.windowQuery([[undefined, 50], ['chan1', 'chan1']]);
        for (const item of res.data) {
            expect(item.pos[0]).toBeLessThan(51);
        }
        expect(res.data.length).toBe(51);
    });

    it('Downsamples Window Searches', () => {
        const res = store.windowQuery([[0, 100000], ['chan1', 'chan1']], 100);
        expect(res.data.length).toBeLessThan(256);
    })

    it('Memory Warning Trigger', async () => {
        const before = {...store.memoryUsage};
        console.log('BEFORE MEMORY WARNING', before);
        await store.triggerMemoryWarning();
        const after = store.memoryUsage;
        console.log('AFTER MEMORY WARNING', store.memoryUsage);
        expect(after.tree - before.tree).toBeLessThan(0);
        expect(after.cold - before.cold).toBeGreaterThan(0);
    });

    it('Promotes Memory', async () => {
        const before = {...store.memoryUsage};
        console.log('BEFORE PROMOTION', before);
        const vestigeId = store.vestigeBinFileIds[0];
        console.log('VID', vestigeId)
        await store.promoteColdRegion(vestigeId);
        const after = store.memoryUsage;
        console.log('AFTER PROMOTION', store.memoryUsage);
        expect(after.cold - before.cold).toBeLessThan(0);
    });
});

// TODO:
//  4) Memory tracking