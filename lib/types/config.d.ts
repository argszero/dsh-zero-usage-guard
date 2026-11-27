/**
 * The row's configuration: what it defaults to, and what it refuses.
 *
 * @module
 */
/** How the installed filter treats an all-zero usage chunk. */
export type Mode = 'enforce' | 'observe' | 'off';
/** Every mode this plugin honours. */
export declare const MODES: readonly ["enforce", "observe", "off"];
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
    readonly mode: Mode;
    /** Log each dropped and each would-be-dropped chunk. */
    readonly report: boolean;
}
/**
 * Validate one row's configuration.
 * @param raw - the row's `config`, or nothing.
 * @returns frozen settings.
 * @throws TypeError naming the refused key.
 */
export declare function normalizeConfig(raw?: unknown): Settings;
/** The value a mount uses when no configuration reaches it. */
export declare function defaultConfig(): Settings;
//# sourceMappingURL=config.d.ts.map