/**
 * Задания: прогресс считается по игровым событиям. Каждое задание можно
 * выполнить один раз за период; периоды сменяются каждые 12 часов.
 * Модуль не зависит от хранилища, чтобы его мог использовать и store.ts.
 */

export type QuestEvent =
  | { t: "click" }
  /** Открыто `n` кейсов за раз по цене `price` за штуку. */
  | { t: "case"; n: number; price: number }
  /** Приз из кейса (учитывается в момент показа результата). */
  | { t: "drop"; price: number; color: string; top: boolean; casePrice: number }
  | { t: "sell"; n: number; value: number }
  | { t: "upgrade"; won: boolean; chance: number; items: number; gold: boolean; mystery: boolean };

export type QuestTier = 1 | 2 | 3 | 4;

export type Quest = {
  id: string;
  tier: QuestTier;
  title: string;
  text: string;
  target: number;
  reward: number;
  step: (event: QuestEvent, current: number) => number;
};

export type QuestState = {
  progress: Record<string, number>;
  /** Сколько раз задание выполнено за всё время. */
  done: Record<string, number>;
  /** Задания, награда за которые уже получена в текущем периоде. */
  claimed: Record<string, true>;
  /** Начало периода, к которому относится `claimed`. */
  cycle: number;
};

export const emptyQuests: QuestState = { progress: {}, done: {}, claimed: {}, cycle: 0 };

export const TIERS: Record<QuestTier, { name: string; color: string }> = {
  1: { name: "Лёгкое", color: "#44C987" },
  2: { name: "Среднее", color: "#5E98D9" },
  3: { name: "Сложное", color: "#B77CFF" },
  4: { name: "Эпическое", color: "#FFAE39" },
};

// ---------------------------------------------------------------------------
// Период: задания обновляются в 00:00 и 12:00 по местному времени.
// ---------------------------------------------------------------------------
export const QUEST_PERIOD_HOURS = 12;

function boundary(now: number, next: boolean) {
  const date = new Date(now);
  const start = date.getHours() < QUEST_PERIOD_HOURS ? 0 : QUEST_PERIOD_HOURS;
  date.setHours(next ? start + QUEST_PERIOD_HOURS : start, 0, 0, 0);
  return date.getTime();
}

export const questCycleStart = (now: number) => boundary(now, false);
export const questNextReset = (now: number) => boundary(now, true);

/** С началом нового периода выполненные задания снова становятся доступны. */
export function syncQuests(state: QuestState, now = Date.now()): QuestState {
  const cycle = questCycleStart(now);
  return cycle > state.cycle ? { ...state, cycle, claimed: {} } : state;
}

// ---------------------------------------------------------------------------
// Список заданий
// ---------------------------------------------------------------------------
const COVERT = "#EB4B4B";
const EXTRAORDINARY = "#FFAE39";

type UpgradeEvent = Extract<QuestEvent, { t: "upgrade" }>;
type DropEvent = Extract<QuestEvent, { t: "drop" }>;

const count = (pick: (event: QuestEvent) => number): Quest["step"] => (event, current) => current + pick(event);

const clicks = count((e) => (e.t === "click" ? 1 : 0));
const cases = count((e) => (e.t === "case" ? e.n : 0));
const sold = count((e) => (e.t === "sell" ? e.n : 0));
const soldValue = count((e) => (e.t === "sell" ? e.value : 0));
const upgrades = count((e) => (e.t === "upgrade" ? 1 : 0));
const wins = (ok: (e: UpgradeEvent) => boolean) => count((e) => (e.t === "upgrade" && e.won && ok(e) ? 1 : 0));
const regular = (e: UpgradeEvent) => !e.mystery;
const gold = wins((e) => e.gold);
const drops = (ok: (e: DropEvent) => boolean) => count((e) => (e.t === "drop" && ok(e) ? 1 : 0));
const streak: Quest["step"] = (event, current) =>
  event.t === "upgrade" && !event.mystery ? (event.won ? current + 1 : 0) : current;

