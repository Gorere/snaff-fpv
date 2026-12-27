import { useLayoutEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { Coin, fallbackItemImage } from "./chrome";
import type { Item } from "../lib/data";
import { itemArtUrl, parseName } from "../lib/data";

export type WinRevealKind = "reveal" | "reveal-max" | "max-roll";

export type WinRevealData = {
  id: number;
  kind: WinRevealKind;
  item: Item;
  targetItem: Item;
  rouletteItems: Item[];
};

type RGB = [number, number, number];

const WHITE: RGB = [255, 255, 255];
const WARM: RGB = [255, 226, 196];
const CREAM: RGB = [255, 250, 245];
const BLACK: RGB = [0, 0, 0];

// Start on the first painted frame. A suspended tab must not skip the reveal.
function animationClock() {
  let last: number | undefined;
  let elapsed = 0;
  return (now: number) => {
    if (last !== undefined) elapsed += Math.min(now - last, 100);
    last = now;
    return elapsed / 1000;
  };
}

function clamp(v: number, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function norm(v: number, a: number, b: number) {
  return clamp((v - a) / (b - a));
}

function easeOutCubic(t: number) {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number) {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function rgba(c: RGB, alpha: number) {
  return `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, alpha).toFixed(3)})`;
}

function hexToRgb(hex: string): RGB {
  let s = String(hex || "#8a8a96").replace("#", "");
  if (s.length === 3) s = s.replace(/./g, "$&$&");
  return [
    parseInt(s.slice(0, 2), 16) || 138,
    parseInt(s.slice(2, 4), 16) || 138,
    parseInt(s.slice(4, 6), 16) || 150,
  ];
}

function drawFlareEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  scaleY: number,
  angle: number,
  stops: [number, RGB, number][]
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(1, scaleY);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  for (const [offset, col, al] of stops) {
    g.addColorStop(offset, rgba(col, al));
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, 6.283);
  ctx.fill();
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*  UpgradeRoulette — vertical fisheye roulette inside Desired Card           */
/* -------------------------------------------------------------------------- */
type RouletteTile = { img: string; color: string };

type RouletteOptions = {
  duration?: number;
  tile?: number;
  look?: "rarity" | "plain";
  fisheye?: boolean;
};

class UpgradeRoulette {
  private card: HTMLElement;
  private opts: Required<RouletteOptions>;
  private roll: HTMLDivElement;
  private bg: HTMLCanvasElement;
  private strip: HTMLDivElement;
  private al: HTMLDivElement;
  private ar: HTMLDivElement;
  private sc: HTMLCanvasElement;
  private tiles: HTMLDivElement[] = [];
  private cols: RGB[] = [];
  private th = 0;
  private pos = 0;
  private pulse = 0;
  private col: [number, number, number] = [120, 120, 130];
  private tcol: RGB = [120, 120, 130];
  private winTile: HTMLDivElement | null = null;
  private raf = 0;
  private bgRaf = 0;
  private timer = 0;

  constructor(card: HTMLElement, opts?: RouletteOptions) {
    this.card = card;
    this.opts = {
      duration: opts?.duration ?? 4.5,
      tile: opts?.tile ?? 0.52,
      look: opts?.look ?? "rarity",
      fisheye: opts?.fisheye ?? true,
    };

    this.roll = document.createElement("div");
    this.roll.className = "ur-roll";
    this.roll.setAttribute("aria-hidden", "true");

    this.bg = document.createElement("canvas");
    this.bg.className = "ur-bg";
    this.strip = document.createElement("div");
    this.strip.className = "ur-strip";
    this.sc = document.createElement("canvas");
    this.sc.className = "ur-scale";
    this.al = document.createElement("div");
    this.al.className = "ur-arrow ur-l";
    this.ar = document.createElement("div");
    this.ar.className = "ur-arrow ur-r";

    this.roll.append(this.bg, this.strip, this.sc, this.al, this.ar);
    card.appendChild(this.roll);
    this.roll.classList.toggle("ur-plain", this.opts.look === "plain");
  }

  private startBg() {
    cancelAnimationFrame(this.bgRaf);
    const t0 = performance.now();
    let prev = t0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      this.drawBg((now - t0) / 1000, dt);
      this.bgRaf = requestAnimationFrame(loop);
    };
    this.bgRaf = requestAnimationFrame(loop);
  }

  private drawBg(elapsed: number, dt: number) {
    const plain = this.opts.look === "plain";
    const w = this.card.clientWidth;
    const h = this.card.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.bg.width !== Math.round(w * dpr) || this.bg.height !== Math.round(h * dpr)) {
      this.bg.width = Math.round(w * dpr);
      this.bg.height = Math.round(h * dpr);
    }
    const ctx = this.bg.getContext("2d");
    if (!ctx) return;

    this.pulse *= Math.exp(-7 * dt);
    const p = this.pulse;
    const lerp = Math.min(1, 9 * dt);
    this.col = [
      this.col[0] + (this.tcol[0] - this.col[0]) * lerp,
      this.col[1] + (this.tcol[1] - this.col[1]) * lerp,
      this.col[2] + (this.tcol[2] - this.col[2]) * lerp,
    ];
    const cur: RGB = plain ? [255, 255, 255] : [Math.round(this.col[0]), Math.round(this.col[1]), Math.round(this.col[2])];
    const soft: RGB = plain ? [255, 255, 255] : mixRgb(cur, CREAM, 0.45);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    if (plain) {
      ctx.clearRect(0, 0, w, h);
    } else {
      ctx.fillStyle = "#0d0d10";
      ctx.fillRect(0, 0, w, h);
    }

    if (!plain && this.cols.length > 0 && this.th > 0) {
      const th = this.th;
      const i0 = Math.max(0, Math.floor((this.pos - h) / th));
      const i1 = Math.min(this.cols.length - 1, Math.ceil((this.pos + h) / th));
      for (let i = i0; i <= i1; i++) {
        const cy = h / 2 + (i * th + th / 2 - this.pos);
        const col = this.cols[i];
        const dist = Math.min(1, Math.abs(i * th + th / 2 - this.pos) / th);
        const rad = th * (0.62 + 0.45 * dist);
        const al = 0.6 * (1 - 0.5 * dist);
        ctx.save();
        ctx.translate(w / 2, cy);
        ctx.scale(1.25, 1);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
        g.addColorStop(0, rgba(col, al));
        g.addColorStop(0.25, rgba(col, 0.78 * al));
        g.addColorStop(0.5, rgba(col, 0.4 * al));
        g.addColorStop(0.75, rgba(col, 0.13 * al));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(-rad, -rad, 2 * rad, 2 * rad);
        ctx.restore();
      }
    }

    if (!plain) {
      const g1 = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h * (0.55 + 0.1 * p));
      g1.addColorStop(0, rgba(CREAM, 0.07 + 0.15 * p + 0.03 * Math.sin(3 * elapsed)));
      g1.addColorStop(0.35, rgba(soft, 0.14 + 0.15 * p));
      g1.addColorStop(1, rgba(cur, 0));
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = "source-over";
      const g2 = ctx.createRadialGradient(w / 2, h / 2, 0.18 * Math.min(w, h), w / 2, h / 2, 0.55 * Math.hypot(w, h));
      g2.addColorStop(0, "rgba(0,0,0,0)");
      g2.addColorStop(0.6, "rgba(6,6,8,.55)");
      g2.addColorStop(1, "rgba(6,6,8,.92)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private fish(offsetY: number, cardH: number) {
    const half = 0.5 * cardH;
    const normA = Math.max(-1.5, Math.min(1.5, offsetY / half));
    const c = Math.cos(normA);
    return {
      y: half * Math.sin(normA),
      sy: 0.16 + Math.pow(c, 1.3),
      sx: 0.48 + 0.64 * c,
    };
  }

  private drawScale(posY: number, tileH: number) {
    const w = this.card.clientWidth;
    const h = this.card.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.sc.width !== Math.round(w * dpr) || this.sc.height !== Math.round(h * dpr)) {
      this.sc.width = Math.round(w * dpr);
      this.sc.height = Math.round(h * dpr);
    }
    const ctx = this.sc.getContext("2d");
    if (!ctx) return;
    const step = tileH / 5;
    const tickH = 1.5 * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.sc.width, this.sc.height);

    const origin = h / 2 + tileH / 2 - posY;
    const iMin = Math.ceil(-origin / step) - 1;
    const iMax = Math.floor((h - origin) / step) + 1;
    for (let u = iMin; u <= iMax; u++) {
      let y = origin + u * step;
      if (this.opts.fisheye) y = h / 2 + this.fish(y - h / 2, h).y;
      const dist = Math.abs(y - h / 2) / (0.5 * h);
      if (dist >= 1) continue;
      const major = ((u % 5) + 5) % 5 === 0;
      const tickW = major ? 24 : 11;
      ctx.fillStyle = `rgba(255,255,255,${(Math.pow(1 - dist, 1.6) * (major ? 0.95 : 0.6)).toFixed(3)})`;
      const py = Math.round(y * dpr - tickH / 2);
      ctx.fillRect(Math.round(24 * dpr), py, Math.round(tickW * dpr), tickH);
      ctx.fillRect(Math.round((w - 24 - tickW) * dpr), py, Math.round(tickW * dpr), tickH);
    }
  }

  spin(items: RouletteTile[], winIdx: number, onComplete: (winImg: HTMLImageElement | null) => void, fromImg?: HTMLImageElement | null) {
    const cardH = this.card.clientHeight || 400;
    const tileH = Math.max(80, Math.round(cardH * this.opts.tile));
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
    this.strip.innerHTML = "";
    this.strip.style.filter = "";
    this.al.style.opacity = "";
    this.ar.style.opacity = "";
    this.roll.classList.remove("ur-out");
    this.cols = items.map((t) => hexToRgb(t.color || "#8a8a96"));
    this.th = tileH;
    this.tiles = items.map((t) => {
      const div = document.createElement("div");
      div.className = "ur-tile";
      div.style.height = `${tileH}px`;
      const img = document.createElement("img");
      img.alt = "";
      img.onerror = () => fallbackItemImage(img);
      img.src = itemArtUrl(t.img);
      div.appendChild(img);
      this.strip.appendChild(div);
      return div;
    });

    const startPos = 0.5 * tileH;
    const targetPos = winIdx * tileH + 0.5 * tileH;
    const overPos = targetPos + 0.2 * tileH;
    const pullback = 0.18 * tileH;
    const dur = this.opts.duration;
    let lastTick = -1;
    const clock = animationClock();

    this.pos = startPos;
    this.roll.classList.toggle("ur-instant", !!fromImg);
    this.roll.classList.add("ur-on");
    this.startBg();

    const firstImg = this.tiles[0]?.querySelector("img");
    if (fromImg && firstImg) {
      this.strip.style.transform = `translateY(${(cardH / 2 - startPos).toFixed(2)}px)`;
      this.tiles[0].style.transform = "scale(1.28)";
      const rectFirst = firstImg.getBoundingClientRect();
      const rectFrom = fromImg.getBoundingClientRect();
      if (rectFirst.width > 0) {
        const scaleBase = rectFirst.width / (firstImg.offsetWidth || 1) || 1;
        firstImg.style.transformOrigin = "0 0";
        firstImg.style.transition = "none";
        firstImg.style.transform = `translate(${(rectFrom.left - rectFirst.left) / scaleBase}px,${(rectFrom.top - rectFirst.top) / scaleBase}px) scale(${rectFrom.width / rectFirst.width})`;
        void firstImg.offsetWidth;
        firstImg.style.transition = "transform 420ms cubic-bezier(.5,0,.2,1)";
        firstImg.style.transform = "none";
      }
    }

    const frame = (now: number) => {
      const h = this.card.clientHeight || cardH;
      const elapsed = clock(now);
      const rollT = elapsed - 0.42;
      let y: number;
      if (rollT < 0) {
        const s = Math.sin(0.5 * Math.PI * Math.min(1, elapsed / 0.42));
        y = startPos - pullback * s * s;
      } else if (rollT < dur) {
        y = startPos - pullback + (overPos - startPos + pullback) * (1 - Math.pow(1 - Math.pow(rollT / dur, 1.45), 3.6));
      } else {
        let s = Math.min(1, (rollT - dur) / 0.33);
        s = s < 0.5 ? 2 * s * s : 1 - Math.pow(-2 * s + 2, 2) / 2;
        y = overPos + (targetPos - overPos) * s;
      }

      const fadeIn = Math.min(1, Math.max(0, (elapsed - 0.12) / 0.45));
      this.strip.style.transform = `translateY(${(h / 2 - y).toFixed(2)}px)`;
      this.pos = y;
      this.drawScale(y, tileH);

      const i0 = Math.max(0, Math.floor((y - h) / tileH));
      const i1 = Math.min(items.length - 1, Math.ceil((y + h) / tileH));
      for (let k = i0; k <= i1; k++) {
        const dy = k * tileH + tileH / 2 - y;
        const sc = 1.28 - 0.52 * Math.min(1, Math.min(1.6, Math.abs(dy) / tileH));
        if (this.opts.fisheye) {
          const f = this.fish(dy, h);
          this.tiles[k].style.transform = `translateY(${(f.y - dy).toFixed(2)}px) scale(${(sc * f.sx).toFixed(3)},${(sc * f.sy).toFixed(3)})`;
        } else {
          this.tiles[k].style.transform = `scale(${sc.toFixed(3)})`;
        }
        let op = 1;
        if (k !== 0 || rollT > 0) op *= k === 0 ? 1 : fadeIn;
        if (!this.tiles[k].classList.contains("ur-fade")) {
          this.tiles[k].style.opacity = op.toFixed(3);
        }
      }

      const curIdx = Math.max(0, Math.min(items.length - 1, Math.floor(y / tileH)));
      if (curIdx !== lastTick) {
        for (const arrow of [this.al, this.ar]) {
          arrow.classList.remove("ur-tick");
          void arrow.offsetWidth;
          arrow.classList.add("ur-tick");
        }
        if (lastTick >= 0) this.pulse = Math.min(1, this.pulse + 0.5);
        if (items[curIdx]?.color) this.tcol = hexToRgb(items[curIdx].color);
        lastTick = curIdx;
      }

      if (rollT < dur + 0.33) {
        this.raf = requestAnimationFrame(frame);
        return;
      }
      this.strip.style.filter = "";
      this.pulse = 1;
      this.winTile = this.tiles[winIdx] ?? null;
      onComplete(this.winTile?.querySelector("img") ?? null);
    };

    this.raf = requestAnimationFrame(frame);
  }

  flyTo(targetEl: HTMLImageElement, onDone: (winImg?: HTMLImageElement | null) => void, durationMs = 280) {
    const win = this.winTile;
    if (!win) {
      onDone(null);
      return;
    }
    const img = win.querySelector("img");
    if (!img) {
      onDone(null);
      return;
    }
    for (const tile of this.tiles) {
      if (tile !== win) tile.classList.add("ur-fade");
    }
    this.al.style.opacity = "0";
    this.ar.style.opacity = "0";
    this.sc.style.opacity = "0";

    const fromRect = img.getBoundingClientRect();
    const toRect = targetEl.getBoundingClientRect();
    img.style.transformOrigin = "0 0";
    img.style.transition = "none";
    void img.offsetWidth;
    const baseScale = fromRect.width / (img.offsetWidth || 1) || 1;
    img.style.transition = `transform ${durationMs}ms cubic-bezier(.3,.7,.2,1)`;
    if (fromRect.width > 0) {
      img.style.transform = `translate(${(toRect.left - fromRect.left) / baseScale}px,${(toRect.top - fromRect.top) / baseScale}px) scale(${toRect.width / fromRect.width})`;
    }
    this.timer = window.setTimeout(() => onDone(img), durationMs);
  }

  fadeOut() {
    this.roll.classList.remove("ur-instant");
    this.roll.classList.add("ur-out");
    this.timer = window.setTimeout(() => this.destroy(), 450);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.bgRaf);
    window.clearTimeout(this.timer);
    this.tiles = [];
    this.winTile = null;
    this.strip.replaceChildren();
    this.roll.remove();
  }
}

