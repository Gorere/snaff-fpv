import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Item } from "../lib/data";
import { fmt, itemArtScale, rarityBg, splitName } from "../lib/data";
import { Coin, ItemImage } from "./chrome";
import { CHARGE_MS, IMPACT_PAUSE_MS, TopDropEffects } from "./CaseTopDrop";

// ---------------------------------------------------------------------------
// Geometry of the original roulette (design px, 10px = 1rem at 1920px).
// ---------------------------------------------------------------------------
export type RouletteSize = "L" | "M" | "S4" | "S" | "MOB_L" | "MOB_S";

const BOX: Record<RouletteSize, { w: number; h: number; lens: number }> = {
  L: { w: 1540, h: 440, lens: 440 },
  M: { w: 769, h: 440, lens: 440 },
  S4: { w: 759, h: 180, lens: 356 },
  S: { w: 500, h: 180, lens: 356 },
  MOB_L: { w: 359.52, h: 258, lens: 258 },
  MOB_S: { w: 279.63, h: 92, lens: 186 },
};

const COMPACT_STRIP = { bgW: 176, bgH: 137, bgGap: 7, bgImgW: 172, bgImgH: 129, lensW: 205.71, lensH: 160, lensGap: 8.76, lensImgW: 200, lensImgH: 150, markW: 3.81, markH: 159.98 };
const STRIP: Record<RouletteSize, typeof COMPACT_STRIP> = {
  L: { bgW: 230, bgH: 173.5, bgGap: 9.86, bgImgW: 226, bgImgH: 169.5, lensW: 270, lensH: 210, lensGap: 11.5, lensImgW: 264, lensImgH: 198, markW: 5, markH: 209.97 },
  M: { bgW: 268, bgH: 202, bgGap: 9.86, bgImgW: 264, bgImgH: 198, lensW: 270, lensH: 210, lensGap: 11.5, lensImgW: 264, lensImgH: 198, markW: 5, markH: 209.97 },
  S4: COMPACT_STRIP,
  S: COMPACT_STRIP,
  MOB_L: { bgW: 126.79, bgH: 98.61, bgGap: 5.4, bgImgW: 126, bgImgH: 94, lensW: 147.92, lensH: 115.05, lensGap: 6.3, lensImgW: 145, lensImgH: 108.75, markW: 2.74, markH: 115.03 },
  MOB_S: { bgW: 94.6, bgH: 73.9, bgGap: 3.6, bgImgW: 92, bgImgH: 69, lensW: 106.1, lensH: 83.2, lensGap: 4.3, lensImgW: 102, lensImgH: 76.5, markW: 2.15, markH: 83.2 },
};

const OPENED: Record<"L" | "M" | "S" | "MOB_L" | "MOB_S", { w: number; h: number; imgW: number; imgH: number; strip: number; text: string; place: string }> = {
  L: { w: 360, h: 280, imgW: 353, imgH: 264.75, strip: 14.63, text: "text-[2rem] leading-[2.4rem]", place: "bottom-[2rem] left-[1rem] right-[1rem]" },
  M: { w: 308.57, h: 240, imgW: 302, imgH: 226.5, strip: 12.54, text: "text-[2rem] leading-[2.4rem]", place: "bottom-[1.714rem] left-[0.857rem] right-[0.857rem]" },
  S: { w: 231.43, h: 180, imgW: 225, imgH: 168.75, strip: 9.4, text: "text-[1.2rem] leading-[1.4rem]", place: "bottom-[1.286rem] left-[0.643rem] right-[0.643rem]" },
  MOB_L: { w: 231.43, h: 180, imgW: 231, imgH: 173.25, strip: 9.4, text: "text-[1.2rem] leading-[1.4rem]", place: "bottom-[1.286rem] left-[0.643rem] right-[0.643rem]" },
  MOB_S: { w: 148, h: 116, imgW: 146, imgH: 109.5, strip: 7, text: "text-[1rem] leading-[1.2rem]", place: "bottom-[0.77rem] left-[0.4rem] right-[0.4rem]" },
};

export function rouletteSize(count: number, mobile: boolean): RouletteSize {
  if (mobile) return count <= 1 ? "MOB_L" : "MOB_S";
  return count <= 1 ? "L" : count === 2 ? "M" : count <= 4 ? "S4" : "S";
}

export const rouletteBox = (size: RouletteSize) => BOX[size];

// Timing of the original "normal" mode: the strip stops on the prize over 6.5 s,
// travelling at least 5 laps of the case contents (and 2400 px).
const STOP_MS = 6500;
const SPINS_BEFORE_STOP = 5;
const MIN_TRAVEL = 2400;
const TOP_BACK_MS = 420;
const TOP_OVERSHOOT = 0.62;

