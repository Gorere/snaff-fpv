import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

/**
 * Canvas particle engine for rich click effects.
 * - ambient: slow-drifting glowing dots in the background
 * - burst(x,y): explosion of sparks + coins with gravity & friction
 * - ripple(x,y): expanding shockwave ring
 */
export type ParticleHandle = {
  burst: (x: number, y: number, count?: number) => void;
  ripple: (x: number, y: number) => void;
};

type Particle = {
  x: number; y: number;
  vx: number; vy: number;
  life: number; max: number;
  size: number;
  color: string;
  rot: number; vr: number;
  kind: "spark" | "coin" | "glow";
};

type Ripple = { x: number; y: number; r: number; life: number; max: number; color: string };
type Ambient = { x: number; y: number; vx: number; vy: number; r: number; a: number; phase: number };

const SPARK_COLORS = ["#6ef0ad", "#44c987", "#9af5c6", "#bff8da", "#ffd36b", "#fff3b0"];
const REDUCED = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const ParticleCanvas = forwardRef<ParticleHandle, { className?: string; ambient?: boolean; coins?: boolean }>(
  ({ className, ambient = true, coins = true }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const parts = useRef<Particle[]>([]);
    const ripples = useRef<Ripple[]>([]);
    const amb = useRef<Ambient[]>([]);
    const raf = useRef<number>(0);
    const dpr = useRef(1);

    useImperativeHandle(ref, () => ({
      burst: (x, y, count = 26) => {
        if (REDUCED) return;
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
          const sp = 1.4 + Math.random() * 4;            // gentler spread so they linger & fall
          const isCoin = coins && Math.random() < 0.22;
          parts.current.push({
            x, y,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp - 1.4,                // softer upward kick
            life: 0, max: 1.0 + Math.random() * 0.9,     // longer life → fall & fade slowly
            size: isCoin ? 3 + Math.random() * 3 : 1.5 + Math.random() * 3,
            color: isCoin ? "#ffd36b" : SPARK_COLORS[(Math.random() * SPARK_COLORS.length) | 0],
            rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
            kind: isCoin ? "coin" : "spark",
          });
        }
        // central glow pop
        parts.current.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.5, size: 30, color: "#44c987", rot: 0, vr: 0, kind: "glow" });
        if (parts.current.length > 400) parts.current.splice(0, parts.current.length - 400);
      },
      ripple: (x, y) => {
        if (REDUCED) return;
        ripples.current.push({ x, y, r: 0, life: 0, max: 0.7, color: "#44c987" });
        ripples.current.push({ x, y, r: 0, life: 0, max: 0.55, color: "#9af5c6" });
        if (ripples.current.length > 12) ripples.current.splice(0, ripples.current.length - 12);
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        dpr.current = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, rect.width * dpr.current);
        canvas.height = Math.max(1, rect.height * dpr.current);
        if (ambient && amb.current.length === 0) {
          const n = Math.min(40, Math.floor((rect.width * rect.height) / 26000));
          for (let i = 0; i < n; i++) {
            amb.current.push({
              x: Math.random() * rect.width, y: Math.random() * rect.height,
              vx: (Math.random() - 0.5) * 0.15, vy: -0.1 - Math.random() * 0.2,
              r: 0.6 + Math.random() * 1.8, a: 0.2 + Math.random() * 0.5, phase: Math.random() * Math.PI * 2,
            });
          }
        }
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);

      let last = performance.now();
      const loop = (t: number) => {
        const dt = Math.min(0.05, (t - last) / 1000);
        last = t;
        const w = canvas.width, h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        const d = dpr.current;

        // ambient
        if (ambient) {
          for (const a of amb.current) {
            a.x += a.vx; a.y += a.vy; a.phase += dt * 1.5;
            const rect = canvas.getBoundingClientRect();
            if (a.y < -10) { a.y = rect.height + 10; a.x = Math.random() * rect.width; }
            if (a.x < -10) a.x = rect.width + 10;
            if (a.x > rect.width + 10) a.x = -10;
            const flick = a.a * (0.6 + 0.4 * Math.sin(a.phase));
            ctx.beginPath();
            ctx.arc(a.x * d, a.y * d, a.r * d, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(110,240,173,${flick})`;
            ctx.shadowBlur = 8 * d; ctx.shadowColor = "#44c987";
            ctx.fill();
          }
          ctx.shadowBlur = 0;
        }

        // ripples
        for (let i = ripples.current.length - 1; i >= 0; i--) {
          const rp = ripples.current[i];
          rp.life += dt; rp.r += dt * 420;
          const p = rp.life / rp.max;
          if (p >= 1) { ripples.current.splice(i, 1); continue; }
          ctx.beginPath();
          ctx.arc(rp.x * d, rp.y * d, rp.r * d, 0, Math.PI * 2);
          ctx.strokeStyle = rp.color;
          ctx.globalAlpha = (1 - p) * 0.6;
          ctx.lineWidth = (1 - p) * 3 * d;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // particles
        for (let i = parts.current.length - 1; i >= 0; i--) {
          const p = parts.current[i];
          p.life += dt;
          if (p.life >= p.max) { parts.current.splice(i, 1); continue; }
          const u = p.life / p.max;
          if (p.kind !== "glow") {
            p.vy += 12 * dt;             // gravity — pull them down to fall
            p.vx *= 0.96; p.vy *= 0.985; // friction so they settle instead of flying off
            p.x += p.vx; p.y += p.vy; p.rot += p.vr;
          }
          // hold full brightness for the first half, then fade out smoothly
          const fade = u < 0.5 ? 1 : 1 - Math.pow((u - 0.5) / 0.5, 2);
          const alpha = Math.max(0, fade);
          const px = p.x * d, py = p.y * d, s = p.size * d;

          if (p.kind === "glow") {
            const g = ctx.createRadialGradient(px, py, 0, px, py, s);
            g.addColorStop(0, `rgba(110,240,173,${alpha * 0.5})`);
            g.addColorStop(1, "rgba(110,240,173,0)");
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, s, 0, Math.PI * 2); ctx.fill();
          } else if (p.kind === "coin") {
            ctx.save(); ctx.translate(px, py); ctx.rotate(p.rot);
            const sq = Math.abs(Math.cos(p.rot)); // flip illusion
            ctx.scale(sq, 1);
            const g = ctx.createLinearGradient(0, -s, 0, s);
            g.addColorStop(0, "#fff3b0"); g.addColorStop(0.5, "#ffd36b"); g.addColorStop(1, "#c98a2b");
            ctx.fillStyle = g; ctx.globalAlpha = alpha;
            ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = "#fff8d0"; ctx.lineWidth = 0.6 * d; ctx.stroke();
            ctx.restore(); ctx.globalAlpha = 1;
          } else {
            // spark with glow trail
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.shadowBlur = 10 * d; ctx.shadowColor = p.color;
            ctx.beginPath(); ctx.arc(px, py, s, 0, Math.PI * 2); ctx.fill();
            ctx.shadowBlur = 0; ctx.globalAlpha = 1;
          }
        }
        raf.current = requestAnimationFrame(loop);
      };
      raf.current = requestAnimationFrame(loop);
      return () => { cancelAnimationFrame(raf.current); ro.disconnect(); };
    }, [ambient]);

    return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
  }
);

ParticleCanvas.displayName = "ParticleCanvas";
export default ParticleCanvas;