/* -------------------------------------------------------------------------- */
/*  DropReveal — Canvas godrays, sparks, embers, shockwaves, conic rim        */
/* -------------------------------------------------------------------------- */
type DropRevealOptions = {
  color: string;
  isMax: boolean;
  autoplay?: boolean;
  speed?: number;
  power?: number;
  flash?: boolean;
  startAt?: number;
  winBeats?: boolean;
};

class DropReveal {
  private root: HTMLElement;
  private opts: Required<DropRevealOptions>;
  private item: HTMLImageElement | null;
  private shine: HTMLImageElement | null = null;
  private back: HTMLCanvasElement;
  private front: HTMLCanvasElement;
  private rc: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D | null;
  private fctx: CanvasRenderingContext2D | null;
  private rctx: CanvasRenderingContext2D | null;
  private glow: HTMLDivElement | null = null;
  private rim: HTMLDivElement | null = null;
  private counter: HTMLElement | null;
  private sDot: HTMLCanvasElement;
  private sGlint: HTMLCanvasElement;
  private ro: ResizeObserver | null = null;
  private raf = 0;
  private W = 0;
  private H = 0;
  private dpr = 1;
  private t = 0;
  private state: "idle" | "playing" = "idle";
  private fromIdle = true;
  private textShown = false;
  reduced = false;

