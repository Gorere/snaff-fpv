import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

const LUCKY_BASE = "/cdn/fa/images/game/lucky-drop/";
const luckyAsset = (file: string) => `${LUCKY_BASE}${file}`;

const NEAR_RAYS = [
  { key: "rayA", src: "rays-near-a.webp" },
  { key: "rayB", src: "rays-near-b.webp" },
  { key: "rayC", src: "rays-near-c.webp" },
  { key: "rayD", src: "rays-near-d.webp" },
  { key: "rayE", src: "rays-near-e.webp" },
] as const;

const ALL_ASSETS = [
  "rays-far.webp",
  "rays-near.webp",
  ...NEAR_RAYS.map((r) => r.src),
  "sector.webp",
  "badge-v2.webp",
  "sector-glow.webp",
];

let preloaded = false;
export function preloadLuckyDropAssets() {
  if (preloaded || typeof Image === "undefined") return;
  preloaded = true;
  for (const file of ALL_ASSETS) {
    const img = new Image();
    img.decoding = "async";
    img.src = luckyAsset(file);
    void img.decode?.().catch(() => {});
  }
}

const EASE_MID = "cubic-bezier(0.5, 0, 0.5, 1)";
const EASE_IO = "ease-in-out";
const blurEm = (v: number) => `blur(${v / 10}em)`;

const SPARKS = [
  { a: 0.0773, b: 0.2995, c: 0.4813, dx: 98.015, dy: 5.398, size: 1.2, light: true },
  { a: 0.0986, b: 0.2731, c: 0.4159, dx: 104.978, dy: 47.252, size: 1.9, light: false },
  { a: 0.094, b: 0.2938, c: 0.4572, dx: 57.294, dy: 67.576, size: 1.5, light: false },
  { a: 0.0859, b: 0.2978, c: 0.4712, dx: 42.686, dy: 72.83, size: 2.5, light: true },
  { a: 0.0867, b: 0.2634, c: 0.4079, dx: 16.596, dy: 119.863, size: 2.1, light: false },
  { a: 0.1038, b: 0.3139, c: 0.4858, dx: 6.082, dy: 95.168, size: 2.5, light: false },
  { a: 0.1011, b: 0.2603, c: 0.3906, dx: -67.279, dy: 141.874, size: 1.2, light: true },
  { a: 0.1201, b: 0.2729, c: 0.3979, dx: -88.19, dy: 52.644, size: 2.2, light: false },
  { a: 0.0893, b: 0.2543, c: 0.3894, dx: -152.487, dy: 38.124, size: 2.3, light: false },
  { a: 0.125, b: 0.3423, c: 0.5201, dx: -132.466, dy: -22.178, size: 2.5, light: true },
  { a: 0.0762, b: 0.306, c: 0.494, dx: -122.191, dy: -20.171, size: 1.9, light: false },
  { a: 0.0751, b: 0.2813, c: 0.45, dx: -120.663, dy: -78.869, size: 2.5, light: false },
  { a: 0.1005, b: 0.3221, c: 0.5034, dx: -62.72, dy: -107.157, size: 2.7, light: true },
  { a: 0.0963, b: 0.3144, c: 0.493, dx: 6.273, dy: -151.702, size: 1.9, light: false },
  { a: 0.0776, b: 0.2971, c: 0.4767, dx: 2.772, dy: -66.259, size: 2, light: false },
  { a: 0.0938, b: 0.284, c: 0.4397, dx: 51.906, dy: -99.731, size: 1.4, light: true },
  { a: 0.1037, b: 0.3003, c: 0.4613, dx: 62.206, dy: -50.961, size: 1.4, light: false },
  { a: 0.1247, b: 0.3398, c: 0.5158, dx: 134.847, dy: -74.644, size: 2.7, light: false },
] as const;

type TrackDef = {
  property: string;
  values: (number | string)[];
  times: number[];
  ease: string | string[];
};

const RAY_SCALE: TrackDef = {
  property: "scale",
  values: [0.1, 0.1, 1.25, 1, 1.06, 0.98],
  times: [0, 0.055, 0.125, 0.275, 0.65, 1],
  ease: ["linear", "ease-out", EASE_IO, EASE_IO, EASE_IO],
};

const rayShimmer = (start: number): TrackDef => ({
  property: "opacity",
  values: [1, 1, 0.35, 1, 0.4, 1, 1],
  times: [0, start, start + 0.125, start + 0.275, start + 0.425, start + 0.575, 1],
  ease: ["linear", EASE_IO, EASE_IO, EASE_IO, EASE_IO, "linear"],
});

