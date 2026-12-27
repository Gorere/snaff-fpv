import { memo, useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { setState, useStore } from "../lib/store";
import "../top-drop.css";

export const TOP_DROP_MULTIPLIER = 4;
export const CHARGE_MS = 2000;
export const IMPACT_PAUSE_MS = 90;
export const INTRO_MS = 3000;

// Cases that ship a real cinematic video file under /rare-videos/.
export const CINEMATIC_VIDEOS = new Set([
  "doppler", "royal", "emerald", "case-hardened", "black-pearl", "ruby", "sapphire",
  "luxury-gloves", "fade", "oasis", "sunset-club", "premium-cache", "golden-hour",
]);

export const cinematicVideo = (slug: string, mobile = false) =>
  CINEMATIC_VIDEOS.has(slug) ? `/rare-videos/${slug}-${mobile ? "mobile" : "desktop"}.mp4` : undefined;

// Cases whose top drop plays the full-screen intro. Those in CINEMATIC_VIDEOS
// use their shipped video; the rest (collections whose video isn't bundled, and
// the New Year cases) fall back to the local animated intro so the cinematic
// never 404s and skips silently.
export const INTRO_CASES = new Set([
  ...CINEMATIC_VIDEOS,
  "tiger-tooth", "the-st-marc-collection", "the-cobblestone-collection",
  "the-norse-collection", "the-gods-and-monsters-collection",
  "xmas", "frozen", "gingy", "santa", "grinch", "gift", "christmas-lights", "snowflake", "caviar", "champagne",
]);

type Phase = "heat" | "charge" | "impact" | "calm";
type Trail = "embers" | "pull" | "burst" | "drift";

// Distribute motes around the rectangle, independently of the random prize roll.
function particles(kind: Trail, count: number) {
  const fraction = (v: number) => v - Math.floor(v);
  return (
    <div className={`drop-motes drop-${kind}`} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => {
        const i = index + 1;
        const angle = i * 2.4;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        const edge = 1 / Math.max(Math.abs(x), Math.abs(y));
        const depth = fraction(i * 0.75488);
        const speed = fraction(i * 0.56984);
        const ambient = kind === "drift" || kind === "embers";
        const range = (ambient ? 2 : 5) + depth * (ambient ? 4 : 10);
        const reach = (ambient ? 53 : 48) * edge;
        const style = {
          left: `${50 + reach * x}%`,
          top: `${kind === "embers" ? 60 + y * 40 : 50 + reach * y}%`,
          "--dx": `${x * range}em`,
          "--dy": `${ambient ? -range : y * range}em`,
          "--angle": `${angle}rad`,
          "--dot": `${0.095 + speed * 0.15}em`,
          "--lag": `${Math.round(speed * (kind === "burst" ? 145 : kind === "pull" ? 400 : 1050))}ms`,
          "--life": `${Math.round((kind === "drift" ? 1200 : 580) * (1 + depth))}ms`,
        } as CSSProperties;
        return <i key={index} style={style} />;
      })}
    </div>
  );
}

const embers = particles("embers", 28);
const pull = particles("pull", 12);
const burst = particles("burst", 32);
const drift = particles("drift", 30);

export const TopDropEffects = memo(function TopDropEffects({ phase, width }: { phase: Phase; width: number }) {
  const windingUp = phase === "heat" || phase === "charge";
  // A single local unit keeps the label, border, and particle travel in proportion to the prize.
  const style = {
    fontSize: `${width / 230.4}rem`,
    "--charge-time": `${CHARGE_MS}ms`,
  } as CSSProperties;
  return (
    <div className="drop-fx" data-phase={phase} style={style}>
      <div className="drop-aura" />
      <div className="drop-frame"><div className="drop-mesh" /></div>
      {windingUp ? (
        <>
          {embers}
          {phase === "charge" && pull}
        </>
      ) : (
        <>
          {phase === "impact" && (
            <>
              <div className="drop-flare" />
              <div className="drop-ring" />
              <div className="drop-ring drop-ring-after" />
              {burst}
            </>
          )}
          {drift}
          <span className="opened-top-badge" data-testid="opened-item-top-drop">Топ Дроп</span>
        </>
      )}
    </div>
  );
});

/** Original top-drop cinematics, with a local animated fallback for other cases. */
export function TopDropIntro({ image, title, color, videoSrc, onFinish, onSkip }: {
  image: string;
  title: string;
  color: string;
  videoSrc?: string;
  onFinish: () => void;
  onSkip: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const finish = useRef(onFinish);
  const skip = useRef(onSkip);
  finish.current = onFinish;
  skip.current = onSkip;
  const sound = useStore((state) => state.sound);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    const clip = video.current;
    let completed = false;
    const complete = () => {
      if (completed) return;
      completed = true;
      finish.current();
    };
    if (clip && videoSrc) {
      clip.addEventListener("ended", complete);
      clip.addEventListener("error", complete);
      void clip.play().catch(() => {
        // Some mobile browsers allow playback only after muting it.
        clip.muted = true;
        void clip.play().catch(complete);
      });
    }
    return () => {
      clip?.removeEventListener("ended", complete);
      clip?.removeEventListener("error", complete);
      clip?.pause();
      el.close();
    };
  }, [videoSrc]);

  return (
    <dialog
      className="drop-intro"
      ref={dialog}
      aria-label={title}
      data-testid="top-drop-cinematic"
      data-video={videoSrc ? "original" : "fallback"}
      onCancel={(event) => {
        event.preventDefault();
        skip.current();
      }}
      style={{ "--drop-color": color, "--intro-time": `${INTRO_MS}ms` } as CSSProperties}
    >
      {videoSrc ? (
        <video
          ref={video}
          className="drop-intro-cinematic"
          autoPlay
          playsInline
          preload="auto"
          muted={!sound}
          src={videoSrc}
          poster="/cdn/fa/videos/case-bg-poster2.webp"
          aria-label={title}
        />
      ) : (
        <>
          <video muted autoPlay playsInline loop aria-hidden="true" src="/cdn/fa/videos/case-bg-video.webm" poster="/cdn/fa/videos/case-bg-poster2.webp" />
          <div className="drop-intro-shot" aria-hidden="true">
            <div className="drop-intro-light" />
            {embers}
            <img src={image} alt="" />
            <div className="drop-intro-flare" />
          </div>
        </>
      )}
      <div className="drop-intro-controls">
        <button type="button" aria-label="Звук" aria-pressed={sound} onClick={() => setState({ sound: !sound })}>
          <img src="/cdn/fa/icons/general/soundOn.svg" alt="" />
        </button>
        <button type="button" autoFocus onClick={() => skip.current()}>Пропустить</button>
      </div>
    </dialog>
  );
}