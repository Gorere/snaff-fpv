import { useId } from "react";
import type { CSSProperties } from "react";
import { setState, useStore } from "../lib/store";
import LuckyDrop from "./LuckyDrop";
import { SmokeVideo } from "./MysteryScene";

const ART = "/cdn/fa/images/game/";
const CENTER = 145.835;
const RADIUS = CENTER - 21;

/** Width of the winning arc in degrees, as drawn by the original wheel. */
export function wheelSweep(chance: number) {
  return (chance >= 100 ? 1 : (Math.max(0, chance) / 99) * 0.95) * 360;
}

/**
 * Pointer landing angle in degrees (0° = top, 180° = bottom), matching caser.new:
 * - Golden zone hit lands inside 180° ± 2.88°.
 * - Normal win with golden zone shown lands on the left/right wing outside the golden wedge.
 * - Loss with golden zone shown avoids both the winning arc and 180° ± 18°.
 */
export function wheelLandingAngle({
  chance,
  won,
  superDropShown,
  superDropWon,
}: {
  chance: number;
  won: boolean;
  superDropShown: boolean;
  superDropWon: boolean;
}) {
  const sweep = wheelSweep(chance);
  if (won && superDropShown && superDropWon) {
    return (180 + (Math.random() * 2 - 1) * 2.88 + 360) % 360;
  }
  if (won && superDropShown) {
    const halfWin = Math.max(8, sweep / 2 - 2);
    const goldHalf = Math.min(15, halfWin * 0.55);
    const wing = Math.max(1, halfWin - goldHalf);
    const offset = goldHalf + Math.random() * wing;
    return 180 + (Math.random() < 0.5 ? -offset : offset);
  }
  if (won) {
    return 180 + (Math.random() - 0.5) * sweep * 0.92;
  }
  const excl = Math.min(176, superDropShown ? Math.max(sweep / 2 + 2.5, 18) : sweep / 2 + 2.5);
  const span = Math.max(4, 360 - 2 * excl);
  return (180 + excl + Math.random() * span) % 360;
}

function chanceLabel(chance: number) {
  if (chance >= 80) return "Очень высокий шанс";
  if (chance >= 60) return "Высокий шанс";
  if (chance >= 40) return "Средний шанс";
  if (chance >= 20) return "Низкий шанс";
  return "Очень низкий шанс";
}

// Arc colours of the original: [top, middle, bottom, solid underlay, glow].
const TONES = {
  idle: ["#ffa800", "#ffa800", "#691a00", null, "drop-shadow(0 0 15px rgba(255, 168, 0, 0.55))"],
  mystery: ["#44c987", "#44c987", "#13452c", "#44c987", "drop-shadow(0 0 10.4px rgba(68, 201, 135, 0.45))"],
  won: ["#44c987", "#2a9b6b", "#0a2e1e", "#44c987", "drop-shadow(0 0 10.4px rgba(68, 201, 135, 0.45))"],
  lost: ["#d55548", "#d55548", "#2f110e", "#d55548", "drop-shadow(0 0 10.4px rgba(213, 85, 72, 0.45))"],
} as const;

