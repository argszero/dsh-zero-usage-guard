/** Mounted the way a profile mounts it: a real Cordis context and a real waterfall. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import plugin, { BLIND_SPOTS, SERVICE_NAME } from '../lib/index.js'

const tick = () => new Promise(resolve => setImmediate(resolve))

const PLACEHOLDER = { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
const usage = { type: 'usage', usage: PLACEHOLDER }
const stop = { type: 'finish', reason: { kind: 'stop' } }
const error = { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'nope' } } }

async function composed(config) {
  const ctx = new Context()
  await ctx.plugin(plugin, config)
  await tick()
  return ctx
}

/**
 * Drive the plugin the way the agent loop does: the listener wraps the iterable the
 * waterfall's own fallback returns. The explicit `thisArg` is what
 * `LlmRuntime.streamWithRegistration()` passes.
 */
async function drive(ctx, chunks) {
  async function* source() { for (const chunk of chunks) yield chunk }
  const out = []
  for await (const chunk of ctx.waterfall({ provider: 'test' }, 'llm/stream', {}, () => source())) out.push(chunk)
  return out
}

test('mounting provides the counters under their service name', async () => {
  const ctx = await composed({ mode: 'enforce', report: false })
  const service = ctx.get(SERVICE_NAME)
  assert.ok(service !== undefined)
  assert.deepEqual(service.snapshot(), {
    mode: 'enforce', streams: 0, dropped: 0, wouldDrop: 0, kept: 0, blindSpots: BLIND_SPOTS,
  })
})

test('a failed attempt reaches the consumer without its zero usage chunk', async () => {
  const ctx = await composed({ mode: 'enforce', report: false })
  const out = await drive(ctx, [usage, error])
  assert.deepEqual(out, [error], 'the settlement carries no sample, so the projection keeps its reading')
  assert.equal(ctx.get(SERVICE_NAME).snapshot().dropped, 1)
})

test('a successful attempt is untouched end to end', async () => {
  const ctx = await composed({ mode: 'enforce', report: false })
  const out = await drive(ctx, [usage, stop])
  assert.deepEqual(out, [usage, stop])
  assert.equal(ctx.get(SERVICE_NAME).snapshot().kept, 1)
})

test('observe mode releases the chunk and counts what it would have dropped', async () => {
  const ctx = await composed({ mode: 'observe', report: false })
  const out = await drive(ctx, [usage, error])
  assert.deepEqual(out, [usage, error])
  const snapshot = ctx.get(SERVICE_NAME).snapshot()
  assert.equal(snapshot.wouldDrop, 1)
  assert.equal(snapshot.dropped, 0)
})

test('off mode installs no listener at all', async () => {
  const ctx = await composed({ mode: 'off', report: false })
  const out = await drive(ctx, [usage, error])
  assert.deepEqual(out, [usage, error])
  assert.equal(ctx.get(SERVICE_NAME).snapshot().streams, 0, 'nothing wrapped the stream')
})

test('the module exposes the loader contract: a default export, a name, and no hard service', async () => {
  const manifest = await import('../lib/index.js')
  assert.equal(typeof manifest.default?.apply, 'function')
  assert.equal(manifest.name, 'zero-usage-guard')
  assert.deepEqual(manifest.inject, [])
})

test('a refused configuration names the key rather than mounting', async () => {
  await assert.rejects(async () => {
    const ctx = new Context()
    await ctx.plugin(plugin, { mode: 'sometimes' })
  }, /mode must be one of enforce, observe, off/)
})