/** cubic-bezier() easing, solved numerically like the original. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const x = (t: number) => ((ax * t + bx) * t + cx) * t;
  const y = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (p: number) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let t = p;
    for (let i = 0; i < 8; i++) {
      const err = x(t) - p;
      if (Math.abs(err) < 1e-6) return y(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0, hi = 1;
    t = p;
    for (let i = 0; i < 30 && Math.abs(x(t) - p) > 1e-5; i++) {
      if (x(t) < p) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return y(t);
  };
}
const stopEase = bezier(0.2, 0.3, 0.15, 1);

const rem = (px: number) => `${px / 10}rem`;

const Card = memo(function Card({ item, w, h, imgW, imgH, x, top }: { item: Item; w: number; h: number; imgW: number; imgH: number; x: number; top: number }) {
  return (
    <div
      className="roulette-card"
      style={{ left: rem(x), top: rem(top), width: rem(w), height: rem(h), background: `linear-gradient(to top, ${item.color} 0.94rem, transparent 0.94rem), ${rarityBg(item.color)}` }}
    >
      <ItemImage src={item.img} loading="eager" className="roulette-card-img" style={{ width: rem(imgW), height: rem(imgH), transform: `scale(${itemArtScale(item)})` }} />
    </div>
  );
});

function makeTape(items: Item[], winner: Item, index: number) {
  const cards: Item[] = [];
  while (cards.length < index + 14) {
    const lap = items.length ? [...items] : [winner];
    for (let i = lap.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lap[i], lap[j]] = [lap[j], lap[i]];
    }
    cards.push(...lap);
  }
  cards[index] = winner;
  // The overshoot must show a different neighbour before the strip snaps back.
  for (const near of [index - 1, index + 1]) {
    if (cards[near] === winner) cards[near] = items.find((item) => item !== winner) ?? winner;
  }
  return cards;
}

function reelPosition(elapsed: number, forwardMs: number, landed: number, overshoot: number) {
  if (elapsed < forwardMs) return (landed + overshoot) * stopEase(elapsed / forwardMs);
  const t = Math.min(1, (elapsed - forwardMs) / TOP_BACK_MS);
  const back = t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
  return landed + overshoot * (1 - back);
}

/**
 * Each mounted reel has one inventory UID and one immutable tape. All the reels
 * in a round share a start time, including across viewport changes.
 */
export function Roulette({ items, winner, startedAt, size, revealed, top, onDone }: {
  items: Item[];
  winner: Item;
  startedAt: number;
  size: RouletteSize;
  revealed: boolean;
  top: boolean;
  onDone?: () => void;
}) {
  const box = BOX[size];
  const s = STRIP[size];
  const mobile = size.startsWith("MOB");
  const pitch = s.bgW + s.bgGap;
  const lensPitch = s.lensW + s.lensGap;
  const zoom = lensPitch / pitch;
  const center = (box.w - s.bgW) / 2;
  const totalMs = STOP_MS + (top ? CHARGE_MS : 0);
  const forwardMs = totalMs - (top ? TOP_BACK_MS : 0);
  const [{ index, cards }] = useState(() => {
    const travel = Math.max(MIN_TRAVEL, SPINS_BEFORE_STOP * items.length * pitch);
    const index = startedAt ? Math.round((travel * forwardMs / STOP_MS + center) / pitch) : 6;
    return { index, cards: makeTape(items, winner, index) };
  });
  const landed = index * pitch - center;
  // Store time, not an offset in desktop pixels: a resize can change the pitch mid-spin.
  const [elapsed, setElapsed] = useState(0);
  const offset = revealed ? landed : reelPosition(elapsed, forwardMs, landed, top ? TOP_OVERSHOOT * pitch : 0);
  const charging = top && !revealed && elapsed >= STOP_MS;
  const tension = !charging ? 0 : elapsed < STOP_MS + CHARGE_MS / 2 ? 1 : 2;
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    if (!startedAt || revealed) return;
    let frame = 0;
    const step = (now: number) => {
      const time = Math.max(0, now - startedAt);
      setElapsed(Math.min(time, totalMs));
      if (time < totalMs) frame = requestAnimationFrame(step);
      else done.current?.();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [startedAt, revealed, totalMs]);

  const first = Math.max(0, Math.floor(offset / pitch) - 2);
  const last = Math.ceil((offset + box.w) / pitch) + 2;
  const bgCards = [];
  for (let k = first; k < last; k++) {
    bgCards.push(<Card key={k} item={cards[k]} w={s.bgW} h={s.bgH} imgW={s.bgImgW} imgH={s.bgImgH} x={k * pitch} top={0} />);
  }
  // Lens: the same tape, magnified, with the card under the marker centred in the circle.
  const lensVisible = !revealed;
  const centerIndex = (offset + box.w / 2 - s.bgW / 2) / pitch;
  const moverX = box.lens / 2 - zoom * (centerIndex * lensPitch + s.lensW / 2);
  const around = Math.ceil(box.lens / 2 / pitch) + 3;
  const lensCards = [];
  if (lensVisible) {
    const mid = Math.floor((offset + box.w / 2) / pitch);
    for (let k = Math.max(0, mid - around); k <= mid + around; k++) {
      lensCards.push(<Card key={k} item={cards[k]} w={s.lensW} h={s.lensH} imgW={s.lensImgW} imgH={s.lensImgH} x={k * lensPitch} top={-s.lensH / 2} />);
    }
  }
  const fade = mobile ? 8 : 18;
  const stripOpacity = lensVisible ? (mobile ? 0.75 : 0.65) : 1;

  return (
    <div
      className="roulette"
      aria-hidden="true"
      data-revealed={revealed || undefined}
      data-rumble={tension || undefined}
      style={{ width: rem(box.w), height: rem(box.h), "--drop-color": tension ? winner.color : undefined } as CSSProperties}
    >
      <div className="roulette-motion">
        <div
          className="roulette-strip"
          style={{
            top: rem((box.h - s.bgH) / 2),
            height: rem(s.bgH),
            "--fade": `${fade}%`,
            "--strip-alpha": stripOpacity,
            "--cut-in": rem(box.lens / 2 + 4),
            "--cut-out": rem(box.lens / 2 + 14),
          } as CSSProperties}
          data-lens={lensVisible || undefined}
        >
          <div className="roulette-strip-inner" style={{ transform: `translate3d(${rem(-offset)}, 0, 0)` }}>{bgCards}</div>
        </div>
        {lensVisible && (
          <div className="roulette-lens" data-moving={elapsed < totalMs || undefined} style={{ width: rem(box.lens), height: rem(box.h), left: rem((box.w - box.lens) / 2) }}>
            <div className="roulette-lens-circle" style={{ width: rem(box.lens), height: rem(box.lens), top: rem((box.h - box.lens) / 2) }} />
            <div className="roulette-lens-clip" style={{ clipPath: `circle(${rem(box.lens / 2)} at 50% 50%)` }}>
              <div className="roulette-lens-mover" style={{ transform: `translate(${rem(moverX)}, ${rem(box.h / 2)}) scale(${zoom})` }}>{lensCards}</div>
            </div>
          </div>
        )}
      </div>
      {tension > 0 && (
        <div className="roulette-focus" style={{ width: rem(s.lensW), height: rem(s.lensH) }}>
          <TopDropEffects width={s.lensW} phase={tension === 1 ? "heat" : "charge"} />
        </div>
      )}
      {!revealed && <div className="roulette-marker" style={{ width: rem(s.markW), height: rem(s.markH), left: rem((box.w - s.markW) / 2), top: rem((box.h - s.markH) / 2) }} />}
    </div>
  );
}