export const QUESTS: Quest[] = [
  // ───── Лёгкие ─────
  { id: "click-100", tier: 1, title: "Разминка", text: "Сделать 100 кликов", target: 100, reward: 500, step: clicks },
  { id: "open-3", tier: 1, title: "Первая тройка", text: "Открыть 3 кейса", target: 3, reward: 400, step: cases },
  { id: "sell-3", tier: 1, title: "Торговец", text: "Продать 3 предмета", target: 3, reward: 400, step: sold },
  { id: "upgrade-3", tier: 1, title: "Экспериментатор", text: "Сделать 3 апгрейда (любой исход)", target: 3, reward: 500, step: upgrades },
  { id: "win-1", tier: 1, title: "Первый шаг", text: "Выиграть 1 апгрейд", target: 1, reward: 600, step: wins(regular) },
  { id: "drop-100", tier: 1, title: "Не пустой", text: "Выбить из кейса 3 предмета дороже 100", target: 3, reward: 600, step: drops((e) => e.price >= 100) },

  // ───── Средние ─────
  { id: "click-500", tier: 2, title: "Рабочая смена", text: "Сделать 500 кликов", target: 500, reward: 2500, step: clicks },
  { id: "open-15", tier: 2, title: "Коллекционер кейсов", text: "Открыть 15 кейсов", target: 15, reward: 2500, step: cases },
  { id: "sell-value-3000", tier: 2, title: "Выручка", text: "Продать предметов на сумму 3 000", target: 3000, reward: 2000, step: soldValue },
  { id: "win-5", tier: 2, title: "Везунчик", text: "Выиграть 5 апгрейдов", target: 5, reward: 4000, step: wins(regular) },
  { id: "win-50", tier: 2, title: "Рисковый", text: "Выиграть 3 апгрейда с шансом не выше 50%", target: 3, reward: 5000, step: wins((e) => regular(e) && e.chance <= 50) },
  { id: "batch-5", tier: 2, title: "Оптом", text: "Открыть 5 и более кейсов за один раз", target: 1, reward: 2500, step: count((e) => (e.t === "case" && e.n >= 5 ? 1 : 0)) },
  { id: "multi-3", tier: 2, title: "Сборная", text: "Выиграть 2 апгрейда, поставив 3 и более предметов", target: 2, reward: 4500, step: wins((e) => regular(e) && e.items >= 3) },
  { id: "covert-3", tier: 2, title: "Красный цвет", text: "Выбить из кейсов 3 тайных (красных) предмета", target: 3, reward: 4500, step: drops((e) => e.color.toUpperCase() === COVERT) },
  { id: "pricey-case-3", tier: 2, title: "Дорогой вкус", text: "Открыть 3 кейса стоимостью от 1 000", target: 3, reward: 6000, step: count((e) => (e.t === "case" && e.price >= 1000 ? e.n : 0)) },

  // ───── Сложные ─────
  { id: "click-2000", tier: 3, title: "Марафон", text: "Сделать 2 000 кликов", target: 2000, reward: 10000, step: clicks },
  { id: "open-60", tier: 3, title: "Кейсовый маньяк", text: "Открыть 60 кейсов", target: 60, reward: 12000, step: cases },
  { id: "low20-5", tier: 3, title: "Против шансов", text: "Сделать 5 удачных апгрейдов с шансом не выше 20%", target: 5, reward: 25000, step: wins((e) => regular(e) && e.chance <= 20) },
  { id: "streak-3", tier: 3, title: "Серия побед", text: "Выиграть 3 апгрейда подряд", target: 3, reward: 15000, step: streak },
  { id: "gold-1", tier: 3, title: "Золотая зона", text: "Попасть стрелкой в золотую зону апгрейда", target: 1, reward: 20000, step: gold },
  { id: "knife-2", tier: 3, title: "Остриё удачи", text: "Выбить из кейсов (от 500) 2 ножа или перчатки", target: 2, reward: 25000, step: drops((e) => e.color.toUpperCase() === EXTRAORDINARY && e.casePrice >= 500) },
  { id: "sell-value-50000", tier: 3, title: "Крупный оборот", text: "Продать предметов на сумму 50 000", target: 50000, reward: 15000, step: soldValue },
  { id: "mystery-3", tier: 3, title: "Загадочная удача", text: "Выиграть 3 раза в режиме Mystery", target: 3, reward: 18000, step: wins((e) => e.mystery) },
  { id: "drop-5000", tier: 3, title: "Ценный улов", text: "Выбить из кейсов 2 предмета дороже 5 000", target: 2, reward: 18000, step: drops((e) => e.price >= 5000) },

  // ───── Эпические ─────
  { id: "click-10000", tier: 4, title: "Железные пальцы", text: "Сделать 10 000 кликов", target: 10000, reward: 60000, step: clicks },
  { id: "open-250", tier: 4, title: "Король кейсов", text: "Открыть 250 кейсов", target: 250, reward: 75000, step: cases },
  { id: "low5-1", tier: 4, title: "Невозможное", text: "Выиграть апгрейд с шансом не выше 5%", target: 1, reward: 60000, step: wins((e) => regular(e) && e.chance <= 5) },
  { id: "low10-3", tier: 4, title: "Снайпер", text: "Выиграть 3 апгрейда с шансом не выше 10%", target: 3, reward: 100000, step: wins((e) => regular(e) && e.chance <= 10) },
  { id: "streak-5", tier: 4, title: "Неудержимый", text: "Выиграть 5 апгрейдов подряд", target: 5, reward: 60000, step: streak },
  { id: "gold-3", tier: 4, title: "Золотая лихорадка", text: "Попасть в золотую зону апгрейда 3 раза", target: 3, reward: 120000, step: gold },
  { id: "top-drop", tier: 4, title: "Топ-дроп", text: "Выбить топ-дроп (от ×4 цены) из кейса стоимостью от 1 000", target: 1, reward: 60000, step: drops((e) => e.top && e.casePrice >= 1000) },
  { id: "drop-100k", tier: 4, title: "Джекпот", text: "Выбить из кейса предмет дороже 100 000", target: 1, reward: 150000, step: drops((e) => e.price >= 100000) },
];

