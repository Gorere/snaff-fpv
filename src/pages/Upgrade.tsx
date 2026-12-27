import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Coin, GreenButton, ItemImage, Price, navigate, preloadItemImage } from "../components/chrome";
import { preloadLuckyDropAssets } from "../components/LuckyDrop";
import MysteryScene, { SmokeVideo } from "../components/MysteryScene";
import UpgradeWinReveal from "../components/UpgradeWinReveal";
import type { WinRevealData } from "../components/UpgradeWinReveal";
import Wheel, { WheelControls, wheelLandingAngle, wheelSweep } from "../components/wheel";
import type { DB, Item, Preset } from "../lib/data";
import { MYSTERY_MAX, MYSTERY_MIN, PRESETS, fmt, fmtInt, itemArtScale, parseName, presetTarget, rollMystery, rollSuperDrop, targetLocked, upgradeChance } from "../lib/data";
import { rightAltHeld, rightCtrlHeld } from "../lib/secret";
import { preloadSounds, sfx } from "../lib/sound";
import { getState, newInventoryItems, pushDrop, setState, settlePending, useStore } from "../lib/store";

const ICONS = "/cdn/fa/icons/";
const PAGE_SIZE = 16;
const PRESET_LABELS = Object.keys(PRESETS) as Preset[];
const MAX_ITEMS = 6;
// Timings of the original: the wheel lands after 7 s (1.5 s in turbo); a Mystery
// prize is revealed 3 s + 1.5 s + 0.5 s after the upgrade starts.
const SPIN_MS = 7000;
const TURBO_MS = 1500;
const MYSTERY_REVEAL_MS = 5000;

type Selection = { uid: string; item: Item };
type Round = { id: number; chance: number; won: boolean; superDropShown: boolean; superDropWon: boolean };

const cents = (value: number) => Math.round(value * 100) / 100;
const parseFilter = (s: string) => Number(s.trim().replace(",", "."));

function selectedTitle(count: number, withCash: boolean) {
  if (!count) return withCash ? "Выбран баланс" : "Выберите предметы и баланс для использования";
  const one = count % 10 === 1 && count % 100 !== 11;
  const few = count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14);
  return `${one ? "Выбран" : "Выбрано"} ${count} ${one ? "предмет" : few ? "предмета" : "предметов"}${withCash ? " и баланс" : ""}`;
}

