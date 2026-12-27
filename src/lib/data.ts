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
const variantArt = new Map<string, { base: string; failed: boolean }>();

// A phase-specific preview can be unavailable even though the same model and
// finish have a Steam preview. Never substitute the actual inventory item.
function indexVariantArt(items: Item[]) {
  const baseArt = new Map<string, string>();
  // Art from verified-working normal (non-custom) items — used as a fallback
  // when a custom skin's own hash 404s on Steam.
  const normalArt = new Map<string, string>();
  for (const item of items) {
    if (!item.img.startsWith(STEAM_PREFIX)) continue;
    const { weapon, skin } = parseName(item.name);
    if (!skin) continue;
    const key = `${weapon}|${skin}`;
    baseArt.set(key, item.img);
    if (!String(item.id).startsWith("9")) normalArt.set(key, item.img);
  }
  for (const item of items) {
    const { weapon, skin } = parseName(item.name);
    // 1) Doppler phase variants → base Doppler art (any source).
    const finish = skin.replace(/(Doppler) (?:Phase [1-4]|Black Pearl|Sapphire|Ruby|Emerald)$/, "$1");
    if (finish !== skin) {
      const base = normalArt.get(`${weapon}|${finish}`) ?? baseArt.get(`${weapon}|${finish}`);
      if (base && base !== item.img) { variantArt.set(item.img, { base, failed: false }); continue; }
    }
    // 2) Custom items: if their hash is unique (no normal item shares it), fall
    //    back to a verified normal image of the same weapon & skin.
    if (String(item.id).startsWith("9")) {
      const base = normalArt.get(`${weapon}|${skin}`);
      if (base && base !== item.img) variantArt.set(item.img, { base, failed: false });
    }
  }
}

export function itemArtUrl(src: string) {
  const preview = variantArt.get(src);
  return preview?.failed ? preview.base : src;
}

export function fallbackArtUrl(src: string) {
  const preview = variantArt.get(src);
  if (preview) preview.failed = true;
  return preview?.base;
}

export function itemArtScale(item: Item) {
  if (itemArtUrl(item.img).includes("pricempire.")) return 0.9;
  return item.name.trimStart().startsWith("\u2605") ? 1.0 : 1.1;
}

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
            img: img.startsWith("http") || img.startsWith("/") ? img : `${STEAM_PREFIX}${img}/360fx360f`,
            color,
          });
        }
        const allItems = [...items.values()].sort((a, b) => a.price - b.price);
        indexVariantArt(allItems);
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

/**
 * The hidden right-Alt opening: a random top drop of the case, i.e. any item worth at
 * least `multiplier` case prices. A case without such items gives one of its three priciest.
 */
/** A case qualifies a drop as "top" at 4× its price; for the priciest cases, where
 *  no skin reaches that multiple, the top tier of the case pool is used instead. */
export function topDropThreshold(c: Case, db: DB, multiplier: number) {
  const prices = c.items.map((id) => db.items.get(id)?.price ?? 0);
  const richest = prices.length ? Math.max(...prices) : 0;
  return Math.min(c.price * multiplier, richest);
}

