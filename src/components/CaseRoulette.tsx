import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Item } from "../lib/data";
import { rarityBg, splitName } from "../lib/data";
import { Coin, ItemImage } from "./chrome";

// ---------------------------------------------------------------------------
// Geometry of the original roulette (design px, 10px = 1rem at 1920px).
// ---------------------------------------------------------------------------
export type RouletteSize = "L" | "M" | "S" | "S6" | "MOB_L" | "MOB_S";

const BOX: Record<RouletteSize, { w: number; h: number; lens: number }> = {
  L: { w: 1540, h: 280, lens: 500 },
  M: { w: 750, h: 240, lens: 500 },
  S: { w: 500, h: 180, lens: 380.95 },
  S6: { w: 500, h: 180, lens: 380.95 },
  MOB_L: { w: 359.52, h: 180, lens: 273.92 },
  MOB_S: { w: 279.63, h: 120, lens: 213.05 },
};

const STRIP: Record<RouletteSize, { bgW: number; bgH: number; bgGap: number; bgImgW: number; bgImgH: number; lensW: number; lensH: number; lensGap: number; lensImgW: number; lensImgH: number; markW: number; markH: number }> = {
  L: { bgW: 230, bgH: 173.5, bgGap: 9.86, bgImgW: 226, bgImgH: 169.5, lensW: 270, lensH: 210, lensGap: 11.5, lensImgW: 264, lensImgH: 198, markW: 5, markH: 209.97 },
  M: { bgW: 268, bgH: 202, bgGap: 9.86, bgImgW: 264, bgImgH: 198, lensW: 270, lensH: 210, lensGap: 11.5, lensImgW: 264, lensImgH: 198, markW: 5, markH: 209.97 },
  S: { bgW: 204, bgH: 164, bgGap: 7.51, bgImgW: 200, bgImgH: 160, lensW: 205.71, lensH: 160, lensGap: 8.76, lensImgW: 200, lensImgH: 150, markW: 3.81, markH: 159.98 },
  S6: { bgW: 204, bgH: 154, bgGap: 7.51, bgImgW: 200, bgImgH: 150, lensW: 205.71, lensH: 160, lensGap: 8.76, lensImgW: 200, lensImgH: 150, markW: 3.81, markH: 159.98 },
  MOB_L: { bgW: 126.79, bgH: 98.61, bgGap: 5.4, bgImgW: 126, bgImgH: 94, lensW: 147.92, lensH: 115.05, lensGap: 6.3, lensImgW: 145, lensImgH: 108.75, markW: 2.74, markH: 115.03 },
  MOB_S: { bgW: 98.61, bgH: 76.7, bgGap: 4.2, bgImgW: 95, bgImgH: 71.25, lensW: 115.05, lensH: 89.48, lensGap: 4.9, lensImgW: 110, lensImgH: 82.5, markW: 2.13, markH: 89.47 },
};

const OPENED: Record<"L" | "M" | "S" | "MOB_L" | "MOB_S", { w: number; h: number; imgW: number; imgH: number; strip: number; text: string; place: string }> = {
  L: { w: 360, h: 280, imgW: 353, imgH: 264.75, strip: 14.63, text: "text-[2rem] leading-[2.4rem]", place: "bottom-[2rem] left-[1rem] right-[1rem]" },
  M: { w: 308.57, h: 240, imgW: 302, imgH: 226.5, strip: 12.54, text: "text-[2rem] leading-[2.4rem]", place: "bottom-[1.714rem] left-[0.857rem] right-[0.857rem]" },
  S: { w: 231.43, h: 180, imgW: 225, imgH: 168.75, strip: 9.4, text: "text-[1.2rem] leading-[1.4rem]", place: "bottom-[1.286rem] left-[0.643rem] right-[0.643rem]" },
  MOB_L: { w: 231.43, h: 180, imgW: 231, imgH: 173.25, strip: 9.4, text: "text-[1.2rem] leading-[1.4rem]", place: "bottom-[1.286rem] left-[0.643rem] right-[0.643rem]" },
  MOB_S: { w: 154.29, h: 120, imgW: 154, imgH: 115.5, strip: 7, text: "text-[1rem] leading-[1.2rem]", place: "bottom-[0.77rem] left-[0.4rem] right-[0.4rem]" },
};

export function rouletteSize(count: number, mobile: boolean): RouletteSize {
  if (mobile) return count <= 1 ? "MOB_L" : "MOB_S";
  return count <= 1 ? "L" : count <= 4 ? "M" : count === 5 ? "S" : "S6";
}

