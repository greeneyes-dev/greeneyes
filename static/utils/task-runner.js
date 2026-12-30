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
 * TaskRunner
 *
 * A tiny adaptive scheduler that runs lightweight tasks.
 *
 * Designed for use in Worker threads or background schedulers that
 * need to cooperate with other tasks but still run aggressively when idle.
 */
export class TaskRunner {

    /**
     * Soft cap on the total number of microtasks that may be scheduled
     * on this thread before yielding control back to the macro task queue.
     * Prevents event-loop starvation by giving the browser a chance to drain
     * pending microtasks and render frames.
     * @readonly
     * @type {number}
     */
    static THREAD_GLOBAL_MICROTASK_SOFTLIM = 1024;

    /**
     * The minimum amount of non-idle time in milliseconds tolerated before a thread is
     * considered "busy", or "cooked" as I like to say.
     * @readonly
     * @type {number}
     */
    static DEFAULT_MIN_THREAD_IDLE_TOLERANCE_MS = 3;

    /**
     * The maximum amount of non-idle time in milliseconds tolerated before a thread is
     * considered "busy", or "cooked" as I like to say.
     * @readonly
     * @type {number}
     */
    static DEFAULT_MAX_THREAD_IDLE_TOLERANCE_MS = 64;

    /**
     * The rate at which to increase the thread idle tolerance threshold by in order to adapt
     * to the state and performance of the CPU the thread is running on.
     * In the context of the microtask queue, this keeps things flexible and prevents freezing.
     * @readonly
     * @type {number}
     */
    static ADAPTIVE_IDLE_TOLERANCE_GROWTH_RATE = 0.2;

    /**
     * The number of discrete priority bands to quantize relative task priorities into.
     * Used by the TaskRunner to group tasks with similar relative importance
     * into the same execution tier within a single microtask batch.
     * A higher value increases scheduling granularity but may slightly raise
     * queue churn; a lower value yields coarser, more predictable behavior.
     * @readonly
     * @type {number}
     */
    static N_PRIORITY_QUANTIZATION_BANDS = 4;

    /**
     * Stateful context for information/details about the current microtask queue
     * @type {{size: number, minPriority: number, maxPriority: number,
     *         lastProcessedTaskOrderNo: number, taskCounter: number, activePriorityBand: number}}
     */
    static #microtaskQueueStateContext = {
        size: 0,
        minPriority: 0,
        maxPriority: 0,
        activePriorityBand: TaskRunner.N_PRIORITY_QUANTIZATION_BANDS,
        lastProcessedTaskOrderNo: Number.MIN_SAFE_INTEGER,
        taskCounter: 0,
    }


    /**
     * Runs the provided task when the thread is not "cooked". Uses microtask → macrotask timing probes
     * to detect event loop congestion, then re-queues the task if the thread is busy.
     * @param {{task: () => void, condition: (() => boolean)|undefined,
     *          priority: number|undefined, idleToleranceMs: number|undefined}} taskItem
     */
    static runWhenThreadNotCooked({task, condition, priority, idleToleranceMs}) {
        if (typeof task !== 'function')
            return;

        condition = condition ?? (() => true);
        priority = priority ?? 0;
        idleToleranceMs = Math.max(idleToleranceMs ?? 0, TaskRunner.DEFAULT_MIN_THREAD_IDLE_TOLERANCE_MS);

        // If the microtask queue is empty, re-zero the microtask queue state context
        const queueCtx = this.#microtaskQueueStateContext;
        if (queueCtx.size === 0) {
            queueCtx.minPriority = Number.MAX_SAFE_INTEGER;
            queueCtx.maxPriority = Number.MIN_SAFE_INTEGER;
            queueCtx.lastProcessedTaskOrderNo = Number.MIN_SAFE_INTEGER;
            queueCtx.taskCounter = 0;
        }

        queueCtx.minPriority = Math.min(priority, queueCtx.minPriority);
        queueCtx.maxPriority = Math.max(priority, queueCtx.maxPriority);
        queueCtx.size++;

        TaskRunner.#runWhenThreadNotCooked(
            task,
            condition,
            priority,
            idleToleranceMs,
            queueCtx.taskCounter++,
            false
        );
    }

    /**
     * Runs the provided task when the thread is not "cooked". Uses microtask → macrotask timing probes
     * to detect event loop congestion, then re-queues the task if the thread is busy.
     * @param {() => void} task
     * @param {() => boolean} condition
     * @param {number} priority
     * @param {number} idleToleranceMs
     * @param {number} taskOrderNo
     * @param {boolean} microDeferred
     */
    static #runWhenThreadNotCooked(task, condition, priority, idleToleranceMs, taskOrderNo, microDeferred) {
        const recall = TaskRunner.#runWhenThreadNotCooked
        const queueCtx = TaskRunner.#microtaskQueueStateContext;
        const start = performance.now();

        queueMicrotask(() => {
            // 1) Refresh context (update priority band if needed and update last processed task order no)
            // 2) Check task preflight condition - if false, dequeue task no exc
            // 3) Quantize the priority level, check it, and defer if needed
            // 4) Wait for the next macrotask context, then compare timestamps to determine if thread can exc task

            // 1)
            if (!microDeferred) queueCtx.activePriorityBand = this.N_PRIORITY_QUANTIZATION_BANDS;
            else if (queueCtx.lastProcessedTaskOrderNo > taskOrderNo) queueCtx.activePriorityBand--; // loop around
            queueCtx.lastProcessedTaskOrderNo = taskOrderNo;

            // 2)
            let       preflightCheck;
            try     { preflightCheck = condition(); }
            catch   { preflightCheck = false; }
            if (!preflightCheck) return --queueCtx.size; // task canceled

            // 3)
            const nBands = this.N_PRIORITY_QUANTIZATION_BANDS;
            const pNorm = (priority - queueCtx.minPriority) / (queueCtx.maxPriority - queueCtx.minPriority);
            const priorityBand = Math.min(nBands - 1, Math.max(0, Math.floor(pNorm * nBands)));
            if (priorityBand < queueCtx.activePriorityBand)
                return queueMicrotask(() =>
                    recall(task, condition, priority, idleToleranceMs, taskOrderNo, true));

            // 4)
            setTimeout(() => {
                const lag = performance.now() - start;
                const softlimOverride = queueCtx.size > this.THREAD_GLOBAL_MICROTASK_SOFTLIM;

                if (lag < idleToleranceMs || softlimOverride) {
                    // Dequeue and exc task
                    try       { task(); }
                    catch (e) { console.error("[TaskRunner] Task execution failed:", e); }
                    finally   { queueCtx.size--; }
                }
                else {
                    // Thread seems to be too hot — increase threshold if needed and retry
                    const maxTol = this.DEFAULT_MAX_THREAD_IDLE_TOLERANCE_MS;
                    const nextTol = idleToleranceMs * (1 + this.ADAPTIVE_IDLE_TOLERANCE_GROWTH_RATE);

                    // Allow idle thresholds above the default max tolerance if the original threshold
                    // was greater to begin with
                    const useTol = idleToleranceMs > maxTol ? nextTol : Math.min(nextTol, maxTol);

                    setTimeout(() =>
                        recall(task, condition, priority, useTol, taskOrderNo, false), 0);
                }
            }, 0);
        });
    }
}