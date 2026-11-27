/** The filter in isolation: what it holds, what it releases, and in what order. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { filterZeroUsage, isAllZeroUsage, isFailingFinish } from '../lib/filter.js'

/** The placeholder a failed call carries: zero everywhere, cache keys absent. */
const PLACEHOLDER = { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
/** A real measurement. */
const REAL = { inputTokens: 900, outputTokens: 12, totalTokens: 912, cacheReadTokens: 2_560 }

const stop = { type: 'finish', reason: { kind: 'stop' } }
const toolCalls = { type: 'finish', reason: { kind: 'tool-calls' } }
const error = { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'nope' } } }
const aborted = { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'stopped' } } }

const delta = text => ({ type: 'text-delta', index: 0, text })

async function run(chunks, { enforce = true } = {}) {
  const counts = { dropped: 0, wouldDrop: 0, kept: 0 }
  async function* source() { for (const chunk of chunks) yield chunk }
  const out = []
  for await (const chunk of filterZeroUsage(source(), {
    enforce,
    onDropped: () => { counts.dropped += 1 },
    onWouldDrop: () => { counts.wouldDrop += 1 },
    onKept: () => { counts.kept += 1 },
  })) out.push(chunk)
  return { out, counts }
}

test('a placeholder followed by an error finish is withheld', async () => {
  const { out, counts } = await run([{ type: 'usage', usage: PLACEHOLDER }, error])
  assert.deepEqual(out, [error])
  assert.equal(counts.dropped, 1)
  assert.equal(counts.kept, 0)
})

test('a placeholder followed by an aborted finish is withheld', async () => {
  const { out, counts } = await run([{ type: 'usage', usage: PLACEHOLDER }, aborted])
  assert.deepEqual(out, [aborted])
  assert.equal(counts.dropped, 1)
})

test('a placeholder on a successful attempt is released, before its finish', async () => {
  const usage = { type: 'usage', usage: PLACEHOLDER }
  const { out, counts } = await run([usage, stop])
  assert.deepEqual(out, [usage, stop], 'order is preserved and nothing is lost')
  assert.equal(counts.kept, 1)
  assert.equal(counts.dropped, 0)
})

test('a real sample survives a failed attempt, because the call did consume tokens', async () => {
  const usage = { type: 'usage', usage: REAL }
  const { out, counts } = await run([usage, error])
  assert.deepEqual(out, [usage, error])
  assert.equal(counts.kept, 0)
  assert.equal(counts.dropped, 0, 'a non-zero sample is never a candidate')
})

test('a placeholder is released before the chunks that follow it', async () => {
  const usage = { type: 'usage', usage: PLACEHOLDER }
  const { out } = await run([usage, delta('a'), toolCalls])
  assert.deepEqual(out, [usage, delta('a'), toolCalls])
})

test('a stream that ends with no finish chunk releases the held sample', async () => {
  const usage = { type: 'usage', usage: PLACEHOLDER }
  const { out, counts } = await run([usage, delta('a')])
  assert.deepEqual(out, [usage, delta('a')])
  assert.equal(counts.kept, 1, 'a sample is never lost to a truncated stream')
})

test('two placeholders in one attempt: the first is released, the last decides', async () => {
  const usage = { type: 'usage', usage: PLACEHOLDER }
  const { out, counts } = await run([usage, usage, error])
  assert.deepEqual(out, [usage, error])
  assert.equal(counts.kept, 1)
  assert.equal(counts.dropped, 1)
})

test('observe mode counts the drop and releases the chunk anyway', async () => {
  const usage = { type: 'usage', usage: PLACEHOLDER }
  const { out, counts } = await run([usage, error], { enforce: false })
  assert.deepEqual(out, [usage, error])
  assert.equal(counts.wouldDrop, 1)
  assert.equal(counts.dropped, 0)
})

test('isAllZeroUsage reads every field, including the optional ones', () => {
  assert.equal(isAllZeroUsage(PLACEHOLDER), true, 'the skeleton omits the cache keys')
  assert.equal(isAllZeroUsage({ ...PLACEHOLDER, inputTokens: undefined }), true)
  assert.equal(isAllZeroUsage({ ...PLACEHOLDER, cacheReadTokens: 1 }), false)
  assert.equal(isAllZeroUsage({ ...PLACEHOLDER, cacheWriteTokens: 1 }), false)
  assert.equal(isAllZeroUsage({ ...PLACEHOLDER, reasoningTokens: 1 }), false)
  assert.equal(isAllZeroUsage({ ...PLACEHOLDER, outputTokens: 1 }), false)
  assert.equal(isAllZeroUsage(REAL), false)
})

test('isFailingFinish separates the two failing kinds from the rest', () => {
  assert.equal(isFailingFinish(error), true)
  assert.equal(isFailingFinish(aborted), true)
  assert.equal(isFailingFinish(stop), false)
  assert.equal(isFailingFinish(toolCalls), false)
  assert.equal(isFailingFinish(delta('a')), false)
})
