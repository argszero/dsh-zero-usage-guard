/**
 * The row's configuration: what it defaults to, and what it refuses.
 *
 * @module
 */

/** How the installed filter treats an all-zero usage chunk. */
export type Mode = 'enforce' | 'observe' | 'off'

/** Every mode this plugin honours. */
export const MODES = Object.freeze(['enforce', 'observe', 'off'] as const satisfies readonly Mode[])

/** Validated settings a mount runs with. */
export interface Settings {
  /**
   * `enforce` (default) drops an all-zero usage chunk when its attempt ends in
   * `error` or `aborted`, so the settlement carries no usage sample and the
   * context-pressure projection keeps its previous reading.
   * `observe` runs the same decision and counts it, but releases the chunk —
   * the shape to mount first on a deployment whose behaviour you do not want to
   * change yet.
   * `off` installs no listener at all.
   */
  readonly mode: Mode
  /** Log each dropped and each would-be-dropped chunk. */
  readonly report: boolean
}

const DEFAULTS: Settings = Object.freeze({ mode: 'enforce', report: true })

/**
 * Validate one row's configuration.
 * @param raw - the row's `config`, or nothing.
 * @returns frozen settings.
 * @throws TypeError naming the refused key.
 */
export function normalizeConfig(raw?: unknown): Settings {
  if (raw === undefined || raw === null) return DEFAULTS
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('zero-usage-guard: config must be an object')
  }
  const input = raw as Record<string, unknown>

  const mode = input['mode'] ?? DEFAULTS.mode
  if (typeof mode !== 'string' || !(MODES as readonly string[]).includes(mode)) {
    throw new TypeError(`zero-usage-guard: mode must be one of ${MODES.join(', ')}; received ${JSON.stringify(mode)}`)
  }

  const report = input['report'] ?? DEFAULTS.report
  if (typeof report !== 'boolean') {
    throw new TypeError(`zero-usage-guard: report must be a boolean; received ${JSON.stringify(report)}`)
  }

  return Object.freeze({ mode: mode as Mode, report })
}

/** The value a mount uses when no configuration reaches it. */
export function defaultConfig(): Settings {
  return DEFAULTS
}
