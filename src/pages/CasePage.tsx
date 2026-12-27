import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Coin, GreenButton, ItemImage, preloadItemImage } from "../components/chrome";
import CaseScene from "../components/CaseScene";
import type { CaseSceneHandle } from "../components/CaseScene";
import { OpenedCard, Roulette, rouletteBox, rouletteSize } from "../components/CaseRoulette";
import UltraCaseIntro from "../components/UltraCaseIntro";
import { cinematicVideo, INTRO_CASES, INTRO_MS, TOP_DROP_MULTIPLIER, TopDropIntro } from "../components/CaseTopDrop";
import type { DB, Item } from "../lib/data";
import { fmt, itemArtScale, rollCase, rollTopDrop, splitName, topDropThreshold } from "../lib/data";
import { rightAltHeld } from "../lib/secret";
import { preloadSounds, sfx } from "../lib/sound";
import { getState, newInventoryItems, pushDrop, setState, trackQuest, trackRtpResults, useStore } from "../lib/store";
import type { InvItem } from "../lib/store";

type Phase = "idle" | "opening" | "intro" | "spinning" | "opened";
type Result = { inv: InvItem; item: Item; top: boolean };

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

/** Призы засчитываются в заданиях и в общем RTP, когда результат показан (или когда игрок ушёл, не дождавшись его). */
function trackResults(list: Result[], casePrice: number) {
  for (const r of list) trackQuest({ t: "drop", price: r.item.price, color: r.item.color, top: r.top, casePrice });
  trackRtpResults(list.map((r) => r.top));
}

