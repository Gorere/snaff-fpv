/// <reference types="vite/client" />
import { useEffect, useRef, useState } from "react";

const RUNTIME_URL = "/vendor/spline/runtime.js";
const SCENES = "/cdn/fa/spline/";
const MYSTERY_ASPECT = 290 / 180;

export type SplineObject = {
  name?: string;
  emitEvent(name: string): void;
  color?: string;
  material?: { layers?: { type: string; updateTexture?(data: Uint8Array): Promise<void> }[] };
};
export type SplineApp = {
  load(url: string): Promise<void>;
  setSize(width: number, height: number): void;
  dispose(): void;
  requestRender?(): void;
  getSplineEvents?(): Record<string, Record<string, unknown>> | undefined;
  getAllObjects?(): SplineObject[];
  setPixelRatio?(ratio: number): void;
  findObjectById(id: string): SplineObject | undefined;
  findObjectByName(name: string): SplineObject | undefined;
  pauseGameControls?(): void;
  setGlobalEvents?(enabled: boolean): void;
};
type SplineRuntime = { Application: new (canvas: HTMLCanvasElement, options: object) => SplineApp };

let runtime: Promise<SplineRuntime> | null = null;

/**
 * The runtime is a public ES module, not an application import. Native dynamic
 * import keeps Vite from rewriting it into a source-module request.
 */
const importRuntime = (url: string) =>
  (new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<SplineRuntime>)(url);

export async function loadRuntime() {
  runtime ??= importRuntime(new URL(RUNTIME_URL, window.location.href).href).catch((error) => {
    runtime = null;
    throw error;
  });
  return runtime;
}

/** Plays one of the original's Spline scenes on a canvas sized to its host element. */
function useSpline(file: string, aspect: number | null, onReady: (app: SplineApp) => void) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ready = useRef(onReady);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    ready.current = onReady;
  });

  useEffect(() => {
    const box = host.current;
    const el = canvas.current;
    if (!box || !el) return;
    let app: SplineApp | null = null;
    let gone = false;

    const fit = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (!w || !h) return;
      // A scene with fixed proportions is fitted inside the host; otherwise it fills it.
      const width = Math.round(aspect && w / h > aspect ? h * aspect : w);
      const height = Math.round(aspect ? width / aspect : h);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      app?.setSize(Math.round(width * ratio), Math.round(height * ratio));
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
    };

    loadRuntime()
      .then(({ Application }) => {
        if (gone) return;
        app = new Application(el, { renderMode: "continuous", renderOnDemand: false });
        fit();
        return app.load(SCENES + file).then(() => {
          if (gone || !app) return;
          fit();
          ready.current(app);
        });
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });

    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => {
      gone = true;
      observer.disconnect();
      try {
        app?.dispose();
      } catch {
        /* already released */
      }
    };
  }, [file, aspect]);

  return { host, canvas, failed };
}

export function SmokeVideo({ className }: { className: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    void video.current?.play().catch(() => {});
  }, []);
  return (
    <video
      ref={video}
      className={className}
      src="/cdn/fa/video/mystery-smoke.webm"
      autoPlay
      muted
      loop
      playsInline
      preload="none"
      disablePictureInPicture
      aria-hidden="true"
    />
  );
}

/** The flare the original shows behind a won target, tinted with the item's rarity colour. */
export function WinScene({ color }: { color: string }) {
  const { host, canvas } = useSpline("caser-upgrade-win.splinecode", null, (app) => {
    for (const object of app.getAllObjects?.() ?? []) {
      try {
        object.color = color;
      } catch {
        /* not every object has a colour */
      }
    }
    app.requestRender?.();
  });
  return (
    <div ref={host} className="win-scene" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}

/**
 * The original Mystery scene: skins cycle inside the radar while idle, and each
 * new `tick` plays the reveal (skins vanish, then the flare the prize appears on).
 * Remount it (change `key`) to return to the idle state.
 */
export default function MysteryScene({ tick, revealing }: { tick: number; revealing: boolean }) {
  const trigger = useRef<SplineObject | null>(null);
  const played = useRef(tick);
  const queued = useRef(false);
  const { host, canvas, failed } = useSpline("caser-upgrade-mystery.splinecode", MYSTERY_ASPECT, (app) => {
    const id = Object.keys(app.getSplineEvents?.()?.mouseDown ?? {})[0];
    trigger.current = (id && app.findObjectById(id)) || app.findObjectByName("cicles") || null;
    try {
      app.pauseGameControls?.();
      app.setGlobalEvents?.(false);
    } catch {
      /* optional APIs */
    }
    if (queued.current) {
      queued.current = false;
      trigger.current?.emitEvent("mouseDown");
    }
  });

  useEffect(() => {
    if (tick === played.current) return;
    played.current = tick;
    // The upgrade may start before the scene has finished loading.
    if (trigger.current) trigger.current.emitEvent("mouseDown");
    else queued.current = true;
  }, [tick]);

  return (
    <div ref={host} className="mystery-scene" aria-hidden="true">
      <canvas ref={canvas} hidden={failed} />
      {failed && (
        <div className="mystery-fallback" data-reveal={revealing}>
          <i />
          <i />
          <b>?</b>
        </div>
      )}
    </div>
  );
}
