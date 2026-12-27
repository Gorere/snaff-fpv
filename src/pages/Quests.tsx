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
  const resetAt = clock(questNextReset(Date.now()));

  function claim(list: Quest[]) {
    const got = list.filter((q) => claimQuest(q.id) > 0).map((q) => q.id);
    if (!got.length) return;
    sfx.win();
    setFlash(got);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash([]), 950);
  }

  return (
    <div className="relative mt-[4rem] overflow-hidden" data-testid="quests-panel">
      <div className="fx-aurora"><div className="fx-orb" /></div>

      <div className="relative z-10 grid gap-[1.2rem] sm:grid-cols-3">
        <Summary label="Выполнено за период">
          <span className="font-sofia text-[2.2rem] font-bold text-white" data-testid="quests-claimed-count">
            {claimed} <span className="text-[1.5rem] text-white/30">/ {QUESTS.length}</span>
          </span>
        </Summary>
        <Summary label="До обновления заданий">
          <ResetTimer />
        </Summary>
        <div className="fx-card fx-glass relative flex items-center justify-between gap-[1rem] overflow-visible rounded-[0.4rem] p-[1.6rem]">
          {flash.length > 0 && <div className="fx-confetti"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>}
          <div>
            <div className="text-[1.2rem] uppercase tracking-wider text-white/40">К получению · {ready.length}</div>
            <div className="mt-[0.4rem]"><Price value={readyReward} className="text-[2.2rem] text-white" coin="h-[2rem] w-[2rem]" /></div>
          </div>
          <GreenButton disabled={!ready.length} onClick={() => claim(ready)} className="fx-shine h-[4.6rem] px-[1.8rem] text-[1.4rem]" data-testid="quests-claim-all">
            Забрать все
          </GreenButton>
        </div>
      </div>

      <p className="relative z-10 mt-[2rem] text-[1.3rem] leading-[1.5] text-white/45">
        Каждое задание можно выполнить один раз за период. Задания обновляются каждые {QUEST_PERIOD_HOURS} часов — в 00:00 и 12:00:
        выполненные снова становятся доступны, а прогресс незавершённых сохраняется. Чем сложнее задание, тем выше награда.
      </p>

      {TIER_ORDER.map((tier, ti) => {
        const list = QUESTS.filter((q) => q.tier === tier);
        const meta = TIERS[tier];
        const doneHere = list.filter((q) => questClaimed(quests, q)).length;
        return (
          <section key={tier} className="relative z-10 mt-[3.5rem]" aria-label={meta.name}>
            <h2 className="flex flex-wrap items-center gap-x-[1rem] font-oswald text-[2.4rem] font-[500] uppercase text-white">
              <span className="h-[2.6rem] w-[0.5rem] rounded-full" style={{ background: meta.color, boxShadow: `0 0 1.4rem ${meta.color}` }} aria-hidden="true" />
              <span className="fx-tier-glow" style={{ color: meta.color }}>{meta.name}</span>
              <span className="text-[1.4rem] text-white/35">
                {doneHere} / {list.length} · награды {fmtInt(Math.min(...list.map((q) => q.reward)))}–{fmtInt(Math.max(...list.map((q) => q.reward)))}
              </span>
            </h2>
            <div className="mt-[1.6rem] grid gap-[1.4rem] md:grid-cols-2 xl:grid-cols-3">
              {list.map((quest, qi) => (
                <QuestCard key={quest.id} quest={quest} resetAt={resetAt} flashing={flash.includes(quest.id)} onClaim={() => claim([quest])} index={ti * 10 + qi} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function QuestCard({ quest, resetAt, flashing, onClaim, index }: { quest: Quest; resetAt: string; flashing: boolean; onClaim: () => void; index: number }) {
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
        "fx-card fx-rise fx-glass relative flex flex-col gap-[1.2rem] overflow-visible rounded-[0.4rem] p-[1.8rem] pl-[2.2rem]",
        complete && "border-[#44c987]/50",
        flashing && "win-pop"
      )}
      style={{ ["--bar-color" as string]: color, animationDelay: `${0.06 * (index % 12)}s` }}
      data-testid={`quest-${quest.id}`}
      data-state={claimed ? "claimed" : complete ? "complete" : "active"}
    >
      {flashing && <div className="fx-confetti pointer-events-none"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>}
      <span className="absolute inset-y-0 left-0 w-[0.4rem] rounded-l-[0.4rem]" style={{ background: color, boxShadow: `0 0 1rem ${color}` }} aria-hidden="true" />
      <div className="flex items-center justify-between gap-[1rem]">
        <span className="fx-tier-glow text-[1.1rem] font-bold uppercase tracking-wider" style={{ color }}>{TIERS[quest.tier].name}</span>
        {total > 0 && <span className="text-[1.1rem] text-white/40">Всего ×{total}</span>}
      </div>
      <h3 className="font-oswald text-[2rem] font-[500] uppercase leading-[1.15] text-white">{quest.title}</h3>
      <p className="min-h-[3.6rem] text-[1.3rem] leading-[1.4] text-white/60">{quest.text}</p>
      <div>
        <div className="fx-bar h-[0.9rem] overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={quest.target} aria-valuenow={progress} aria-label={quest.title} style={{ ["--bar-color" as string]: complete || claimed ? "#44c987" : color }}>
          <div className="fx-bar-fill h-full rounded-full" style={{ width: `${percent}%`, background: complete || claimed ? "linear-gradient(90deg,#2a8a55,#6ef0ad)" : color }} />
        </div>
        <div className="mt-[0.6rem] flex justify-between text-[1.2rem] tabular-nums text-white/50">
          {claimed ? <span>Снова доступно в {resetAt}</span> : <span>{fmtInt(progress)} / {fmtInt(quest.target)}</span>}
          <span>{percent}%</span>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-[1rem] pt-[0.6rem]">
        <div>
          <div className="text-[1.1rem] uppercase tracking-wider text-white/40">Награда</div>
          <Price value={quest.reward} className="text-[2rem] text-[#FFD36B]" coin="h-[1.8rem] w-[1.8rem]" />
        </div>
        <GreenButton disabled={!complete} onClick={onClaim} className="fx-shine h-[4.2rem] min-w-[13rem] px-[1.6rem] text-[1.3rem]" data-testid={`quest-claim-${quest.id}`}>
          {claimed ? "Выполнено" : complete ? "Забрать" : "В процессе"}
        </GreenButton>
      </div>
    </article>
  );
}

function Summary({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="fx-card fx-glass rounded-[0.4rem] p-[1.6rem]">
      <div className="text-[1.2rem] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-[0.4rem]">{children}</div>
    </div>
  );
}
