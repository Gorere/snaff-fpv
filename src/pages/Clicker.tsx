import { useEffect, useRef, useState } from "react";
import type { DB } from "../lib/data";
import { fmt, fmtInt } from "../lib/data";
import { applyQuestEvent, claimableCount } from "../lib/quests";
import { setState, useStore } from "../lib/store";
import { sfx } from "../lib/sound";
import { Coin, GreenButton, Price } from "../components/chrome";
import { cn } from "../utils/cn";
import ParticleCanvas, { type ParticleHandle } from "../components/ParticleCanvas";
import QuestsPanel from "./Quests";

export const PER_CLICK = 5;

type Float = { id: number; x: number; y: number };
type Tab = "clicker" | "quests";

export default function ClickerPage({ db, returnCase, initialTab = "clicker" }: { db: DB; returnCase?: string; initialTab?: Tab }) {
  const balance = useStore((s) => s.balance);
  const clicks = useStore((s) => s.clicks);
  const earned = useStore((s) => s.earned);
  const ready = useStore((s) => claimableCount(s.quests));
  const [tab, setTab] = useState<Tab>(initialTab);
  const [floats, setFloats] = useState<Float[]>([]);
  const [pressed, setPressed] = useState(false);
  const [popBalance, setPopBalance] = useState(false);
  const [popClicks, setPopClicks] = useState(false);
  const idRef = useRef(0);
  const particles = useRef<ParticleHandle>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // pulse the stat tiles when their values change
  const prevBalance = useRef(balance);
  const prevClicks = useRef(clicks);
  useEffect(() => {
    if (balance !== prevBalance.current) { setPopBalance(true); const t = setTimeout(() => setPopBalance(false), 450); prevBalance.current = balance; return () => clearTimeout(t); }
  }, [balance]);
  useEffect(() => {
    if (clicks !== prevClicks.current) { setPopClicks(true); const t = setTimeout(() => setPopClicks(false), 450); prevClicks.current = clicks; return () => clearTimeout(t); }
  }, [clicks]);

  const click = (e: React.MouseEvent<HTMLButtonElement>) => {
    setState((s) => ({
      balance: s.balance + PER_CLICK,
      clicks: s.clicks + 1,
      earned: s.earned + PER_CLICK,
      quests: applyQuestEvent(s.quests, { t: "click" }),
    }));
    sfx.click();
    // particle coords are relative to the whole stage (the canvas covers the
    // full section, not just the coin) so sparks can spread out and fall freely.
    const sr = stageRef.current?.getBoundingClientRect();
    const x = sr ? e.clientX - sr.left : e.clientX;
    const y = sr ? e.clientY - sr.top : e.clientY;
    particles.current?.burst(x, y, 24);
    particles.current?.ripple(x, y);
    // floats use coords relative to the coin button (where the "+5" text rises)
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = e.detail ? e.clientX - rect.left : rect.width / 2;
    const fy = e.detail ? e.clientY - rect.top : rect.height / 2;
    const id = ++idRef.current;
    setFloats((f) => [...f.slice(-25), { id, x: fx, y: fy }]);
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 1000);
    setPressed(true);
    setTimeout(() => setPressed(false), 90);
  };

  const next = [...db.cases].sort((a, b) => a.price - b.price).find((c) => c.price > balance);
  const previousCase = returnCase ? db.caseBySlug.get(returnCase) : undefined;
  const afford = db.cases.filter((c) => c.price <= balance).length;
  const pct = next ? Math.min(100, (balance / next.price) * 100) : 100;

  return (
    <div className="animate-page-in relative mx-auto w-full max-w-[120rem] overflow-hidden px-[2rem] py-[4rem]">
      <div className="fx-aurora"><div className="fx-orb" /></div>

      <div className="relative z-10 text-center">
        <div className="fx-hero-sheen inline-block">
          <h1 className="font-oswald text-[4rem] font-[500] uppercase leading-[1] text-white max-lg:text-[2.8rem]">
            Заработать <span className="text-[#6ef0ad]" style={{ textShadow: "0 0 2rem rgba(110,240,173,0.6)" }}>баланс</span>
          </h1>
        </div>
        <p className="mx-auto mt-[1.2rem] max-w-[60rem] text-[1.5rem] leading-[1.5] text-white/50">
          Кликай по монете — каждый клик даёт ровно {PER_CLICK} ₽ — или выполняй задания за дополнительные награды.
        </p>
        <div className="mx-auto mt-[2.4rem] flex w-fit gap-[0.3rem] rounded-[0.4rem] fx-glass p-[0.4rem]" role="tablist" aria-label="Способы заработка">
          {([["clicker", "Кликер"], ["quests", "Задания"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`earn-tab-${id}`}
              onClick={() => setTab(id)}
              className={cn(
                "fx-shine relative flex h-[4.6rem] min-w-[17rem] items-center justify-center gap-[0.8rem] rounded-[0.3rem] px-[2.2rem] font-oswald text-[1.7rem] uppercase transition-all duration-300",
                tab === id
                  ? "bg-gradient-to-b from-[#1a5a3d] to-[#0f3a27] text-[#9af5c6] shadow-[inset_0_0_1.5rem_rgba(68,201,135,0.4),0_0_2.5rem_rgba(68,201,135,0.3)]"
                  : "text-white/55 hover:bg-white/5 hover:text-white"
              )}
            >
              {label}
              {id === "quests" && ready > 0 && (
                <span className="grid h-[2.2rem] min-w-[2.2rem] animate-[winPop_0.5s_ease] place-items-center rounded-full bg-[#44c987] px-[0.5rem] font-sofia text-[1.2rem] font-bold text-[#06221a] shadow-[0_0_1rem_rgba(68,201,135,0.6)]" data-testid="quests-ready-badge">{ready}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === "quests" && <QuestsPanel />}

      <div ref={stageRef} className={cn("relative z-10 mt-[4rem] grid items-center gap-[2.4rem] lg:grid-cols-[1fr_auto_1fr]", tab !== "clicker" && "hidden")}>
        <ParticleCanvas ref={particles} className="pointer-events-none absolute inset-0 z-20 h-full w-full" ambient coins />
        {/* stats */}
        <div className="order-2 grid grid-cols-2 gap-[1.2rem] lg:order-1 lg:grid-cols-1">
          <Stat label="Баланс" pop={popBalance} className="fx-rise" delay={0.05} value={<Price value={balance} className="text-[2.4rem] text-white" coin="h-[2.2rem] w-[2.2rem]" />} />
          <Stat label="Кликов" pop={popClicks} className="fx-rise" delay={0.15} value={<span className="font-sofia text-[2.4rem] font-bold text-white">{fmtInt(clicks)}</span>} />
          <Stat label="Заработано всего" className="fx-rise" delay={0.25} value={<Price value={earned} className="text-[2.4rem] text-[#6ef0ad]" coin="h-[2.2rem] w-[2.2rem]" />} />
          <Stat label="За клик" className="fx-rise" delay={0.35} value={<Price value={PER_CLICK} className="text-[2.4rem] text-white" coin="h-[2.2rem] w-[2.2rem]" />} />
        </div>

        {/* coin */}
        <div className="fx-coin-stage relative order-1 flex h-[34rem] w-[34rem] max-w-full justify-center lg:order-2">
          <button
            type="button"
            aria-label={`Получить ${PER_CLICK} ₽`}
            onClick={click}
            onContextMenu={(e) => e.preventDefault()}
            className="relative grid aspect-square w-full touch-manipulation select-none place-items-center rounded-full"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <div className="fx-coin-glow pointer-events-none absolute inset-[-30%] rounded-full" />
            <div className={cn("fx-coin-ring pointer-events-none absolute rounded-full", pressed && "fast")} />
            <div className="fx-coin-ring-2 pointer-events-none absolute rounded-full" />
            <div
              className="pointer-events-none relative w-[80%] transition-transform duration-100 ease-out"
              style={{ transform: pressed ? "scale(.9)" : "scale(1)", filter: pressed ? "brightness(1.2)" : "none" }}
            >
              <svg viewBox="0 0 200 200" className="aspect-square w-full drop-shadow-[0_1.5rem_3rem_rgba(68,201,135,.45)]" aria-hidden="true">
                <defs>
                  <radialGradient id="cgFace" cx="38%" cy="32%" r="75%">
                    <stop offset="0" stopColor="#9af5c6" />
                    <stop offset=".4" stopColor="#44c987" />
                    <stop offset=".8" stopColor="#2a8a55" />
                    <stop offset="1" stopColor="#1a5a38" />
                  </radialGradient>
                  <linearGradient id="cgRim" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#bff8da" />
                    <stop offset=".5" stopColor="#44c987" />
                    <stop offset="1" stopColor="#1f7a4c" />
                  </linearGradient>
                  <linearGradient id="cgInner" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#0f3a27" />
                    <stop offset="1" stopColor="#08201800" />
                  </linearGradient>
                </defs>
                <circle cx="100" cy="100" r="92" fill="url(#cgRim)" />
                <circle cx="100" cy="100" r="92" fill="none" stroke="#bff8da" strokeWidth="1.5" opacity=".5" />
                <circle cx="100" cy="100" r="84" fill="url(#cgFace)" />
                <circle cx="100" cy="100" r="84" fill="url(#cgInner)" opacity=".35" />
                <circle cx="100" cy="100" r="70" fill="none" stroke="#bff8da" strokeWidth="2" opacity=".35" strokeDasharray="2 4" />
                {/* embossed dots ring */}
                {Array.from({ length: 36 }).map((_, i) => {
                  const a = (i / 36) * Math.PI * 2;
                  return <circle key={i} cx={100 + Math.cos(a) * 77} cy={100 + Math.sin(a) * 77} r="1.2" fill="#bff8da" opacity=".5" />;
                })}
                <text x="100" y="128" textAnchor="middle" fontSize="86" fontWeight="900" fill="#fff" fontFamily="Oswald, sans-serif" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,.4))" }}>
                  ₽
                </text>
                <ellipse cx="78" cy="68" rx="38" ry="22" fill="#fff" opacity=".18" />
              </svg>
            </div>
            {floats.map((f) => (
              <span
                key={f.id}
                className="float-up pointer-events-none absolute z-30 flex items-center gap-[0.5rem] font-oswald text-[2.8rem] font-[700] text-[#6ef0ad]"
                style={{ left: f.x, top: f.y, textShadow: "0 0 1rem rgba(110,240,173,0.7)" }}
              >
                +{PER_CLICK}
                <Coin className="h-[2.2rem] w-[2.2rem]" />
              </span>
            ))}
          </button>
        </div>

        {/* goals */}
        <div className="order-3 flex flex-col gap-[1.2rem]">
          {next && (
            <a href={`#/case/${next.slug}`} className="fx-card fx-rise fx-glass flex items-center gap-[1.4rem] rounded-[0.4rem] p-[1.6rem]" style={{ animationDelay: "0.1s" }}>
              <div className="relative">
                <div className="absolute inset-0 rounded-[0.3rem] bg-[#44c987]/20 blur-xl" />
                <img src={next.image} alt="" className="relative h-[6.5rem] w-[6.5rem] object-contain" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[1.2rem] uppercase tracking-wider text-white/40">Следующая цель</div>
                <div className="truncate font-oswald text-[1.7rem] font-[500] uppercase text-white">{next.title}</div>
                <div className="fx-bar mt-[0.7rem] h-[0.7rem] overflow-hidden rounded-full bg-white/8" style={{ ["--bar-color" as string]: "#44c987" }}>
                  <div className="fx-bar-fill h-full bg-gradient-to-r from-[#2a8a55] to-[#6ef0ad]" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-[0.5rem] text-[1.1rem] text-white/40">
                  ещё {fmtInt(Math.ceil((next.price - balance) / PER_CLICK))} кликов · {fmt(next.price)} ₽
                </div>
              </div>
            </a>
          )}
          <div className="fx-card fx-rise fx-glass rounded-[0.4rem] p-[1.8rem]" style={{ animationDelay: "0.2s" }}>
            <div className="text-[1.2rem] uppercase tracking-wider text-white/40">Доступно кейсов</div>
            <div className="mt-[0.2rem] font-sofia text-[2.4rem] font-bold text-white">
              {afford} <span className="text-[1.6rem] text-white/30">/ {db.cases.length}</span>
            </div>
            <GreenButton onClick={() => (window.location.hash = previousCase ? `/case/${previousCase.slug}` : "/cases")} className="fx-shine mt-[1.4rem] h-[5rem] w-full text-[1.6rem]">
              {previousCase ? "Вернуться к кейсу" : "Открывать кейсы"}
            </GreenButton>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, pop, className, delay }: { label: string; value: React.ReactNode; pop?: boolean; className?: string; delay?: number }) {
  return (
    <div className={cn("fx-card fx-glass rounded-[0.4rem] p-[1.6rem]", className, pop && "fx-pop")} style={delay ? { animationDelay: `${delay}s` } : undefined}>
      <div className="text-[1.2rem] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-[0.5rem]">{value}</div>
    </div>
  );
}