function GridCard({ item }: { item: Item }) {
  const { weapon, skin } = splitName(item.name);
  return (
    <div className="case-grid-card" style={{ ["--rarity" as string]: item.color }} title={item.name}>
      <div className="case-grid-image"><ItemImage src={item.img} loading="lazy" style={{ transform: `scale(${itemArtScale(item)})` }} /></div>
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
  const [startedAt, setStartedAt] = useState(0);
  const [quiet, setQuiet] = useState(false);
  const [sold, setSold] = useState<Set<string>>(new Set());
  const [scale, setScale] = useState(1);
  const scene = useRef<CaseSceneHandle>(null);
  const page = useRef<HTMLDivElement>(null);
  const pending = useRef<Result[] | null>(null);
  const openingTimer = useRef<number | undefined>(undefined);
  const stopSound = useRef<() => void>(() => {});
  const startRoll = useRef<() => void>(() => {});

  const casePrice = useRef(0);
  casePrice.current = c?.price ?? 0;

  // The case "lands" with the original impact sound when the page opens.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!pending.current) stopSound.current = sfx.caseImpact();
    });
    return () => {
      // The prizes are already in the inventory, so leaving mid-spin must not lose their quest progress.
      if (pending.current) trackResults(pending.current, casePrice.current);
      pending.current = null;
      window.clearTimeout(openingTimer.current);
      cancelAnimationFrame(frame);
      stopSound.current();
    };
  }, []);

  useEffect(() => {
    if (!sound) stopSound.current();
    else preloadSounds(["Case_Open_KeyUnlock.m4a", "Case_Roll_Tick_Slow.m4a", "Case_Drop_Common.m4a", "Case_Drop_Rare.m4a"]);
  }, [sound]);

  // The rem unit already scales with the desktop viewport. Fit only the excess.
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const fit = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      setScale(Math.min(1, el.clientWidth / ((mobile ? 36 : 154) * rem)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mobile]);

  const items = useMemo(() => (c ? c.items.map((id) => db.items.get(id)!).filter(Boolean) : []), [c, db]);
  // A drop is a top drop at 4× the case price; for the most expensive cases, where
  // nothing reaches that multiple, the richest tier of the pool counts instead.
  const topThreshold = c ? topDropThreshold(c, db, TOP_DROP_MULTIPLIER) : Infinity;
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
  const revealed = phase === "opened";
  const busy = phase !== "idle" && !revealed;
  const rouletteVisible = phase === "spinning" || revealed;
  const activeCount = results.length || shownCount;
  const size = rouletteSize(activeCount, mobile);
  const box = rouletteBox(size);
  const sceneHeight = mobile ? SCENE_MOBILE : SCENE_DESKTOP;
  const sellArea = activeCount > 1 ? (mobile ? 4.1 : 5.4) : 0;

  // Geometry of the roulette stack (rem).
  const columns = mobile ? 1 : activeCount <= 1 ? 1 : activeCount <= 4 ? 2 : 3;
  const rows = Math.ceil(activeCount / columns);
  const mobileScale = 360 / box.w;
  const cellW = mobile ? 36 : box.w / 10;
  const viewportH = (mobile ? box.h * mobileScale : box.h) / 10;
  const cellH = viewportH + sellArea;
  const rowGap = 1;
  const columnGap = activeCount > 2 && !mobile ? 2 : 0;
  const nativeW = mobile ? 36 : 154;
  const nativeH = rows * cellH + (rows - 1) * rowGap;
  const top = Math.max(4, (sceneHeight - nativeH * scale) / 2);
  const spacer = rouletteVisible ? Math.max(sceneHeight, nativeH * scale + 8) : sceneHeight;

  // The first longest reel signals completion for the whole synchronized batch.
  const topIndex = results.findIndex((r) => r.top);
  const hasTopDrop = topIndex !== -1;
  const unsold = results.filter((r) => !sold.has(r.inv.uid));
  const unsoldValue = unsold.reduce((sum, r) => sum + r.item.price, 0);

  function finishRound(skip = false) {
    const list = pending.current;
    if (!list || !c) return;
    pending.current = null;
    window.clearTimeout(openingTimer.current);
    stopSound.current();
    // Rare audio starts at 2x; the visual top drop is a separate 4x event.
    const rare = list.some((r) => r.item.price >= 2 * c.price);
    stopSound.current = rare ? sfx.caseDropRare() : sfx.caseDropCommon();
    trackResults(list, c.price);
    setQuiet(skip);
    setPhase("opened");
    list.forEach((r) => pushDrop({ itemId: r.item.id, caseSlug: c.slug, nick: "Вы", source: "case", mine: true }));
  }

  function open(event: React.MouseEvent) {
    if (!c || !items.length || pending.current || busy || !canPay || getState().balance < total) return;
    // Hidden: opened with the right Alt held, every case gives a random top drop.
    const secret = rightAltHeld(event);
    setMenu(false);
    const n = shownCount;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rtpValue = getState().rtp.value;
    const winners = Array.from({ length: n }, () => (secret ? rollTopDrop(c, db, TOP_DROP_MULTIPLIER) : rollCase(c, db, rtpValue)));
    new Set(winners).forEach(preloadItemImage);
    const added = newInventoryItems(winners.map((w) => w.id), "case");
    const best = winners.reduce((a, b) => (b.price > a.price ? b : a));
    const list = added.map((inv, i) => ({
      inv, item: winners[i], top: secret || (c.price > 0 && winners[i].price >= topThreshold),
    }));
    pending.current = list;
    // The purchase is committed right away, as the original's server does.
    setState((s) => ({
      balance: s.balance - total,
      inventory: [...added, ...s.inventory],
      casesOpened: s.casesOpened + n,
      bestDrop: !s.bestDrop || best.price > s.bestDrop.price ? { itemId: best.id, price: best.price } : s.bestDrop,
    }));
    trackQuest({ t: "case", n, price: c.price });
    setResults(list);
    setSold(new Set());
    setStartedAt(0);
    stopSound.current();
    if (reduced || fast) return finishRound(reduced);

    let begun = false;
    const beginRoll = () => {
      if (begun || pending.current !== list) return;
      begun = true;
      window.clearTimeout(openingTimer.current);
      stopSound.current();
      stopSound.current = sfx.caseRoll();
      setStartedAt(performance.now());
      setPhase("spinning");
    };
    startRoll.current = beginRoll;
    // On Ultra-Premium cases a top drop shows the short cinematic of THIS case:
    // it falls onto the floor, opens its lid with bright light, then the roll begins.
    const isUltraIntro = c.section === "ultra-premium" && list.some((r) => r.top);
    const intro = isUltraIntro || (list.some((r) => r.top) && INTRO_CASES.has(slug));
    const videoSrc = isUltraIntro ? undefined : cinematicVideo(slug, mobile);
    setPhase(intro ? "intro" : "opening");
    if (!intro) {
      try {
        scene.current?.playOpenEffect();
      } catch {
        /* The roulette also works without a 3D scene. */
      }
    }
    // The UltraCaseIntro plays its own impact / unlock / light sound on its timeline.
    if (!isUltraIntro) stopSound.current = sfx.caseUnlock();
    if (!isUltraIntro && (!intro || !videoSrc)) {
      openingTimer.current = window.setTimeout(beginRoll, intro ? INTRO_MS : mobile ? 2000 : 1800);
    }
  }

  function sell(list: Result[]) {
    const owned = new Set(getState().inventory.map((i) => i.uid));
    const sellable = list.filter((r) => owned.has(r.inv.uid) && !sold.has(r.inv.uid));
    if (!sellable.length) return;
    const uids = new Set(sellable.map((r) => r.inv.uid));
    const value = sellable.reduce((sum, r) => sum + r.item.price, 0);
    setState((s) => ({
      balance: s.balance + value,
      inventory: s.inventory.filter((i) => !uids.has(i.uid)),
    }));
    trackQuest({ t: "sell", n: sellable.length, value });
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
        <CaseScene ref={scene} image={c.image} mobile={mobile} hidden={rouletteVisible || phase === "intro"} />
      </div>
      {phase === "intro" && hasTopDrop && (
        c.section === "ultra-premium" ? (
          <UltraCaseIntro
            slug={slug}
            image={c.image}
            title={c.title}
            color={results[topIndex].item.color}
            maxTier={results[topIndex].item.price >= c.price * 8}
            onFinish={() => startRoll.current()}
            onSkip={() => startRoll.current()}
          />
        ) : (
          <TopDropIntro
            image={c.image}
            title={c.title}
            color={results[topIndex].item.color}
            videoSrc={cinematicVideo(slug, mobile)}
            onFinish={() => startRoll.current()}
            onSkip={() => finishRound(true)}
          />
        )
      )}

      <a href="#/cases" className="case-top-button case-back" data-testid="case-open-back-link">
        <img src="/cdn/fa/icons/cases/arrow.svg" alt="" />
        <span>Назад к кейсам</span>
      </a>
      <button type="button" className="case-top-button case-sound" aria-label="Звук" aria-pressed={sound} data-testid="case-open-sound-toggle" onClick={() => setState({ sound: !sound })}>
        <img src="/cdn/fa/icons/general/soundOn.svg" alt="" style={{ opacity: sound ? 1 : 0.4 }} />
      </button>

      <div className="case-roll-stage" style={{ height: `${spacer}rem` }}>
        {rouletteVisible && (
          <div
            key={results[0].inv.uid}
            className="roulette-stack"
            data-impact={(hasTopDrop && revealed && !quiet) || undefined}
            style={{ top: `${top}rem`, width: `${nativeW}rem`, gap: `${rowGap}rem ${columnGap}rem`, transform: `translateX(-50%) scale(${scale})` }}
            aria-live="polite"
          >
            {results.map((r, i) => (
              <div key={r.inv.uid} className="roulette-cell" style={{ width: `${cellW}rem`, height: `${cellH}rem` }} data-testid={`case-roulette-${i}`}>
                <div style={mobile ? { position: "absolute", left: "50%", top: 0, width: `${box.w / 10}rem`, transform: `translateX(-50%) scale(${mobileScale})`, transformOrigin: "top center" } : undefined}>
                  <Roulette
                    items={items} winner={r.item} startedAt={startedAt} size={size} revealed={revealed} top={r.top}
                    onDone={i === Math.max(0, topIndex) ? () => finishRound() : undefined}
                  />
                </div>
                {revealed && (
                  <div className="opened-layer" style={{ height: `${viewportH}rem` }}>
                    <OpenedCard item={r.item} count={activeCount} mobile={mobile} quiet={quiet} sold={sold.has(r.inv.uid)} top={r.top} onSell={() => sell([r])} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {!canPay && !busy && (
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
              {busy ? (
                <button type="button" className="case-open-button case-skip max-lg:flex-1" data-testid="case-open-skip-button" onClick={() => finishRound(true)}>Пропустить анимацию</button>
              ) : (
                <GreenButton className="case-open-button max-lg:flex-1" disabled={!canPay || !items.length} onClick={open} data-testid="case-open-button">
                  <span className="whitespace-nowrap">Открыть за {fmt(total)}</span>
                  <img src="/cdn/fa/icons/general/coinGreen.svg" alt="" className="h-[2rem] w-[2rem] shrink-0" style={{ filter: canPay ? undefined : "grayscale(1)" }} />
                </GreenButton>
              )}
            </div>
          </div>

          {phase === "opened" && results.length > 0 && (
            <button type="button" className="case-sell-all" onClick={() => sell(results)} disabled={!unsold.length} data-testid="case-open-sell-all-button">
              <span className="whitespace-nowrap">{unsold.length ? `Продать все ${fmt(unsoldValue)}` : "Продано"}</span>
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
