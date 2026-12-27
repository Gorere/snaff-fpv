import { useSyncExternalStore } from "react";
import { QUEST_BY_ID, applyQuestEvent, claimQuestState, emptyQuests, questComplete, syncQuests } from "./quests";
import type { QuestEvent, QuestState } from "./quests";
import { applyRtpRound, applyRtpResults, createInitialRtp, normalizeRtp } from "./rtp";
import type { RtpState } from "./rtp";

export type InvItem = { uid: string; itemId: string; ts: number; source: "case" | "upgrade" };

export type Drop = { key: string; itemId: string; caseSlug?: string; nick: string; source: "case" | "upgrade"; mine?: boolean };

/**
 * An upgrade whose outcome is decided but whose animation is still playing.
 * The inventory and balance change only when it is settled, so the result is
 * not spoiled early; it is saved so a reload mid-animation cannot lose it.
 */
export type Pending = {
  remove: string[];
  cash: number;
  award: InvItem[];
  won: boolean;
  /** Leftover from the previous stake-based RTP meter; kept so old in-flight saves still load. */
  stake?: number;
  payout?: number;
  best?: { itemId: string; price: number };
  /** Событие для заданий: засчитывается вместе с результатом, а не в начале анимации. */
  quest?: QuestEvent;
};

export type State = {
  balance: number;
  inventory: InvItem[];
  clicks: number;
  earned: number;
  casesOpened: number;
  upgradesMade: number;
  upgradesWon: number;
  bestDrop: { itemId: string; price: number } | null;
  sound: boolean;
  turbo: boolean;
  weeklyClaim: number;
  mystery: boolean;
  pending: Pending | null;
  quests: QuestState;
  rtp: RtpState;
};

const KEY = "caser-sim-v1";

const initial: State = {
  balance: 0,
  inventory: [],
  clicks: 0,
  earned: 0,
  casesOpened: 0,
  upgradesMade: 0,
  upgradesWon: 0,
  bestDrop: null,
  sound: true,
  turbo: false,
  weeklyClaim: 0,
  mystery: false,
  pending: null,
  quests: emptyQuests,
  rtp: createInitialRtp(),
};

function settle(s: State): State {
  const round = s.pending;
  if (!round) return s;
  const staked = new Set(round.remove);
  const best = round.best;
  return {
    ...s,
    pending: null,
    balance: Math.round((s.balance - round.cash) * 100) / 100,
    inventory: [...round.award, ...s.inventory.filter((entry) => !staked.has(entry.uid))],
    upgradesMade: s.upgradesMade + 1,
    upgradesWon: s.upgradesWon + Number(round.won),
    bestDrop: best && (!s.bestDrop || best.price > s.bestDrop.price) ? best : s.bestDrop,
    quests: round.quest ? applyQuestEvent(s.quests, round.quest) : s.quests,
    rtp: applyRtpRound(s.rtp, round.won),
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved: State = { ...initial, ...JSON.parse(raw) };
      // Older saves have no quest period; a period may also have ended while the site was closed.
      saved.quests = syncQuests({ ...emptyQuests, ...saved.quests });
      saved.rtp = normalizeRtp(saved.rtp);
      if (!saved.pending) return saved;
      // The page was closed mid-animation: finish that round now.
      const settled = settle(saved);
      localStorage.setItem(KEY, JSON.stringify(settled));
      return settled;
    }
  } catch {
    /* ignore */
  }
  return initial;
}

let state: State = load();
const listeners = new Set<() => void>();

export function getState() {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  // round balance to cents to avoid float drift
  state.balance = Math.round(state.balance * 100) / 100;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

/** Applies the pending upgrade round, if any. Safe to call repeatedly. */
export function settlePending() {
  if (state.pending) setState(settle(state));
}

/** Records case results in the shared RTP meter. */
export function trackRtpResults(results: boolean[]) {
  if (!results.length) return;
  setState({ rtp: applyRtpResults(state.rtp, results) });
}

/** Засчитывает игровое событие в заданиях. */
export function trackQuest(event: QuestEvent) {
  const quests = applyQuestEvent(state.quests, event);
  if (quests !== state.quests) setState({ quests });
}

/** Открывает выполненные задания заново, если начался новый 12-часовой период. */
export function refreshQuests() {
  const quests = syncQuests(state.quests);
  if (quests !== state.quests) setState({ quests });
}

/** Забирает награду выполненного задания. Возвращает сумму награды (0, если задание ещё не выполнено). */
export function claimQuest(id: string) {
  refreshQuests();
  const quest = QUEST_BY_ID.get(id);
  if (!quest || !questComplete(state.quests, quest)) return 0;
  setState((s) => ({
    balance: s.balance + quest.reward,
    earned: s.earned + quest.reward,
    quests: claimQuestState(s.quests, quest),
  }));
  return quest.reward;
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => sel(state)
  );
}

let counter = 0;
export function uid() {
  counter++;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function newInventoryItems(itemIds: string[], source: InvItem["source"]): InvItem[] {
  const now = Date.now();
  return itemIds.map((itemId, i) => ({ uid: uid(), itemId, ts: now + i, source }));
}

export function addItems(itemIds: string[], source: InvItem["source"]): InvItem[] {
  const added = newInventoryItems(itemIds, source);
  setState((s) => ({ inventory: [...added, ...s.inventory] }));
  return added;
}

export function removeItems(uids: string[]) {
  const set = new Set(uids);
  setState((s) => ({ inventory: s.inventory.filter((i) => !set.has(i.uid)) }));
}

export function resetAll() {
  setState({
    ...initial,
    // Preferences are kept; all gameplay progress, including RTP, is reset.
    sound: state.sound,
    turbo: state.turbo,
    rtp: createInitialRtp(),
    quests: emptyQuests,
  });
}

// ---------------------------------------------------------------------------
// Live feed (simulated global drops + your own)
// ---------------------------------------------------------------------------
let feed: Drop[] = [];
const feedListeners = new Set<() => void>();

export function pushDrop(d: Omit<Drop, "key">) {
  feed = [{ ...d, key: uid() }, ...feed].slice(0, 30);
  feedListeners.forEach((l) => l());
}

export function useFeed() {
  return useSyncExternalStore(
    (cb) => {
      feedListeners.add(cb);
      return () => feedListeners.delete(cb);
    },
    () => feed
  );
}
