# @argszero/dsh-zero-usage-guard

Stop a **failed model call** from overwriting the context-usage ring with `0%`.

When a request fails, DeepSeek Harness settles the attempt with a `usage` chunk
whose numbers are the client's initialised zero skeleton rather than a
measurement. The context-pressure projection samples every settlement alike, so
that zero replaces the last real reading and the ring drops to `0%` — looking
like the conversation was wiped, while the durable history is intact.

This plugin holds an all-zero `usage` chunk across the `llm/stream` waterfall and
releases it only when the attempt does not end in `error` or `aborted`:

```text
adapter ──▶ llm/stream waterfall ──▶ filter ──▶ agent loop ──▶ assistant/attempt
                                     │
                     all-zero usage held until the outcome is known
                                     │
                     finish = error | aborted  ⇒  withheld
                     finish = stop | tool-calls ⇒  released
```

## Why the seam works

The durability is not incidental. `LlmRuntime.stream()` returns the waterfall's
own result (`packages/llm/llm/src/index.ts`, `streamWithRegistration`), and the
agent loop consumes that value verbatim — `for await (const chunk of stream)
live.push(chunk)` — before appending the accumulator's snapshot as
`assistant/attempt` (`packages/core/agent-loop/src/agent.ts`). A listener on this
waterfall therefore decides what is **persisted**, not only what a reader sees.

The projection side is `packages/llm/token-meter/src/usage-projection.ts`:
`usageOf()` reads `assistant/message` and `assistant/attempt` alike, and the
`contextPressure` fold overwrites `pressureTokens` with the sample and advances
`sampledSurfaceTokens` in the same step, so the published
`projectedTokens = max(0, pressureTokens + surfaceTokens - sampledSurfaceTokens)`
becomes `0`. Withholding the sample makes `usageOf()` return `undefined`, and the
fold keeps the previous reading instead.

## Install

```sh
dsh plugin add github:argszero/dsh-zero-usage-guard#v0.1.0
```

The package is not on npm yet, so this repository is the distribution channel: the
tag carries the built `lib/`, the bundle patch and this file. It declares
`dsh.bundle.patch`, so `dsh plugin add` mounts it; a bare `npm install` does not.

## Configuration

```yaml
- id: zero-usage-guard
  name: '@argszero/dsh-zero-usage-guard'
  config:
    mode: enforce   # enforce | observe | off
    report: true
```

- **`enforce`** (default) withholds an all-zero usage chunk from an attempt that
  ends in `error` or `aborted`.
- **`observe`** runs the same decision and counts it, but releases every chunk —
  mount this first if you want the numbers before the behaviour.
- **`off`** installs no listener.

`inject` is empty and the plugin provides no required service, so it composes
with any profile that declares the `llm/stream` waterfall.

## What a real failed call keeps

A request that consumed tokens before it was rejected reports non-zero counts, and
those are **released untouched** — the filter only withholds a sample that reports
no measurement at all (`inputTokens`, `outputTokens`, `totalTokens`,
`cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens` all zero or absent). The
client skeleton is recognisable by value: it omits the cache keys entirely, because
`mapUsage` emits those only when they are non-zero.

## Blind spots

- **It prevents new poisoning; it does not repair history.** The projection is a
  fold over durable Session events, so a session whose log already carries an
  all-zero sample still reads `0%` until a later successful call writes a real
  one. Repairing that log is a core change, not a plugin one.
- It sees only what passes through `llm/stream`; a settlement appended outside
  that path is not covered.
- It decides by value, not provenance: it recognises the placeholder rather than
  tracing it to the adapter that yielded it.
- It never withholds a sample from a successful attempt, so a provider that
  legitimately reports zeros on success still reports them.
- It cannot stop the projection from advancing its sampling point on a future
  sample, cannot change the client's `??` fallback, and cannot restore a
  `pressureTokens` value already overwritten — those are core behaviours.

## Reading the counters

The mount provides `zeroUsageGuard`:

```js
ctx.get('zeroUsageGuard').snapshot()
// { mode, streams, dropped, wouldDrop, kept, blindSpots }
```

## Related report

Discussion **#14387** (`TCPsoftware`) records the observation, the data-plane
audit showing the history is intact, and the root-cause chain through
`llm-pi-ai`'s error branch and `token-meter`'s sampling. This plugin implements the
mitigation that report's suggestion 2 and 3 describe, at the one layer a plugin can
reach; the core-side repairs it also proposes (a projection-side zero guard, and
binding the sampling-point advance to an actual pressure change) remain the
maintainers' to make.

## License

MIT
