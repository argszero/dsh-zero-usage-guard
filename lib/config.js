/**
 * The row's configuration: what it defaults to, and what it refuses.
 *
 * @module
 */
/** Every mode this plugin honours. */
export const MODES = Object.freeze(['enforce', 'observe', 'off']);
const DEFAULTS = Object.freeze({ mode: 'enforce', report: true });
/**
 * Validate one row's configuration.
 * @param raw - the row's `config`, or nothing.
 * @returns frozen settings.
 * @throws TypeError naming the refused key.
 */
export function normalizeConfig(raw) {
    if (raw === undefined || raw === null)
        return DEFAULTS;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        throw new TypeError('zero-usage-guard: config must be an object');
    }
    const input = raw;
    const mode = input['mode'] ?? DEFAULTS.mode;
    if (typeof mode !== 'string' || !MODES.includes(mode)) {
        throw new TypeError(`zero-usage-guard: mode must be one of ${MODES.join(', ')}; received ${JSON.stringify(mode)}`);
    }
    const report = input['report'] ?? DEFAULTS.report;
    if (typeof report !== 'boolean') {
        throw new TypeError(`zero-usage-guard: report must be a boolean; received ${JSON.stringify(report)}`);
    }
    return Object.freeze({ mode: mode, report });
}
/** The value a mount uses when no configuration reaches it. */
export function defaultConfig() {
    return DEFAULTS;
}