export function rollTopDrop(c: Case, db: DB, multiplier: number): Item {
  const items = c.items.map((id) => db.items.get(id)!).sort((a, b) => b.price - a.price);
  const threshold = topDropThreshold(c, db, multiplier);
  const top = items.filter((item) => item.price >= threshold);
  const pool = top.length ? top : items.slice(0, 3);
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Case odds adjusted by the shared adaptive RTP meter (90–110%).
 * Above 100% the weights of items above the median price grow a little and the
 * cheap ones shrink; below 100% it is the other way around. At most a gentle
 * nudge: even at the extremes the top items gain roughly ×1.3–1.4 relative
 * weight, so individual drops still feel random.
 */
export function caseOddsAdjusted(c: Case, db: DB, rtp = 100): number[] {
  const base = caseOdds(c, db);
  const bias = (Math.min(110, Math.max(90, rtp)) - 100) / 100;
  if (!bias) return base;
  const prices = c.items.map((id) => Math.max(db.items.get(id)?.price ?? 0.01, 0.01));
  const sorted = [...prices].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 1;
  const alpha = bias * 1.5;
  const w = base.map((p, i) => p * Math.pow(prices[i] / median, alpha));
  const total = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((x) => x / total);
}

export function rollCase(c: Case, db: DB, rtp = 100): Item {
  const p = rtp === 100 ? caseOdds(c, db) : caseOddsAdjusted(c, db, rtp);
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

export function upgradeChance(stake: number, target: number, rtp = 100) {
  if (!(target > 0) || !(stake > 0)) return 0;
  // RTP is a gentle adaptive modifier: 90% => 0.9× chance, 110% => 1.1× chance.
  // Keep the original formula as the base so existing target selection stays intact.
  const raw = (stake / target) * UPGRADE_MULT * Math.min(1.1, Math.max(0.9, rtp / 100));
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
// ---------------------------------------------------------------------------
// Lucky Drop (Golden Zone at the bottom of the Upgrade wheel, as on caser.new).
// Randomly appears on some upgrade spins; if the pointer lands inside the
// golden wedge at 180°, the target upgrades into a higher-priced skin via the
// vertical roulette ("Выше цели · ×...").
// ---------------------------------------------------------------------------
export type SuperDrop = {
  shown: boolean;
  won: boolean;
  item?: Item;
  rouletteItems?: Item[];
};

const LUCKY_DROP_APPEAR_CHANCE = 0.26;

/**
 * `forced` is the hidden right-Alt upgrade: the golden zone always appears and the
 * pointer always lands in it. Without it the odds below are unchanged.
 */
export function rollSuperDrop(db: DB, target: Item, chance: number, betWon: boolean, forced = false): SuperDrop {
  const higher = db.allItems.filter((i) => i.id !== target.id && i.price >= target.price * 1.12);
  // Nothing is worth more than the target: a forced hit still lands in gold and pays the target itself.
  if (higher.length === 0) return { shown: forced, won: forced };

  if (!forced) {
    const shown = Math.random() < LUCKY_DROP_APPEAR_CHANCE;
    if (!shown || !betWon) return { shown, won: false };

    // When chance < 10%, the winning arc sits entirely inside the golden wedge at 180°,
    // so any win with the golden zone active lands in gold; at higher chances, a subset of wins hit gold.
    const hitProb = chance < 10 ? 1 : Math.min(0.55, Math.max(0.26, 14 / chance));
    if (Math.random() >= hitProb) return { shown: true, won: false };
  }

  const inBand = higher.filter((i) => i.price >= target.price * 1.25 && i.price <= target.price * 3.5);
  const prizePool = inBand.length >= 4 ? inBand : higher.slice(0, Math.min(24, higher.length));
  const weights = prizePool.map((i) => Math.pow(Math.max(i.price / target.price, 1.05), -1.6));
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  let r = Math.random() * totalW;
  let prize = prizePool[prizePool.length - 1];
  for (let i = 0; i < prizePool.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      prize = prizePool[i];
      break;
    }
  }

  // Build rouletteItems pool around target..maxTeaser for UpgradeRoulette (indices 14 & 29 use the priciest teaser).
  const maxBandPrice = Math.max(prize.price * 2.4, target.price * 4.8);
  const candidates = higher.filter((i) => i.id !== prize.id && i.price <= maxBandPrice);
  const sourcePool = candidates.length >= 8 ? candidates : higher.filter((i) => i.id !== prize.id);
  const rouletteItems: Item[] = [];
  if (sourcePool.length <= 20) {
    rouletteItems.push(...sourcePool);
  } else {
    const step = (sourcePool.length - 1) / 19;
    for (let k = 0; k < 20; k++) {
      rouletteItems.push(sourcePool[Math.round(k * step)]);
    }
  }
  // Ensure at least one exciting teaser item above the won prize if available in the DB.
  const teasers = higher.filter((i) => i.price > prize.price * 1.15 && i.price <= prize.price * 4);
  if (teasers.length > 0) {
    const teaser = teasers[Math.min(teasers.length - 1, Math.floor(teasers.length * 0.65))];
    if (!rouletteItems.some((x) => x.id === teaser.id)) rouletteItems.push(teaser);
  }
  if (rouletteItems.length === 0) rouletteItems.push(target);

  return { shown: true, won: true, item: prize, rouletteItems };
}

export const MYSTERY_MIN = 20;
export const MYSTERY_MAX = 300000;

export function rollMystery(db: DB, stake: number, rtp = 100): Item {
  const inBand = db.allItems.filter((i) => i.price >= stake * 0.15 && i.price <= stake * 4);
  const pool =
    inBand.length >= 12
      ? inBand
      : [...db.allItems]
          .sort((a, b) => Math.abs(Math.log(a.price / stake)) - Math.abs(Math.log(b.price / stake)))
          .slice(0, 60);
  // The shared RTP meter shifts the expected payout by at most ±10%.
  const odds = powerLaw(
    pool.map((i) => Math.max(i.price, 0.01) / stake),
    RTP * Math.min(1.1, Math.max(0.9, rtp / 100))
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
