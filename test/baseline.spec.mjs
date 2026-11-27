/**
 * The control: with nothing mounted, the placeholder reaches the consumer.
 *
 * This file exists so the plugin's own assertion has something to be a difference
 * from. It drives the same waterfall with no listener installed and records what a
 * settlement looks like before the guard exists — the zero usage chunk survives,
 * which is exactly the sample the context-pressure projection later reads.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { Context } from '@deepseek-ai/cordis'

const PLACEHOLDER = { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
const usage = { type: 'usage', usage: PLACEHOLDER }
const error = { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'nope' } } }

async function driveBare(chunks) {
  const ctx = new Context()
  async function* source() { for (const chunk of chunks) yield chunk }
  const out = []
  for await (const chunk of ctx.waterfall({ provider: 'test' }, 'llm/stream', {}, () => source())) out.push(chunk)
  return out
}

test('without the guard, a failed attempt carries its zero usage chunk to the durable settlement', async () => {
  const out = await driveBare([usage, error])
  assert.deepEqual(out, [usage, error], 'this is the sample usageOf() later reads as a real measurement')
})
