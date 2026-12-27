import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties } from "react";
import { ULTRA_IMPACT_MS, ULTRA_INTRO_MS, ULTRA_SECOND_IMPACT_MS, ULTRA_SHATTER_MS } from "../lib/ultraIntro";
import { getState, setState, useStore } from "../lib/store";
import "../ultra-intro.css";

type Props = {
  slug: string;
  image: string;
  title: string;
  color: string;
  /** The absolute best drops get denser spark showers and more shards. */
  maxTier?: boolean;
  onFinish: () => void;
  onSkip: () => void;
};

function playFile(file: string, volume: number) {
  try {
    const audio = new Audio(`/cdn/fa/sounds/${file}`);
    audio.preload = "auto";
    audio.volume = volume;
    audio.loop = false;
    void audio.play().catch(() => {});
    return audio;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Shatter engine: the exact cover cracks, then bursts into shards     */
/* ------------------------------------------------------------------ */

const CANVAS_SIZE = 2048;
// Canvas is 260% of the case width; the case fills the case-width column.
const CASE_W_FRAC = 1 / 2.6;
// Case bottom sits this far above the canvas bottom (room for falling shards).
const BELOW_FLOOR_CASE_H = 0.55;

function hashSeed(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [255, 170, 60];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

type Vec = { x: number; y: number };

type Shard = {
  img: HTMLCanvasElement;
  w: number;
  h: number;
  x: number;
  y: number;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  rot: number;
  va: number;
  grav: number;
  drag: number;
  fadeStart: number;
  fadeEnd: number;
  alpha: number;
};

type Crack = { pts: Vec[]; lengths: number[]; total: number; width: number };

function buildScene(
  cover: HTMLImageElement,
  aspect: number,
  tint: [number, number, number],
  seed: number,
  maxTier: boolean
) {
  const rnd = mulberry32(seed);
  const S = CANVAS_SIZE;
  const boxW = S * CASE_W_FRAC;
  const boxH = boxW * aspect;
  const boxX = (S - boxW) / 2;
  const boxY = S - BELOW_FLOOR_CASE_H * boxH - boxH;

  // --- Voronoi cells of the cover rect -> irregular glass shards
  const count = maxTier ? 52 : 40;
  const seeds: Vec[] = [];
  for (let i = 0; i < count; i++) {
    seeds.push({
      x: boxX + boxW * (0.04 + 0.92 * rnd()),
      y: boxY + boxH * (0.04 + 0.92 * rnd()),
    });
  }
  // Two Lloyd relaxation passes for evenly sized, natural cells.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < seeds.length; i++) {
      let sx = 0;
      let sy = 0;
      let n = 0;
      for (let j = 0; j < seeds.length; j++) {
        if (i === j) continue;
        const dx = seeds[i].x - seeds[j].x;
        const dy = seeds[i].y - seeds[j].y;
        const d2 = dx * dx + dy * dy || 1;
        const d = Math.sqrt(d2);
        const push = Math.min(24, (boxW * 0.02 * boxW * 0.02) / d2);
        sx += (dx / d) * push;
        sy += (dy / d) * push;
        n++;
      }
      if (n) {
        seeds[i] = {
          x: Math.min(boxX + boxW - 4, Math.max(boxX + 4, seeds[i].x + sx / n)),
          y: Math.min(boxY + boxH - 4, Math.max(boxY + 4, seeds[i].y + sy / n)),
        };
      }
    }
  }

  const clipBisector = (poly: Vec[], si: Vec, sj: Vec): Vec[] => {
    const mx = (si.x + sj.x) / 2;
    const my = (si.y + sj.y) / 2;
    const nx = sj.x - si.x;
    const ny = sj.y - si.y;
    const inside = (p: Vec) => (p.x - mx) * nx + (p.y - my) * ny <= 1e-6;
    const out: Vec[] = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      const ain = inside(a);
      const bin = inside(b);
      if (ain) out.push(a);
      if (ain !== bin) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const denom = dx * nx + dy * ny;
        if (Math.abs(denom) > 1e-9) {
          const t = ((mx - a.x) * nx + (my - a.y) * ny) / denom;
          out.push({ x: a.x + dx * t, y: a.y + dy * t });
        }
      }
    }
    return out;
  };

  const blast: Vec = { x: boxX + boxW * 0.5, y: boxY + boxH * 0.72 };
  const shards: Shard[] = [];
  const tintCss = `rgb(${tint[0]},${tint[1]},${tint[2]})`;

  seeds.forEach((si, i) => {
    let poly: Vec[] = [
      { x: boxX, y: boxY },
      { x: boxX + boxW, y: boxY },
      { x: boxX + boxW, y: boxY + boxH },
      { x: boxX, y: boxY + boxH },
    ];
    for (let j = 0; j < seeds.length; j++) {
      if (i === j || poly.length < 3) continue;
      poly = clipBisector(poly, si, seeds[j]);
    }
    if (poly.length < 3) return;
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    const pad = 6;
    const w = Math.ceil(maxX - minX) + pad * 2;
    const h = Math.ceil(maxY - minY) + pad * 2;
    if (w < 4 || h < 4) return;
    const glass = rnd() < 0.28;
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const c = off.getContext("2d");
    if (!c) return;
    const path = () => {
      c.beginPath();
      poly.forEach((p, k) => (k ? c.lineTo(p.x - minX + pad, p.y - minY + pad) : c.moveTo(p.x - minX + pad, p.y - minY + pad)));
      c.closePath();
    };
    if (glass) {
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "rgba(220,238,255,0.28)");
      g.addColorStop(0.5, "rgba(255,255,255,0.6)");
      g.addColorStop(1, `rgba(${tint[0]},${tint[1]},${tint[2]},0.4)`);
      path();
      c.fillStyle = g;
      c.fill();
    } else {
      c.save();
      path();
      c.clip();
      c.drawImage(cover, boxX - minX + pad, boxY - minY + pad, boxW, boxH);
      // faint top light so fragments read as glass, not paper
      const sheen = c.createLinearGradient(0, 0, 0, h);
      sheen.addColorStop(0, "rgba(255,255,255,0.22)");
      sheen.addColorStop(0.5, "rgba(255,255,255,0)");
      c.fillStyle = sheen;
      c.fillRect(0, 0, w, h);
      c.restore();
    }
    // bright fractured edges
    path();
    c.strokeStyle = tintCss;
    c.globalAlpha = 0.55;
    c.lineWidth = 5;
    c.stroke();
    path();
    c.strokeStyle = "rgba(255,255,255,0.95)";
    c.globalAlpha = 1;
    c.lineWidth = 1.6;
    c.stroke();

    const cx = poly.reduce((a, p) => a + p.x, 0) / poly.length;
    const cy = poly.reduce((a, p) => a + p.y, 0) / poly.length;
    let dx = cx - blast.x;
    let dy = cy - blast.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const speed = (520 + rnd() * 780) * (glass ? 0.85 : 1);
    shards.push({
      img: off,
      w,
      h,
      x: minX - pad,
      y: minY - pad,
      cx: cx - (minX - pad),
      cy: cy - (minY - pad),
      vx: dx * speed + (rnd() - 0.5) * 160,
      vy: dy * speed - (260 + rnd() * 460),
      rot: 0,
      va: (rnd() - 0.5) * (glass ? 12 : 8),
      grav: 1050 + rnd() * 550,
      drag: 0.32 + rnd() * 0.2,
      fadeStart: 0.85 + rnd() * 0.55,
      fadeEnd: 1.7 + rnd() * 0.6,
      alpha: 1,
    });
  });

  // --- Cracks: jagged polylines fanning up from the impact point
  const impact: Vec = { x: boxX + boxW * 0.5, y: boxY + boxH * 0.97 };
  const cracks: Crack[] = [];
  const mains = maxTier ? 9 : 7;
  for (let i = 0; i < mains; i++) {
    const baseAngle = Math.PI * (1.08 + (0.84 * i) / Math.max(1, mains - 1));
    let px = impact.x + (rnd() - 0.5) * boxW * 0.1;
    let py = impact.y;
    const pts: Vec[] = [{ x: px, y: py }];
    const segs = 4 + Math.floor(rnd() * 3);
    const total = boxH * (0.55 + rnd() * 0.5);
    let ang = baseAngle;
    for (let sgm = 0; sgm < segs; sgm++) {
      ang += (rnd() - 0.5) * 0.9;
      const len = total / segs;
      px += Math.cos(ang) * len;
      py += Math.sin(ang) * len;
      pts.push({ x: px, y: py });
      // occasional branch
      if (sgm > 0 && rnd() < 0.45) {
        const bAng = ang + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.5);
        const bLen = total * (0.2 + rnd() * 0.25);
        const bPts: Vec[] = [{ x: px, y: py }];
        let bx = px;
        let by = py;
        let ba = bAng;
        for (let b = 0; b < 3; b++) {
          ba += (rnd() - 0.5) * 0.7;
          bx += Math.cos(ba) * (bLen / 3);
          by += Math.sin(ba) * (bLen / 3);
          bPts.push({ x: bx, y: by });
        }
        cracks.push(toCrack(bPts, 1.4));
      }
    }
    cracks.push(toCrack(pts, 2.4));
  }

  function toCrack(pts: Vec[], width: number): Crack {
    const lengths = [0];
    for (let k = 1; k < pts.length; k++) {
      lengths.push(lengths[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
    }
    return { pts, lengths, total: lengths[lengths.length - 1] || 1, width };
  }

  return { box: { x: boxX, y: boxY, w: boxW, h: boxH }, shards, cracks };
}

export default function UltraCaseIntro({ slug, image, title, color, maxTier = false, onFinish, onSkip }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const done = useRef(false);
  const finishRef = useRef(onFinish);
  const skipRef = useRef(onSkip);
  finishRef.current = onFinish;
  skipRef.current = onSkip;
  const sound = useStore((s) => s.sound);
  const audioRef = useRef<HTMLAudioElement[]>([]);
  const [aspect, setAspect] = useState(0.62);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const S = CANVAS_SIZE;
    canvas.width = S;
    canvas.height = S;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tint = hexToRgb(color);
    const start = performance.now();
    let raf = 0;
    let scene: ReturnType<typeof buildScene> | null = null;
    const cover = new Image();
    cover.decoding = "async";
    cover.onload = () => {
      if (cover.naturalWidth > 0) setAspect(cover.naturalHeight / cover.naturalWidth);
      scene = buildScene(cover, cover.naturalHeight / Math.max(1, cover.naturalWidth), tint, hashSeed(slug), maxTier);
      if (reduced) drawFrame(0);
    };
    cover.onerror = () => {
      // Without the cover there is nothing to shatter; skip straight to the roll.
      if (!done.current) {
        done.current = true;
        finishRef.current();
      }
    };
    cover.src = image;

    const smooth = (x: number) => {
      const t = Math.min(1, Math.max(0, x));
      return t * t * (3 - 2 * t);
    };

    function drawFrame(elapsed: number) {
      if (!scene) {
        ctx!.clearRect(0, 0, S, S);
        return;
      }
      const { box, shards, cracks } = scene;
      const t = elapsed / 1000;
      ctx!.clearRect(0, 0, S, S);
      ctx!.save();

      if (elapsed < ULTRA_SHATTER_MS) {
        // Charging tremble grows as the shatter approaches.
        const charge = smooth((elapsed - ULTRA_SECOND_IMPACT_MS) / (ULTRA_SHATTER_MS - ULTRA_SECOND_IMPACT_MS));
        const amp = 7 * charge;
        const jx = amp * Math.sin(t * 61) * Math.sin(t * 23 + 1.7);
        const jy = amp * Math.cos(t * 53) * Math.sin(t * 29 + 0.6);
        ctx!.translate(box.x + box.w / 2 + jx, box.y + box.h / 2 + jy);
        ctx!.rotate(0.006 * charge * Math.sin(t * 47));
        ctx!.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));

        // Inner glow swelling behind the case.
        if (charge > 0.01) {
          const g = ctx!.createRadialGradient(
            box.x + box.w / 2, box.y + box.h / 2, 10,
            box.x + box.w / 2, box.y + box.h / 2, box.w * 1.1
          );
          g.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},${0.5 * charge})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx!.fillStyle = g;
          ctx!.fillRect(box.x - box.w * 0.6, box.y - box.h, box.w * 2.2, box.h * 3);
        }

        ctx!.drawImage(cover, box.x, box.y, box.w, box.h);

        // Cracks spread from the impact point.
        const progress = smooth((elapsed - (ULTRA_SECOND_IMPACT_MS + 120)) / (ULTRA_SHATTER_MS - ULTRA_SECOND_IMPACT_MS - 120));
        if (progress > 0.01) {
          ctx!.lineCap = "round";
          ctx!.lineJoin = "round";
          for (const pass of [0, 1] as const) {
            for (const crack of cracks) {
              const target = crack.total * progress;
              let drawn = 0;
              ctx!.beginPath();
              ctx!.moveTo(crack.pts[0].x, crack.pts[0].y);
              for (let k = 1; k < crack.pts.length; k++) {
                const segLen = crack.lengths[k] - crack.lengths[k - 1];
                if (drawn + segLen <= target) {
                  ctx!.lineTo(crack.pts[k].x, crack.pts[k].y);
                  drawn += segLen;
                } else {
                  const rest = target - drawn;
                  if (rest > 0) {
                    const f = rest / segLen;
                    ctx!.lineTo(
                      crack.pts[k - 1].x + (crack.pts[k].x - crack.pts[k - 1].x) * f,
                      crack.pts[k - 1].y + (crack.pts[k].y - crack.pts[k - 1].y) * f
                    );
                  }
                  break;
                }
              }
              if (pass === 0) {
                ctx!.strokeStyle = `rgba(${tint[0]},${tint[1]},${tint[2]},0.5)`;
                ctx!.lineWidth = crack.width * 3.2;
                ctx!.stroke();
              } else {
                ctx!.strokeStyle = "rgba(255,255,255,0.95)";
                ctx!.lineWidth = crack.width;
                ctx!.stroke();
              }
            }
          }
        }
      } else {
        // Shattered: shards fly with gravity and fade out.
        const since = (elapsed - ULTRA_SHATTER_MS) / 1000;
        // cooling afterglow
        const glowA = Math.max(0.12, 0.85 * Math.exp(-since * 1.4));
        const g = ctx!.createRadialGradient(
          box.x + box.w / 2, box.y + box.h / 2, 10,
          box.x + box.w / 2, box.y + box.h / 2, box.w * 1.25
        );
        g.addColorStop(0, `rgba(255,255,255,${0.5 * glowA})`);
        g.addColorStop(0.4, `rgba(${tint[0]},${tint[1]},${tint[2]},${0.5 * glowA})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx!.fillStyle = g;
        ctx!.fillRect(box.x - box.w * 0.7, box.y - box.h * 1.1, box.w * 2.4, box.h * 3.2);

        for (const s of shards) {
          // analytic integration from the shatter moment (pause-safe)
          const tt = since;
          const damp = Math.exp(-s.drag * tt);
          const px = s.x + s.vx * ((1 - damp) / Math.max(0.001, s.drag)) * 1;
          const py = s.y + s.vy * tt * damp + 0.5 * s.grav * tt * tt * (0.6 + 0.4 * damp);
          const rot = s.rot + s.va * tt;
          const a = 1 - smooth((tt - s.fadeStart) / Math.max(0.001, s.fadeEnd - s.fadeStart));
          if (a <= 0) continue;
          ctx!.save();
          ctx!.globalAlpha = a;
          ctx!.translate(px + s.cx, py + s.cy);
          ctx!.rotate(rot);
          ctx!.drawImage(s.img, -s.cx, -s.cy);
          ctx!.restore();
          s.alpha = a;
        }
      }
      ctx!.restore();
    }

    let last = start;
    const loop = (now: number) => {
      if (done.current) return;
      // throttle to ~60fps deltas, but absolute time keeps CSS and canvas in sync
      void last;
      last = now;
      drawFrame(now - start);
      raf = requestAnimationFrame(loop);
    };

    if (reduced) {
      // Minimal motion: one static frame, then straight to the roll.
      const id = window.setTimeout(() => {
        if (done.current) return;
        done.current = true;
        finishRef.current();
      }, 350);
      return () => {
        window.clearTimeout(id);
        cancelAnimationFrame(raf);
      };
    }

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // The scene is built once per mount; the slug never changes within one mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const audioList = audioRef.current;
    const timers: number[] = [];
    let fadeTimer = 0;

    const trigger = (ms: number, file: string, volume: number) => {
      timers.push(window.setTimeout(() => {
        if (!getState().sound) return;
        const a = playFile(file, volume);
        if (a) audioList.push(a);
      }, ms));
    };

    // Impact on the floor -> the bounce lands -> the case bursts apart -> light surges.
    trigger(ULTRA_IMPACT_MS, "Case_Drop_Impact.m4a", 0.85);
    trigger(ULTRA_SECOND_IMPACT_MS, "Case_Drop_Impact.m4a", 0.3);
    trigger(ULTRA_SHATTER_MS, "Case_Drop_Impact.m4a", 0.7);
    trigger(ULTRA_SHATTER_MS + 420, "Mystery_Drop_Reveal.m4a", 0.55);

    // Smoothly fade the reveal shimmer out right before the roulette roll starts.
    timers.push(window.setTimeout(() => {
      fadeTimer = window.setInterval(() => {
        audioList.forEach((a) => {
          if (a.src.includes("Mystery_Drop_Reveal")) a.volume = Math.max(0, a.volume - 0.028);
        });
      }, 40);
    }, ULTRA_INTRO_MS - 640));

    const finishTimer = window.setTimeout(() => {
      if (done.current) return;
      done.current = true;
      finishRef.current();
    }, ULTRA_INTRO_MS + 1800);

    const onAnimEnd = (event: AnimationEvent) => {
      const root = document.querySelector(".uc-stage");
      if (event.target !== root || done.current) return;
      done.current = true;
      finishRef.current();
    };
    document.addEventListener("animationend", onAnimEnd);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (done.current) return;
        done.current = true;
        skipRef.current();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.clearTimeout(finishTimer);
      window.clearInterval(fadeTimer);
      for (const id of timers) window.clearTimeout(id);
      audioRef.current.forEach((a) => {
        try {
          a.pause();
        } catch {
          /* ignore */
        }
      });
      audioRef.current = [];
      document.removeEventListener("animationend", onAnimEnd);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Turning sound off in the controls silences the cinematic immediately.
  useEffect(() => {
    if (!sound) {
      for (const a of audioRef.current) a.pause();
    }
  }, [sound]);

  const skip = () => {
    if (done.current) return;
    done.current = true;
    skipRef.current();
  };

  const sparkSeeds = Array.from({ length: maxTier ? 34 : 26 }, (_, i) => {
    const a = (i * 2.39996) % (Math.PI * 2);
    const speed = 0.35 + ((i * 37) % 70) / 100;
    return {
      tx: `${Math.round(Math.cos(a) * speed * 34)}vmin`,
      ty: `${Math.round((Math.sin(a) * 0.8 - 0.5) * speed * 24)}vmin`,
      size: `${8 + ((i * 13) % 9)}px`,
      delayMs: ULTRA_IMPACT_MS + ((i * 11) % 90),
      light: i % 3 === 0,
    };
  });

  const moteSeeds = Array.from({ length: maxTier ? 50 : 36 }, (_, i) => {
    const spread = ((i * 53) % 100) / 100 - 0.5;
    const height = 36 + ((i * 29) % 55);
    const drift = Math.round(spread * 56);
    return {
      left: `${50 + spread * 78}%`,
      height: `${height}vh`,
      size: `${7 + ((i * 7) % 8)}px`,
      delayMs: ULTRA_SHATTER_MS + 220 + ((i * 43) % 1650),
      lifeMs: 1500 + ((i * 31) % 1150),
      dx: `${drift}px`,
      warm: i % 4 !== 0,
    };
  });

  const dustSeeds = Array.from({ length: 14 }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const dist = 16 + i * 5;
    return {
      tx: `${side * dist}vw`,
      size: `${170 + (i % 4) * 45}px`,
      delayMs: ULTRA_IMPACT_MS + (i % 3) * 30,
    };
  });

  // Shards burst right when the case shatters.
  const burstSeeds = Array.from({ length: maxTier ? 26 : 18 }, (_, i) => {
    const a = (i * 2.39996 + 1.3) % (Math.PI * 2);
    const speed = 0.5 + ((i * 41) % 70) / 100;
    return {
      tx: `${Math.round(Math.cos(a) * speed * 30)}vmin`,
      ty: `${Math.round((Math.sin(a) * 0.8 - 0.6) * speed * 26)}vmin`,
      size: `${7 + ((i * 17) % 8)}px`,
      delayMs: ULTRA_SHATTER_MS + ((i * 7) % 60),
      light: i % 2 === 0,
    };
  });

  return createPortal(
    <div
      className="uc-stage"
      data-testid="top-drop-cinematic"
      data-kind="ultra"
      style={{
        "--drop-color": color,
        "--intro-ms": `${ULTRA_INTRO_MS}ms`,
      } as CSSProperties}
      aria-label={title}
    >
      <div className="uc-bg" aria-hidden="true" />
      <div className="uc-ambience" aria-hidden="true" />

      <div className="uc-camera" aria-hidden="true">
        <div className="uc-floor-grid" />
        <div className="uc-floor-light" />

        {/* Impact shockwaves spreading across the floor */}
        <div className="uc-rings">
          <i className="uc-ring uc-ring-1" />
          <i className="uc-ring uc-ring-2" />
          <i className="uc-ring uc-ring-3" />
        </div>

        {/* Dust clouds kicked out sideways on impact */}
        <div className="uc-dust">
          {dustSeeds.map((d, i) => (
            <i
              key={i}
              style={{
                width: d.size,
                height: d.size,
                animationDelay: `${d.delayMs}ms`,
                ["--dust-x" as string]: d.tx,
              } as CSSProperties}
            />
          ))}
        </div>

        {/* Impact sparks flying outward */}
        <div className="uc-impact-sparks">
          {sparkSeeds.map((s, i) => (
            <i
              key={i}
              className={s.light ? "light" : undefined}
              style={{
                width: s.size,
                height: s.size,
                animationDelay: `${s.delayMs}ms`,
                ["--spark-x" as string]: s.tx,
                ["--spark-y" as string]: s.ty,
              } as CSSProperties}
            />
          ))}
        </div>

        {/* The exact cover case, cracking and shattering on canvas */}
        <div className="uc-rig">
          <div className="uc-shadow" />
          <div className="uc-fall">
            <div className="uc-tilt">
              {/* Invisible spacer: defines the floor geometry (case footprint). */}
              <div className="uc-spacer" style={{ aspectRatio: `${(1 / aspect).toFixed(4)} / 1` }} />

              {/* Swirling godrays rising behind the box */}
              <div className="uc-rays-holder">
                <div className="uc-rays uc-rays-a" />
                <div className="uc-rays uc-rays-b" />
              </div>

              {/* Column of light bursting out of the shattered case */}
              <div className="uc-beam-holder">
                <div className="uc-beam" />
              </div>

              <canvas
                ref={canvasRef}
                className="uc-shatter"
                data-testid="ultra-intro-shatter"
                aria-hidden="true"
              />

              {/* Rising particles of light out of the burst */}
              <div className="uc-motes">
                {moteSeeds.map((m, i) => (
                  <i
                    key={i}
                    style={{
                      left: m.left,
                      width: m.size,
                      height: m.size,
                      background: m.warm ? undefined : "#ffffff",
                      animationDelay: `${m.delayMs}ms`,
                      animationDuration: `${m.lifeMs}ms`,
                      ["--mote-h" as string]: `-${m.height}`,
                      ["--mote-x" as string]: m.dx,
                    } as CSSProperties}
                  />
                ))}
              </div>

              {/* Glass burst right at the shatter moment */}
              <div className="uc-burst-sparks">
                {burstSeeds.map((s, i) => (
                  <i
                    key={i}
                    className={s.light ? "light" : undefined}
                    style={{
                      width: s.size,
                      height: s.size,
                      animationDelay: `${s.delayMs}ms`,
                      ["--spark-x" as string]: s.tx,
                      ["--spark-y" as string]: s.ty,
                    } as CSSProperties}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="uc-flash" aria-hidden="true" />
      <div className="uc-fade" aria-hidden="true" />

      <div className="uc-controls">
        <button type="button" aria-label="Звук" aria-pressed={sound} onClick={() => setState({ sound: !sound })}>
          <img src="/cdn/fa/icons/general/soundOn.svg" alt="" />
        </button>
        <button type="button" autoFocus data-testid="ultra-intro-skip" onClick={skip}>
          Пропустить
        </button>
      </div>
    </div>,
    document.body
  );
}
