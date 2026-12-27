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
              <svg viewBox="0 0 24 24" className="aspect-square w-full drop-shadow-[0_1.5rem_3rem_rgba(68,201,135,.45)]" aria-hidden="true">
                <defs>
                  {/* polished metal face — light top-left → emerald → deep edge */}
                  <radialGradient id="coinFace" cx="36%" cy="26%" r="88%">
                    <stop offset="0" stopColor="#f4fff8" />
                    <stop offset=".22" stopColor="#c7f5dc" />
                    <stop offset=".5" stopColor="#5fce92" />
                    <stop offset=".78" stopColor="#2a8a55" />
                    <stop offset="1" stopColor="#103a25" />
                  </radialGradient>
                  {/* raised rim — bright bevel */}
                  <linearGradient id="coinRim" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffffff" />
                    <stop offset=".3" stopColor="#bff5d6" />
                    <stop offset=".6" stopColor="#4cb878" />
                    <stop offset="1" stopColor="#155a36" />
                  </linearGradient>
                  {/* inner bezel ring — gold */}
                  <linearGradient id="coinBezel" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffe9a8" />
                    <stop offset=".5" stopColor="#d4a83a" />
                    <stop offset="1" stopColor="#8a6418" />
                  </linearGradient>
                  {/* specular highlight */}
                  <radialGradient id="coinSpec" cx="32%" cy="20%" r="34%">
                    <stop offset="0" stopColor="#ffffff" stopOpacity=".7" />
                    <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
                  </radialGradient>
                  {/* depth vignette */}
                  <radialGradient id="coinVig" cx="50%" cy="44%" r="64%">
                    <stop offset=".55" stopColor="#06281a00" />
                    <stop offset="1" stopColor="#06281a" stopOpacity=".75" />
                  </radialGradient>
                </defs>

                {/* outer hex outline glow */}
                <path d="M11.505 1.29a1 1 0 0 1 .999 0l8.527 4.924a1 1 0 0 1 .5.866v9.845a1 1 0 0 1-.5.866l-8.527 4.923a1 1 0 0 1-1 0l-8.526-4.923a1 1 0 0 1-.5-.866V7.08a1 1 0 0 1 .5-.866z" fill="none" stroke="#6ef0ad" strokeWidth=".5" opacity=".25" />

                {/* dark engraving backing — the ₽ cut-out reveals this as a recessed glyph */}
                <path d="M11.505 1.29a1 1 0 0 1 .999 0l8.527 4.924a1 1 0 0 1 .5.866v9.845a1 1 0 0 1-.5.866l-8.527 4.923a1 1 0 0 1-1 0l-8.526-4.923a1 1 0 0 1-.5-.866V7.08a1 1 0 0 1 .5-.866z" fill="#0a2418" />

                {/* polished metal coin with ₽ cut-out (evenodd reveals dark backing) */}
                <path fillRule="evenodd" clipRule="evenodd" fill="url(#coinFace)" d="M11.505 1.29a1 1 0 0 1 .999 0l8.527 4.924a1 1 0 0 1 .5.866v9.845a1 1 0 0 1-.5.866l-8.527 4.923a1 1 0 0 1-1 0l-8.526-4.923a1 1 0 0 1-.5-.866V7.08a1 1 0 0 1 .5-.866zm-5.8 4.341a.3.3 0 0 0 .028.17c.348.625.8 1.201 1.23 1.771.45.595.441.871 1.21 1.06q-.286.251-.532.538c-.244-.33-.785-.59-1.174-.723-.77-.264-1.67-.876-2.494-.853.09.233.197.44.394.6.79.65 1.56 1.304 2.361 1.94.434.345.888.377 1.323.624.343.196 1.058 1.152 1.205 1.527.18.474.137 1.04.245 1.526.101.456.085 1.055.193 1.49.474 1.897 1.918 3.59 3.61 4.53.63.351 1.18-.846.675-1.25-.944-.76-1.743-1.374-2.273-2.497-.395-.92-.458-1.717-.627-2.693-.064-.367-.072-.741-.198-1.098-.184-.52-.579-.946-.83-1.428.226-.344.356-.288.748-.186 1.352.351 2.728-.146 4.087-.179 1.335-.02 2.478.681 3.587 1.329.497.29.891.613 1.361.08l.013-.017a.84.84 0 0 0 .189-.341c-.163-.569-.697-.795-1.142-1.11-.427-.3-.861-.589-1.319-.84-.564-.35-1.12-.459-1.777-.488-.427-.019-.836-.066-1.275-.056-1.237.03-2.503.166-3.737.056a2.6 2.6 0 0 1-.856-.255c-.529-.283-.745-.913-1.153-1.314-.35-.344-.855-.658-1.268-.942-.454-.312-.942-.693-1.436-.927-.126-.06-.233-.054-.367-.044" />

                {/* vignette for depth */}
                <path fillRule="evenodd" clipRule="evenodd" fill="url(#coinVig)" d="M11.505 1.29a1 1 0 0 1 .999 0l8.527 4.924a1 1 0 0 1 .5.866v9.845a1 1 0 0 1-.5.866l-8.527 4.923a1 1 0 0 1-1 0l-8.526-4.923a1 1 0 0 1-.5-.866V7.08a1 1 0 0 1 .5-.866zm-5.8 4.341a.3.3 0 0 0 .028.17c.348.625.8 1.201 1.23 1.771.45.595.441.871 1.21 1.06q-.286.251-.532.538c-.244-.33-.785-.59-1.174-.723-.77-.264-1.67-.876-2.494-.853.09.233.197.44.394.6.79.65 1.56 1.304 2.361 1.94.434.345.888.377 1.323.624.343.196 1.058 1.152 1.205 1.527.18.474.137 1.04.245 1.526.101.456.085 1.055.193 1.49.474 1.897 1.918 3.59 3.61 4.53.63.351 1.18-.846.675-1.25-.944-.76-1.743-1.374-2.273-2.497-.395-.92-.458-1.717-.627-2.693-.064-.367-.072-.741-.198-1.098-.184-.52-.579-.946-.83-1.428.226-.344.356-.288.748-.186 1.352.351 2.728-.146 4.087-.179 1.335-.02 2.478.681 3.587 1.329.497.29.891.613 1.361.08l.013-.017a.84.84 0 0 0 .189-.341c-.163-.569-.697-.795-1.142-1.11-.427-.3-.861-.589-1.319-.84-.564-.35-1.12-.459-1.777-.488-.427-.019-.836-.066-1.275-.056-1.237.03-2.503.166-3.737.056a2.6 2.6 0 0 1-.856-.255c-.529-.283-.745-.913-1.153-1.314-.35-.344-.855-.658-1.268-.942-.454-.312-.942-.693-1.436-.927-.126-.06-.233-.054-.367-.044" opacity=".55" />

                {/* raised bright rim bevel */}
                <path d="M11.505 1.29a1 1 0 0 1 .999 0l8.527 4.924a1 1 0 0 1 .5.866v9.845a1 1 0 0 1-.5.866l-8.527 4.923a1 1 0 0 1-1 0l-8.526-4.923a1 1 0 0 1-.5-.866V7.08a1 1 0 0 1 .5-.866z" fill="none" stroke="url(#coinRim)" strokeWidth=".5" />
                <path d="M11.505 1.29a1 1 0 0 1 .999 0l8.527 4.924a1 1 0 0 1 .5.866v9.845a1 1 0 0 1-.5.866l-8.527 4.923a1 1 0 0 1-1 0l-8.526-4.923a1 1 0 0 1-.5-.866V7.08a1 1 0 0 1 .5-.866z" fill="none" stroke="#ffffff" strokeWidth=".18" opacity=".55" />

                {/* gold inner bezel */}
                <path d="M11.505 2.4a1 1 0 0 1 .999 0l7.57 4.37a1 1 0 0 1 .5.866v8.728a1 1 0 0 1-.5.866l-7.57 4.37a1 1 0 0 1-1 0l-7.569-4.37a1 1 0 0 1-.5-.866V7.636a1 1 0 0 1 .5-.866z" fill="none" stroke="url(#coinBezel)" strokeWidth=".16" opacity=".55" />

                {/* specular highlight on the face */}
                <ellipse cx="9" cy="7" rx="5" ry="3.4" fill="url(#coinSpec)" />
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
