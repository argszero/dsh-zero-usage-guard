/**
 * The filter itself: one async-generator wrapper over the model-call chunk stream.
 *
 * A failed model call settles with a `usage` chunk whose numbers are the client's
 * initialised zero skeleton rather than a measurement, and the context-pressure
 * projection samples every settlement alike. This wrapper holds an all-zero usage
 * chunk until the attempt's outcome is known, and withholds it when that outcome is
 * `error` or `aborted`.
 *
 * @module
 */

import type { StreamChunk, TokenUsage } from '@deepseek-ai/dsh-llm'

/** Counter hooks a mount supplies. */
export interface FilterHooks {
  /** Whether a withheld chunk is dropped (enforce) or released (observe). */
  readonly enforce: boolean
  /** One all-zero usage chunk was withheld for good. */
  readonly onDropped: () => void
  /** One all-zero usage chunk would have been withheld, and was released instead. */
  readonly onWouldDrop: () => void
  /** One held chunk was released because the attempt did not fail. */
  readonly onKept: () => void
}

const isZero = (value: number | undefined): boolean => (value ?? 0) === 0

/**
 * Whether one usage sample reports no measurement at all.
 *
 * Every field counts, including the optional ones. An adapter that reports a real
 * call leaves at least `inputTokens` non-zero, while the placeholder a failed call
 * carries is the client's initialised skeleton: zero everywhere, and missing the
 * cache keys entirely because the adapter emits those only when they are non-zero
 * (`packages/llm/llm-pi-ai/src/stream.ts`, `mapUsage`).
 *
 * @param usage - one reported sample.
 * @returns whether the sample carries no measurement.
 */
export function isAllZeroUsage(usage: TokenUsage): boolean {
  return isZero(usage.inputTokens)
    && isZero(usage.outputTokens)
    && isZero(usage.totalTokens)
    && isZero(usage.cacheReadTokens)
    && isZero(usage.cacheWriteTokens)
    && isZero(usage.reasoningTokens)
}

/**
 * Whether one chunk is a finish that ends an attempt without a measurement.
 *
 * The switch falls through to `false` on purpose: `FinishReason` is
 * merge-extensible, so a reason added later must not be read as a failure.
 *
 * @param chunk - any stream chunk.
 * @returns whether the chunk is a terminal `error` or `aborted` finish.
 */
export function isFailingFinish(chunk: StreamChunk): boolean {
  if (chunk.type !== 'finish') return false
  switch (chunk.reason.kind) {
    case 'error':
    case 'aborted':
      return true
    default:
      return false
  }
}

/**
 * Wrap one chunk stream, holding an all-zero usage chunk until its attempt's
 * outcome is known.
 *
 * Chunk order is preserved: a held sample is released before whatever chunk
 * followed it, so a successful stream keeps `usage` before its `finish`.
 *
 * @param source - the chunk stream an inner listener produced.
 * @param hooks - whether to withhold, and what to count.
 * @returns the filtered chunk stream.
 */
export async function* filterZeroUsage(
  source: AsyncIterable<StreamChunk>,
  hooks: FilterHooks,
): AsyncIterable<StreamChunk> {
  let held: StreamChunk | undefined
  for await (const chunk of source) {
    if (chunk.type === 'usage' && isAllZeroUsage(chunk.usage)) {
      if (held !== undefined) {
        // A second zero sample in one attempt: release the first so order holds.
        hooks.onKept()
        yield held
      }
      held = chunk
      continue
    }
    if (held !== undefined) {
      const releasing = held
      held = undefined
      if (isFailingFinish(chunk)) {
        if (hooks.enforce) {
          hooks.onDropped()
        } else {
          hooks.onWouldDrop()
          yield releasing
        }
      } else {
        hooks.onKept()
        yield releasing
      }
    }
    yield chunk
  }
  if (held !== undefined) {
    // The stream ended with no finish chunk: release rather than lose a sample.
    hooks.onKept()
    yield held
  }
}
