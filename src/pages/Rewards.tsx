import { useMemo, useState } from "react";
import type { DB } from "../lib/data";
import { addItems, setState, useStore } from "../lib/store";
import { sfx } from "../lib/sound";
import { GreenButton, ItemCard } from "../components/chrome";
import { cn } from "../utils/cn";

const NEED_CLICKS = 100;
const COOLDOWN = 24 * 3600 * 1000;

function weekSeed() {
  const d = new Date();
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - onejan.getTime()) / 86400000 + onejan.getDay() + 1) / 7);
  return d.getFullYear() * 100 + week;
}

export default function RewardsPage({ db }: { db: DB }) {
  const clicks = useStore((s) => s.clicks);
  const lastClaim = useStore((s) => s.weeklyClaim);
  const [picked, setPicked] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  const weekly = useMemo(() => {
    let seed = weekSeed();
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const cheap = db.allItems.filter((i) => i.price >= 50 && i.price < 500);
    const mid = db.allItems.filter((i) => i.price >= 500 && i.price < 5000);
    const high = db.allItems.filter((i) => i.price >= 5000 && i.price < 30000);
    const gold = db.allItems.filter((i) => i.name.includes("★") && i.price < 60000);
    const pick = (arr: typeof cheap) => arr[Math.floor(rnd() * arr.length)];
    return [pick(cheap), pick(cheap), pick(mid), pick(mid), pick(high), pick(gold)].filter(Boolean).slice(0, 6);
  }, [db]);

  const now = Date.now();
  const onCooldown = now - lastClaim < COOLDOWN;
  const eligible = clicks >= NEED_CLICKS;
  const canClaim = eligible && !onCooldown && !done;

  const toggle = (id: string) => {
    if (!canClaim) return;
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 2 ? p : [...p, id]));
  };

  const claim = () => {
    if (!canClaim || picked.length !== 2) return;
    addItems(picked, "case");
    setState({ weeklyClaim: Date.now() });
    setDone(true);
    setPicked([]);
    sfx.bigWin();
  };

  const left = onCooldown ? COOLDOWN - (now - lastClaim) : 0;
  const hours = Math.floor(left / 3600000);
  const mins = Math.floor((left % 3600000) / 60000);
  const clickPct = Math.min(100, (clicks / NEED_CLICKS) * 100);

  return (
    <div className="animate-page-in relative mx-auto w-full max-w-[136rem] overflow-hidden px-[2rem] py-[3rem] max-lg:px-[1rem]">
      <div className="fx-aurora"><div className="fx-orb" /></div>

      <div className="fx-hero-sheen relative z-10 overflow-hidden rounded-[0.4rem] border border-[#ffd36b]/15 bg-cover bg-center p-[4rem] max-lg:p-[2.4rem]" style={{ backgroundImage: "url(/cdn/fa/images/weeklyDrop/bg.webp)" }}>
        <div className="absolute inset-0 bg-gradient-to-br from-black/70 via-black/55 to-black/70" />
        <div className="relative z-10">
          <div className="font-oswald text-[3.4rem] font-[500] uppercase leading-[1] text-white max-lg:text-[2.4rem]" style={{ textShadow: "0 0 2rem rgba(255,211,107,0.3)" }}>
            Еженедельный дроп
          </div>
          <p className="mt-[1rem] max-w-[70rem] font-sofia text-[1.6rem] leading-[1.5] text-[#FFDBB9]">
            Каждую неделю — новый набор предметов. Можно забрать только <b>2 предмета</b> из 6. Для получения нужно сделать {NEED_CLICKS} кликов в кликере.
          </p>
          <div className="mt-[2rem] flex flex-wrap items-center gap-[1.5rem] text-[1.4rem]">
            <span className={cn("rounded-[0.3rem] px-[1.4rem] py-[0.7rem] transition-colors", eligible ? "bg-[#44c987]/15 text-[#6ef0ad] shadow-[0_0_1.5rem_rgba(68,201,135,0.25)]" : "fx-glass text-white/50")}>
              Кликов: {clicks} / {NEED_CLICKS}
            </span>
            {onCooldown && <span className="text-white/50">Следующий дроп через {hours} ч {mins} мин</span>}
            {done && <span className="font-bold text-[#6ef0ad]" style={{ textShadow: "0 0 1rem rgba(110,240,173,0.5)" }}>Награда недели забрана!</span>}
          </div>
          {!eligible && (
            <div className="fx-bar mt-[2rem] h-[0.8rem] max-w-[30rem] overflow-hidden rounded-full bg-white/10" style={{ ["--bar-color" as string]: "#ffd36b" }}>
              <div className="fx-bar-fill h-full rounded-full bg-gradient-to-r from-[#c98a2b] to-[#ffd36b]" style={{ width: `${clickPct}%` }} />
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 mt-[2.4rem] grid grid-cols-2 gap-[1.2rem] sm:grid-cols-3 lg:grid-cols-6">
        {weekly.map((it, idx) => (
          <div key={it.id} className="fx-rise" style={{ animationDelay: `${0.09 * idx}s` }}>
            <ItemCard
              item={it}
              selected={picked.includes(it.id)}
              disabled={!canClaim}
              onClick={() => toggle(it.id)}
              footer={
                picked.includes(it.id) ? (
                  <div className="fx-shimmer border-t border-[#44c987]/40 bg-[#44c987]/15 py-[0.9rem] text-center text-[1.2rem] font-bold uppercase text-[#6ef0ad]">
                    Выбрано
                  </div>
                ) : undefined
              }
            />
          </div>
        ))}
      </div>

      <div className="relative z-10 mt-[2.4rem] flex justify-center">
        <div className="relative">
          {done && <div className="fx-confetti pointer-events-none"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>}
          <GreenButton onClick={claim} disabled={!canClaim || picked.length !== 2} className="fx-shine h-[5.8rem] min-w-[30rem] text-[1.8rem]">
            {!eligible ? `Нужно ещё ${NEED_CLICKS - clicks} кликов` : onCooldown || done ? "Забрано" : `Забрать ${picked.length}/2`}
          </GreenButton>
        </div>
      </div>
      {!eligible && (
        <div className="relative z-10 mt-[1.8rem] flex justify-center">
          <a href="#/clicker" className="text-[1.4rem] text-[#83D8FF] transition-colors hover:text-[#aee4ff] hover:underline">
            Перейти в кликер →
          </a>
        </div>
      )}
    </div>
  );
}
