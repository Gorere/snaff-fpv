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
  const pageRef = useRef<HTMLDivElement>(null);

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
    // Coords are relative to the whole page: the particle canvas and the
    // floating "+5" both live at page level, so sparks are never clipped by the
    // coin square or the section bounds — they fall freely and fade out.
    const pr = pageRef.current?.getBoundingClientRect();
    const x = pr ? e.clientX - pr.left : e.clientX;
    const y = pr ? e.clientY - pr.top : e.clientY;
    particles.current?.burst(x, y, 24);
    particles.current?.ripple(x, y);
    const id = ++idRef.current;
    setFloats((f) => [...f.slice(-25), { id, x, y }]);
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 1000);
    setPressed(true);
    setTimeout(() => setPressed(false), 90);
  };

  const next = [...db.cases].sort((a, b) => a.price - b.price).find((c) => c.price > balance);
  const previousCase = returnCase ? db.caseBySlug.get(returnCase) : undefined;
  const afford = db.cases.filter((c) => c.price <= balance).length;
  const pct = next ? Math.min(100, (balance / next.price) * 100) : 100;

  return (
    <div ref={pageRef} className="animate-page-in relative mx-auto w-full max-w-[120rem] overflow-hidden px-[2rem] py-[4rem]">
      <div className="fx-aurora"><div className="fx-orb" /></div>
      {/* particle canvas spans the entire page so sparks never hit a clip edge */}
      <ParticleCanvas ref={particles} className="pointer-events-none absolute inset-0 z-20 h-full w-full" ambient coins />
      {/* floating "+5" — page level so it renders above the particle canvas */}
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

      <div className={cn("relative z-10 mt-[4rem] grid items-center gap-[2.4rem] lg:grid-cols-[1fr_auto_1fr]", tab !== "clicker" && "hidden")}>
        {/* stats — fx-rise lives on the wrapper, fx-pop on the inner card, so the
            pop pulse never restarts the entrance animation (which was making the
            tiles flash invisible on every click). */}
        <div className="order-2 grid grid-cols-2 gap-[1.2rem] lg:order-1 lg:grid-cols-1">
          <div className="fx-rise" style={{ animationDelay: "0.05s" }}>
            <Stat label="Баланс" pop={popBalance} value={<Price value={balance} className="text-[2.4rem] text-white" coin="h-[2.2rem] w-[2.2rem]" />} />
          </div>
          <div className="fx-rise" style={{ animationDelay: "0.15s" }}>
            <Stat label="Кликов" pop={popClicks} value={<span className="font-sofia text-[2.4rem] font-bold text-white">{fmtInt(clicks)}</span>} />
          </div>
          <div className="fx-rise" style={{ animationDelay: "0.25s" }}>
            <Stat label="Заработано всего" value={<Price value={earned} className="text-[2.4rem] text-[#6ef0ad]" coin="h-[2.2rem] w-[2.2rem]" />} />
          </div>
          <div className="fx-rise" style={{ animationDelay: "0.35s" }}>
            <Stat label="За клик" value={<Price value={PER_CLICK} className="text-[2.4rem] text-white" coin="h-[2.2rem] w-[2.2rem]" />} />
          </div>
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
                  <radialGradient id="coinFace" cx="38%" cy="28%" r="82%">
                    <stop offset="0" stopColor="#aef9cb" />
                    <stop offset=".32" stopColor="#52cc8e" />
                    <stop offset=".68" stopColor="#2b8a56" />
                    <stop offset="1" stopColor="#123d27" />
                  </radialGradient>
                  <linearGradient id="coinRim" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#d8ffe9" />
                    <stop offset=".22" stopColor="#7ad6a0" />
                    <stop offset=".5" stopColor="#3c9d65" />
                    <stop offset=".78" stopColor="#1d6440" />
                    <stop offset="1" stopColor="#0d3522" />
                  </linearGradient>
                  <linearGradient id="coinGold" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffe9a8" />
                    <stop offset=".5" stopColor="#d4a83a" />
                    <stop offset="1" stopColor="#8a6418" />
                  </linearGradient>
                  <radialGradient id="coinVig" cx="50%" cy="42%" r="62%">
                    <stop offset=".5" stopColor="#06281a00" />
                    <stop offset="1" stopColor="#06281a" />
                  </radialGradient>
                  <radialGradient id="coinSpec" cx="34%" cy="24%" r="36%">
                    <stop offset="0" stopColor="#ffffff" stopOpacity=".55" />
                    <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* beveled metal rim */}
                <circle cx="100" cy="100" r="95" fill="url(#coinRim)" />
                <circle cx="100" cy="100" r="95" fill="none" stroke="#eafff2" strokeWidth="0.8" opacity=".3" />

                {/* reeded edge ticks (real coin edge) */}
                {Array.from({ length: 88 }).map((_, i) => {
                  const a = (i / 88) * Math.PI * 2;
                  const r1 = 87, r2 = 93.5;
                  return <line key={i} x1={100 + Math.cos(a) * r1} y1={100 + Math.sin(a) * r1} x2={100 + Math.cos(a) * r2} y2={100 + Math.sin(a) * r2} stroke="#d8ffe9" strokeWidth="0.85" opacity=".28" />;
                })}

                {/* gold inner rim */}
                <circle cx="100" cy="100" r="86.5" fill="none" stroke="url(#coinGold)" strokeWidth="1.4" opacity=".8" />

                {/* emerald face + vignette for depth */}
                <circle cx="100" cy="100" r="85" fill="url(#coinFace)" />
                <circle cx="100" cy="100" r="85" fill="url(#coinVig)" opacity=".6" />

                {/* guilloché engraved rings */}
                {[80, 73, 66, 59].map((r) => (
                  <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#d8ffe9" strokeWidth="0.6" opacity=".06" />
                ))}

                {/* inner gold bezel framing the symbol */}
                <circle cx="100" cy="100" r="54" fill="none" stroke="url(#coinGold)" strokeWidth="1" opacity=".4" />
                <circle cx="100" cy="100" r="54" fill="none" stroke="#06281a" strokeWidth="0.6" opacity=".45" />

                {/* embossed ₽ — dark shadow, light bevel, main face */}
                <text x="101.6" y="131.5" textAnchor="middle" fontSize="82" fontWeight="900" fill="#06281a" opacity=".55" fontFamily="Oswald, sans-serif">₽</text>
                <text x="99.4" y="129.2" textAnchor="middle" fontSize="82" fontWeight="900" fill="#d8ffe9" opacity=".4" fontFamily="Oswald, sans-serif">₽</text>
                <text x="100" y="130" textAnchor="middle" fontSize="82" fontWeight="900" fill="#f2fff7" fontFamily="Oswald, sans-serif" style={{ filter: "drop-shadow(0 1px 1px rgba(6,40,26,.5))" }}>₽</text>

                {/* specular highlight */}
                <ellipse cx="72" cy="62" rx="42" ry="27" fill="url(#coinSpec)" />
              </svg>
            </div>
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

function Stat({ label, value, pop }: { label: string; value: React.ReactNode; pop?: boolean }) {
  return (
    <div className={cn("fx-card fx-glass rounded-[0.4rem] p-[1.6rem]", pop && "fx-pop")}>
      <div className="text-[1.2rem] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-[0.5rem]">{value}</div>
    </div>
  );
}