const TRACKS: Record<string, TrackDef[]> = {
  sector: [
    {
      property: "opacity",
      values: [0, 0, 1, 1],
      times: [0, 0.0375, 0.175, 1],
      ease: ["linear", "ease-out", "linear"],
    },
  ],
  sectorGlow: [
    {
      property: "opacity",
      values: [0, 0, 28, 12, 20, 10, 16].map((v) => v / 28),
      times: [0, 0.05, 0.175, 0.4, 0.65, 0.875, 1],
      ease: ["linear", "ease-out", EASE_IO, EASE_IO, EASE_IO, EASE_IO],
    },
  ],
  glow: [
    {
      property: "opacity",
      values: [0, 0, 1, 0.7, 1, 0.7, 0.9],
      times: [0, 0.05, 0.075, 0.3, 0.575, 0.825, 1],
      ease: ["linear", EASE_MID, "ease-out", EASE_IO, EASE_IO, EASE_IO],
    },
    {
      property: "scale",
      values: [0.3, 0.3, 1.6, 1, 1.15, 0.95, 1.1],
      times: [0, 0.05, 0.1, 0.3, 0.575, 0.825, 1],
      ease: ["linear", "ease-out", EASE_IO, EASE_IO, EASE_IO, EASE_IO],
    },
  ],
  raysFar: [
    {
      property: "opacity",
      values: [0, 0, 1, 0.6375, 0.85, 0.595, 0.765],
      times: [0, 0.055, 0.0875, 0.275, 0.65, 0.9, 1],
      ease: ["linear", EASE_MID, "ease-out", EASE_IO, EASE_IO, EASE_IO],
    },
    {
      property: "rotate",
      values: ["0deg", "0deg", "-18deg"],
      times: [0, 0.05, 1],
      ease: "linear",
    },
    RAY_SCALE,
  ],
  raysNear: [
    {
      property: "opacity",
      values: [0, 0, 1, 0.75, 1, 0.7, 0.9],
      times: [0, 0.055, 0.0875, 0.275, 0.55, 0.8, 1],
      ease: ["linear", EASE_MID, "ease-out", EASE_IO, EASE_IO, EASE_IO],
    },
    {
      property: "rotate",
      values: ["0deg", "0deg", "25deg"],
      times: [0, 0.05, 1],
      ease: "linear",
    },
    RAY_SCALE,
  ],
  rayA: [rayShimmer(0.15)],
  rayB: [rayShimmer(0.375)],
  rayC: [rayShimmer(0.225)],
  rayD: [
    {
      property: "opacity",
      values: [1, 1, 0.35, 1, 0.4, 1],
      times: [0, 0.45, 0.575, 0.725, 0.875, 1],
      ease: ["linear", EASE_IO, EASE_IO, EASE_IO, EASE_IO],
    },
  ],
  rayE: [rayShimmer(0.3)],
  flash: [
    {
      property: "opacity",
      values: [0, 0, 0.4, 0, 0],
      times: [0, 0.05, 0.125, 0.375, 1],
      ease: ["linear", "ease-out", EASE_IO, "linear"],
    },
    {
      property: "scale",
      values: [0.4, 0.4, 2, 2.6, 2.6],
      times: [0, 0.05, 0.175, 0.375, 1],
      ease: ["linear", "ease-out", "ease-out", "linear"],
    },
  ],
  wave1: [
    {
      property: "opacity",
      values: [0, 0, 0.3, 0, 0],
      times: [0, 0.05, 0.1375, 0.4, 1],
      ease: ["linear", "ease-out", EASE_IO, "linear"],
    },
    {
      property: "scale",
      values: [0.4, 0.4, 3, 3],
      times: [0, 0.05, 0.4, 1],
      ease: ["linear", "ease-out", "linear"],
    },
    {
      property: "filter",
      values: [3, 3, 12, 12].map(blurEm),
      times: [0, 0.05, 0.4, 1],
      ease: ["linear", "ease-out", "linear"],
    },
  ],
  wave2: [
    {
      property: "opacity",
      values: [0, 0, 0.2, 0, 0],
      times: [0, 0.1, 0.1875, 0.425, 1],
      ease: ["linear", "ease-out", EASE_IO, "linear"],
    },
    {
      property: "scale",
      values: [0.4, 0.4, 2.4, 2.4],
      times: [0, 0.1, 0.425, 1],
      ease: ["linear", "ease-out", "linear"],
    },
    {
      property: "filter",
      values: [3, 3, 12, 12].map(blurEm),
      times: [0, 0.1, 0.425, 1],
      ease: ["linear", "ease-out", "linear"],
    },
  ],
  badge: [
    {
      property: "opacity",
      values: [0, 0, 1, 1],
      times: [0, 0.05, 0.1625, 1],
      ease: ["linear", "ease-out", "linear"],
    },
    {
      property: "scale",
      values: [0.55, 0.55, 1.08, 1, 1],
      times: [0, 0.05, 0.1875, 0.35, 1],
      ease: ["linear", "ease-out", EASE_IO, "linear"],
    },
    {
      property: "filter",
      values: ["blur(1em)", "blur(1em)", "blur(0em)", "blur(0em)"],
      times: [0, 0.05, 0.225, 1],
      ease: ["linear", "ease-out", "linear"],
    },
  ],
  ...Object.fromEntries(
    SPARKS.map((sp, idx) => [
      `spark${idx}`,
      [
        {
          property: "opacity",
          values: [0, 0, 1, 0.9, 0, 0],
          times: [0, sp.a, sp.a + 0.05, sp.b, sp.c, 1],
          ease: ["linear", "ease-out", EASE_MID, EASE_IO, "linear"],
        },
        {
          property: "scale",
          values: [1, 1, 0.4, 0.4],
          times: [0, sp.a, sp.c, 1],
          ease: ["linear", "ease-in", "linear"],
        },
        {
          property: "translate",
          values: ["0em 0em", "0em 0em", `${sp.dx / 10}em ${sp.dy / 10}em`, `${sp.dx / 10}em ${sp.dy / 10}em`],
          times: [0, sp.a, sp.c, 1],
          ease: ["linear", "ease-out", "linear"],
        },
      ],
    ])
  ),
};

