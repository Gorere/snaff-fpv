import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Coin, GreenButton, ItemImage } from "../components/chrome";
import CaseScene from "../components/CaseScene";
import type { CaseSceneHandle } from "../components/CaseScene";
import { OpenedCard, Roulette, TOP_DROP_MULTIPLIER, rouletteBox, rouletteSize } from "../components/CaseRoulette";
import type { DB, Item } from "../lib/data";
import { rollCase, splitName } from "../lib/data";
import { sfx } from "../lib/sound";
import { getState, newInventoryItems, pushDrop, setState, useStore } from "../lib/store";
import type { InvItem } from "../lib/store";

type Phase = "idle" | "opening" | "spinning" | "opened";
type Result = { inv: InvItem; item: Item };

const SCENE_DESKTOP = 58;
const SCENE_MOBILE = 34.7;

function useMobile() {
  const query = "(max-width: 992px)";
  const [mobile, setMobile] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMobile(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return mobile;
}

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

function GridCard({ item }: { item: Item }) {
  const { weapon, skin } = splitName(item.name);
  return (
    <div className="case-grid-card" style={{ ["--rarity" as string]: item.color }} title={item.name}>
      <div className="case-grid-image"><ItemImage src={item.img} loading="lazy" /></div>
      <div className="case-grid-text"><span>{weapon || " "}</span><span>{skin || " "}</span></div>
    </div>
  );
}

export default function CasePage({ db, slug }: { db: DB; slug: string }) {
  const c = db.caseBySlug.get(slug);
  const balance = useStore((s) => s.balance);
  const sound = useStore((s) => s.sound);
  const mobile = useMobile();
  const [count, setCount] = useState(1);
  const [menu, setMenu] = useState(false);
  const [fast, setFast] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [results, setResults] = useState<Result[]>([]);
  const [rolling, setRolling] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sold, setSold] = useState<Set<string>>(new Set());
  const [scale, setScale] = useState(1);
  const scene = useRef<CaseSceneHandle>(null);
  const page = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const stopRoll = useRef<() => void>(() => {});
  const finished = useRef(0);

  // The case "lands" with the original impact sound when the page opens.
  useEffect(() => {
    alive.current = true;
    const frame = requestAnimationFrame(() => sfx.caseImpact());
    return () => {
      alive.current = false;
      cancelAnimationFrame(frame);
      stopRoll.current();
    };
  }, []);

  useEffect(() => {
    if (!sound) stopRoll.current();
  }, [sound]);

  // Desktop roulettes are laid out at 1540 design px and scaled to the page, as on the original.
  useLayoutEffect(() => {
    const el = page.current;
    if (!el || mobile) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / 1540));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mobile]);

  const items = useMemo(() => (c ? c.items.map((id) => db.items.get(id)!).filter(Boolean) : []), [c, db]);
  const gridItems = useMemo(() => [...items].sort((a, b) => b.price - a.price), [items]);

  if (!c) {
    return (
      <div className="flex flex-col items-center gap-[2rem] py-[10rem] text-[1.6rem] text-white/60">
        Кейс не найден
        <a href="#/cases" className="text-[#44C987]">Все кейсы</a>
      </div>
    );
  }

  const max = Math.max(1, c.max);
  const affordable = Array.from({ length: max }, (_, i) => i + 1).filter((n) => n * c.price <= balance);
  const options = affordable.length ? affordable : [1];
  const shownCount = options.includes(count) ? count : options[options.length - 1];
  const total = shownCount * c.price;
  const canPay = balance >= total;
  const busy = phase === "opening" || phase === "spinning";
  const rouletteVisible = phase === "spinning" || phase === "opened";
  const activeCount = results.length || shownCount;
  const size = rouletteSize(activeCount, mobile);
  const box = rouletteBox(size);
  const sceneHeight = mobile ? SCENE_MOBILE : SCENE_DESKTOP;
  const sellArea = revealed && activeCount > 1 ? (mobile ? 4.1 : 5.4) : 0;

  // Geometry of the roulette stack (rem).
  const columns = mobile ? 1 : activeCount <= 1 ? 1 : activeCount <= 4 ? 2 : 3;
  const rows = Math.ceil(activeCount / columns);
  const mobileScale = 360 / box.w;
  const cellW = mobile ? 36 : box.w / 10;
  const cellH = (mobile ? (box.h * mobileScale) / 10 : box.h / 10) + sellArea;
  const gap = mobile ? 1 : activeCount > 1 ? 2 : 0;
  const nativeW = mobile ? 36 : 154;
  const nativeH = rows * cellH + (rows - 1) * gap;
  const visualScale = mobile ? 1 : scale;
  const top = Math.max(4, (sceneHeight - nativeH) / 2);
  const spacer = rouletteVisible ? Math.max(sceneHeight, nativeH * visualScale + 8) : Math.max(sceneHeight, (box.h * visualScale) / 10);

  // Everything worth at least 2× the case price is a top drop (the original's "rare" rule).
  const isTopDrop = (item: Item) => item.price >= TOP_DROP_MULTIPLIER * c.price;
  const hasTopDrop = results.some((r) => isTopDrop(r.item));
  const unsold = results.filter((r) => !sold.has(r.inv.uid));
  const unsoldValue = unsold.reduce((sum, r) => sum + r.item.price, 0);

  function finishRound(list: Result[]) {
    stopRoll.current();
    // A drop worth at least twice the price of one case gets the rare sting.
    const rare = list.some((r) => isTopDrop(r.item));
    if (rare) sfx.caseDropRare();
    else sfx.caseDropCommon();
    setRevealed(true);
    setPhase("opened");
    list.forEach((r) => pushDrop({ itemId: r.item.id, caseSlug: c!.slug, nick: "Вы", source: "case", mine: true }));
  }

  async function open() {
    if (busy || !canPay || getState().balance < total) return;
    setMenu(false);
    const n = shownCount;
    const wasOpened = phase === "opened";
    const winners = Array.from({ length: n }, () => rollCase(c!, db));
    const added = newInventoryItems(winners.map((w) => w.id), "case");
    const best = winners.reduce((a, b) => (b.price > a.price ? b : a));
    // The purchase is committed right away, as the original's server does.
    setState((s) => ({
      balance: s.balance - n * c!.price,
      inventory: [...added, ...s.inventory],
      casesOpened: s.casesOpened + n,
      bestDrop: !s.bestDrop || best.price > s.bestDrop.price ? { itemId: best.id, price: best.price } : s.bestDrop,
    }));
    const list = added.map((inv, i) => ({ inv, item: winners[i] }));

    setPhase("opening");
    if (wasOpened) {
      // Previous drops fade away before the new round.
      setRevealed(false);
      await wait(320);
      if (!alive.current) return;
    }
    setResults([]);
    setSold(new Set());
    const ready = scene.current?.isReady() ?? false;
    try {
      if (ready) scene.current?.playOpenEffect();
    } catch {
      /* the roulette still runs without the 3D effect */
    }
    requestAnimationFrame(() => sfx.caseUnlock());
    await wait(ready ? (mobile ? 2000 : 1800) : 0);
    if (!alive.current) return;

    setResults(list);
    if (fast) {
      // Fast mode skips the roulette and shows the drops at once.
      setPhase("spinning");
      setRolling(0);
      requestAnimationFrame(() => alive.current && finishRound(list));
      return;
    }
    finished.current = 0;
    setPhase("spinning");
    setRolling((k) => k + 1);
    if (getState().sound) stopRoll.current = sfx.caseRoll();
  }

  function onRouletteDone() {
    finished.current += 1;
    if (finished.current === results.length) finishRound(results);
  }

  function sell(list: Result[]) {
    const owned = new Set(getState().inventory.map((i) => i.uid));
    const sellable = list.filter((r) => owned.has(r.inv.uid) && !sold.has(r.inv.uid));
    if (!sellable.length) return;
    const uids = new Set(sellable.map((r) => r.inv.uid));
    setState((s) => ({
      balance: s.balance + sellable.reduce((sum, r) => sum + r.item.price, 0),
      inventory: s.inventory.filter((i) => !uids.has(i.uid)),
    }));
    setSold((prev) => new Set([...prev, ...uids]));
    sfx.sell();
  }

  return (
    <div ref={page} className="relative w-full" data-testid="case-page" data-top-drop={hasTopDrop && revealed ? "shown" : undefined}>
      <div className="case-backdrop" aria-hidden="true">
        <img src="/cdn/fa/videos/case-bg-poster2.webp" alt="" style={{ opacity: rouletteVisible ? 1 : 0, filter: "blur(0.75rem)", transform: "scale(1.04)" }} />
        <div className="case-backdrop-dim" style={{ opacity: rouletteVisible ? 1 : 0 }} />
      </div>
      <div className="case-scene-host">
        <CaseScene ref={scene} image={c.image} mobile={mobile} hidden={rouletteVisible} />
      </div>

      <a href="#/cases" className="case-top-button case-back" data-testid="case-open-back-link">
        <img src="/cdn/fa/icons/cases/arrow.svg" alt="" />
        <span>Назад к кейсам</span>
      </a>
      <button type="button" className="case-top-button case-sound" aria-label="Звук" aria-pressed={sound} data-testid="case-open-sound-toggle" onClick={() => setState({ sound: !sound })}>
        <img src="/cdn/fa/icons/general/soundOn.svg" alt="" style={{ opacity: sound ? 1 : 0.4 }} />
      </button>

      <div className="relative w-full shrink-0" style={{ height: `${spacer}rem` }}>
        {rouletteVisible && (
          <div
            className="roulette-stack"
            style={{ top: `${top}rem`, width: `${nativeW}rem`, gap: `${gap}rem`, transform: `translateX(-50%) scale(${visualScale})` }}
            aria-live="polite"
          >
            {results.map((r, i) => (
              <div key={`${rolling}-${r.inv.uid}`} className="roulette-cell" style={{ width: `${cellW}rem`, height: `${cellH}rem` }} data-testid={`case-roulette-${i}`}>
                <div style={mobile ? { position: "absolute", left: "50%", top: 0, width: `${box.w / 10}rem`, transform: `translateX(-50%) scale(${mobileScale})`, transformOrigin: "top center" } : undefined}>
                  <Roulette items={items} winner={r.item} spin={rolling} size={size} revealed={revealed} top={isTopDrop(r.item)} onDone={onRouletteDone} />
                </div>
                <div className="opened-layer" style={{ height: `${(mobile ? (box.h * mobileScale) / 10 : box.h / 10) + (mobile ? sellArea : 0)}rem` }}>
                  <div className="flex h-full w-full items-center justify-center">
                    <OpenedCard item={r.item} count={activeCount} mobile={mobile} revealed={revealed} sold={sold.has(r.inv.uid)} selling={false} top={isTopDrop(r.item)} onSell={() => sell([r])} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {hasTopDrop && revealed && <div className="case-top-flash" aria-hidden="true" />}

      {!canPay && phase !== "spinning" && (
        <div className="flex w-full justify-center px-[1rem]">
          <div className="case-low-balance" data-testid="case-open-insufficient-balance-banner">
            <div className="flex flex-col items-center gap-[1rem]">
              <div className="flex items-center justify-center gap-[0.5rem] font-oswald text-[2rem] uppercase leading-none text-[#FFA800]">
                Не хватает <span>{Math.ceil((total - balance) * 100) / 100}</span>
                <img src="/cdn/fa/icons/cases/coinOrange.svg" alt="" className="h-[2rem] w-[2rem]" />
              </div>
              <span className="font-sofia text-[1.4rem] leading-[1.2] text-white">Недостаточно средств для открытия кейса</span>
            </div>
            <GreenButton className="h-[4.4rem] text-[1.6rem]" onClick={() => (window.location.hash = `/clicker?case=${c.slug}`)} data-testid="case-open-insufficient-balance-topup">
              Пополнить баланс
            </GreenButton>
          </div>
        </div>
      )}

      <div className="case-panel" style={{ marginTop: rouletteVisible ? "2rem" : 0 }}>
        <div className="case-panel-surface" aria-hidden="true" />
        <div className="case-panel-inner">
          <div className="z-[20] flex flex-col items-center gap-[1rem] max-lg:w-full max-lg:gap-[0.5rem]" data-testid="case-open-dashboard">
            <span className="case-title" data-testid="case-open-case-title">{c.title}</span>
            <div className="flex items-center justify-center gap-[1rem] max-lg:w-full max-lg:gap-[0.5rem]">
              {options.length > 1 && (
                <div className="relative">
                  <button type="button" className="case-count-trigger" disabled={busy} aria-expanded={menu} onClick={() => setMenu((v) => !v)} data-testid="case-open-count-trigger">
                    <span className="max-lg:hidden">открыть за раз</span>
                    <img src="/cdn/fa/icons/general/caseIcon.svg" alt="" className="hidden h-[2rem] w-[2rem] max-lg:block" />
                    <span className="flex items-center gap-[0.5rem] py-[0.5rem] pl-[0.5rem] pr-[0.2rem]">
                      <span data-testid="case-open-count-value">{shownCount}</span>
                      <img src="/cdn/fa/icons/general/arrowDownIcon.svg" alt="" className="h-[1.6rem] w-[1.6rem]" />
                    </span>
                  </button>
                  {menu && !busy && (
                    <div className="case-count-menu" data-testid="case-open-count-dropdown">
                      {options.map((n) => (
                        <button key={n} type="button" aria-pressed={n === shownCount} onClick={() => { setCount(n); setMenu(false); }} data-testid={`case-open-count-option-${n}`}>{n}</button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button type="button" className="case-speed" aria-label="Быстрое открытие" aria-pressed={fast} disabled={busy || !canPay} onClick={() => setFast((v) => !v)} data-testid="case-open-speed-toggle">
                <img src="/cdn/fa/icons/general/bolt.svg" alt="" style={{ opacity: busy || !canPay ? 0.4 : 1 }} />
              </button>
              <GreenButton className="case-open-button max-lg:flex-1" disabled={busy || !canPay} onClick={open} data-testid="case-open-button">
                {busy ? (
                  <>
                    <span className="h-[1.6rem] w-[1.6rem] animate-spin rounded-full border-b-2 border-white" />
                    <span>Открываем...</span>
                  </>
                ) : (
                  <>
                    <span className="whitespace-nowrap">Открыть за {total.toFixed(0)}</span>
                    <img src="/cdn/fa/icons/general/coinGreen.svg" alt="" className="h-[2rem] w-[2rem] shrink-0" style={{ filter: canPay ? undefined : "grayscale(1)" }} />
                  </>
                )}
              </GreenButton>
            </div>
          </div>

          {phase === "opened" && results.length > 0 && (
            <button type="button" className="case-sell-all" onClick={() => sell(results)} disabled={!unsold.length} data-testid="case-open-sell-all-button">
              <span className="whitespace-nowrap">{unsold.length ? `Продать все ${unsoldValue.toFixed(0)}` : "Продано"}</span>
              {unsold.length > 0 && <Coin className="h-[2.4rem] w-[2.4rem]" />}
            </button>
          )}

          <div className="h-[0.1rem] w-full shrink-0 bg-white/25 max-lg:hidden" />

          {gridItems.length ? (
            <div className="case-grid" data-testid="case-open-items-grid">
              {gridItems.map((item) => <GridCard key={item.id} item={item} />)}
            </div>
          ) : (
            <div className="flex items-center justify-center py-[4rem] text-[1.6rem] text-white/50" data-testid="case-open-items-empty">Нет доступных предметов в этом кейсе</div>
          )}
        </div>
      </div>
    </div>
  );
}
