import { useRef, useState } from "react";
import type { DB } from "../lib/data";
import { fmt, fmtInt } from "../lib/data";
import { applyQuestEvent, claimableCount } from "../lib/quests";
import { setState, useStore } from "../lib/store";
import { sfx } from "../lib/sound";
import { Coin, GreenButton, Price } from "../components/chrome";
import { cn } from "../utils/cn";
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
  const idRef = useRef(0);
  const click = (e: React.MouseEvent<HTMLButtonElement>) => {
    setState((s) => ({
      balance: s.balance + PER_CLICK,
      clicks: s.clicks + 1,
      earned: s.earned + PER_CLICK,
      quests: applyQuestEvent(s.quests, { t: "click" }),
    }));
    sfx.click();
    const rect = e.currentTarget.getBoundingClientRect();
    const id = ++idRef.current;
    const x = e.detail ? e.clientX - rect.left : rect.width / 2;
    const y = e.detail ? e.clientY - rect.top : rect.height / 2;
    setFloats((f) => [...f.slice(-25), { id, x, y }]);
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 900);
    setPressed(true);
    setTimeout(() => setPressed(false), 80);
  };

  const next = [...db.cases].sort((a, b) => a.price - b.price).find((c) => c.price > balance);
  const previousCase = returnCase ? db.caseBySlug.get(returnCase) : undefined;
  const afford = db.cases.filter((c) => c.price <= balance).length;

  return (
    <div className="animate-page-in relative mx-auto w-full max-w-[110rem] overflow-hidden px-[2rem] py-[3rem]">
      <div className="fx-aurora"><div className="fx-orb" /></div>
      <div className="fx-sparkles">
        <i /><i /><i /><i /><i /><i /><i /><i />
      </div>
      <div className="relative z-10 text-center">
        <h1 className="font-oswald text-[3.2rem] font-[500] uppercase text-white max-lg:text-[2.4rem]">
          Заработать <span className="text-[#44C987]">баланс</span>
        </h1>
        <p className="mt-[1rem] text-[1.5rem] text-white/50">
          Кликай по монете — каждый клик даёт ровно {PER_CLICK} ₽ — или выполняй задания за дополнительные награды.
        </p>
        <div className="mx-auto mt-[2rem] flex w-fit gap-[0.2rem] rounded-[0.2rem] bg-black/35 p-[0.3rem]" role="tablist" aria-label="Способы заработка">
          {([["clicker", "Кликер"], ["quests", "Задания"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`earn-tab-${id}`}
              onClick={() => setTab(id)}
              className={cn(
                "fx-shine relative flex h-[4.2rem] min-w-[16rem] items-center justify-center gap-[0.8rem] rounded-[0.2rem] px-[2rem] font-oswald text-[1.6rem] uppercase transition-colors",
                tab === id ? "bg-[#13432C] text-[#44C987] shadow-[inset_0_0_1.2rem_rgba(68,201,135,0.35),0_0_1.5rem_rgba(68,201,135,0.25)]" : "text-white/60 hover:bg-white/5 hover:text-white"
              )}
            >
              {label}
              {id === "quests" && ready > 0 && (
                <span className="grid h-[2.2rem] min-w-[2.2rem] place-items-center rounded-full bg-[#44C987] px-[0.5rem] font-sofia text-[1.2rem] font-bold text-[#06221a]" data-testid="quests-ready-badge">{ready}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === "quests" && <QuestsPanel />}

      <div className={cn("relative z-10 mt-[3rem] grid items-center gap-[2rem] lg:grid-cols-[1fr_auto_1fr]", tab !== "clicker" && "hidden")}>
        <div className="order-2 grid grid-cols-2 gap-[1rem] lg:order-1 lg:grid-cols-1">
          <div className="fx-rise" style={{ animationDelay: "0.05s" }}>
            <Stat label="Баланс" value={<Price value={balance} className="text-[2.2rem] text-white" coin="h-[2rem] w-[2rem]" />} />
          </div>
          <div className="fx-rise" style={{ animationDelay: "0.15s" }}>
            <Stat label="Кликов" value={<span className="font-sofia text-[2.2rem] font-bold text-white">{fmtInt(clicks)}</span>} />
          </div>
          <div className="fx-rise" style={{ animationDelay: "0.25s" }}>
            <Stat label="Заработано всего" value={<Price value={earned} className="text-[2.2rem] text-[#44C987]" coin="h-[2rem] w-[2rem]" />} />
          </div>
          <div className="fx-rise" style={{ animationDelay: "0.35s" }}>
            <Stat label="За клик" value={<Price value={PER_CLICK} className="text-[2.2rem] text-white" coin="h-[2rem] w-[2rem]" />} />
          </div>
        </div>

        <div className="relative order-1 flex justify-center lg:order-2">
          <div className="fx-coins pointer-events-none absolute inset-0">
            <i /><i /><i /><i /><i />
          </div>
          <button
            type="button"
            aria-label={`Получить ${PER_CLICK} ₽`}
            onClick={click}
            onContextMenu={(e) => e.preventDefault()}
            className="relative grid aspect-square w-[30rem] max-w-full touch-manipulation select-none place-items-center rounded-full"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <div className="pointer-events-none absolute inset-0 animate-[glowPulse_3s_ease-in-out_infinite] rounded-full bg-[#44C987]/15 blur-3xl" />
            <div className={cn("fx-ring pointer-events-none absolute inset-[-6%] rounded-full", pressed && "fast")} />
            <div className="pointer-events-none relative w-[87%] transition-transform duration-75" style={{ transform: pressed ? "scale(.92)" : "scale(1)" }}>
              <svg viewBox="0 0 200 200" className="aspect-square w-full drop-shadow-[0_20px_40px_rgba(68,201,135,.35)]" aria-hidden="true">
                <defs>
                  <linearGradient id="cg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#6ef0ad" />
                    <stop offset=".55" stopColor="#44C987" />
                    <stop offset="1" stopColor="#1f7a4c" />
                  </linearGradient>
                </defs>
                <path d="M100 8l79.7 46v92L100 192l-79.7-46V54z" fill="url(#cg)" stroke="#9af5c6" strokeWidth="3" />
                <path d="M100 34l57 33v66l-57 33-57-33V67z" fill="#0f2e26" opacity=".45" />
                <path d="M100 34l57 33v66l-57 33-57-33V67z" fill="none" stroke="#bff8da" strokeOpacity=".4" strokeWidth="2" />
                <text x="100" y="124" textAnchor="middle" fontSize="72" fontWeight="900" fill="#fff" fontFamily="Oswald, sans-serif">
                  ₽
                </text>
              </svg>
            </div>
            {floats.map((f) => (
              <span
                key={f.id}
                className="float-up pointer-events-none absolute flex items-center gap-[0.5rem] font-oswald text-[2.4rem] font-[600] text-[#44C987]"
                style={{ left: f.x, top: f.y }}
              >
                +{PER_CLICK}
                <Coin className="h-[2rem] w-[2rem]" />
              </span>
            ))}
          </button>
        </div>

        <div className="order-3 flex flex-col gap-[1rem]">
          {next && (
            <a href={`#/case/${next.slug}`} className="fx-card fx-rise flex items-center gap-[1.2rem] rounded-[0.2rem] border border-white/5 bg-black/25 p-[1.2rem] hover:bg-white/[0.04]" style={{ animationDelay: "0.1s" }}>
              <img src={next.image} alt="" className="h-[6rem] w-[6rem] object-contain" />
              <div className="min-w-0 flex-1">
                <div className="text-[1.2rem] text-white/40">Следующая цель</div>
                <div className="truncate font-oswald text-[1.6rem] font-[500] uppercase text-white">{next.title}</div>
                <div className="fx-bar mt-[0.5rem] h-[0.6rem] overflow-hidden rounded-full bg-white/5">
                  <div className="fx-bar-fill h-full bg-[#44C987]" style={{ width: `${Math.min(100, (balance / next.price) * 100)}%` }} />
                </div>
                <div className="mt-[0.4rem] text-[1.1rem] text-white/40">
                  ещё {fmtInt(Math.ceil((next.price - balance) / PER_CLICK))} кликов · {fmt(next.price)} ₽
                </div>
              </div>
            </a>
          )}
          <div className="fx-card fx-rise rounded-[0.2rem] border border-white/5 bg-black/25 p-[1.5rem]" style={{ animationDelay: "0.2s" }}>
            <div className="text-[1.2rem] text-white/40">Доступно кейсов</div>
            <div className="font-sofia text-[2.2rem] font-bold text-white">
              {afford} <span className="text-[1.5rem] text-white/30">/ {db.cases.length}</span>
            </div>
            <GreenButton onClick={() => (window.location.hash = previousCase ? `/case/${previousCase.slug}` : "/cases")} className="fx-shine mt-[1.2rem] h-[4.6rem] w-full text-[1.5rem]">
              {previousCase ? "Вернуться к кейсу" : "Открывать кейсы"}
            </GreenButton>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="fx-card rounded-[0.2rem] border border-white/5 bg-black/25 p-[1.5rem]">
      <div className="text-[1.2rem] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-[0.4rem]">{value}</div>
    </div>
  );
}
