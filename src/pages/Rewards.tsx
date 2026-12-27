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
    // набор недели: 2 дешёвых, 2 средних, 1 дорогой, 1 нож/перчатки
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

  return (
    <div className="animate-page-in relative mx-auto w-full max-w-[136rem] overflow-hidden px-[2rem] py-[2rem] max-lg:px-[1rem]">
      <div className="fx-aurora"><div className="fx-orb" /></div>
      <div
        className="relative overflow-hidden rounded-[0.2rem] border border-white/5 bg-cover bg-center p-[3rem] max-lg:p-[2rem]"
        style={{ backgroundImage: "url(/cdn/fa/images/weeklyDrop/bg.webp)" }}
      >
        <div className="absolute inset-0 bg-black/55" />
        <div className="fx-sparkles gold relative z-[2]">
          <i /><i /><i /><i /><i /><i /><i /><i />
        </div>
        <div className="relative z-10">
          <div className="font-oswald text-[3rem] font-[500] uppercase text-white max-lg:text-[2.2rem]">Еженедельный дроп</div>
          <p className="mt-[0.8rem] max-w-[70rem] font-sofia text-[1.5rem] text-[#FFDBB9]">
            Каждую неделю — новый набор предметов. Можно забрать только <b>2 предмета</b> из 6. Для получения нужно сделать {NEED_CLICKS} кликов в кликере.
          </p>
          <div className="mt-[1.5rem] flex flex-wrap items-center gap-[1.5rem] text-[1.4rem]">
            <span className={cn("rounded-[0.2rem] px-[1.2rem] py-[0.6rem]", eligible ? "bg-[#44C987]/15 text-[#44C987]" : "bg-white/5 text-white/50")}>
              Кликов: {clicks} / {NEED_CLICKS}
            </span>
            {onCooldown && <span className="text-white/50">Следующий дроп через {hours} ч {mins} мин</span>}
            {done && <span className="text-[#44C987]">Награда недели забрана!</span>}
          </div>
        </div>
      </div>

      <div className="relative z-10 mt-[2rem] grid grid-cols-2 gap-[1rem] sm:grid-cols-3 lg:grid-cols-6">
        {weekly.map((it, idx) => (
          <div key={it.id} className="fx-rise" style={{ animationDelay: `${0.08 * idx}s` }}>
            <ItemCard
              item={it}
              selected={picked.includes(it.id)}
              disabled={!canClaim}
              onClick={() => toggle(it.id)}
              footer={
                picked.includes(it.id) ? (
                  <div className="fx-shimmer border-t border-[#44C987]/40 bg-[#44C987]/15 py-[0.8rem] text-center text-[1.2rem] font-bold uppercase text-[#44C987]">
                    Выбрано
                  </div>
                ) : undefined
              }
            />
          </div>
        ))}
      </div>

      <div className="relative z-10 mt-[2rem] flex justify-center">
        <div className="relative">
          {done && <div className="fx-confetti pointer-events-none"><i /><i /><i /><i /><i /><i /><i /><i /></div>}
          <GreenButton onClick={claim} disabled={!canClaim || picked.length !== 2} className="fx-shine h-[5.5rem] min-w-[28rem] text-[1.7rem]">
            {!eligible ? `Нужно ещё ${NEED_CLICKS - clicks} кликов` : onCooldown || done ? "Забрано" : `Забрать ${picked.length}/2`}
          </GreenButton>
        </div>
      </div>
      {!eligible && (
        <div className="relative z-10 mt-[1.5rem] flex justify-center">
          <a href="#/clicker" className="text-[1.4rem] text-[#83D8FF] hover:underline">
            Перейти в кликер →
          </a>
        </div>
      )}
    </div>
  );
}