export const QUEST_BY_ID = new Map(QUESTS.map((q) => [q.id, q]));

// ---------------------------------------------------------------------------
// Состояние
// ---------------------------------------------------------------------------
/** Награда за задание уже получена в текущем периоде. */
export const questClaimed = (state: QuestState, quest: Quest) => !!state.claimed[quest.id];
export const questProgress = (state: QuestState, quest: Quest) => Math.min(quest.target, state.progress[quest.id] ?? 0);
/** Задание выполнено, награду можно забрать. */
export const questComplete = (state: QuestState, quest: Quest) =>
  !questClaimed(state, quest) && questProgress(state, quest) >= quest.target;

export function claimableCount(state: QuestState) {
  return QUESTS.reduce((total, quest) => total + Number(questComplete(state, quest)), 0);
}

/** Возвращает новое состояние, либо то же самое, если событие ни на что не повлияло. */
export function applyQuestEvent(state: QuestState, event: QuestEvent, now = Date.now()): QuestState {
  const synced = syncQuests(state, now);
  let progress: Record<string, number> | null = null;
  for (const quest of QUESTS) {
    // Выполненное в этом периоде задание закрыто до обновления.
    if (synced.claimed[quest.id]) continue;
    const current = synced.progress[quest.id] ?? 0;
    // Готовое задание ждёт получения награды и дальше не растёт.
    if (current >= quest.target) continue;
    const next = Math.min(quest.target, quest.step(event, current));
    if (next !== current) (progress ??= { ...synced.progress })[quest.id] = next;
  }
  return progress ? { ...synced, progress } : synced;
}

/** Применяет награду: задание закрывается до следующего обновления. */
export function claimQuestState(state: QuestState, quest: Quest, now = Date.now()): QuestState {
  const synced = syncQuests(state, now);
  return {
    ...synced,
    progress: { ...synced.progress, [quest.id]: 0 },
    done: { ...synced.done, [quest.id]: (synced.done[quest.id] ?? 0) + 1 },
    claimed: { ...synced.claimed, [quest.id]: true },
  };
}