export function WheelControls({ spinning, mystery }: { spinning: boolean; mystery: boolean }) {
  const turbo = useStore((s) => s.turbo);
  const sound = useStore((s) => s.sound);
  return (
    <div className="upgrade-wheel-controls" aria-label="Настройки анимации">
      {!mystery && (
        <button type="button" title="Турбо-режим" aria-label="Турбо-режим" aria-pressed={turbo} disabled={spinning} onClick={() => setState({ turbo: !turbo })}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M15.43 2.25c.84 0 1.4.8 1.21 1.56l-2.15 5.54H17c.99 0 1.53 1.05 1.1 1.85l-7.57 10.21c-.54.72-1.62.22-1.53-.61l.79-6.91H7c-.91 0-1.49-.92-1.15-1.73l3.91-9.14a1.25 1.25 0 0 1 1.15-.77z" />
          </svg>
        </button>
      )}
      <button type="button" title="Звук" aria-label="Звук" aria-pressed={sound} onClick={() => setState({ sound: !sound })}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M13.5 4.06c0-1.34-1.62-1.97-2.56-1.06l-4.5 4.5H4.51c-1.37 0-2.33.72-2.66 1.91a9.9 9.9 0 0 0 0 5.19c.33 1.18 1.29 1.9 2.66 1.9h1.93l4.5 4.5c.94.92 2.56.28 2.56-1.06z" />
          <path d="M16.5 8.3a5.25 5.25 0 0 1 0 7.4m2.6-10.05a9 9 0 0 1 0 12.7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

export default function Wheel({
  chance,
  rotation,
  duration,
  result,
  mystery,
  mysteryWon,
  luckyShown = false,
  luckyKey = 0,
  turbo = false,
  hammer = "idle",
  hammerAngle = 180,
}: {
  chance: number | null;
  rotation: number;
  duration: number;
  result: boolean | null;
  mystery: boolean;
  mysteryWon: boolean;
  luckyShown?: boolean;
  luckyKey?: number;
  turbo?: boolean;
  hammer?: "idle" | "windup" | "strike";
  hammerAngle?: number;
}) {
  const gradient = useId();
  const texture = useId();
  const percent = chance ?? 50;
  const sweep = wheelSweep(percent);
  const [top, middle, bottom, solid, glow] = TONES[mystery ? "mystery" : result === null ? "idle" : result ? "won" : "lost"];
  const ring = { cx: CENTER, cy: CENTER, r: RADIUS, fill: "none" };
  // Mystery fills the whole ring; otherwise the arc is centred on the bottom, where the pointer rests.
  const arc = mystery ? ring : { ...ring, pathLength: 360, strokeDasharray: `${sweep} ${360 - sweep}`, strokeDashoffset: sweep / 2 - 90 };
  const outcome = result ? "win" : "loss";
  const showLucky = luckyShown && !mystery;

  return (
    <div
      className="upgrade-wheel"
      data-testid="upgrade-spinner"
      data-mode={mystery ? "mystery" : undefined}
      data-result={mystery || result === null ? undefined : result ? "won" : "lost"}
      data-lucky={showLucky ? "true" : undefined}
      data-hammer={hammer !== "idle" ? hammer : undefined}
    >
      <div className="wheel-disc" aria-hidden="true" />
      <div className="wheel-core" aria-hidden="true">
        {mystery ? (
          <>
            <SmokeVideo className="wheel-smoke" />
            {mysteryWon ? (
              <>
                <img className="wheel-fill" src={`${ART}spinner-mystery-win-circle.svg`} alt="" />
                <img className="wheel-fill wheel-blend" src={`${ART}spinner-mystery-win-blend-new.webp`} alt="" />
                <img className="wheel-wave" src={`${ART}spinner-mystery-win-wave.webp`} alt="" />
                <img className="wheel-mark" src={`${ART}spinner-mystery-win-grid.svg`} alt="" />
              </>
            ) : (
              <>
                <img className="wheel-fill" src={`${ART}spinner-mystery-inner-circle.svg`} alt="" />
                <img className="wheel-fill" src={`${ART}spinner-mystery-inner-glow.svg`} alt="" />
              </>
            )}
          </>
        ) : (
          result !== null && (
            <>
              <img className="wheel-fill" src={`${ART}spinner-inner-${outcome}-bg.svg`} alt="" />
              <img className="wheel-wave" src={`${ART}spinner-inner-${outcome}-pattern.webp`} alt="" />
              <img className="wheel-mark" src={`${ART}spinner-inner-${outcome}-vector.svg`} alt="" />
            </>
          )
        )}
      </div>
      <img className="wheel-outer" src={`${ART}spinner-group-2.webp`} alt="" draggable={false} />
      <img className="wheel-notches" src={`${ART}spinner-group-1.webp`} alt="" draggable={false} />
      <svg className="wheel-sector" viewBox="0 0 291.67 291.67" aria-hidden="true">
        <defs>
          <linearGradient id={gradient} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={bottom} />
            <stop offset=".74" stopColor={middle} />
            <stop offset="1" stopColor={top} />
          </linearGradient>
          <pattern id={texture} width="64" height="64" patternUnits="userSpaceOnUse">
            <image href="/cdn/fa/images/general/buttonBg.webp" width="64" height="64" preserveAspectRatio="xMidYMid slice" />
          </pattern>
        </defs>
        <circle {...ring} stroke="#000" strokeOpacity=".45" strokeWidth="42" />
        <g style={{ filter: glow }}>
          {solid && <circle {...arc} stroke={solid} strokeWidth="44" />}
          <circle {...arc} stroke={`url(#${gradient})`} strokeWidth="42" />
          {!mystery && <circle {...arc} stroke={`url(#${texture})`} strokeWidth="42" opacity=".55" />}
        </g>
      </svg>
      <img className="wheel-inner" src={`${ART}spinner-group-3.webp`} alt="" draggable={false} />

      <LuckyDrop shown={showLucky} spinKey={luckyKey} exitMs={1200} exitEase="cubic-bezier(0.16, 1, 0.3, 1)" />

      {mystery ? (
        mysteryWon ? (
          <div className="wheel-readout wheel-mystery-result" data-testid="upgrade-spinner-mystery-result" aria-live="polite">
            <strong>Победа</strong>
          </div>
        ) : (
          <>
            <img className="wheel-logo wheel-logo-mystery" src={`${ART}spinner-mystery-logo-new.svg`} alt="" draggable={false} />
            <span className="wheel-question" aria-hidden="true">?</span>
          </>
        )
      ) : (
        <>
          {result === null && <img className="wheel-logo" src={`${ART}upgrade-logo.webp`} alt="" draggable={false} />}
          <div className="wheel-ticks" aria-hidden="true">
            <span>100%</span>
            <span>50%</span>
            <span>50%</span>
            <span style={{ opacity: showLucky ? 0 : 1, transition: showLucky ? "none" : "opacity 0s linear 1200ms" }}>0%</span>
          </div>
          <div
            className="wheel-pointer"
            style={{
              transform: `rotate(${rotation}deg)`,
              transitionDuration: `${duration}ms`,
              transitionTimingFunction: turbo ? "cubic-bezier(0.25, 0.1, 0.25, 1)" : "cubic-bezier(0.25, 0.1, 0.2, 1)",
            }}
            aria-hidden="true"
          >
            <img src={`${ART}spinner-arrow.webp`} alt="" draggable={false} />
          </div>
          <div
            className={`wheel-hammer${hammer !== "idle" ? ` wheel-hammer-${hammer}` : ""}`}
            aria-hidden="true"
            data-testid="upgrade-hammer"
            style={{ "--arm-rot": `${hammerAngle}deg` } as CSSProperties}
          >
            <div className="wheel-hammer-arm">
              <svg viewBox="0 0 120 165">
                <defs>
                  <linearGradient id="hg-metal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#f4f4f8" />
                    <stop offset=".4" stopColor="#b6b6c4" />
                    <stop offset="1" stopColor="#4e4e58" />
                  </linearGradient>
                  <linearGradient id="hg-metalFace" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#d2d2dc" />
                    <stop offset=".5" stopColor="#f0f0f5" />
                    <stop offset="1" stopColor="#9a9aa8" />
                  </linearGradient>
                  <linearGradient id="hg-wood" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#724320" />
                    <stop offset=".5" stopColor="#a8692d" />
                    <stop offset="1" stopColor="#5e361a" />
                  </linearGradient>
                  <radialGradient id="hg-shine" cx="32%" cy="18%" r="42%">
                    <stop offset="0" stopColor="#fff" stopOpacity=".55" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                  </radialGradient>
                </defs>
                {/* grip knob — top, the pivot */}
                <rect x="55" y="4" width="10" height="12" rx="5" fill="url(#hg-wood)" />
                {/* handle shaft, slightly tapered */}
                <path d="M55 14 L65 14 L63 96 L57 96 Z" fill="url(#hg-wood)" />
                <line x1="56" y1="34" x2="64" y2="34" stroke="#3a200d" strokeWidth="1" opacity=".45" />
                <line x1="56" y1="56" x2="63" y2="56" stroke="#3a200d" strokeWidth="1" opacity=".45" />
                <line x1="57" y1="78" x2="63" y2="78" stroke="#3a200d" strokeWidth="1" opacity=".45" />
                {/* metal neck/socket where the handle meets the head */}
                <rect x="52" y="94" width="16" height="9" rx="2" fill="url(#hg-metal)" stroke="#2c2c34" strokeWidth=".8" />
                {/* HEAD — a real claw hammer: round flat face on the right, split claw on the left */}
                {/* claw — curved split prongs (nail puller) */}
                <path d="M10 96 Q4 112 14 122 L24 116 Q18 108 24 100 Z" fill="url(#hg-metal)" stroke="#26262e" strokeWidth="1.4" />
                <path d="M16 100 Q13 110 20 118" fill="none" stroke="#26262e" strokeWidth="1.3" opacity=".6" />
                {/* body of the head */}
                <path d="M24 96 Q40 88 60 92 Q74 96 78 104 Q80 112 78 120 Q74 128 60 132 Q40 136 24 128 Q18 120 20 112 Q18 104 24 96 Z" fill="url(#hg-metal)" stroke="#26262e" strokeWidth="1.6" />
                {/* striking face — round, flat, the part that hits the arrow */}
                <circle cx="74" cy="112" r="15" fill="url(#hg-metalFace)" stroke="#26262e" strokeWidth="1.6" />
                <circle cx="74" cy="112" r="11" fill="none" stroke="#000" strokeWidth="0.8" opacity=".25" />
                <ellipse cx="68" cy="105" rx="8" ry="5" fill="url(#hg-shine)" />
                {/* eye/socket rivet */}
                <circle cx="60" cy="112" r="2.4" fill="#26262e" />
              </svg>
            </div>
          </div>
          <div className="wheel-readout" data-testid="upgrade-spinner-chance-value" aria-live="polite">
            <strong>{percent.toFixed(2)}%</strong>
            {/* The label follows the number as displayed, so 80.00% always reads "very high". */}
            <span>{result === null ? chanceLabel(Number(percent.toFixed(2))) : result ? "Победа" : "Проиграл"}</span>
          </div>
        </>
      )}
    </div>
  );
}