function openedSize(count: number, mobile: boolean) {
  return mobile ? (count <= 1 ? "MOB_L" : "MOB_S") : count <= 1 ? "L" : count <= 4 ? "M" : "S";
}

export const rouletteBox = (size: RouletteSize) => BOX[size];

// Timing of the original "normal" mode: the strip stops on the prize over 6.5 s,
// travelling at least 5 laps of the case contents (and 2400 px).
const STOP_MS = 6500;
const SPINS_BEFORE_STOP = 5;
const MIN_TRAVEL = 2400;
// A drop worth at least twice the case price is the original's "rare" (top) drop.
// Its round is longer: extra laps and a slower, more dramatic stop.
export const TOP_DROP_MULTIPLIER = 2;
const TOP_STOP_MS = 9000;
const TOP_SPINS_BEFORE_STOP = 9;
const TOP_MIN_TRAVEL = 4200;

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

function Card({ item, w, h, imgW, imgH, x, top }: { item: Item; w: number; h: number; imgW: number; imgH: number; x: number; top: number }) {
  return (
    <div
      className="roulette-card"
      style={{ left: rem(x), top: rem(top), width: rem(w), height: rem(h), background: `linear-gradient(to top, ${item.color} 0.94rem, transparent 0.94rem), ${rarityBg(item.color)}` }}
    >
      <ItemImage src={item.img} loading="eager" className="roulette-card-img" style={{ width: rem(imgW), height: rem(imgH) }} />
    </div>
  );
}

export type RouletteHandle = { offset: number };

/**
 * One roulette of the original: a strip of case items with a magnifying lens in the
 * middle and a yellow marker. When `spin` changes it decelerates onto `winner`.
 */
export function Roulette({ items, winner, spin, size, revealed, sound, top = false, onDone }: {
  items: Item[];
  winner: Item | null;
  spin: number;
  size: RouletteSize;
  revealed: boolean;
  sound?: boolean;
  top?: boolean;
  onDone?: () => void;
}) {
  const box = BOX[size];
  const s = STRIP[size];
  const mobile = size.startsWith("MOB");
  const pitch = s.bgW + s.bgGap;
  const lensPitch = s.lensW + s.lensGap;
  const zoom = lensPitch / pitch;
  const [offset, setOffset] = useState(0);
  const [moving, setMoving] = useState(false);
  const tape = useRef<Item[]>([]);
  const done = useRef(onDone);
  done.current = onDone;

  // The strip is an endless random sequence of the case's items; the prize is written into it.
  const itemAt = (index: number) => {
    const list = tape.current;
    while (list.length <= index) list.push(items[Math.floor(Math.random() * items.length)]);
    return list[index];
  };

  useEffect(() => {
    if (!spin || !winner) return;
    tape.current = [];
    const center = box.w / 2 - s.bgW / 2;
    const travel = Math.max(
      top ? TOP_MIN_TRAVEL : MIN_TRAVEL,
      (top ? TOP_SPINS_BEFORE_STOP : SPINS_BEFORE_STOP) * Math.max(1, items.length) * pitch
    );
    const index = Math.round((travel + center) / pitch);
    itemAt(index + 12);
    tape.current[index] = winner;
    // Land somewhere on the prize card, not always on its centre.
    const target = index * pitch - center + (Math.random() - 0.5) * s.bgW * 0.7;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduced ? 300 : top ? TOP_STOP_MS : STOP_MS;
    const started = performance.now();
    let frame = 0;
    setMoving(true);
    const step = (now: number) => {
      const p = Math.min(1, (now - started) / duration);
      setOffset(target * stopEase(p));
      if (p < 1) frame = requestAnimationFrame(step);
      else {
        setMoving(false);
        done.current?.();
      }
    };
    setOffset(0);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin]);

  const first = Math.max(0, Math.floor(offset / pitch) - 2);
  const last = Math.ceil((offset + box.w) / pitch) + 2;
  const bgCards = [];
  for (let k = first; k < last; k++) {
    bgCards.push(<Card key={k} item={itemAt(k)} w={s.bgW} h={s.bgH} imgW={s.bgImgW} imgH={s.bgImgH} x={k * pitch - offset} top={(box.h - s.bgH) / 2} />);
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
      lensCards.push(<Card key={k} item={itemAt(k)} w={s.lensW} h={s.lensH} imgW={s.lensImgW} imgH={s.lensImgH} x={k * lensPitch} top={-s.lensH / 2} />);
    }
  }
  const fade = mobile ? 8 : 18;
  const stripOpacity = lensVisible ? (mobile ? 0.75 : 0.65) : 1;

  return (
    <div className="roulette" data-revealed={revealed || undefined} data-top={top || undefined} style={{ width: rem(box.w), height: rem(box.h) } as CSSProperties} data-sound={sound}>
      {top && <div className="roulette-top-aura" aria-hidden="true" />}
      <div
        className="roulette-strip"
        style={{
          top: rem((box.h - s.bgH) / 2),
          height: rem(s.bgH),
          ["--fade" as string]: `${fade}%`,
          ["--strip-alpha" as string]: stripOpacity,
          ["--cut-in" as string]: rem(box.lens / 2 + 4),
          ["--cut-out" as string]: rem(box.lens / 2 + 14),
        }}
        data-lens={lensVisible || undefined}
      >
        <div className="roulette-strip-inner" style={{ top: rem(-(box.h - s.bgH) / 2) }}>{bgCards}</div>
      </div>
      {lensVisible && (
        <div className="roulette-lens" data-moving={moving || undefined} style={{ width: rem(box.lens), height: rem(box.h), left: rem((box.w - box.lens) / 2) }}>
          <div className="roulette-lens-circle" style={{ width: rem(box.lens), height: rem(box.lens), top: rem((box.h - box.lens) / 2) }} />
          <div className="roulette-lens-clip" style={{ clipPath: `circle(${rem(box.lens / 2)} at 50% 50%)` }}>
            <div className="roulette-lens-mover" style={{ transform: `translate(${rem(moverX)}, ${rem(box.h / 2)}) scale(${zoom})` }}>{lensCards}</div>
          </div>
        </div>
      )}
      {!revealed && <div className="roulette-marker" style={{ width: rem(s.markW), height: rem(s.markH), left: rem((box.w - s.markW) / 2), top: rem((box.h - s.markH) / 2) }} />}
    </div>
  );
}