const WAVE_BG =
  "radial-gradient(circle closest-side, rgb(255 199 74 / 0) 0%, rgb(255 199 74 / 0) 60%, rgb(255 237 184 / 0.55) 82%, rgb(255 199 74 / 0.35) 90%, rgb(255 199 74 / 0) 100%)";

const GLOW_BG =
  "radial-gradient(circle closest-side, rgb(255 242 199) 0%, rgb(255 199 74 / 0.75) 30%, rgb(232 153 31 / 0.25) 65%, rgb(232 153 31 / 0) 100%)";

const FLASH_BG =
  "radial-gradient(circle closest-side, rgb(255 255 255) 0%, rgb(255 242 199 / 0.95) 35%, rgb(255 199 74 / 0.4) 70%, rgb(255 199 74 / 0) 100%)";

function LuckyDropScene({
  visible,
  spinKey,
  exitMs,
  exitEase,
}: {
  visible: boolean;
  spinKey: number;
  exitMs: number;
  exitEase: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const animsRef = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    if (!visible) return;
    const root = rootRef.current;
    if (!root) return;
    animsRef.current.forEach((a) => a.cancel());
    animsRef.current = [];

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.querySelectorAll<HTMLElement>("[data-lucky-track]").forEach((el) => {
      const defs = TRACKS[el.dataset.luckyTrack ?? ""];
      if (!defs) return;
      for (const def of defs) {
        const lastVal = def.values[def.values.length - 1];
        if (reduced) {
          el.style.setProperty(def.property, String(lastVal));
          continue;
        }
        const keyframes: Keyframe[] = [
          ...def.values.map((val, i) => ({
            [def.property]: typeof val === "number" && def.property !== "opacity" ? String(val) : val,
            offset: (4000 * def.times[i]) / 16000,
            easing: Array.isArray(def.ease) ? def.ease[i] ?? "linear" : def.ease,
          })),
          {
            [def.property]: typeof lastVal === "number" && def.property !== "opacity" ? String(lastVal) : lastVal,
            offset: 1,
          },
        ];
        animsRef.current.push(el.animate(keyframes, { duration: 16000, fill: "both" }));
      }
    });
  }, [visible, spinKey]);

  useLayoutEffect(
    () => () => {
      animsRef.current.forEach((a) => a.cancel());
      animsRef.current = [];
    },
    []
  );

  const fadeStyle: CSSProperties = {
    opacity: visible ? 1 : 0,
    transition: visible ? "none" : `opacity ${exitMs}ms ${exitEase}`,
  };

  // Outer wrappers intentionally omit z-index/opacity/isolation so z-[7] sector sits
  // underneath .wheel-inner (z-[8]) while z-[11] rays, sparks and badge sit above it.
  return (
    <div ref={rootRef} className="wheel-lucky" data-testid="upgrade-lucky-drop" aria-hidden="true">
      <div className="wheel-lucky-sector" style={fadeStyle}>
        <img data-lucky-track="sector" src={luckyAsset("sector.webp")} alt="" className="wheel-lucky-sector-img" style={{ opacity: 0 }} draggable={false} />
        <img data-lucky-track="sectorGlow" src={luckyAsset("sector-glow.webp")} alt="" className="wheel-lucky-sector-glow" style={{ opacity: 0 }} draggable={false} />
      </div>

      <div className="wheel-lucky-rays-box">
        <div className="wheel-lucky-fx wheel-lucky-screen" style={fadeStyle}>
          <div data-lucky-track="glow" className="wheel-lucky-glow" style={{ background: GLOW_BG, opacity: 0 }} />
        </div>
        <div className="wheel-lucky-fx wheel-lucky-lighter" style={fadeStyle}>
          <div data-lucky-track="raysFar" className="wheel-lucky-fill" style={{ opacity: 0 }}>
            <img src={luckyAsset("rays-far.webp")} alt="" className="wheel-lucky-rays-far" draggable={false} />
          </div>
        </div>
        <div className="wheel-lucky-fx wheel-lucky-lighter" style={fadeStyle}>
          <div data-lucky-track="raysNear" className="wheel-lucky-fill" style={{ opacity: 0 }}>
            <img src={luckyAsset("rays-near.webp")} alt="" className="wheel-lucky-rays-near" draggable={false} />
            {NEAR_RAYS.map((r) => (
              <img key={r.key} data-lucky-track={r.key} src={luckyAsset(r.src)} alt="" className="wheel-lucky-rays-near" draggable={false} />
            ))}
          </div>
        </div>
        <div className="wheel-lucky-fx" style={fadeStyle}>
          {SPARKS.map((sp, idx) => (
            <div
              key={idx}
              data-lucky-track={`spark${idx}`}
              className="wheel-lucky-spark"
              style={{
                left: `${(180 - sp.size / 2) / 10}em`,
                top: `${(180 - sp.size / 2) / 10}em`,
                width: `${sp.size / 10}em`,
                height: `${sp.size / 10}em`,
                background: sp.light ? "#FFF2C7" : "#FFC74A",
                boxShadow: "0 0 0.3em #FFC74A",
                opacity: 0,
              }}
            />
          ))}
        </div>
        <div className="wheel-lucky-fx wheel-lucky-screen" style={fadeStyle}>
          <div data-lucky-track="flash" className="wheel-lucky-flash" style={{ background: FLASH_BG, opacity: 0 }} />
          <div data-lucky-track="wave1" className="wheel-lucky-wave" style={{ background: WAVE_BG, opacity: 0 }} />
          <div data-lucky-track="wave2" className="wheel-lucky-wave" style={{ background: WAVE_BG, opacity: 0 }} />
        </div>
      </div>

      <div className="wheel-lucky-badge" style={fadeStyle}>
        <img
          data-lucky-track="badge"
          src={luckyAsset("badge-v2.webp")}
          alt=""
          className="wheel-lucky-badge-img"
          style={{ transformOrigin: "50.04% 88.58%", opacity: 0 }}
          draggable={false}
        />
      </div>
    </div>
  );
}

const LuckyDrop = memo(function LuckyDrop({
  shown,
  spinKey = 0,
  exitMs = 1200,
  exitEase = "cubic-bezier(0.16, 1, 0.3, 1)",
}: {
  shown: boolean;
  spinKey?: number;
  exitMs?: number;
  exitEase?: string;
}) {
  const [prevShown, setPrevShown] = useState(shown);
  const [exiting, setExiting] = useState(false);
  const [visible, setVisible] = useState(false);

  if (shown !== prevShown) {
    setPrevShown(shown);
    setExiting(!shown);
    setVisible(false);
  }

  useEffect(() => {
    if (shown) {
      let inner = 0;
      const outer = requestAnimationFrame(() => {
        inner = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(outer);
        cancelAnimationFrame(inner);
      };
    }
    const id = window.setTimeout(() => setExiting(false), exitMs);
    return () => window.clearTimeout(id);
  }, [shown, exitMs]);

  if (!shown && !exiting) return null;
  return <LuckyDropScene visible={visible} spinKey={spinKey} exitMs={exitMs} exitEase={exitEase} />;
});

export default LuckyDrop;