  private c: RGB = [211, 44, 230];
  private cLight: RGB = [231, 139, 241];
  private cDark: RGB = [23, 5, 25];
  private cDeep: RGB = [72, 15, 78];

  private lines: { x: number; y: number; ang: number; len: number; rot: number; vx: number; vy: number; a: number; delay: number; hl: number; hs: number; fl: number; dot: boolean }[] = [];
  private arcs: { x: number; y: number; rad: number; st: number; len: number; rot: number; a: number; delay: number }[] = [];
  private glints: { x: number; y: number; size: number; vx: number; vy: number; ph: number; ts: number; delay: number }[] = [];
  private rays: { ang: number; w: number; len: number; a: number; rot: number; sp: number; ph: number }[] = [];
  private dust: { x: number; y: number; rad: number; vy: number; vx: number; tw: number; ts: number }[] = [];
  private sparks: { a: number; v: number; life: number; size: number; grav: number; curl: number; d: number; fl: number }[] = [];
  private burstSpikes: { ang: number; len: number; a: number; th: number }[] = [];
  private embers: { x: number; y: number; vx: number; vy: number; size: number; life: number; d: number; ph: number }[] = [];
  private shafts: { ang: number; w: number; a: number; len: number; drift: number }[] = [];
  private inStreaks: { a: number; r0: number; st: number; len: number; w: number; a0: number }[] = [];
  private spikes: { ang: number; len: number; a: number }[] = [];

  constructor(root: HTMLElement, opts: DropRevealOptions) {
    this.root = root;
    this.opts = {
      color: opts.color || "#D32CE6",
      isMax: opts.isMax,
      autoplay: opts.autoplay ?? true,
      speed: opts.speed ?? 1.5,
      power: opts.power ?? 1,
      flash: opts.flash ?? false,
      startAt: opts.startAt ?? 0,
      winBeats: opts.winBeats ?? false,
    };

    this.item = root.querySelector<HTMLImageElement>(".dr-item");
    root.classList.add("dr-card");

    this.back = document.createElement("canvas");
    this.back.className = "dr-back";
    this.front = document.createElement("canvas");
    this.front.className = "dr-front";
    this.rc = document.createElement("canvas");

    root.insertBefore(this.back, root.firstChild);
    if (this.item?.nextSibling) {
      root.insertBefore(this.front, this.item.nextSibling);
    } else {
      root.appendChild(this.front);
    }

    if (this.item) {
      const shine = this.item.cloneNode(false) as HTMLImageElement;
      shine.className = "dr-shine";
      shine.onerror = () => fallbackItemImage(shine);
      shine.alt = "";
      shine.setAttribute("aria-hidden", "true");
      this.front.after(shine);
      this.shine = shine;
    }

    if (this.opts.isMax) {
      this.glow = document.createElement("div");
      this.glow.className = "dr-glow";
      this.rim = document.createElement("div");
      this.rim.className = "dr-rim";
      root.append(this.glow, this.rim);
    }

    this.counter = root.querySelector<HTMLElement>("[data-dr-count]");
    this.bctx = this.back.getContext("2d");
    this.fctx = this.front.getContext("2d");
    this.rctx = this.rc.getContext("2d");

    this.sDot = document.createElement("canvas");
    this.sGlint = document.createElement("canvas");

    this.setColor(this.opts.color);
    this.resize();

    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(root);
    }