/** The card a roulette turns into once it stops, as on the original. */
export function OpenedCard({ item, count, mobile, revealed, sold, selling, top = false, onSell }: {
  item: Item;
  count: number;
  mobile: boolean;
  revealed: boolean;
  sold: boolean;
  selling: boolean;
  top?: boolean;
  onSell?: () => void;
}) {
  const size = OPENED[openedSize(count, mobile)];
  const { weapon, skin } = useMemo(() => splitName(item.name), [item.name]);
  const button = count > 1 && onSell && (
    <button
      type="button"
      className="opened-sell"
      data-mobile={mobile || undefined}
      data-testid="case-open-sell-item"
      style={{ width: mobile ? undefined : `${count <= 1 ? 36 : count <= 4 ? 30.857 : 23.143}rem`, opacity: revealed ? undefined : 0, visibility: revealed ? undefined : "hidden" }}
      disabled={sold || selling || !revealed}
      tabIndex={revealed ? 0 : -1}
      onClick={onSell}
    >
      <span>{sold ? "Продано" : selling ? "Продаём..." : `Продать ${item.price.toFixed(2)}`}</span>
      {!sold && !selling && <Coin className="h-[2.4rem] w-[2.4rem]" />}
    </button>
  );
  return (
    <div className="opened-wrap">
      <div className="opened-reveal" data-on={revealed || undefined} data-mobile={mobile || undefined} data-top={top || undefined}>
        {top && <span className="opened-top-rays" aria-hidden="true" />}
        <div className="opened-card" data-top={top || undefined} style={{ width: rem(size.w), height: rem(size.h) }} data-testid="opened-item-card">
          {top && <span className="opened-top-badge" data-testid="opened-item-top-drop">ТОП-ДРОП</span>}
          <div className="absolute inset-0" style={{ background: rarityBg(item.color), border: "0.2rem solid rgba(0, 0, 0, 0.1)" }} />
          <div className="absolute bottom-0 left-0 z-[1] w-full" style={{ backgroundColor: item.color, height: rem(size.strip) }} />
          <div className="absolute inset-0 flex items-center justify-center">
            <ItemImage src={item.img} className="object-contain" style={{ width: rem(size.imgW), height: rem(size.imgH) }} />
          </div>
          <div className={`absolute z-[2] flex flex-col overflow-hidden ${size.place}`}>
            <span className={`truncate font-[700] text-white text-shadow ${size.text}`} data-testid="opened-item-name">{weapon}</span>
            {skin && <span className={`truncate font-[600] text-white/85 text-shadow ${size.text}`}>{skin}</span>}
          </div>
        </div>
        {mobile && button}
      </div>
      {!mobile && button}
    </div>
  );
}
