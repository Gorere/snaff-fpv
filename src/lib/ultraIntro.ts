/**
 * Timeline of the short top-drop cinematics for Ultra-Premium cases.
 * The cinematic always shows the exact cover of the opened case (`case.image`):
 * it falls onto the floor, cracks, then shatters into glass-like shards,
 * and only after that the roulette roll begins.
 */

export const ULTRA_INTRO_MS = 5400;
/** The case hits the floor: impact sound + shockwaves + dust + sparks. */
export const ULTRA_IMPACT_MS = 1290;
/** The bounce lands back on the floor (softer impact sound). */
export const ULTRA_SECOND_IMPACT_MS = 2320;
/** Cracks finish spreading and the case bursts into shards. */
export const ULTRA_SHATTER_MS = 2810;