/** The card a roulette turns into once it stops, as on the original. */
export function OpenedCard({ item, count, mobile, quiet, sold, top, onSell }: {
  item: Item;
  count: number;
  mobile: boolean;
  quiet: boolean;
  sold: boolean;
  top: boolean;
  onSell: () => void;
}) {
  const layout = rouletteSize(count, mobile);
  const size = OPENED[layout === "S4" ? "S" : layout];
  const slotWidth = STRIP[layout].lensW * (mobile ? 360 / BOX[layout].w : 1);
  const { weapon, skin } = useMemo(() => splitName(item.name), [item.name]);
  return (
    <div className="opened-wrap" style={{ top: `calc(50% - ${rem(size.h / 2)})` }}>
      <div
        className="opened-card"
        data-top={top || undefined}
        data-impact={!quiet || undefined}
        style={{
          width: rem(size.w), height: rem(size.h), "--drop-color": item.color,
          "--slot-ratio": slotWidth / size.w, "--hit-pause": `${IMPACT_PAUSE_MS}ms`,
        } as CSSProperties}
        data-testid="opened-item-card"
      >
        <div className="opened-plate" style={{ background: top ? undefined : rarityBg(item.color) }} />
        <div className="absolute bottom-0 left-0 z-[1] w-full" style={{ backgroundColor: item.color, height: rem(size.strip) }} />
        <div className="absolute inset-0 flex items-center justify-center">
          <ItemImage src={item.img} className="object-contain" style={{ width: rem(size.imgW), height: rem(size.imgH), transform: `scale(${itemArtScale(item)})` }} />
        </div>
        <div className={`absolute z-[2] flex flex-col overflow-hidden ${size.place}`}>
          <span className={`truncate font-[700] text-white text-shadow ${size.text}`} data-testid="opened-item-name">{weapon}</span>
          {skin && <span className={`truncate font-[600] text-white/85 text-shadow ${size.text}`}>{skin}</span>}
        </div>
        {top && <TopDropEffects phase={quiet ? "calm" : "impact"} width={size.w} />}
      </div>
      {count > 1 && (
        <button
          type="button"
          className="opened-sell"
          data-mobile={mobile || undefined}
          data-testid="case-open-sell-item"
          style={{ width: mobile ? undefined : rem(size.w) }}
          disabled={sold}
          onClick={onSell}
        >
          <span>{sold ? "Продано" : `Продать ${fmt(item.price)}`}</span>
          {!sold && <Coin className="h-[2.4rem] w-[2.4rem]" />}
        </button>
      )}
    </div>
  );
}
