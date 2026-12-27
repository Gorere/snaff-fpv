/**
 * Adaptive RTP, shared by cases and upgrades.
 *
 * Rules (deliberately simple and gentle):
 * - a win (a winning upgrade or a top drop from a case) sets the meter to 99%;
 * - every miss (a lost upgrade or a case without a top drop) raises it a little,
 *   up to 110%. Twenty misses in a row lift it from 99% back to the maximum.
 *
 * The value only scales chances: 90% => 0.9x chance, 110% => 1.1x chance.
 * It is not a promise about future drops.
 */

export type RtpState = { value: number; history: boolean[] };
export type RtpTone = "red" | "orange" | "green";

export const RTP_MIN = 90;
export const RTP_MAX = 110;
export const RTP_WINDOW = 20;
/** Any win (a winning upgrade or a top drop) sets the meter exactly here. */
export const RTP_WIN_VALUE = 99;
/** Each miss raises the meter; 20 misses lift 99% back to 110%. */
export const RTP_LOSS_STEP = 0.55;

export function createInitialRtp(): RtpState {
  return { value: 100, history: [] };
}

export function clampRtp(value: number) {
  return Math.min(RTP_MAX, Math.max(RTP_MIN, value));
}

type LegacyRound = { stake?: number; payout?: number };

function legacyWon(round: LegacyRound) {
  const stake = Number(round.stake);
  const payout = Number(round.payout);
  if (!(stake > 0)) return payout > 0;
  // Regular upgrade losses pay out 0; mystery "losses" still pay, but less than the stake.
  return payout >= stake * 0.999;
}

export function normalizeRtp(value: unknown): RtpState {
  const state = (value ?? {}) as Partial<RtpState> & { rounds?: LegacyRound[] };
  let history: boolean[] = [];
  if (Array.isArray(state.history)) {
    history = state.history.filter((won): won is boolean => typeof won === "boolean").slice(-RTP_WINDOW);
  } else if (Array.isArray(state.rounds)) {
    // Saves from the previous stake/payout-based meter.
    history = state.rounds
      .filter((round) => !!round && (Number.isFinite(round.stake) || Number.isFinite(round.payout)))
      .map(legacyWon)
      .slice(-RTP_WINDOW);
  }
  const raw = Number((value as Partial<RtpState> | null | undefined)?.value);
  return { value: Number.isFinite(raw) ? clampRtp(raw) : 100, history };
}

/** Applies one settled result to the adaptive RTP meter. */
export function applyRtpRound(previous: RtpState, won: boolean): RtpState {
  const current = normalizeRtp(previous);
  const history = [...current.history, won].slice(-RTP_WINDOW);
  // A win always snaps the meter to exactly 99%; misses can only lift it,
  // so it can never fall after a loss.
  const value = won ? RTP_WIN_VALUE : current.value + RTP_LOSS_STEP;
  return { value: Math.round(clampRtp(value) * 1000) / 1000, history };
}

/** Applies a batch of results (e.g. several cases opened at once). Losses are
 * applied first so a batch containing a win always ends at 99% or below. */
export function applyRtpResults(previous: RtpState, results: boolean[]): RtpState {
  let state = normalizeRtp(previous);
  const ordered = [...results].sort((a, b) => Number(a) - Number(b));
  for (const won of ordered) state = applyRtpRound(state, won);
  return state;
}

/** The actual chance is adjusted by at most 10% in either direction. */
export function rtpChanceMultiplier(value: number) {
  return Math.min(1.1, Math.max(0.9, clampRtp(value) / 100));
}

/** Colour ranges from the request, using the value shown with one decimal. */
export function rtpTone(value: number): RtpTone {
  const shown = Math.round(clampRtp(value) * 10) / 10;
  if (shown < 96) return "red";
  if (shown <= 100) return "orange";
  return "green";
}

export const RTP_COLORS: Record<RtpTone, string> = {
  red: "#FF6B6B",
  orange: "#FFAE39",
  green: "#44C987",
};

export function formatRtp(value: number) {
  return `${clampRtp(value).toFixed(1)}%`;
}
