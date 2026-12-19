export type Item = {
  id: string;
  name: string;
  price: number;
  img: string;
  color: string;
};

export type Section = { slug: string; name: string; position: number };

export type Case = {
  slug: string;
  title: string;
  image: string;
  section: string;
  price: number;
  max: number;
  label: string | null;
  opens: number;
  items: string[];
};

export type DB = {
  sections: Section[];
  cases: Case[];
  items: Map<string, Item>;
  allItems: Item[];
  caseBySlug: Map<string, Case>;
};

const STEAM_PREFIX = "https://community.akamai.steamstatic.com/economy/image/";

let dbPromise: Promise<DB> | null = null;

export function loadDB(): Promise<DB> {
  if (!dbPromise) {
    dbPromise = fetch("/data/db.json")
      .then((r) => {
        if (!r.ok) throw new Error(`Case database: ${r.status}`);
        return r.json();
      })
      .then((raw: { sections: Section[]; cases: Case[]; items: [string, string, number, string, string][] }) => {
        const items = new Map<string, Item>();
        for (const [id, name, price, img, color] of raw.items) {
          items.set(id, {
            id,
            name,
            price,
            img: img.startsWith("http") ? img : `${STEAM_PREFIX}${img}/360fx360f`,
            color,
          });
        }
        const allItems = [...items.values()].sort((a, b) => a.price - b.price);
        const cases = raw.cases.map((c) => ({ ...c, image: `/${c.image.replace(/^\//, "")}` }));
        const caseBySlug = new Map(cases.map((c) => [c.slug, c]));
        return { sections: raw.sections, cases, items, allItems, caseBySlug };
      });
  }
  return dbPromise;
}

const EXTERIORS: Record<string, string> = {
  "Factory New": "FN",
  "Minimal Wear": "MW",
  "Field-Tested": "FT",
  "Well-Worn": "WW",
  "Battle-Scarred": "BS",
};

/** Splits "★ StatTrak™ Karambit | Doppler (Factory New)" into readable parts. */
export function parseName(name: string) {
  let rest = name;
  let exterior = "";
  const m = rest.match(/\s\(([^)]+)\)$/);
  if (m && EXTERIORS[m[1]]) {
    exterior = EXTERIORS[m[1]];
    rest = rest.slice(0, m.index);
  }
  const stattrak = rest.includes("StatTrak™");
  const souvenir = rest.startsWith("Souvenir ");
  rest = rest.replace("★ ", "").replace("StatTrak™ ", "").replace(/^Souvenir /, "");
  const [weapon, ...skinParts] = rest.split(" | ");
  const skin = skinParts.join(" | ");
  return { weapon: weapon.trim(), skin: skin.trim(), exterior, stattrak, souvenir };
}

export function fmt(n: number) {
  return n.toLocaleString("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function fmtInt(n: number) {
  return Math.round(n).toLocaleString("ru-RU");
}

// ---------------------------------------------------------------------------
// Drop odds. The original site does not publish its odds, so each case gets a
// log-normal distribution around the case price, tuned so that the expected
// value equals RTP * price. Cheap items drop often, expensive ones rarely.
// ---------------------------------------------------------------------------
const RTP = 0.9;
const SIGMA = 0.9;
const BLEND = 0.02;

const oddsCache = new Map<string, number[]>();

function powerLaw(ratios: number[], rtp: number) {
  const n = ratios.length;
  const expect = (beta: number) => {
    const w = ratios.map((r) => Math.pow(r, -beta));
    const Z = w.reduce((a, b) => a + b, 0) || 1;
    return w.reduce((acc, wi, i) => acc + (wi / Z) * ratios[i], 0);
  };
  if (expect(0) <= rtp) return ratios.map(() => 1 / n);
  let lo = 0;
  let hi = 60;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (expect(mid) > rtp) lo = mid;
    else hi = mid;
  }
  const w = ratios.map((r) => Math.pow(r, -(lo + hi) / 2));
  const Z = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((x) => x / Z);
}

export function caseOdds(c: Case, db: DB): number[] {
  const cached = oddsCache.get(c.slug);
  if (cached) return cached;
  const items = c.items.map((id) => db.items.get(id)!);
  const n = items.length;
  const price = Math.max(c.price, 0.01);
  const ratios = items.map((i) => Math.max(i.price, 0.01) / price);
  const density = (mu: number) => {
    const d2 = ratios.map((r) => {
      const l = Math.log(r);
      return (l - mu) * (l - mu);
    });
    const nearest = Math.min(...d2);
    const w = d2.map((d) => Math.exp(-(d - nearest) / (2 * SIGMA * SIGMA)));
    const Z = w.reduce((a, b) => a + b, 0) || 1;
    return w.map((x) => (1 - BLEND) * (x / Z) + BLEND / n);
  };
  const expectation = (p: number[]) => p.reduce((acc, pi, i) => acc + pi * ratios[i], 0);
  let p: number[];
  if (expectation(density(-12)) >= RTP || expectation(density(12)) <= RTP) {
    p = powerLaw(ratios, RTP);
  } else {
    let lo = -12;
    let hi = 12;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (expectation(density(mid)) < RTP) lo = mid;
      else hi = mid;
    }
    p = density((lo + hi) / 2);
  }
  oddsCache.set(c.slug, p);
  return p;
}

