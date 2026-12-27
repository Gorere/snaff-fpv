import { getState } from "./store";

const cache = new Map<string, HTMLAudioElement>();
const silent = () => {};

/** Plays an original sound file and returns a function that stops it. */
function play(file: string, vol = 0.5, loop = false): () => void {
  if (!getState().sound) return silent;
  try {
    let a = cache.get(file);
    if (!a) {
      a = new Audio(`/cdn/fa/sounds/${file}`);
      a.preload = "auto";
      cache.set(file, a);
    }
    const el = a.cloneNode() as HTMLAudioElement;
    el.volume = vol;
    el.loop = loop;
    let stopped = false;
    // Browsers block audio before the first gesture; loops start on the next tap instead.
    const retry = () => {
      if (!stopped) void el.play().catch(silent);
    };
    void el.play().catch(() => {
      if (loop && !stopped) window.addEventListener("pointerdown", retry, { once: true });
    });
    return () => {
      stopped = true;
      window.removeEventListener("pointerdown", retry);
      el.pause();
    };
  } catch {
    return silent;
  }
}

export function preloadSounds(files: string[]) {
  if (typeof Audio === "undefined") return;
  for (const file of files) {
    if (cache.has(file)) continue;
    try {
      const a = new Audio(`/cdn/fa/sounds/${file}`);
      a.preload = "auto";
      cache.set(file, a);
    } catch {
      /* ignore */
    }
  }
}

export const sfx = {
  tick: () => play("Case_Roll_Tick_Slow.m4a", 0.35),
  click: () => play("UI_Notification_Receive.m4a", 0.3),
  open: () => play("Case_Open_KeyUnlock.m4a", 0.5),
  upgradeRoll: (turbo: boolean) => play(turbo ? "Upgrade_Wheel_Roll_Fast.m4a" : "Upgrade_Wheel_Roll_Slow.m4a", 0.45),
  luckyAppear: () => play("LuckyDrop_Appear.m4a", 0.72),
  luckyWin: () => play("LuckyDrop_Win.m4a", 0.83),
  mysteryAmbience: () => play("Mystery_Ambience_Loop.m4a", 0.34, true),
  mysteryProcess: () => play("Mystery_Upgrade_Process.m4a", 0.45, true),
  mysteryReveal: () => play("Mystery_Drop_Reveal.m4a", 0.6),
  mysteryRare: () => play("Mystery_Drop_Rare.m4a", 0.6),
  dropRare: () => play("Case_Drop_Rare.m4a", 0.5),
  // Case page sounds of the original: landing, unlocking, the rolling loop and the two drop stings.
  caseImpact: () => play("Case_Drop_Impact.m4a", 0.45),
  caseUnlock: () => play("Case_Open_KeyUnlock.m4a", 0.5),
  // One-shot like the original (no loop!): the 7.36s track decelerates to the end
  // itself. Looping it made the fast-roll ticks restart during a top drop's slow pull-back.
  caseRoll: () => play("Case_Roll_Tick_Slow.m4a", 0.45, false),
  caseDropCommon: () => play("Case_Drop_Common.m4a", 0.5),
  caseDropRare: () => play("Case_Drop_Rare.m4a", 0.55),
  win: () => play("Upgrade_Win.m4a", 0.75),
  winLowChance: () => play("Upgrade_Win_LowChance.m4a", 0.84),
  bigWin: () => play("LuckyDrop_Win.m4a", 0.6),
  lose: () => play("Case_Drop_Common.m4a", 0.45),
  sell: () => play("UI_Notification_Receive.m4a", 0.4),
};
