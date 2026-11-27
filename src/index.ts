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

import type { Context } from '@deepseek-ai/cordis'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import { normalizeConfig } from './config.ts'
import type { Settings } from './config.ts'
import { filterZeroUsage } from './filter.ts'

export * from './config.ts'
export * from './filter.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'zero-usage-guard'

/**
 * No service is a hard requirement: the seam is the `llm/stream` waterfall, which
 * a composition without a model route still declares.
 */
export const inject: readonly string[] = []

/** The Cordis name this plugin's counters are provided under. */
export const SERVICE_NAME = 'zeroUsageGuard'

/** The properties this plugin is honest about not having. */
export const BLIND_SPOTS: readonly string[] = [
  'It prevents new poisoning; it does not repair history. The context-pressure projection is a fold over durable Session events, so a session whose log already carries an all-zero sample still reads 0% until a later successful call writes a real one. Repairing that log is a core change, not a plugin one.',
  'It sees only what passes through the `llm/stream` waterfall. A settlement appended outside that path is not covered.',
  'It decides by value, not by provenance: an all-zero sample is recognised as the client placeholder rather than being traced back to the adapter that yielded it.',
  'It never withholds a sample an attempt ended successfully with, so a provider that legitimately reports zeros on a successful call still reports them.',
  'It cannot stop the projection from advancing its sampling point on a future sample, cannot change the client\'s `??` fallback, and cannot restore the previous pressure value once one is overwritten — those are core behaviours.',
]

/** What an operator may read back. */
export interface Snapshot {
  /** The resolved mode. */
  readonly mode: Settings['mode']
  /** Chunk streams this mount has wrapped. */
  readonly streams: number
  /** All-zero usage chunks withheld from a failed or aborted attempt. */
  readonly dropped: number
  /** All-zero usage chunks a failed attempt carried, released because mode is `observe`. */
  readonly wouldDrop: number
  /** Held chunks released because the attempt did not fail. */
  readonly kept: number
  /** The properties this plugin does not have, stated where an operator will read them. */
  readonly blindSpots: readonly string[]
}

/** The view this plugin provides under {@link SERVICE_NAME}. */
export interface ZeroUsageGuardService {
  /** A point-in-time copy of the counters. */
  snapshot(): Snapshot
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
export function apply(ctx: Context, config: unknown = {}): void {
  const settings: Settings = normalizeConfig(config)
  let streams = 0
  let dropped = 0
  let wouldDrop = 0
  let kept = 0

  const say = (level: 'info' | 'debug', message: string): void => {
    if (!settings.report) return
    if (level === 'info') ctx.logger.info(`zero-usage-guard: ${message}`)
    else ctx.logger.debug(`zero-usage-guard: ${message}`)
  }

  const service: ZeroUsageGuardService = {
    snapshot: (): Snapshot => ({
      mode: settings.mode,
      streams,
      dropped,
      wouldDrop,
      kept,
      blindSpots: BLIND_SPOTS,
    }),
  }

  ctx.provide(SERVICE_NAME, service)

  if (settings.mode === 'off') {
    say('info', 'mode is off: no listener installed')
    return
  }

  const enforce = settings.mode === 'enforce'

  ctx.on('llm/stream', (_options, next): AsyncIterable<StreamChunk> => {
    streams += 1
    return filterZeroUsage(next(), {
      enforce,
      onDropped: () => {
        dropped += 1
        say('info', 'withheld an all-zero usage chunk from a failed attempt')
      },
      onWouldDrop: () => {
        wouldDrop += 1
        say('info', 'a failed attempt carried an all-zero usage chunk; released because mode is observe')
      },
      onKept: () => {
        kept += 1
      },
    })
  })

  say('info', `installed on llm/stream in ${settings.mode} mode`)
}

/** The loader entry: cordis mounts this object for a row that names the package. */
export default { name, inject, apply }
