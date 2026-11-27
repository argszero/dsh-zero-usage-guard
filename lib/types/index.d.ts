/**
 * Stop a failed model call from overwriting the context-pressure reading with zero.
 *
 * A model call reaches the agent loop as the chunk stream `LlmRuntime.stream()`
 * returns. That value is the `llm/stream` waterfall's own result
 * (`packages/llm/llm/src/index.ts`, `streamWithRegistration`), and the loop
 * consumes it verbatim: `for await (const chunk of stream) live.push(chunk)`
 * (`packages/core/agent-loop/src/agent.ts`), then appends the accumulator's
 * snapshot as `assistant/attempt`. A listener on this waterfall therefore shapes
 * what is persisted, not merely what a reader is shown.
 *
 * When the adapter reports an in-stream error it yields a `usage` chunk before its
 * error finish (`packages/llm/llm-pi-ai/src/stream.ts`). pi-ai builds that usage
 * before the request is sent, so a call that never completed reports all zeros.
 * `token-meter`'s context-pressure projection samples `assistant/message` and
 * `assistant/attempt` alike (`usageOf`), overwrites `pressureTokens` with the
 * sample, and advances the sampling point in the same step — so the published
 * `projectedTokens` becomes `max(0, 0 + surface - surface) = 0` and the input-row
 * ring renders 0%.
 *
 * This plugin holds an all-zero usage chunk across the waterfall and releases it
 * only when the attempt does not end in `error` or `aborted`. A failed call then
 * settles without a usage sample, so `usageOf()` returns undefined and the
 * projection keeps its previous real reading.
 *
 * @module
 */
import type { Context } from '@deepseek-ai/cordis';
import type { Settings } from './config.ts';
export * from './config.ts';
export * from './filter.ts';
/** Cordis plugin name used by loader diagnostics. */
export declare const name = "zero-usage-guard";
/**
 * No service is a hard requirement: the seam is the `llm/stream` waterfall, which
 * a composition without a model route still declares.
 */
export declare const inject: readonly string[];
/** The Cordis name this plugin's counters are provided under. */
export declare const SERVICE_NAME = "zeroUsageGuard";
/** The properties this plugin is honest about not having. */
export declare const BLIND_SPOTS: readonly string[];
/** What an operator may read back. */
export interface Snapshot {
    /** The resolved mode. */
    readonly mode: Settings['mode'];
    /** Chunk streams this mount has wrapped. */
    readonly streams: number;
    /** All-zero usage chunks withheld from a failed or aborted attempt. */
    readonly dropped: number;
    /** All-zero usage chunks a failed attempt carried, released because mode is `observe`. */
    readonly wouldDrop: number;
    /** Held chunks released because the attempt did not fail. */
    readonly kept: number;
    /** The properties this plugin does not have, stated where an operator will read them. */
    readonly blindSpots: readonly string[];
}
/** The view this plugin provides under {@link SERVICE_NAME}. */
export interface ZeroUsageGuardService {
    /** A point-in-time copy of the counters. */
    snapshot(): Snapshot;
}
/**
 * Mount the plugin.
 *
 * `apply` is where a loader entry lands, and the configuration reaches it as the
 * second argument — never through an exported `Config`, which cordis would try to
 * validate through a `~standard` key a plain defaults object does not have.
 *
 * @param ctx - the context this plugin is mounted on.
 * @param config - what the operator wrote.
 */
export declare function apply(ctx: Context, config?: unknown): void;
/** The loader entry: cordis mounts this object for a row that names the package. */
declare const _default: {
    name: string;
    inject: readonly string[];
    apply: typeof apply;
};
export default _default;
//# sourceMappingURL=index.d.ts.map