import { useEffect, useRef, useState } from "react";
import { fmtInt } from "../lib/data";
import { QUESTS, QUEST_PERIOD_HOURS, TIERS, questClaimed, questComplete, questNextReset, questProgress } from "../lib/quests";
import type { Quest, QuestTier } from "../lib/quests";
import { claimQuest, refreshQuests, useStore } from "../lib/store";
import { sfx } from "../lib/sound";
import { GreenButton, Price } from "../components/chrome";
import { cn } from "../utils/cn";

const TIER_ORDER: QuestTier[] = [1, 2, 3, 4];
const two = (n: number) => String(n).padStart(2, "0");
const clock = (time: number) => new Date(time).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Обратный отсчёт до обновления заданий. Он же открывает задания заново, когда период заканчивается. */
function ResetTimer() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      refreshQuests();
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((questNextReset(now) - now) / 1000));
  return (
    <span className="font-sofia text-[2.2rem] font-bold tabular-nums text-white" role="timer" data-testid="quests-reset-timer">
      {two(Math.floor(left / 3600))}:{two(Math.floor((left % 3600) / 60))}:{two(left % 60)}
    </span>
  );
}

export default function QuestsPanel() {
  const quests = useStore((s) => s.quests);
  const [flash, setFlash] = useState<string[]>([]);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const ready = QUESTS.filter((q) => questComplete(quests, q));
  const readyReward = ready.reduce((sum, q) => sum + q.reward, 0);
  const claimed = QUESTS.filter((q) => questClaimed(quests, q)).length;
  // The store changes when a period ends, so this is recalculated together with the cards.
  const resetAt = clock(questNextReset(Date.now()));

  function claim(list: Quest[]) {
    const got = list.filter((q) => claimQuest(q.id) > 0).map((q) => q.id);
    if (!got.length) return;
    sfx.win();
    setFlash(got);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash([]), 700);
  }

  return (
    <div className="relative mt-[3rem] overflow-hidden" data-testid="quests-panel">
      <div className="fx-aurora"><div className="fx-orb" /></div>
      <div className="fx-sparkles gold">
        <i /><i /><i /><i /><i /><i /><i /><i />
      </div>
      <div className="relative z-10 grid gap-[1rem] sm:grid-cols-3">
        <Summary label="Выполнено за период">
          <span className="font-sofia text-[2.2rem] font-bold text-white" data-testid="quests-claimed-count">
            {claimed} <span className="text-[1.5rem] text-white/30">/ {QUESTS.length}</span>
          </span>
        </Summary>
        <Summary label="До обновления заданий">
          <ResetTimer />
        </Summary>
        <div className="fx-card relative flex items-center justify-between gap-[1rem] overflow-visible rounded-[0.2rem] border border-white/5 bg-black/25 p-[1.5rem]">
          {flash.length > 0 && (
            <div className="fx-confetti"><i /><i /><i /><i /><i /><i /><i /><i /></div>
          )}
          <div>
            <div className="text-[1.2rem] uppercase tracking-wider text-white/40">К получению · {ready.length}</div>
            <div className="mt-[0.4rem]"><Price value={readyReward} className="text-[2.2rem] text-white" coin="h-[2rem] w-[2rem]" /></div>
          </div>
          <GreenButton disabled={!ready.length} onClick={() => claim(ready)} className="fx-shine h-[4.4rem] px-[1.6rem] text-[1.3rem]" data-testid="quests-claim-all">
            Забрать все
          </GreenButton>
        </div>
      </div>

      <p className="relative z-10 mt-[1.5rem] text-[1.3rem] leading-[1.45] text-white/45">
        Каждое задание можно выполнить один раз за период. Задания обновляются каждые {QUEST_PERIOD_HOURS} часов — в 00:00 и 12:00:
        выполненные снова становятся доступны, а прогресс незавершённых сохраняется. Чем сложнее задание, тем выше награда.
      </p>

      {TIER_ORDER.map((tier) => {
        const list = QUESTS.filter((q) => q.tier === tier);
        const meta = TIERS[tier];
        const doneHere = list.filter((q) => questClaimed(quests, q)).length;
        return (
          <section key={tier} className="relative z-10 mt-[3rem]" aria-label={meta.name}>
            <h2 className="flex flex-wrap items-center gap-x-[1rem] font-oswald text-[2.2rem] font-[500] uppercase text-white">
              <span className="h-[2.2rem] w-[0.4rem] rounded-full" style={{ background: meta.color, boxShadow: `0 0 1rem ${meta.color}` }} aria-hidden="true" />
              <span className="fx-tier-glow" style={{ ["--tier-color" as string]: meta.color, color: meta.color }}>{meta.name}</span>
              <span className="text-[1.4rem] text-white/35">
                {doneHere} / {list.length} · награды {fmtInt(Math.min(...list.map((q) => q.reward)))}–{fmtInt(Math.max(...list.map((q) => q.reward)))}
              </span>
            </h2>
            <div className="mt-[1.4rem] grid gap-[1.2rem] md:grid-cols-2 xl:grid-cols-3">
              {list.map((quest) => (
                <QuestCard key={quest.id} quest={quest} resetAt={resetAt} flashing={flash.includes(quest.id)} onClaim={() => claim([quest])} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function QuestCard({ quest, resetAt, flashing, onClaim }: { quest: Quest; resetAt: string; flashing: boolean; onClaim: () => void }) {
  const quests = useStore((s) => s.quests);
  const claimed = questClaimed(quests, quest);
  const complete = questComplete(quests, quest);
  const progress = claimed ? quest.target : questProgress(quests, quest);
  const total = quests.done[quest.id] ?? 0;
  const color = TIERS[quest.tier].color;
  const percent = Math.floor((progress / quest.target) * 100);

  return (
    <article
      className={cn(
        "fx-card fx-rise relative flex flex-col gap-[1rem] overflow-visible rounded-[0.2rem] border p-[1.6rem] pl-[1.9rem]",
        complete ? "border-[#44C987]/60 bg-[#13432C]/40" : "border-white/5 bg-black/25",
        claimed && "opacity-60",
        flashing && "win-pop"
      )}
      style={{ ["--tier-color" as string]: color, animationDelay: `${0.05 * (quest.target % 10)}s` }}
      data-testid={`quest-${quest.id}`}
      data-state={claimed ? "claimed" : complete ? "complete" : "active"}
    >
      {flashing && (
        <div className="fx-confetti pointer-events-none"><i /><i /><i /><i /><i /><i /><i /><i /></div>
      )}
      <span className="absolute inset-y-0 left-0 w-[0.3rem]" style={{ background: color, boxShadow: `0 0 0.8rem ${color}` }} aria-hidden="true" />
      <div className="flex items-center justify-between gap-[1rem]">
        <span className="fx-tier-glow text-[1.1rem] font-bold uppercase tracking-wider" style={{ ["--tier-color" as string]: color, color }}>{TIERS[quest.tier].name}</span>
        {total > 0 && <span className="text-[1.1rem] text-white/40">Всего выполнено ×{total}</span>}
      </div>
      <h3 className="font-oswald text-[1.9rem] font-[500] uppercase leading-[1.15] text-white">{quest.title}</h3>
      <p className="min-h-[3.6rem] text-[1.3rem] leading-[1.4] text-white/60">{quest.text}</p>
      <div>
        <div className="fx-bar h-[0.8rem] overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={quest.target} aria-valuenow={progress} aria-label={quest.title}>
          <div className="fx-bar-fill h-full rounded-full" style={{ width: `${percent}%`, background: complete || claimed ? "#44C987" : color }} />
        </div>
        <div className="mt-[0.5rem] flex justify-between text-[1.2rem] tabular-nums text-white/50">
          {claimed ? <span>Снова доступно в {resetAt}</span> : <span>{fmtInt(progress)} / {fmtInt(quest.target)}</span>}
          <span>{percent}%</span>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-[1rem] pt-[0.5rem]">
        <div>
          <div className="text-[1.1rem] uppercase tracking-wider text-white/40">Награда</div>
          <Price value={quest.reward} className="text-[2rem] text-[#FFD36B]" coin="h-[1.8rem] w-[1.8rem]" />
        </div>
        <GreenButton disabled={!complete} onClick={onClaim} className="fx-shine h-[4rem] min-w-[13rem] px-[1.6rem] text-[1.3rem]" data-testid={`quest-claim-${quest.id}`}>
          {claimed ? "Выполнено" : complete ? "Забрать" : "В процессе"}
        </GreenButton>
      </div>
    </article>
  );
}

function Summary({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="fx-card rounded-[0.2rem] border border-white/5 bg-black/25 p-[1.5rem]">
      <div className="text-[1.2rem] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-[0.4rem]">{children}</div>
    </div>
  );
}