    if (this.opts.autoplay) this.play();
    else this.idle();
  }

  private setColor(hex: string) {
    const r = hexToRgb(hex);
    this.c = r;
    this.cLight = mixRgb(r, WHITE, 0.55);
    this.cDark = mixRgb(BLACK, r, 0.11);
    this.cDeep = mixRgb(BLACK, r, 0.34);
    this.root.style.setProperty("--dr-c", rgba(r, this.opts.isMax ? 0.85 : 1));
    this.root.style.setProperty("--dr-cl", rgba(this.cLight, 1));
    this.buildParticles();
    this.buildSprites();
  }

  private buildParticles() {
    let seed = 11;
    const rnd = () => {
      seed = (16807 * seed) % 0x7fffffff;
      return seed / 0x7fffffff;
    };

    this.lines = Array.from({ length: 12 }, () => ({
      x: 0.5 + (rnd() - 0.5) * 0.85,
      y: 0.47 + (rnd() - 0.5) * 0.8,
      ang: (rnd() - 0.5) * Math.PI * 0.95,
      len: 0.45 + 0.9 * rnd(),
      rot: (rnd() - 0.5) * 0.06,
      vx: (rnd() - 0.5) * 0.012,
      vy: (rnd() - 0.5) * 0.01,
      a: 0.14 + 0.36 * rnd(),
      delay: 0.65 + 0.7 * rnd(),
      hl: rnd(),
      hs: 0.08 + 0.16 * rnd(),
      fl: 6.28 * rnd(),
      dot: rnd() > (this.opts.isMax ? 0.55 : 0.8),
    }));

    this.arcs = Array.from({ length: 4 }, () => ({
      x: 0.5 + (rnd() - 0.5) * 0.5,
      y: 0.5 + (rnd() - 0.5) * 0.6,
      rad: 0.45 + 0.7 * rnd(),
      st: 6.28 * rnd(),
      len: 0.5 + 1.1 * rnd(),
      rot: (rnd() > 0.5 ? 1 : -1) * (0.03 + 0.05 * rnd()),
      a: 0.12 + 0.16 * rnd(),
      delay: 0.9 + 0.6 * rnd(),
    }));

    this.glints = Array.from({ length: this.opts.isMax ? 16 : 6 }, () => ({
      x: 0.08 + 0.84 * rnd(),
      y: 0.08 + 0.84 * rnd(),
      size: 10 + 20 * rnd(),
      vx: (rnd() - 0.5) * 3,
      vy: -(1 + 4 * rnd()),
      ph: 6.28 * rnd(),
      ts: 0.5 + 1.3 * rnd(),
      delay: 0.9 + rnd(),
    }));

    this.rays = Array.from({ length: 44 }, (_, i) => ({
      ang: rnd() * Math.PI * 2,
      w: 0.006 + 0.05 * Math.pow(rnd(), 2),
      len: 0.3 + 0.75 * rnd(),
      a: 0.06 + 0.24 * rnd(),
      rot: (i % 2 ? 1 : -1) * (0.012 + 0.03 * rnd()),
      sp: 0.4 + 1.6 * rnd(),
      ph: 6.28 * rnd(),
    }));

    this.dust = Array.from({ length: 46 }, () => ({
      x: rnd(),
      y: rnd(),
      rad: 0.5 + 1.1 * rnd(),
      vy: -(2 + 7 * rnd()),
      vx: (rnd() - 0.5) * 3,
      tw: 6.28 * rnd(),
      ts: 1 + 3 * rnd(),
    }));

    this.sparks = Array.from({ length: 28 }, () => ({
      a: rnd() * Math.PI * 2,
      v: 0.25 + 0.65 * Math.pow(rnd(), 1.5),
      life: 0.6 + 1.1 * rnd(),
      size: 3 + 5 * rnd(),
      grav: 0.04 + 0.12 * rnd(),
      curl: (rnd() - 0.5) * 0.9,
      d: 0.12 * rnd(),
      fl: 6.28 * rnd(),
    }));

    this.burstSpikes = Array.from({ length: 14 }, () => ({
      ang: rnd() * Math.PI,
      len: 0.3 + 0.75 * rnd(),
      a: 0.35 + 0.65 * rnd(),
      th: 0.006 + 0.014 * rnd(),
    }));

    this.embers = Array.from({ length: this.opts.isMax ? 30 : 12 }, () => {
      const ang = rnd() * Math.PI * 2;
      const rad = 0.05 + 0.35 * rnd();
      return {
        x: Math.cos(ang) * rad,
        y: Math.sin(ang) * rad * 0.75,
        vx: (rnd() - 0.5) * 14,
        vy: -(6 + 18 * rnd()),
        size: 4 + 8 * rnd(),
        life: 1.2 + 2.2 * rnd(),
        d: 0.85 + 0.35 * rnd(),
        ph: 6.28 * rnd(),
      };
    });

    this.shafts = Array.from({ length: 40 }, () => ({
      ang: rnd() * Math.PI * 2,
      w: 0.008 + 0.06 * Math.pow(rnd(), 2),
      a: 0.12 + 0.4 * rnd(),
      len: 0.35 + 0.5 * rnd(),
      drift: (rnd() - 0.5) * 0.22,
    }));

    this.inStreaks = Array.from({ length: 40 }, () => ({
      a: rnd() * Math.PI * 2,
      r0: 0.55 + 0.5 * rnd(),
      st: 0.35 + 0.3 * rnd(),
      len: 0.08 + 0.18 * rnd(),
      w: 0.6 + 1.4 * rnd(),
      a0: 0.4 + 0.6 * rnd(),
    }));

    this.spikes = Array.from({ length: 6 }, (_, i) => ({
      ang: (i / 6) * Math.PI + 0.3 * rnd(),
      len: 0.18 + 0.28 * rnd(),
      a: 0.25 + 0.35 * rnd(),
    }));
  }

  private buildSprites() {
    const light = this.cLight;
    const base = this.c;
    const hi = mixRgb(light, WHITE, 0.45);

    this.sDot.width = 64;
    this.sDot.height = 64;
    const dctx = this.sDot.getContext("2d");
    if (dctx) {
      const g = dctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, rgba(WHITE, 0.9));
      g.addColorStop(0.2, rgba(hi, 0.6));
      g.addColorStop(0.5, rgba(light, 0.18));
      g.addColorStop(1, rgba(base, 0));
      dctx.fillStyle = g;
      dctx.fillRect(0, 0, 64, 64);
    }

    this.sGlint.width = 128;
    this.sGlint.height = 128;
    const gctx = this.sGlint.getContext("2d");
    if (gctx) {
      gctx.globalCompositeOperation = "lighter";
      const g = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, rgba(WHITE, 1));
      g.addColorStop(0.035, rgba(WHITE, 0.95));
      g.addColorStop(0.09, rgba(hi, 0.45));
      g.addColorStop(0.3, rgba(light, 0.12));
      g.addColorStop(1, rgba(base, 0));
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 128, 128);

      for (const rot of [0, Math.PI / 2]) {
        gctx.save();
        gctx.translate(64, 64);
        gctx.rotate(rot);
        gctx.scale(1, 0.025);
        const cg = gctx.createRadialGradient(0, 0, 0, 0, 0, 64);
        cg.addColorStop(0, rgba(WHITE, 0.9));
        cg.addColorStop(0.4, rgba(hi, 0.25));
        cg.addColorStop(1, rgba(light, 0));
        gctx.fillStyle = cg;
        gctx.beginPath();
        gctx.arc(0, 0, 64, 0, 6.283);
        gctx.fill();
        gctx.restore();
      }
    }
  }

  private resize() {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.back.width = Math.round(w * dpr);
    this.back.height = Math.round(h * dpr);
    this.front.width = Math.round(w * dpr);
    this.front.height = Math.round(h * dpr);
    this.rc.width = Math.max(32, Math.round(w / 4));
    this.rc.height = Math.max(24, Math.round(h / 4));
    if (this.state === "playing" && this.reduced) this.render(this.t);
  }

  idle() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.state = "idle";
    this.t = 0;
    this.bctx?.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx?.clearRect(0, 0, this.back.width, this.back.height);
    this.fctx?.setTransform(1, 0, 0, 1, 0, 0);
    this.fctx?.clearRect(0, 0, this.front.width, this.front.height);
    if (this.item) {
      this.item.style.opacity = "1";
      this.item.style.transform = "translate(-50%,-50%)";
      this.item.style.filter = "";
    }
    if (this.shine) this.shine.style.opacity = "0";
    if (this.glow) this.glow.style.opacity = "0";
    if (this.rim) this.rim.style.opacity = "0";
    this.back.style.transform = "";
    this.front.style.transform = "";
    this.root.classList.remove("dr-won");
    this.setCount(1);
    this.root.classList.add("dr-in");
  }

  setImage(src: string, alt?: string) {
    if (!this.item) return;
    this.item.src = itemArtUrl(src);
    if (alt !== undefined) this.item.alt = alt;
    if (this.shine) this.shine.src = this.item.src;
  }

  private setCount(factor: number) {
    if (!this.counter) return;
    const target = parseFloat(this.counter.getAttribute("data-dr-count") || "0") * factor;
    const text = target.toFixed(2);
    if (this.counter.textContent !== text) this.counter.textContent = text;
  }

  play() {
    this.fromIdle = this.state === "idle";
    this.state = "playing";
    this.root.classList.remove("dr-in");
    this.textShown = false;
    if (this.reduced) {
      this.t = 3;
      this.render(3);
      this.root.classList.add("dr-in");
      this.root.classList.add("dr-won");
      return;
    }
    if (!this.raf) {
      const clock = animationClock();
      const speed = this.opts.speed > 0 ? this.opts.speed : 1;
      const tick = (now: number) => {
        this.t = this.opts.startAt + clock(now) * speed;
        this.render(this.t);
        if (!this.textShown && this.t > 0.9) {
          this.textShown = true;
          this.root.classList.add("dr-in");
        }
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.ro?.disconnect();
    this.back.remove();
    this.front.remove();
    this.shine?.remove();
    this.glow?.remove();
    this.rim?.remove();
    this.root.classList.remove("dr-card", "dr-in", "dr-won", "uwr-bonus-on");
    if (this.item) {
      this.item.style.transition = "";
      this.item.style.transform = "";
      this.item.style.opacity = "";
      this.item.style.filter = "";
    }
  }

  private punch(t: number) {
    const dt = t - 0.8;
    if (dt <= 0) return 1 - 0.02 * easeInOutCubic(norm(t, 0.3, 0.8));
    let p = 0.05 * Math.exp(-dt / 0.18);
    if (dt > 0.62) p += 0.025 * Math.exp(-(dt - 0.62) / 0.14);
    return 1 + p;
  }

  private drawGodrays(t: number, intensity: number, scale: number) {
    const ctx = this.rctx;
    if (!ctx) return;
    const rw = this.rc.width;
    const rh = this.rc.height;
    const cx = rw * 0.5;
    const cy = rh * 0.47;
    const diag = Math.hypot(rw, rh);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, rw, rh);
    ctx.globalCompositeOperation = "lighter";
    if ("filter" in ctx) ctx.filter = "blur(1px)";
    for (const ray of this.rays) {
      const al = ray.a * intensity * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * ray.sp + ray.ph)));
      const ang = ray.ang + t * ray.rot;
      const len = diag * ray.len * scale;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, len);
      g.addColorStop(0, rgba(WHITE, al));
      g.addColorStop(0.15, rgba(this.cLight, 0.75 * al));
      g.addColorStop(0.5, rgba(this.c, 0.28 * al));
      g.addColorStop(1, rgba(this.c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, len, ang - ray.w, ang + ray.w);
      ctx.closePath();
      ctx.fill();
    }
    if ("filter" in ctx) ctx.filter = "none";
  }

  private render(t: number) {
    if (!this.W || !this.H) return;
    this.drawBack(t);
    this.drawFront(t);
    this.drawItem(t);
    if (this.opts.isMax) {
      const p = Math.max(1, this.punch(t));
      const tr = Math.abs(p - 1) > 0.0005 ? `scale(${p.toFixed(4)})` : "";
      this.back.style.transform = tr;
      this.front.style.transform = tr;
      const rimIn = easeOutCubic(norm(t, 0.85, 1.7));
      if (this.rim) {
        this.rim.style.opacity = (rimIn * (0.65 + 0.35 * Math.sin(1.7 * t))).toFixed(3);
        this.rim.style.setProperty("--dr-a", `${((70 * t) % 360).toFixed(1)}deg`);
      }
      if (this.glow) {
        const dt = t - 0.8;
        this.glow.style.opacity = (rimIn * (0.55 + 0.25 * Math.sin(2.1 * t)) + (dt > 0 ? 0.9 * Math.exp(-dt / 0.3) : 0)).toFixed(3);
      }
      this.root.classList.toggle("dr-won", t > 0.8);
      if (this.counter) this.setCount(t < 0.95 ? 0 : easeOutCubic(norm(t, 0.95, 2)));
    } else {
      this.root.classList.toggle("dr-won", t > 0.8);
      if (this.counter) this.setCount(t < 0.55 ? 1 : t < 0.95 ? 0 : easeOutCubic(norm(t, 0.95, 2)));
    }
  }

  private drawBack(t: number) {
    const ctx = this.bctx;
    if (!ctx) return;
    const p = this.W;
    const f = this.H;
    const m = p / 540;
    const g = this.dpr;
    const u = this.c;
    const y = this.cLight;
    const v = p * 0.5;
    const x = f * 0.47;

    ctx.setTransform(g, 0, 0, g, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;

    const fade = easeOutCubic(norm(t, 0.08, 0.6));
    ctx.clearRect(0, 0, p, f);
    ctx.fillStyle = rgba(this.cDark, fade);
    ctx.fillRect(0, 0, p, f);

    const pulse = 0.92 + 0.08 * Math.sin(0.9 * t);
    const bgGrad = ctx.createRadialGradient(v, x, 0, v, x, 0.85 * Math.max(p, f));
    bgGrad.addColorStop(0, rgba(mixRgb(u, BLACK, 0.12), 0.9 * fade * pulse));
    bgGrad.addColorStop(0.3, rgba(this.cDeep, 0.85 * fade));
    bgGrad.addColorStop(0.7, rgba(this.cDark, 0.6 * fade));
    bgGrad.addColorStop(1, rgba(this.cDark, 0));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, p, f);

    ctx.globalCompositeOperation = "lighter";
    const rayBase = easeOutCubic(norm(t, 0.5, 1));
    const burst1 = Math.exp(-Math.pow((t - 0.85) / 0.22, 2));
    const beat = this.opts.isMax ? Math.pow(Math.max(0, Math.sin(2.4 * t)), 14) * easeOutCubic(norm(t, 1.8, 2.6)) : 0;
    const burst2 = this.opts.isMax ? Math.exp(-Math.pow((t - 1.42) / 0.16, 2)) : 0;
    const rayInt = this.opts.isMax
      ? rayBase * (0.9 + 0.2 * Math.sin(1.3 * t) + 0.35 * beat) + 1.3 * burst1 + 0.7 * burst2
      : rayBase * (0.8 + 0.2 * Math.sin(1.3 * t)) + 0.8 * burst1;

    if (rayInt > 0.001) {
      this.drawGodrays(t, rayInt, 0.55 + 0.45 * easeOutCubic(norm(t, 0.55, 1.6)));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(this.rc, 0, 0, p, f);
    }

    for (const arc of this.arcs) {
      const al = easeOutCubic(norm(t, arc.delay, arc.delay + 0.8)) * arc.a;
      if (al <= 0) continue;
      ctx.strokeStyle = rgba(y, al);
      ctx.lineWidth = 1.2 * m;
      ctx.beginPath();
      const ang = arc.st + t * arc.rot;
      ctx.arc(p * arc.x, f * arc.y, f * arc.rad, ang, ang + arc.len);
      ctx.stroke();
    }

    for (const ln of this.lines) {
      const vis = easeOutCubic(norm(t, ln.delay, ln.delay + 0.6));
      if (vis <= 0) continue;
      const fl = 0.65 + 0.35 * Math.sin(1.3 * t + ln.fl) * Math.sin(0.7 * t + 2 * ln.fl);
      const al = ln.a * vis * fl;
      const ang = ln.ang + t * ln.rot;
      const lx = p * (ln.x + ln.vx * t);
      const ly = f * (ln.y + ln.vy * t);
      const half = (p * ln.len) / 2;
      const dx = Math.cos(ang) * half;
      const dy = Math.sin(ang) * half;
      const x1 = lx - dx;
      const y1 = ly - dy;
      const x2 = lx + dx;
      const y2 = ly + dy;
      const head = ((ln.hl + t * ln.hs) % 1.4) - 0.2;
      const lg = ctx.createLinearGradient(x1, y1, x2, y2);
      lg.addColorStop(0, rgba(y, 0));
      lg.addColorStop(clamp(head - 0.18), rgba(y, 0.35 * al));
      lg.addColorStop(clamp(head), rgba(WHITE, al));
      lg.addColorStop(clamp(head + 0.18), rgba(y, 0.35 * al));
      lg.addColorStop(1, rgba(y, 0));
      ctx.strokeStyle = lg;
      ctx.lineCap = "round";
      ctx.lineWidth = 4 * m;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.lineWidth = 1.1 * m;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (ln.dot) {
        const gx = x1 + (x2 - x1) * clamp(head);
        const gy = y1 + (y2 - y1) * clamp(head);
        ctx.globalAlpha = Math.min(1, 1.6 * al);
        ctx.drawImage(this.sGlint, gx - 9 * m, gy - 9 * m, 18 * m, 18 * m);
        ctx.globalAlpha = 1;
      }
    }

    for (const d of this.dust) {
      const dx = (((d.x * p + d.vx * t) % p) + p) % p;
      const dy = (((d.y * f + d.vy * t * m) % f) + f) % f;
      ctx.fillStyle = rgba(y, fade * (0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * d.ts + d.tw))));
      ctx.beginPath();
      ctx.arc(dx, dy, d.rad * m, 0, 6.283);
      ctx.fill();
    }

    for (const gl of this.glints) {
      const vis = easeOutCubic(norm(t, gl.delay, gl.delay + 0.5));
      if (vis <= 0) continue;
      const tw = Math.pow(0.5 + 0.5 * Math.sin(t * gl.ts + gl.ph), 8);
      const al = vis * (0.12 + 0.88 * tw);
      const sz = gl.size * m * (0.7 + 0.5 * tw);
      const gx = p * gl.x + gl.vx * t * m;
      const gy = (((f * gl.y + gl.vy * t * m) % f) + f) % f;
      ctx.globalAlpha = al;
      ctx.drawImage(this.sGlint, gx - sz, gy - sz, 2 * sz, 2 * sz);
    }
    ctx.globalAlpha = 1;

    const coreBase = easeOutCubic(norm(t, 0.5, 0.95)) * (0.86 + 0.1 * Math.sin(2.1 * t) + 0.04 * Math.sin(7.3 * t));
    const corePop = Math.exp(-Math.pow((t - 0.85) / 0.18, 2));
    const core = coreBase + 0.9 * corePop;
    if (core > 0.001) {
      const cg = ctx.createRadialGradient(v, x, 0, v, x, 0.7 * f);
      cg.addColorStop(0, rgba(y, 0.55 * core));
      cg.addColorStop(0.25, rgba(u, 0.22 * core));
      cg.addColorStop(1, rgba(u, 0));
      ctx.fillStyle = cg;
      ctx.fillRect(0, 0, p, f);

      drawFlareEllipse(ctx, v, x, p * (0.55 + 0.12 * corePop) * (0.9 + 0.1 * Math.sin(1.7 * t)), 0.03, 0, [
        [0, WHITE, 0.95 * core],
        [0.25, y, 0.45 * core],
        [1, u, 0],
      ]);

      this.spikes.forEach((sp, i) => {
        drawFlareEllipse(ctx, v, x, p * sp.len * (0.8 + 0.25 * Math.sin(1.1 * t + i)), 0.012, sp.ang + 0.05 * t * (i % 2 ? 1 : -1), [
          [0, WHITE, sp.a * core],
          [0.4, y, 0.4 * sp.a * core],
          [1, u, 0],
        ]);
      });

      const hg = ctx.createRadialGradient(v, x, 0, v, x, f * (0.11 + 0.05 * corePop));
      hg.addColorStop(0, rgba(WHITE, clamp(core)));
      hg.addColorStop(0.2, rgba(WHITE, 0.85 * clamp(core)));
      hg.addColorStop(0.5, rgba(y, 0.35 * core));
      hg.addColorStop(1, rgba(y, 0));
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, p, f);
    }

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const vig = ctx.createRadialGradient(p / 2, f / 2, 0.35 * Math.min(p, f), p / 2, f / 2, 0.62 * Math.hypot(p, f));
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, `rgba(0,0,0,${(0.62 * fade).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, p, f);
  }

  private drawFront(t: number) {
    const ctx = this.fctx;
    if (!ctx) return;
    const p = this.W;
    const f = this.H;
    const m = p / 540;
    const g = this.dpr;
    const u = this.c;
    const y = this.cLight;
    const v = p * 0.5;
    const x = f * 0.47;

    ctx.setTransform(g, 0, 0, g, 0, 0);
    ctx.clearRect(0, 0, p, f);
    if (t > 4.5) return;

    ctx.globalCompositeOperation = "lighter";

    if (this.opts.isMax && this.opts.flash) {
      const fl = easeOutCubic(norm(t, 0, 0.14)) * (1 - easeInOutCubic(norm(t, 0.45, 1.5)));
      if (fl > 0.001 && this.rctx) {
        const rw = this.rc.width;
        const rh = this.rc.height;
        this.rctx.setTransform(1, 0, 0, 1, 0, 0);
        this.rctx.globalCompositeOperation = "source-over";
        this.rctx.clearRect(0, 0, rw, rh);
        this.rctx.globalCompositeOperation = "lighter";
        if ("filter" in this.rctx) this.rctx.filter = "blur(1.5px)";
        const rx = rw * 0.5;
        const ry = rh * 0.47;
        const diag = Math.hypot(rw, rh);
        for (const sh of this.shafts) {
          const ang = sh.ang + sh.drift * easeOutCubic(norm(t, 0, 1.5));
          const len = diag * sh.len * (0.7 + 0.5 * easeOutCubic(norm(t, 0, 0.6)));
          const sg = this.rctx.createRadialGradient(rx, ry, 0, rx, ry, len);
          sg.addColorStop(0, rgba(WHITE, sh.a * fl));
          sg.addColorStop(0.35, rgba(WARM, 0.55 * sh.a * fl));
          sg.addColorStop(0.7, rgba(y, 0.2 * sh.a * fl));
          sg.addColorStop(1, rgba(y, 0));
          this.rctx.fillStyle = sg;
          this.rctx.beginPath();
          this.rctx.moveTo(rx, ry);
          this.rctx.arc(rx, ry, len, ang - sh.w, ang + sh.w);
          this.rctx.closePath();
          this.rctx.fill();
        }
        if ("filter" in this.rctx) this.rctx.filter = "none";
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(this.rc, 0, 0, p, f);

        const fg = ctx.createRadialGradient(v, x, 0, v, x, p * (0.35 + easeOutCubic(norm(t, 0, 1))));
        fg.addColorStop(0, rgba(WHITE, 0.95 * fl));
        fg.addColorStop(0.22, rgba(WARM, 0.75 * fl));
        fg.addColorStop(0.55, rgba(y, 0.35 * fl));
        fg.addColorStop(1, rgba(u, 0));
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, p, f);
      }
    }

    if (this.opts.isMax && t > 0.3 && t < 0.8) {
      ctx.lineCap = "round";
      const half = Math.hypot(p, f) / 2;
      for (const st of this.inStreaks) {
        const pr = norm(t, st.st, 0.8);
        if (pr <= 0) continue;
        const cu = pr * pr * pr;
        const r0 = half * st.r0 * (1 - cu);
        const len = half * st.len * (0.4 + 1.2 * cu);
        const al = st.a0 * Math.sin(Math.PI * Math.min(1, 1.05 * pr));
        const x1 = v + Math.cos(st.a) * r0;
        const y1 = x + Math.sin(st.a) * r0;
        const x2 = v + Math.cos(st.a) * (r0 + len);
        const y2 = x + Math.sin(st.a) * (r0 + len);
        const sg = ctx.createLinearGradient(x1, y1, x2, y2);
        sg.addColorStop(0, rgba(WHITE, al));
        sg.addColorStop(1, rgba(y, 0));
        ctx.strokeStyle = sg;
        ctx.lineWidth = st.w * m;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    const pre = norm(t, 0.55, 0.8);
    if (pre > 0 && pre < 1) {
      const rad = p * (0.55 - 0.5 * easeInOutCubic(pre));
      const pg = ctx.createRadialGradient(v, x, 0, v, x, rad);
      pg.addColorStop(0, rgba(WHITE, (this.opts.isMax ? 0.9 : 0.6) * pre));
      pg.addColorStop(0.3, rgba(y, (this.opts.isMax ? 0.5 : 0.35) * pre));
      pg.addColorStop(1, rgba(u, 0));
      ctx.fillStyle = pg;
      ctx.fillRect(0, 0, p, f);
    }

    const dt = t - 0.8;
    if (dt > 0) {
      const fast = Math.exp(-dt / 0.16);
      const mid = Math.exp(-dt / 0.45);
      const after = dt - 0.62;
      if (this.opts.isMax && after > 0 && after < 0.8) {
        const af = Math.exp(-after / 0.12);
        const ag = ctx.createRadialGradient(v, x, 0, v, x, p * (0.2 + 0.5 * easeOutCubic(norm(after, 0, 0.4))));
        ag.addColorStop(0, rgba(WHITE, 0.85 * af));
        ag.addColorStop(0.2, rgba(y, 0.5 * af));
        ag.addColorStop(1, rgba(u, 0));
        ctx.fillStyle = ag;
        ctx.fillRect(0, 0, p, f);
        drawFlareEllipse(ctx, v, x, p * (0.6 + 0.4 * easeOutCubic(norm(after, 0, 0.3))), 0.015, 0, [
          [0, WHITE, 0.8 * af],
          [0.4, y, 0.3 * af],
          [1, u, 0],
        ]);
      }

      if (mid > 0.01) {
        const bg = ctx.createRadialGradient(v, x, 0, v, x, p * (0.25 + 0.9 * easeOutCubic(norm(dt, 0, 0.5))));
        bg.addColorStop(0, rgba(WHITE, (this.opts.isMax ? 0.95 : 0.7) * fast));
        bg.addColorStop(0.12, rgba(WARM, (this.opts.isMax ? 0.8 : 0.5) * fast));
        bg.addColorStop(0.35, rgba(y, 0.55 * mid));
        bg.addColorStop(0.7, rgba(u, 0.25 * mid));
        bg.addColorStop(1, rgba(u, 0));
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, p, f);
      }

      const spk = Math.exp(-dt / 0.3);
      if (spk > 0.01) {
        this.burstSpikes.forEach((bs, i) => {
          drawFlareEllipse(ctx, v, x, p * bs.len * (0.35 + 0.65 * easeOutCubic(norm(dt, 0, 0.25))), bs.th, bs.ang + 0.25 * dt * (i % 2 ? 1 : -1), [
            [0, WHITE, bs.a * spk],
            [0.3, WARM, 0.5 * bs.a * spk],
            [1, y, 0],
          ]);
        });
        drawFlareEllipse(ctx, v, x, p * (0.7 + 0.5 * easeOutCubic(norm(dt, 0, 0.3))), 0.022, 0, [
          [0, WHITE, 0.9 * spk],
          [0.35, y, 0.4 * spk],
          [1, u, 0],
        ]);
      }

      for (let w = 0; w < 2; w++) {
        const wp = norm(dt, 0.1 * w, 0.1 * w + 0.75);
        if (wp <= 0 || wp >= 1) continue;
        const rad = p * (0.05 + 0.8 * easeOutCubic(wp));
        const band = 0.3 + 0.15 * wp;
        const al = (w ? 0.12 : 0.18) * Math.pow(1 - wp, 1.5);
        const col = w ? y : WARM;
        const wg = ctx.createRadialGradient(v, x, 0, v, x, rad);
        wg.addColorStop(0, rgba(col, 0));
        wg.addColorStop(clamp(1 - band), rgba(col, 0));
        wg.addColorStop(clamp(1 - 0.35 * band), rgba(col, al));
        wg.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = wg;
        ctx.fillRect(0, 0, p, f);
      }

      for (const sp of this.sparks) {
        const pr = norm(dt, sp.d, sp.d + sp.life);
        if (pr <= 0 || pr >= 1) continue;
        const al = Math.pow(1 - pr, 1.6) * (0.75 + 0.25 * Math.sin(30 * dt + sp.fl));
        for (let tail = 5; tail >= 0; tail--) {
          const tp = Math.max(0, pr - 0.014 * tail);
          const dist = ((1 - Math.exp(-3.5 * tp)) / (1 - Math.exp(-3.5))) * p * 0.5 * sp.v;
          const ang = sp.a + sp.curl * ((1 - Math.exp(-3.5 * tp)) / (1 - Math.exp(-3.5)));
          const sx = v + Math.cos(ang) * dist;
          const sy = x + Math.sin(ang) * dist * 0.85 + tp * tp * f * sp.grav;
          const tf = 1 - tail / 6;
          const sz = sp.size * m * (0.45 + 0.55 * tf) * (1 - 0.5 * pr);
          ctx.globalAlpha = clamp(al * tf * tf * (tail ? 0.5 : 1));
          const sprite = tail ? this.sDot : this.sGlint;
          const mult = tail ? 1 : 1.8;
          ctx.drawImage(sprite, sx - sz * mult, sy - sz * mult, sz * mult * 2, sz * mult * 2);
        }
      }
      ctx.globalAlpha = 1;

      for (const em of this.embers) {
        const ep = norm(dt, 0.1, 0.1 + em.life);
        if (ep <= 0 || ep >= 1) continue;
        const al = Math.sin(Math.PI * ep) * (0.6 + 0.4 * Math.sin(9 * t + em.ph));
        const ex = v + em.x * p * em.d + em.vx * dt * m;
        const ey = x + em.y * f * em.d + em.vy * dt * m;
        const sz = em.size * m;
        ctx.globalAlpha = clamp(al);
        ctx.drawImage(this.sGlint, ex - sz, ey - sz, 2 * sz, 2 * sz);
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawItem(t: number) {
    const img = this.item;
    if (!img) return;
    const e = this.W / 540;
    const s = easeOutCubic(norm(t, 0.1, 0.95));
    const n = easeInOutCubic(norm(t, 0.95, 1.6));
    const l = easeInOutCubic(norm(t, 1.2, 2.4));

    let sc = 0.8 + 0.235 * s - 0.035 * n + 0.015 * l * Math.sin(1.2 * t);
    let rot = -5 * (1 - s) + 1.6 * l * Math.sin(0.9 * t);
    let ty = 14 * e * (1 - s) - 4 * l * e * Math.sin(1.1 * t + 1);
    let op = easeOutCubic(norm(t, 0.1, 0.45));
    let br = 1 + (this.opts.isMax ? 2.2 : 0.9) * (1 - easeOutCubic(norm(t, 0.12, 1)));

    if (this.fromIdle) {
      const u = t - 0.8;
      if (u < 0) {
        const y1 = easeOutCubic(norm(t, 0, 0.16));
        const v1 = easeInOutCubic(norm(t, 0.16, 0.4));
        const x1 = easeInOutCubic(norm(t, 0.3, 0.8));
        const b1 = Math.exp(-Math.pow((t - 0.42) / 0.045, 2));
        const b2 = Math.exp(-Math.pow((t - 0.58) / 0.04, 2));
        const b3 = Math.exp(-Math.pow((t - 0.71) / 0.035, 2));
        const pw = this.opts.power;
        const w = (0.03 * b1 + 0.045 * b2 + 0.06 * b3) * pw;
        sc = 1 + 0.14 * pw * y1 - 0.1 * pw * v1 + w + 0.02 * x1;
        ty = (-12 * y1 + 6 * v1 - 5 * x1) * e * pw;
        rot = 3 * pw * Math.sin(Math.PI * norm(t, 0, 0.4));
        br = 1 + 0.35 * y1 - 0.2 * v1 + 0.4 * x1 + 5 * w;
      } else {
        sc = 1 + 0.045 * Math.exp(-14 * u) + 0.09 * Math.sin(Math.min(10 * u, 3 * Math.PI)) * Math.exp(-4 * u);
        ty = -5 * e * Math.exp(-5 * u);
        rot = 0;
        br = u < 0.08 ? 1.4 + (u / 0.08) * 0.6 : 1 + (1 - easeOutCubic((u - 0.08) / 0.6));
        if (this.opts.winBeats) {
          const kb =
            (0.03 * Math.exp(-Math.pow((u - 0.3) / 0.05, 2)) +
              0.045 * Math.exp(-Math.pow((u - 0.52) / 0.045, 2)) +
              0.06 * Math.exp(-Math.pow((u - 0.7) / 0.04, 2))) *
            this.opts.power;
          sc += kb;
          br += 4 * kb;
        }
        sc += 0.015 * l * Math.sin(1.2 * t);
        rot += 1.6 * l * Math.sin(0.9 * t);
        ty -= 4 * l * e * Math.sin(1.1 * t + 1);
      }
      op = 1;
    }

    const glowA = (0.25 + 0.15 * Math.sin(1.6 * t)) * l;
    if (this.opts.isMax) sc *= this.punch(t);
    img.style.opacity = op.toFixed(3);
    img.style.transform = `translate(-50%,-50%) translateY(${ty.toFixed(2)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
    img.style.filter = `brightness(${br.toFixed(3)}) drop-shadow(0 0 ${(16 * e).toFixed(1)}px ${rgba(this.cLight, glowA)})`;

    if (this.shine) {
      this.shine.style.transform = img.style.transform;
      const z = t - 1.25;
      let shOp = 0;
      if (this.fromIdle && t < 0.55) {
        const sw = norm(t, 0.04, 0.5);
        if (sw > 0 && sw < 1) {
          shOp = 0.7 * Math.sin(Math.PI * sw);
          const pos = `${(100 - 100 * easeInOutCubic(sw)).toFixed(1)}% 0`;
          this.shine.style.webkitMaskPosition = pos;
          this.shine.style.maskPosition = pos;
        }
      } else if (z > 0 && z % 5 < 0.9) {
        const sw = easeInOutCubic((z % 5) / 0.9);
        shOp = 0.75 * Math.sin(((z % 5) / 0.9) * Math.PI);
        const pos = `${(100 - 100 * sw).toFixed(1)}% 0`;
        this.shine.style.webkitMaskPosition = pos;
        this.shine.style.maskPosition = pos;
      }
      this.shine.style.opacity = shOp.toFixed(3);
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  UpgradeWinReveal — React overlay inside Desired Target Card               */
/* -------------------------------------------------------------------------- */
export default function UpgradeWinReveal({
  reveal,
  onSettled,
}: {
  reveal: WinRevealData;
  onSettled?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const settledCb = useRef(onSettled);
  settledCb.current = onSettled;

  const { id, kind, item, targetItem, rouletteItems } = reveal;
  const isMaxRoll = kind === "max-roll";
  const isMax = kind === "reveal-max" || kind === "max-roll";
  const aboveTarget = item.id !== targetItem.id && targetItem.price > 0;
  const mult = targetItem.price > 0 ? (item.price / targetItem.price).toFixed(2) : "1.00";
  const { weapon, skin, exterior, stattrak, souvenir } = parseName(item.name);

  // Each keyed mount owns its animation. Round numbers restart on navigation,
  // and StrictMode may cancel a mount before its first frame.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const imgEl = imgRef.current;
    if (!root || !imgEl) return;

    let cancelled = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const drop = new DropReveal(root, {
      color: item.color,
      isMax,
      autoplay: false,
      speed: 1.5,
      power: isMaxRoll ? 1.6 : 1,
      flash: isMaxRoll,
      startAt: isMaxRoll ? 0.8 : 0,
      winBeats: isMaxRoll,
    });
    drop.reduced = reduced;

    let roulette: UpgradeRoulette | null = null;

    if (!isMaxRoll || reduced) {
      if (isMaxRoll) {
        drop.setImage(item.img, item.name);
        settledCb.current?.();
      }
      root.classList.add("uwr-bonus-on");
      drop.play();
      return () => {
        cancelled = true;
        drop.destroy();
      };
    }

    // Build exact 46-tile sequence from caser.new:
    // [0] = originalTarget, [14] = topTeaser, [29] = topTeaser, [39] = originalTarget, [40] = wonItem.
    const filtered = rouletteItems.filter((it) => it.id !== item.id);
    const pool = filtered.length > 0 ? filtered : [targetItem];
    const topTeaser = pool.reduce((best, cur) => (cur.price > best.price ? cur : best), pool[0]);
    let seed = 7;
    const seq: Item[] = Array.from({ length: 46 }, () => {
      seed = (16807 * seed) % 0x7fffffff;
      return pool[Math.floor((seed / 0x7fffffff) * pool.length)];
    });
    seq[0] = targetItem;
    seq[14] = topTeaser;
    seq[29] = topTeaser;
    seq[39] = targetItem;
    seq[40] = item;

    roulette = new UpgradeRoulette(root, { look: "rarity", fisheye: true });
    root.classList.remove("dr-in");

    const sourceImg =
      imgEl.getBoundingClientRect().width > 0
        ? imgEl
        : root.closest(".upgrade-preview-body")?.querySelector<HTMLImageElement>(".upgrade-item-image") ?? imgEl;

    const tiles: RouletteTile[] = seq.map((it) => ({ img: it.img, color: it.color }));
    roulette.spin(
      tiles,
      40,
      () => {
        if (cancelled || !roulette) return;
        roulette.flyTo(imgEl, (winImg) => {
          if (cancelled) return;
          drop.setImage(item.img, item.name);
          imgEl.style.transition = "";
          root.classList.add("uwr-bonus-on");
          drop.play();
          settledCb.current?.();
          if (winImg) winImg.style.opacity = "0";
          roulette?.fadeOut();
        });
      },
      sourceImg
    );

    imgEl.style.transition = "none";
    imgEl.style.opacity = "0";

    return () => {
      cancelled = true;
      roulette?.destroy();
      drop.destroy();
    };
  }, [id, kind, isMax, isMaxRoll, item, targetItem, rouletteItems]);

  return (
    <div className="upgrade-win-reveal" data-testid="upgrade-win-reveal" data-win-reveal-kind={kind}>
      <div
        ref={rootRef}
        className={`uwr-root${isMaxRoll ? " uwr-glow-strong" : ""}`}
        style={{ "--rar": item.color } as CSSProperties}
      >
        <img
          ref={imgRef}
          className="dr-item"
          src={isMaxRoll ? targetItem.img : item.img}
          alt={item.name}
          draggable={false}
          onError={(event) => fallbackItemImage(event.currentTarget)}
        />

        <div className="uwr-price">
          <div className="dr-text uwr-price-slide">
            <strong>
              <span data-dr-count={item.price.toFixed(2)}>{item.price.toFixed(2)}</span>
              <Coin className="upgrade-item-coin" />
            </strong>
            {(exterior || stattrak || souvenir) && (
              <small>
                {stattrak && <b>ST </b>}
                {souvenir && <b>SV </b>}
                {exterior}
              </small>
            )}
          </div>
        </div>

        <div className="uwr-name">
          <div className="dr-text uwr-name-inner">
            <strong>{weapon}</strong>
            {skin && <span>{skin}</span>}
          </div>
        </div>

        {aboveTarget && (
          <div className="uwr-bonus" style={{ background: item.color }} aria-live="polite" data-testid="upgrade-above-target-badge">
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 1l4.5 5H7.5v5h-3V6H1.5z" fill="currentColor" />
            </svg>
            <span>Выше цели · ×{mult}</span>
          </div>
        )}

        <div className={`uwr-bar${isMax ? " uwr-bar-glow" : ""}`} style={{ backgroundColor: item.color }} />
      </div>
    </div>
  );
}