export function rollCase(c: Case, db: DB): Item {
  const p = caseOdds(c, db);
  let r = Math.random();
  for (let i = 0; i < p.length; i++) {
    r -= p[i];
    if (r < 0) return db.items.get(c.items[i])!;
  }
  return db.items.get(c.items[c.items.length - 1])!;
}

// ---------------------------------------------------------------------------
// Upgrade formula taken from the original client:
//   chance = clamp(stake / target * 103, 1, 80)
// ---------------------------------------------------------------------------
export const UPGRADE_MULT = 103;
export const UPGRADE_MAX = 80;
export const UPGRADE_MIN = 1;

export function upgradeChance(stake: number, target: number) {
  if (!(target > 0) || !(stake > 0)) return 0;
  const raw = (stake / target) * UPGRADE_MULT;
  return Math.min(UPGRADE_MAX, Math.max(UPGRADE_MIN, raw));
}

/** The original locks targets whose chance would fall outside 1%..80%. */
export function targetLocked(stake: number, price: number) {
  if (!(stake > 0)) return false;
  const raw = (stake / price) * UPGRADE_MULT;
  return raw < UPGRADE_MIN || raw > UPGRADE_MAX;
}

// Quick-pick buttons of the original: target price as a multiple of the stake.
export const PRESETS = {
  x2: 2,
  x5: 5,
  x10: 10,
  "30%": 1.03 / 0.3,
  "50%": 2.06,
  "75%": 1.03 / 0.75,
} as const;

export type Preset = keyof typeof PRESETS;

/**
 * Price window the original applies for a preset (±5% around the exact price)
 * and the selectable item closest to that exact price, i.e. to the preset's
 * chance. If the window is empty it is widened to reach the nearest item.
 */
export function presetTarget(db: DB, stake: number, preset: Preset) {
  const want = stake * PRESETS[preset];
  let from = Math.round(want * 0.95);
  let to = Math.round(want * 1.05);
  if (from === to) to += 1;
  let item: Item | null = null;
  for (const candidate of db.allItems) {
    if (targetLocked(stake, candidate.price)) continue;
    if (!item || Math.abs(candidate.price - want) < Math.abs(item.price - want)) item = candidate;
  }
  if (item) {
    from = Math.min(from, Math.floor(item.price));
    to = Math.max(to, Math.ceil(item.price));
  }
  return { item, from, to };
}

// ---------------------------------------------------------------------------
// Mystery upgrade. The original decides the prize on its server and does not
// disclose the odds, so the prize is drawn from items worth 0.15x..4x the
// stake, weighted so the average payout matches the cases (RTP).
// ---------------------------------------------------------------------------
export const MYSTERY_MIN = 20;
export const MYSTERY_MAX = 300000;

export function rollMystery(db: DB, stake: number): Item {
  const inBand = db.allItems.filter((i) => i.price >= stake * 0.15 && i.price <= stake * 4);
  const pool =
    inBand.length >= 12
      ? inBand
      : [...db.allItems]
          .sort((a, b) => Math.abs(Math.log(a.price / stake)) - Math.abs(Math.log(b.price / stake)))
          .slice(0, 60);
  const odds = powerLaw(
    pool.map((i) => Math.max(i.price, 0.01) / stake),
    RTP
  );
  let r = Math.random();
  for (let i = 0; i < odds.length; i++) {
    r -= odds[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

// ---------------------------------------------------------------------------
// Shared visuals of the original's item cards.
// ---------------------------------------------------------------------------
export function hexToRgba(hex: string, alpha: number) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Background of opened items and roulette cards: grey radial plate with a rarity glow at the bottom. */
export function rarityBg(color: string) {
  return `linear-gradient(180deg, ${hexToRgba(color, 0)} 60%, ${hexToRgba(color, 0.45)} 100%), radial-gradient(68.29% 68.29% at 50% 50%, #7F7D7D 31.71%, #615B63 100%)`;
}

/** "AK-47 | Redline (Field-Tested)" → { weapon: "AK-47", skin: "Redline" }, as the original splits names. */
export function splitName(name: string) {
  const [weapon, skin = ""] = name.split("|");
  return { weapon: weapon.trim().replace(/^★\s*/, "★ "), skin: skin.trim().replace(/\s*\(.*\)$/, "") };
}
