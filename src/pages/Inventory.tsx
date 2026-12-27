import { useMemo, useState } from "react";
import type { DB } from "../lib/data";
import { fmtInt } from "../lib/data";
import { removeItems, resetAll, setState, trackQuest, useStore } from "../lib/store";
import { sfx } from "../lib/sound";
import { GreenButton, ItemCard, ItemImage, Price } from "../components/chrome";
import { cn } from "../utils/cn";

export default function InventoryPage({ db }: { db: DB }) {
  const s = useStore((x) => x);
  const [sort, setSort] = useState<"new" | "desc" | "asc">("new");
  const [sel, setSel] = useState<Set<string>>(new Set());

  const list = useMemo(() => {
    const arr = s.inventory.map((i) => ({ inv: i, item: db.items.get(i.itemId)! })).filter((x) => x.item);
    if (sort === "desc") arr.sort((a, b) => b.item.price - a.item.price);
    if (sort === "asc") arr.sort((a, b) => a.item.price - b.item.price);
    return arr;
  }, [s.inventory, db, sort]);

  const total = list.reduce((a, b) => a + b.item.price, 0);
  const selTotal = list.filter((x) => sel.has(x.inv.uid)).reduce((a, b) => a + b.item.price, 0);

  const sell = (uids: string[]) => {
    const set = new Set(uids);
    const chosen = list.filter((x) => set.has(x.inv.uid));
    const sum = chosen.reduce((a, b) => a + b.item.price, 0);
    if (!chosen.length) return;
    removeItems(uids);
    setState((st) => ({ balance: st.balance + sum }));
    trackQuest({ t: "sell", n: chosen.length, value: sum });
    setSel(new Set());
    sfx.sell();
  };

  const toggle = (uid: string) =>
    setSel((p) => {
      const n = new Set(p);
      if (n.has(uid)) n.delete(uid);
      else n.add(uid);
      return n;
    });

  const best = s.bestDrop ? db.items.get(s.bestDrop.itemId) : null;

  return (
    <div className="animate-page-in mx-auto w-full max-w-[136rem] px-[2rem] py-[2rem] max-lg:px-[1rem]">
      <div className="mb-[2rem] grid grid-cols-2 gap-[1rem] md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Баланс" value={<Price value={s.balance} className="text-[1.8rem] text-white" />} />
        <Stat label="Инвентарь" value={<Price value={total} className="text-[1.8rem] text-white" />} />
        <Stat label="Открыто кейсов" value={fmtInt(s.casesOpened)} />
        <Stat label="Апгрейды" value={`${fmtInt(s.upgradesWon)} / ${fmtInt(s.upgradesMade)}`} />
        <Stat label="Кликов" value={fmtInt(s.clicks)} />
        <div className="col-span-2 flex items-center gap-[1rem] rounded-[0.2rem] border border-white/5 bg-black/25 p-[1.2rem] md:col-span-1">
          {best ? (
            <>
              <ItemImage src={best.img} className="h-[4.5rem] w-[6rem] object-contain" />
              <div className="min-w-0">
                <div className="text-[1.1rem] uppercase tracking-wider text-white/40">Лучший дроп</div>
                <Price value={best.price} className="text-[1.5rem] text-[#44C987]" />
              </div>
            </>
          ) : (
            <div>
              <div className="text-[1.1rem] uppercase tracking-wider text-white/40">Лучший дроп</div>
              <div className="text-white/40">—</div>
            </div>
          )}
        </div>
      </div>

      <div className="mb-[2rem] flex flex-wrap items-center gap-[1rem]">
        <h1 className="font-oswald text-[2.4rem] font-[500] uppercase text-white">
          Инвентарь <span className="text-white/30">{list.length}</span>
        </h1>
        <div className="flex-1" />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="rounded-[0.2rem] border border-white/10 bg-black/45 px-[1.2rem] py-[1rem] text-[1.4rem] text-white outline-none"
        >
          <option value="new">Сначала новые</option>
          <option value="desc">Сначала дорогие</option>
          <option value="asc">Сначала дешёвые</option>
        </select>
        {sel.size > 0 && (
          <button onClick={() => sell([...sel])} className="rounded-[0.2rem] bg-white/5 px-[2rem] py-[1.2rem] font-sofia text-[1.4rem] font-bold uppercase text-white hover:bg-white/10">
            Продать ({sel.size}) за <Price value={selTotal} coin="h-[1.3rem] w-[1.3rem]" />
          </button>
        )}
        <GreenButton onClick={() => sell(list.map((x) => x.inv.uid))} disabled={!list.length} className="h-[4.4rem] text-[1.4rem]">
          Продать всё за <Price value={total} coin="h-[1.3rem] w-[1.3rem]" />
        </GreenButton>
      </div>

      {list.length ? (
        <div className="grid grid-cols-2 gap-[1rem] sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7">
          {list.map(({ inv, item }) => (
            <ItemCard
              key={inv.uid}
              item={item}
              selected={sel.has(inv.uid)}
              onClick={() => toggle(inv.uid)}
              footer={
                <div className="flex border-t border-white/5 text-[1.1rem] font-bold uppercase">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sell([inv.uid]);
                    }}
                    className="flex-1 py-[0.9rem] text-white/70 hover:bg-[#44C987] hover:text-black"
                  >
                    Продать
                  </button>
                  <span className={cn("grid place-items-center px-[0.8rem] text-[0.9rem]", inv.source === "upgrade" ? "text-[#44C987]" : "text-white/30")}>
                    {inv.source === "upgrade" ? "Апгрейд" : "Кейс"}
                  </span>
                </div>
              }
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-[1.5rem] rounded-[0.2rem] border border-dashed border-white/10 py-[8rem] text-[1.5rem] text-white/40">
          Здесь пока пусто
          <GreenButton onClick={() => (window.location.hash = "/cases")} className="h-[4.4rem] text-[1.5rem]">
            Открыть кейс
          </GreenButton>
        </div>
      )}

      <div className="mt-[4rem] flex justify-center">
        <button
          onClick={() => {
            if (confirm("Сбросить весь прогресс: баланс, инвентарь и статистику?")) resetAll();
          }}
          className="text-[1.2rem] text-white/30 underline hover:text-[#eb4b4b]"
        >
          Сбросить прогресс
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-[0.2rem] border border-white/5 bg-black/25 p-[1.2rem]">
      <div className="text-[1.1rem] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-[0.4rem] font-sofia text-[1.8rem] font-bold text-white">{value}</div>
    </div>
  );
}
