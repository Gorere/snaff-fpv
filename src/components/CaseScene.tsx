import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { loadRuntime } from "./MysteryScene";
import type { SplineApp, SplineObject } from "./MysteryScene";

const SCENE_URL = "/cdn/fa/spline/caser-case.splinecode";
// Objects of the original scene: the case whose texture shows the case art, its light and shadow.
const TEXTURED = new Set(["casepng", "caselight"]);
const MOVING = ["Case", "Caselight", "Shadow", "Casepng"];
const TRIGGERS = ["Case", "Caselight", "Shadow"];

type Positioned = SplineObject & { position?: { x: number; y: number; z: number } };

export type CaseSceneHandle = {
  isReady(): boolean;
  /** Plays the original "case opens" animation (the lid pops and the case flies up). */
  playOpenEffect(): void;
};

const imageBytes = new Map<string, Promise<Uint8Array | null>>();
function fetchBytes(url: string) {
  let bytes = imageBytes.get(url);
  if (!bytes) {
    bytes = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b) => (b ? new Uint8Array(b) : null))
      .catch(() => null);
    imageBytes.set(url, bytes);
  }
  return bytes;
}

/**
 * The 3D case of the original case page, with the case art painted on it.
 * Without WebGL it falls back to the flat case image.
 */
const CaseScene = forwardRef<CaseSceneHandle, { image: string; mobile: boolean; hidden: boolean }>(function CaseScene({ image, mobile, hidden }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const app = useRef<SplineApp | null>(null);
  const start = useRef<Map<string, { x: number; y: number; z: number }> | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fallbackOpen, setFallbackOpen] = useState(0);
  const renderUntil = useRef(0);
  const frame = useRef(0);

  // Like the original, the scene renders on demand: only while it animates, then the last frame stays.
  const animateFor = (ms: number) => {
    renderUntil.current = Math.max(renderUntil.current, performance.now() + ms);
    if (frame.current) return;
    const tick = () => {
      try {
        app.current?.requestRender?.();
      } catch {
        /* disposed */
      }
      frame.current = performance.now() < renderUntil.current ? requestAnimationFrame(tick) : 0;
    };
    frame.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const box = host.current;
    const el = canvas.current;
    if (!box || !el) return;
    let gone = false;

    // Same framing as the original: a 16:9 canvas 1.6x (2.8x on phones) larger than the fitted box.
    const fit = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (!w || !h) return;
      const zoom = mobile ? 2.8 : 1.6;
      const f = Math.min(h, w / (16 / 9));
      const height = Math.round(f * zoom);
      const width = Math.round((16 / 9) * f * zoom);
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
      try {
        app.current?.setPixelRatio?.(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
      } catch {
        /* optional */
      }
      app.current?.setSize(width, height);
      animateFor(100);
    };

    loadRuntime()
      .then(async ({ Application }) => {
        if (gone) return;
        const instance = new Application(el, { renderMode: "manual" });
        app.current = instance;
        fit();
        await instance.load(SCENE_URL);
        const bytes = await fetchBytes(image);
        if (gone) return;
        if (bytes) {
          for (const object of instance.getAllObjects?.() ?? []) {
            if (!TEXTURED.has((object.name ?? "").toLowerCase())) continue;
            for (const layer of object.material?.layers ?? []) {
              if (layer.type === "texture") await layer.updateTexture?.(bytes).catch(() => {});
            }
          }
        }
        fit();
        // The scene's own "start" animation drops the case in.
        animateFor(5000);
        if (!gone) setReady(true);
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });

    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => {
      gone = true;
      observer.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      try {
        app.current?.dispose();
      } catch {
        /* already released */
      }
      app.current = null;
    };
  }, [image, mobile]);

  useImperativeHandle(ref, () => ({
    isReady: () => failed || (ready && !!app.current),
    playOpenEffect: () => {
      const scene = app.current;
      if (!scene || failed || !ready) {
        setFallbackOpen((n) => n + 1);
        return;
      }
      // Put the case back where it started, then replay the scene's click animation.
      const find = (name: string) => scene.findObjectByName(name) as Positioned | undefined;
      if (!start.current) {
        start.current = new Map();
        for (const name of MOVING) {
          const p = find(name)?.position;
          if (p) start.current.set(name, { x: p.x, y: p.y, z: p.z });
        }
      } else {
        for (const [name, p] of start.current) {
          const object = find(name);
          if (object?.position) Object.assign(object.position, p);
        }
      }
      let ids: string[] = [];
      try {
        ids = Object.keys(scene.getSplineEvents?.()?.mouseDown ?? {});
      } catch {
        /* events unavailable */
      }
      const targets = ids.length ? ids.map((id) => scene.findObjectById(id)) : TRIGGERS.map(find);
      for (const target of targets) {
        try {
          target?.emitEvent("mouseDown");
        } catch {
          /* ignore */
        }
      }
      animateFor(5000);
    },
  }), [failed, ready]);

  return (
    <div ref={host} className="case-scene" data-hidden={hidden || undefined} aria-hidden="true">
      <canvas ref={canvas} className="case-scene-canvas" data-ready={ready || undefined} hidden={failed} />
      {(failed || !ready) && <img key={fallbackOpen} src={image} alt="" className="case-scene-fallback" data-open={fallbackOpen > 0 || undefined} />}
    </div>
  );
});

export default CaseScene;