function UpgradeItem({ item, variant = "grid", pressed = false, locked = false, bare = false, backdrop, disabled, onClick }: {
  item: Item;
  variant?: "grid" | "featured" | "stack";
  pressed?: boolean;
  locked?: boolean;
  bare?: boolean;
  backdrop?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const { weapon, skin, exterior, stattrak, souvenir } = parseName(item.name);
  const props = {
    className: "upgrade-item",
    "data-variant": variant,
    "data-bare": bare ? "" : undefined,
    "data-locked": locked ? "" : undefined,
    style: { "--rarity": item.color, "--art-scale": itemArtScale(item) } as CSSProperties,
  };
  const portrait = (
    <>
      {backdrop && <span className="upgrade-item-backdrop">{backdrop}</span>}
      <ItemImage className="upgrade-item-image" src={item.img} loading={variant === "featured" ? "eager" : "lazy"} />
      <span className="upgrade-item-price">
        <strong>{fmt(item.price)}<Coin className="upgrade-item-coin" /></strong>
        {(exterior || stattrak || souvenir) && <small>{stattrak && <b>ST </b>}{souvenir && <b>SV </b>}{exterior}</small>}
      </span>
      <span className="upgrade-item-name">
        <strong>{weapon}</strong>
        {skin && <span>{skin}</span>}
      </span>
      {locked && <span className="upgrade-item-lock"><img src={`${ICONS}upgrade/lock.svg`} alt="" /></span>}
    </>
  );
  return onClick ? (
    <button {...props} type="button" aria-label={variant === "grid" ? item.name : `Убрать ${item.name}`} title={item.name} aria-pressed={variant === "grid" ? pressed : undefined} disabled={disabled || locked} onClick={onClick}>{portrait}</button>
  ) : <div {...props}>{portrait}</div>;
}

function Pager({ page, pages, setPage, label, disabled }: { page: number; pages: number; setPage: (n: number) => void; label: string; disabled: boolean }) {
  if (pages < 2) return null;
  return (
    <div className="upgrade-pagination" aria-label={label}>
      <button type="button" aria-label={`${label}: предыдущая страница`} disabled={disabled || page === 0} onClick={() => setPage(page - 1)}><img src={`${ICONS}upgrade/arrow.svg`} alt="" /></button>
      <span className="sr-only" aria-live="polite">{page + 1} / {pages}</span>
      <button type="button" aria-label={`${label}: следующая страница`} disabled={disabled || page + 1 >= pages} onClick={() => setPage(page + 1)}><img className="rotate-180" src={`${ICONS}upgrade/arrow.svg`} alt="" /></button>
    </div>
  );
}

function MysteryFaq({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="mystery-faq" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="mystery-faq-window" role="dialog" aria-modal="true" aria-label="Mystery FAQ" data-testid="upgrade-mystery-faq-modal">
        <header>
          <h3>Mystery mode</h3>
          <button type="button" aria-label="Закрыть" autoFocus onClick={onClose}><img src={`${ICONS}general/closeIcon3.svg`} alt="" /></button>
        </header>
        <div className="mystery-faq-content">
          <p>
            В этом режиме вы улучшаете свой предмет в случайный новый. Результат может оказаться как более ценным, так и дешевле исходного
            предмета. Вероятности и коэффициенты исхода динамические и не раскрываются заранее — каждый апгрейд полностью непредсказуем.
          </p>
          <div>
            <img src="/cdn/fa/images/upgrade/modalMistery.webp" alt="" />
            <div className="mystery-faq-row"><span>Минимальная сумма участия</span><b>{fmtInt(MYSTERY_MIN)}<Coin /></b></div>
            <div className="mystery-faq-row"><span>Максимальная сумма участия</span><b>{fmtInt(MYSTERY_MAX)}<Coin /></b></div>
          </div>
        </div>
        <footer><button type="button" onClick={onClose}>Закрыть</button></footer>
      </div>
    </div>
  );
}

export default function UpgradePage({ db, initialItems = [] }: { db: DB; initialItems?: string[] }) {
  const inventory = useStore((s) => s.inventory);
  const balance = useStore((s) => s.balance);
  const turbo = useStore((s) => s.turbo);
  const sound = useStore((s) => s.sound);
  const mystery = useStore((s) => s.mystery);
  const rtp = useStore((s) => s.rtp.value);

  // Items carried over from a case arrive preselected, with a target already picked for them.
  const [boot] = useState(() => {
    const saved = getState();
    const owned = new Map(saved.inventory.map((entry) => [entry.uid, db.items.get(entry.itemId)?.price ?? 0]));
    const ids = [...new Set(initialItems)].filter((id) => owned.has(id)).slice(0, MAX_ITEMS);
    const sum = ids.reduce((total, id) => total + (owned.get(id) ?? 0), 0);
    return { ids, pick: !saved.mystery && sum > 0 ? presetTarget(db, sum, "75%") : null };
  });
  const [selected, setSelected] = useState<string[]>(boot.ids);
  const [balStake, setBalStake] = useState(0);
  const [target, setTarget] = useState<Item | null>(boot.pick?.item ?? null);
  // While on, the target is re-picked for the chosen preset (75% by default) whenever the stake changes.
  const [autoTarget, setAutoTarget] = useState(true);
  const [preset, setPreset] = useState<Preset | null>(null);
  const [priceFrom, setPriceFrom] = useState(boot.pick ? String(boot.pick.from) : "");
  const [priceTo, setPriceTo] = useState(boot.pick ? String(boot.pick.to) : "");
  const [query, setQuery] = useState("");
  const [targetAsc, setTargetAsc] = useState(true);
  const [invAsc, setInvAsc] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [tab, setTab] = useState<"inventory" | "target">("inventory");
  const [catalogPage, setCatalogPage] = useState(0);
  const [inventoryPage, setInventoryPage] = useState(0);
  const [rotation, setRotation] = useState(180);
  const [duration, setDuration] = useState(0);
  const [round, setRound] = useState<Round | null>(null);
  const [winReveal, setWinReveal] = useState<WinRevealData | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [revealingRoll, setRevealingRoll] = useState(false);
  const [mysteryWin, setMysteryWin] = useState<Item | null>(null);
  const [sceneKey, setSceneKey] = useState(0);
  const [sceneTick, setSceneTick] = useState(0);
  const [faq, setFaq] = useState(false);
  const [hammerPhase, setHammerPhase] = useState<"idle" | "windup" | "strike">("idle");
  const [hammerAngle, setHammerAngle] = useState(180);
  const timer = useRef<number | null>(null);
  const spinSeq = useRef(0);
  const stopSound = useRef<() => void>(() => {});
  const onRollSettled = useRef<(() => void) | null>(null);

  useEffect(() => {
    preloadLuckyDropAssets();
    preloadSounds([
      "Upgrade_Wheel_Roll_Fast.m4a",
      "Upgrade_Wheel_Roll_Slow.m4a",
      "Upgrade_Win.m4a",
      "Upgrade_Win_LowChance.m4a",
      "LuckyDrop_Appear.m4a",
      "LuckyDrop_Win.m4a",
    ]);
  }, []);

  // Leaving mid-animation must not lose the round: it is settled immediately.
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    onRollSettled.current = null;
    stopSound.current();
    settlePending();
  }, []);

  useEffect(() => {
    if (!sound) stopSound.current();
  }, [sound]);

  useEffect(() => (mystery && sound ? sfx.mysteryAmbience() : undefined), [mystery, sound]);

  const busy = spinning || revealingRoll;

  const inventoryList = useMemo(() => inventory.flatMap((entry): Selection[] => {
    const item = db.items.get(entry.itemId);
    return item ? [{ uid: entry.uid, item }] : [];
  }).sort((a, b) => invAsc ? a.item.price - b.item.price : b.item.price - a.item.price), [inventory, db, invAsc]);
  const owned = useMemo(() => new Map(inventoryList.map((entry) => [entry.uid, entry])), [inventoryList]);

  const selectedItems = selected.flatMap((id): Selection[] => {
    const entry = owned.get(id);
    return entry ? [entry] : [];
  });
  const count = selectedItems.length;
  const itemsSum = selectedItems.reduce((total, entry) => total + entry.item.price, 0);
  // A balance-only stake has nothing to boost, so the target simply follows it.
  const followsStake = autoTarget && count === 0;
  // As in the original, balance can raise the chance of the chosen target up to 80%, not beyond.
  const cashCap = mystery || count >= MAX_ITEMS ? 0
    : target && !followsStake ? Math.max(0, Math.min(balance, Math.floor(((0.8 * target.price) / 1.03 - itemsSum) * 100) / 100))
    : balance;
  const cash = Math.min(balStake, cashCap);
  const stake = cents(itemsSum + cash);
  const maxItems = cash > 0 ? MAX_ITEMS - 1 : MAX_ITEMS;
  const locked = !!target && targetLocked(stake, target.price);
  const chance = target && stake > 0 && !locked ? upgradeChance(stake, target.price, rtp) : null;
  const mysteryLow = mystery && stake > 0 && stake < MYSTERY_MIN;
  const mysteryHigh = mystery && stake > MYSTERY_MAX;
  const canSpin = !busy && (mystery ? stake >= MYSTERY_MIN && stake <= MYSTERY_MAX : chance !== null);
  const canAddCash = cashCap > 0 && !busy;
  const result = round && !spinning ? round.won : null;

  const catalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = parseFilter(priceFrom) || 0;
    const max = priceTo.trim() && Number.isFinite(parseFilter(priceTo)) ? parseFilter(priceTo) : Infinity;
    const list = db.allItems.filter((item) => item.price >= min && item.price <= max && (!q || item.name.toLowerCase().includes(q)));
    return targetAsc ? list : list.reverse();
  }, [db, priceFrom, priceTo, query, targetAsc]);

  const catalogPages = Math.ceil(catalog.length / PAGE_SIZE);
  const invPages = Math.ceil(inventoryList.length / PAGE_SIZE);
  const shopPage = Math.max(0, Math.min(catalogPage, catalogPages - 1));
  const invPage = Math.max(0, Math.min(inventoryPage, invPages - 1));

  function clearResult() {
    setRound(null);
    setWinReveal(null);
    setDuration(0);
    setHammerPhase("idle");
    setHammerAngle(180);
  }

  /** Filters the list to the preset's price window and selects the item closest to its chance. */
  function pickTarget(forStake: number, label: Preset | null) {
    setCatalogPage(0);
    if (!(forStake > 0)) return setTarget(null);
    const pick = presetTarget(db, forStake, label ?? "75%");
    setPriceFrom(String(pick.from));
    setPriceTo(String(pick.to));
    setQuery("");
    setShowSearch(false);
    setTarget(pick.item);
    if (pick.item) {
      // Open the page of the list that shows the selected item.
      const shown = db.allItems.filter((item) => item.price >= pick.from && item.price <= pick.to);
      const index = shown.indexOf(pick.item);
      setCatalogPage(Math.floor((targetAsc ? index : shown.length - 1 - index) / PAGE_SIZE));
    }
  }

  function resetMysteryScene() {
    setMysteryWin(null);
    setSceneKey((key) => key + 1);
  }

  function toggleItem(uid: string) {
    if (busy) return;
    const has = selected.includes(uid);
    if (!has && count >= maxItems) return;
    const next = has ? selectedItems.filter((entry) => entry.uid !== uid) : [...selectedItems, owned.get(uid)!];
    setSelected(next.map((entry) => entry.uid));
    clearResult();
    if (mystery) {
      // A new stake puts the scene back into its idle state, as on the original.
      if (mysteryWin && next.length) resetMysteryScene();
      return;
    }
    if (!autoTarget) return;
    const sum = next.reduce((total, entry) => total + entry.item.price, 0);
    pickTarget(sum + (next.length >= MAX_ITEMS ? 0 : cash), preset);
  }

  function changeCash(value: number) {
    if (busy || mystery) return;
    const next = Math.max(0, Math.min(cashCap, cents(value)));
    setBalStake(next);
    clearResult();
    if (followsStake) pickTarget(next, preset);
  }

  function clearStake() {
    if (busy) return;
    setSelected([]);
    setBalStake(0);
    clearResult();
  }

  function leaveMystery() {
    setState({ mystery: false });
    setMysteryWin(null);
  }

  function chooseTarget(item: Item) {
    if (busy) return;
    clearResult();
    if (mystery) leaveMystery();
    if (target?.id === item.id) {
      setTarget(null);
      setAutoTarget(true);
    } else if (!targetLocked(stake, item.price)) {
      // A hand-picked target stays until it is cleared or a preset is chosen.
      setPreset(null);
      setAutoTarget(false);
      setTarget(item);
    }
  }

  function clearTarget() {
    if (busy) return;
    setTarget(null);
    setAutoTarget(true);
    clearResult();
  }

  function choosePreset(label: Preset) {
    if (busy || !(stake > 0)) return;
    if (mystery) leaveMystery();
    clearResult();
    setAutoTarget(true);
    setPreset(label);
    pickTarget(stake, label);
    setTab("target");
  }

  function toggleMystery() {
    if (busy) return;
    clearResult();
    setMysteryWin(null);
    if (mystery) {
      setState({ mystery: false });
      setAutoTarget(true);
      pickTarget(itemsSum, preset);
    } else {
      // Mystery stakes are items only; the prize is not chosen by the player.
      setState({ mystery: true });
      setBalStake(0);
      setTarget(null);
      setPreset(null);
    }
  }

  function doUpgrade(event: React.MouseEvent) {
    if (!canSpin || timer.current !== null) return;
    // Hidden: started with the right Alt held, a regular upgrade always hits the golden zone.
    const secret = rightAltHeld(event);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const remove = selectedItems.map((entry) => entry.uid);

    if (mystery) {
      const prize = rollMystery(db, stake, getState().rtp.value);
      preloadItemImage(prize);
      const rare = prize.price >= stake * 2;
      // The outcome is saved now but reaches the inventory only when it is revealed.
      const mysteryWon = prize.price >= stake;
      setState({
        pending: {
          remove, cash: 0, award: newInventoryItems([prize.id], "upgrade"), won: mysteryWon, best: { itemId: prize.id, price: prize.price },
          quest: { t: "upgrade", won: mysteryWon, chance: 0, items: remove.length, gold: false, mystery: true },
        },
      });
      setMysteryWin(null);
      setSpinning(true);
      setSceneTick((tick) => tick + 1);
      stopSound.current = sfx.mysteryProcess();
      timer.current = window.setTimeout(() => {
        timer.current = null;
        stopSound.current();
        settlePending();
        setSelected([]);
        setSpinning(false);
        setMysteryWin(prize);
        sfx.mysteryReveal();
        if (rare) sfx.mysteryRare();
        pushDrop({ itemId: prize.id, nick: "Вы", source: "upgrade", mine: true });
      }, reduced ? 300 : MYSTERY_REVEAL_MS);
      return;
    }

    if (!target || chance === null) return;
    const betTarget = target;
    // Hidden: started with the right Alt held, a regular upgrade always hits the golden zone.
    // Hidden test: right Ctrl held forces the "hammer rescue" — a losing spin is knocked
    // back into the winning zone by a hammer. Naturally this rescue happens on ~5% of losses.
    const hammerForced = rightCtrlHeld(event);
    let won = secret || Math.random() * 100 < chance;
    const hammer = !won && (hammerForced || Math.random() < 0.05);
    if (hammer) won = true;
    const superDrop = hammer ? { shown: false, won: false } : rollSuperDrop(db, betTarget, chance, won, secret);
    const prize = superDrop.won && superDrop.item ? superDrop.item : betTarget;
    if (superDrop.won) preloadItemImage(prize);
    const roundId = spinSeq.current + 1;
    spinSeq.current = roundId;

    setState({
      pending: {
        remove,
        cash,
        award: won ? newInventoryItems([prize.id], "upgrade") : [],
        won,
        best: won ? { itemId: prize.id, price: prize.price } : undefined,
        quest: { t: "upgrade", won, chance, items: remove.length, gold: superDrop.won, mystery: false },
      },
    });

    const lowChance = chance < 15;

    setWinReveal(null);
    setRound({ id: roundId, chance, won, superDropShown: superDrop.shown, superDropWon: superDrop.won });
    setSpinning(true);
    setHammerPhase("idle");

    // Shared settlement that runs once the wheel has finished (normal spin or hammer knock-back).
    const settleSpin = () => {
      timer.current = null;
      stopSound.current();
      setSelected([]);
      setBalStake(0);
      setSpinning(false);
      setHammerPhase("idle");
      setHammerAngle(180);

      if (!won) {
        settlePending();
        setAutoTarget(true);
        sfx.lose();
        return;
      }

      if (!superDrop.won || !superDrop.item) {
        settlePending();
        setAutoTarget(true);
        setWinReveal({
          id: roundId,
          kind: lowChance ? "reveal-max" : "reveal",
          item: betTarget,
          targetItem: betTarget,
          rouletteItems: [],
        });
        if (lowChance) sfx.winLowChance();
        else sfx.win();
        pushDrop({ itemId: betTarget.id, nick: "Вы", source: "upgrade", mine: true });
        return;
      }

      const rouletteList = superDrop.rouletteItems ?? [];
      if (reduced || rouletteList.length === 0) {
        settlePending();
        setTarget(prize);
        setAutoTarget(true);
        setWinReveal({
          id: roundId,
          kind: "reveal-max",
          item: prize,
          targetItem: betTarget,
          rouletteItems: [],
        });
        if (lowChance) sfx.winLowChance();
        else sfx.win();
        sfx.luckyWin();
        pushDrop({ itemId: prize.id, nick: "Вы", source: "upgrade", mine: true });
        return;
      }

      // Golden zone hit: spin vertical roulette inside target card, then reveal upgraded skin.
      setRevealingRoll(true);
      onRollSettled.current = () => {
        onRollSettled.current = null;
        settlePending();
        setRevealingRoll(false);
        setTarget(prize);
        setAutoTarget(true);
        if (lowChance) sfx.winLowChance();
        else sfx.win();
        sfx.luckyWin();
        pushDrop({ itemId: prize.id, nick: "Вы", source: "upgrade", mine: true });
      };
      setWinReveal({
        id: roundId,
        kind: "max-roll",
        item: prize,
        targetItem: betTarget,
        rouletteItems: rouletteList,
      });
    };

    if (hammer) {
      // Hammer rescue: the arrow clearly overshoots the winning zone, then a
      // hammer winds up, strikes, and knocks the pointer back into the zone.
      const sweep = wheelSweep(chance);
      const halfWin = sweep / 2;
      const overshoot = 4 + Math.random() * 5;
      const loseAngle = 180 + halfWin + overshoot; // just past the zone edge — a clear near-miss
      const winAngle = 180 + (Math.random() - 0.5) * Math.min(sweep * 0.6, 40); // safely inside the zone
      setHammerAngle(loseAngle);

      // Phase 1 uses the SAME duration as a normal spin so the arrow speed is
      // indistinguishable from a regular roll — the hammer only adds time after.
      const phase1Ms = reduced ? 250 : turbo ? TURBO_MS : SPIN_MS;
      const windupMs = reduced ? 80 : 420;
      const strikeMs = reduced ? 60 : 720;

      // Phase 1: spin clockwise to the overshoot position (looks like a loss).
      setDuration(phase1Ms);
      setRotation((prev) => {
        const cur = ((prev % 360) + 360) % 360;
        const delta = ((loseAngle - cur) % 360 + 360) % 360;
        return prev + (turbo ? 3 : 6) * 360 + delta;
      });
      stopSound.current = sfx.upgradeRoll(turbo);

      const strike = () => {
        setHammerPhase("strike");
        sfx.hammerHit();
        // Knock the pointer counterclockwise (backward) into the winning zone.
        setDuration(strikeMs);
        setRotation((prev) => {
          const cur = ((prev % 360) + 360) % 360;
          let ccw = ((cur - winAngle) % 360 + 360) % 360;
          if (ccw <= 0) ccw = 360;
          return prev - ccw;
        });
        timer.current = window.setTimeout(settleSpin, strikeMs + 80);
      };

      timer.current = window.setTimeout(() => {
        setHammerPhase("windup");
        timer.current = window.setTimeout(strike, windupMs);
      }, phase1Ms);
      return;
    }

    // Normal single-phase spin.
    const time = reduced ? 250 : turbo ? TURBO_MS : SPIN_MS;
    const landing = wheelLandingAngle({
      chance,
      won,
      superDropShown: superDrop.shown,
      superDropWon: superDrop.won,
    });
    setDuration(time);
    setRotation((prev) => {
      const cur = ((prev % 360) + 360) % 360;
      const delta = ((landing - cur) % 360 + 360) % 360;
      return prev + (turbo ? 3 : 6) * 360 + delta;
    });

    stopSound.current = sfx.upgradeRoll(turbo);
    if (superDrop.shown) sfx.luckyAppear();

    timer.current = window.setTimeout(settleSpin, time + 50);
  }

  const hint = mystery || !target || round ? "" : stake <= 0 ? "Добавьте предметы или баланс." : locked ? "Шанс апгрейда должен быть от 1% до 80%." : "";

  return (
    <div className="upgrade-page animate-page-in" data-testid="upgrade-page">
      <div className="upgrade-stage">
        <section className="upgrade-preview upgrade-own" data-testid="upgrade-user-items-card" aria-label="Предметы в ставке">
          <header className="upgrade-preview-heading">
            <span>{selectedTitle(count, cash > 0)}</span>
            {(count > 0 || cash > 0) && <button type="button" disabled={busy} onClick={clearStake}>Очистить</button>}
          </header>
          <div className="upgrade-preview-body">
            {count === 1 && !cash ? (
              <UpgradeItem item={selectedItems[0].item} variant="featured" onClick={() => toggleItem(selectedItems[0].uid)} disabled={busy} />
            ) : count > 0 || cash > 0 ? (
              <div className="upgrade-stake-stack">
                <div className="upgrade-stake-grid">
                  {selectedItems.map(({ uid, item }) => <UpgradeItem key={uid} item={item} variant="stack" onClick={() => toggleItem(uid)} disabled={busy} />)}
                  {cash > 0 && <button type="button" className="upgrade-cash-preview" aria-label="Убрать добавленный баланс" disabled={busy} onClick={() => changeCash(0)}><span>Баланс</span><Price value={cash} /></button>}
                </div>
                <div className="upgrade-stake-total">Сумма ставки <Price value={stake} /></div>
              </div>
            ) : <span className="upgrade-panel-empty">Выбранные предметы появятся здесь</span>}
          </div>
        </section>

        <div className="upgrade-center" data-testid="upgrade-center-block">
          <div className="upgrade-center-brand" aria-hidden="true"><img src={`${ICONS}header/logo_text_ru.webp`} alt="" /></div>
          <Wheel
            chance={round ? round.chance : chance}
            rotation={rotation}
            duration={duration}
            result={result}
            mystery={mystery}
            mysteryWon={!!mysteryWin}
            luckyShown={!!round?.superDropShown}
            luckyKey={round?.id ?? 0}
            turbo={turbo}
            hammer={hammerPhase}
            hammerAngle={hammerAngle}
          />
        </div>
        <WheelControls spinning={busy} mystery={mystery} />

        {mystery ? (
          <section className="upgrade-preview upgrade-target mystery-card" data-testid="upgrade-desired-card" aria-label="Mystery" data-revealing={spinning || undefined}>
            <header className="mystery-card-heading">
              <span>Вам может выпасть любой предмет</span>
              <button type="button" data-testid="upgrade-desired-card-mystery-faq-open" onClick={() => setFaq(true)}>FAQ</button>
            </header>
            <div className="mystery-card-body">
              <SmokeVideo className="mystery-smoke" />
              <MysteryScene key={sceneKey} tick={sceneTick} revealing={spinning} />
              <div className="mystery-card-glow" aria-hidden="true" />
              {mysteryWin && (
                <div className="mystery-win-card" data-testid="upgrade-desired-mystery-win-card">
                  <UpgradeItem item={mysteryWin} variant="featured" bare />
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="upgrade-preview upgrade-target" data-testid="upgrade-desired-card" aria-label="Цель апгрейда">
            <header className="upgrade-preview-heading">
              <span>{target ? "Предмет для апгрейда" : "Выберите предмет для апгрейда"}</span>
              {target && <button type="button" disabled={busy} onClick={clearTarget}>Очистить</button>}
            </header>
            <div className="upgrade-preview-body">
              {target ? (
                <>
                  <UpgradeItem item={target} variant="featured" />
                  {winReveal && (
                    <UpgradeWinReveal
                      key={winReveal.id}
                      reveal={winReveal}
                      onSettled={() => onRollSettled.current?.()}
                    />
                  )}
                </>
              ) : <span className="upgrade-panel-empty">Выберите предмет из списка ниже</span>}
            </div>
          </section>
        )}

        {!mystery && (
          <div className="upgrade-balance" data-testid="upgrade-add-balance">
            <div className="upgrade-balance-label"><Coin className="upgrade-balance-coin" /><label htmlFor="balance-slider">Добавить баланс</label></div>
            <div className="upgrade-balance-slider">
              <div className="upgrade-balance-value"><Coin /><input type="number" inputMode="decimal" min={0} max={cashCap} step="0.01" aria-label="Баланс в ставку" value={cash || ""} placeholder="0" disabled={!canAddCash} onChange={(e) => changeCash(Number(e.currentTarget.value) || 0)} /></div>
              <input id="balance-slider" type="range" min={0} max={cashCap} step="0.01" value={cash} disabled={!canAddCash} onChange={(e) => changeCash(e.currentTarget.valueAsNumber)} style={{ "--range-progress": `${cashCap ? (cash / cashCap) * 100 : 0}%` } as CSSProperties} />
            </div>
            {balance > 0 ? (
              <button type="button" className="upgrade-balance-max" title="Добавить максимум" disabled={!canAddCash} onClick={() => changeCash(cashCap)}><span>Макс.</span><Price value={cashCap} /></button>
            ) : <a className="upgrade-balance-max" href="#/clicker" aria-label="Заработать баланс"><span>Кликер</span><span>+5 ₽</span></a>}
          </div>
        )}

        <div className="upgrade-action">
          <GreenButton onClick={doUpgrade} disabled={!canSpin} data-testid="upgrade-spin-panel-upgrade-button" className="upgrade-spin-button" aria-describedby={hint ? "upgrade-action-hint" : undefined}>
            {spinning ? "Апгрейд..." : mysteryLow || mysteryHigh ? (
              <span className="upgrade-bet-limit">{mysteryLow ? "Минимальная" : "Максимальная"} ставка <b>{mysteryLow ? MYSTERY_MIN : MYSTERY_MAX}<Coin /></b></span>
            ) : "Апгрейд"}
          </GreenButton>
          {hint && <small id="upgrade-action-hint" role="status">{hint}</small>}
        </div>

        <div className="upgrade-presets" aria-label="Быстрый подбор предмета">
          <button type="button" className="upgrade-mystery-toggle" aria-label="Mystery" aria-pressed={mystery} title="MYSTERY MODE" onClick={toggleMystery} disabled={busy}>
            <img src={`${ICONS}upgrade/${mystery ? "mysteryModeActive.webp" : "mysteryMode.webp"}`} alt="" />
          </button>
          {PRESET_LABELS.map((label) => <button key={label} type="button" aria-pressed={!mystery && preset === label} disabled={busy || stake <= 0} onClick={() => choosePreset(label)}>{label}</button>)}
        </div>
      </div>

      <div className="upgrade-lists">
        <div className="upgrade-mobile-tabs" aria-label="Списки предметов">
          <button type="button" aria-pressed={tab === "inventory"} onClick={() => setTab("inventory")}>Мои предметы</button>
          <button type="button" aria-pressed={tab === "target"} onClick={() => setTab("target")}>Желаемые предметы</button>
        </div>
        <section className="upgrade-list" data-mobile-visible={tab === "inventory"} data-testid="upgrade-user-block" aria-labelledby="upgrade-inventory-heading">
          <header className="upgrade-list-header">
            <h2 id="upgrade-inventory-heading"><img src={`${ICONS}upgrade/inventary.svg`} alt="" />Мои предметы</h2>
            <button type="button" className="upgrade-icon-button" title="Сортировка по цене" aria-label="Сортировка моих предметов по цене" aria-pressed={invAsc} onClick={() => { setInvAsc(!invAsc); setInventoryPage(0); }}><img src={`${ICONS}general/sortIcon.svg`} className={invAsc ? "rotate-180" : ""} alt="" /></button>
          </header>
          {inventoryList.length ? (
            <div className="upgrade-list-grid">
              {/* As on the original, items that cannot be used right now are covered with a lock. */}
              {inventoryList.slice(invPage * PAGE_SIZE, (invPage + 1) * PAGE_SIZE).map(({ uid, item }) => <UpgradeItem key={uid} item={item} pressed={selected.includes(uid)} locked={busy || (count >= maxItems && !selected.includes(uid))} onClick={() => toggleItem(uid)} />)}
            </div>
          ) : (
            <div className="upgrade-list-empty">
              <strong>Ваш инвентарь пуст</strong>
              <p>Открой свой первый кейс</p>
              <GreenButton onClick={() => navigate("/cases")} className="upgrade-empty-action"><img src={`${ICONS}general/caseGreenIcon.svg`} alt="" />Открыть кейс</GreenButton>
            </div>
          )}
          <Pager page={invPage} pages={invPages} setPage={setInventoryPage} label="Мои предметы" disabled={busy} />
        </section>

        <section className="upgrade-list" data-mobile-visible={tab === "target"} data-testid="upgrade-desired-block" aria-labelledby="upgrade-catalog-heading">
          <header className="upgrade-list-header">
            <h2 id="upgrade-catalog-heading"><img src={`${ICONS}upgrade/upgrade.svg`} alt="" />Выбрать предмет</h2>
            <div className="upgrade-filters">
              {showSearch ? (
                <input type="search" autoFocus value={query} placeholder="Поиск по названию..." aria-label="Поиск предметов" onChange={(e) => { setQuery(e.currentTarget.value); setCatalogPage(0); }} />
              ) : (
                <>
                  <button type="button" className="upgrade-icon-button" aria-label="Сортировка целей по цене" title="Сортировка по цене" aria-pressed={targetAsc} onClick={() => { setTargetAsc(!targetAsc); setCatalogPage(0); }}><img src={`${ICONS}general/sortIcon.svg`} className={targetAsc ? "rotate-180" : ""} alt="" /></button>
                  <span className="upgrade-filter-label">Цена</span>
                  <input className="upgrade-filter-price" inputMode="decimal" aria-label="Цена от" value={priceFrom} placeholder="От" onChange={(e) => { setPriceFrom(e.currentTarget.value); setCatalogPage(0); }} />
                  <input className="upgrade-filter-price" inputMode="decimal" aria-label="Цена до" value={priceTo} placeholder="До" onChange={(e) => { setPriceTo(e.currentTarget.value); setCatalogPage(0); }} />
                </>
              )}
              <button type="button" className="upgrade-icon-button upgrade-search-toggle" aria-label={showSearch ? "Закрыть поиск" : "Открыть поиск"} aria-expanded={showSearch} onClick={() => { if (showSearch) setQuery(""); setShowSearch(!showSearch); setCatalogPage(0); }}><img src={`${ICONS}general/searchIcon.svg`} alt="" /></button>
            </div>
          </header>
          {catalog.length ? (
            <div className="upgrade-list-grid">
              {catalog.slice(shopPage * PAGE_SIZE, (shopPage + 1) * PAGE_SIZE).map((item) => <UpgradeItem key={item.id} item={item} pressed={!mystery && target?.id === item.id} locked={busy || targetLocked(stake, item.price)} onClick={() => chooseTarget(item)} />)}
            </div>
          ) : (
            <div className="upgrade-list-empty">
              <strong>Предметы не найдены</strong>
              <p>Попробуйте изменить фильтры</p>
              <button type="button" className="text-navactive underline" onClick={() => { setPriceFrom(""); setPriceTo(""); setQuery(""); setCatalogPage(0); }}>Сбросить фильтры</button>
            </div>
          )}
          <Pager page={shopPage} pages={catalogPages} setPage={setCatalogPage} label="Предметы для апгрейда" disabled={busy} />
        </section>
      </div>

      {faq && <MysteryFaq onClose={() => setFaq(false)} />}
    </div>
  );
}
