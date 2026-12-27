import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Case, DB } from "../lib/data";
import { fmt } from "../lib/data";

const ARMORY_TITLE = "Caser Armory Cases";
const ARMORY = "/cdn/fa/images/cases/armory/";

type Layout = "compact-tall" | "wide" | "compact-weapon" | "compact-short";
type ArmoryEntry = { slug: string; index: number; wide: boolean; badge?: string; pool?: string[] };

// Card art the original uses for its Armory section, in its order (backend ids 151–161).
const pool = (name: string, numbers: number[]) => numbers.map((n) => `${ARMORY}${name}-pool-${String(n).padStart(2, "0")}.webp`);
const ARMORY_ENTRIES: ArmoryEntry[] = [
  { slug: "dr-boom-charm-collection", index: 1, wide: false },
  { slug: "missing-link-community-charm-collection", index: 2, wide: false },
  { slug: "missing-link-charm-collection", index: 3, wide: false },
  { slug: "small-arms-charm-collection", index: 4, wide: false },
  { slug: "spy-tech-collection-skins", index: 5, wide: true, badge: "НОВОЕ!", pool: pool("spy", [1, 2, 4, 6, 7]) },
  { slug: "arabesque-collection-skins", index: 6, wide: true, badge: "НОВОЕ!", pool: pool("arabesque", [1, 2, 3, 5, 6]) },
  { slug: "the-overpass-collection-2024", index: 7, wide: true, pool: pool("overpass", [1, 2, 6]) },
  { slug: "fever", index: 8, wide: false },
  { slug: "auto-racing-stickers", index: 9, wide: false },
  { slug: "fruits-and-veggies-stickers", index: 10, wide: false },
  { slug: "community-sticker-collection2025", index: 11, wide: false },
];

const LAYOUT_SIZE: Record<Layout, string> = {
  "compact-tall": "h-[72.7%] w-[84.8%]",
  wide: "h-[73.5%] w-[75.2%]",
  "compact-weapon": "h-[86.4%] w-[76.9%]",
  "compact-short": "h-[63.6%] w-[84.8%]",
};
const layoutOf = (index: number): Layout => (index <= 4 ? "compact-tall" : index <= 7 ? "wide" : index === 8 ? "compact-weapon" : "compact-short");
const nn = (n: number) => String(n).padStart(2, "0");

function Coin() {
  return <img src="/cdn/fa/icons/general/coin.svg" alt="" />;
}

const CaseCard = memo(function CaseCard({ c }: { c: Case }) {
  const isNew = c.label === "NEW";
  return (
    <a href={`#/case/${c.slug}`} className="case-card" data-testid={`case-card-${c.slug}`}>
      <div className="case-card-body">
        <div className="case-card-image">
          <img src={c.image} alt="" loading="lazy" draggable={false} onError={(e) => { e.currentTarget.src = "/cdn/fa/images/main/testCase.webp"; }} />
        </div>
        <div className="case-card-info">
          <span className="case-card-title">{c.title}</span>
          <span className="case-card-price">{fmt(c.price)}<Coin /></span>
        </div>
      </div>
      {isNew && <div className="case-badges"><span className="case-badge" style={{ backgroundColor: "#3A95C8" }}>NEW</span></div>}
    </a>
  );
});

function ArmoryFrame({ c, entry, children, onEnter, onLeave }: { c: Case; entry: ArmoryEntry; children: React.ReactNode; onEnter?: () => void; onLeave?: () => void }) {
  return (
    <a href={`#/case/${c.slug}`} aria-label={c.title} className="armory-card group" data-testid={`case-card-armory-${c.slug}`} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <img className="armory-bg" src={`${ARMORY}card-bg-${nn(entry.index)}.webp`} alt="" loading="lazy" />
      <div className="armory-name"><img src={`${ARMORY}case-${nn(entry.index)}.webp`} alt="" /><span>{c.title}</span></div>
      {children}
      <div className="armory-price">{fmt(c.price)}<Coin /></div>
      {entry.badge && <div className="armory-badge"><span>{entry.badge}</span></div>}
    </a>
  );
}

function CompactArmory({ c, entry }: { c: Case; entry: ArmoryEntry }) {
  return (
    <article className="col-span-3 h-[22rem] max-lg:col-span-1 max-lg:h-[16rem]">
      <ArmoryFrame c={c} entry={entry}>
        {/* Hover slides the item art away and brings the case in, as on the original. */}
        <div className="armory-track" data-kind="compact">
          <div className="armory-slide"><img className={LAYOUT_SIZE[layoutOf(entry.index)]} src={`${ARMORY}armory-items-${nn(entry.index)}.webp`} alt="" loading="lazy" style={{ filter: "drop-shadow(0 0.5rem 0.5rem rgba(0,0,0,0.55))" }} /></div>
          <div className="armory-slide"><img className="h-[80%] w-[80%]" src={c.image} alt="" loading="lazy" /></div>
        </div>
      </ArmoryFrame>
    </article>
  );
}

function WideArmory({ c, entry, animating, onCycleEnd }: { c: Case; entry: ArmoryEntry; animating: boolean; onCycleEnd: () => void }) {
  const images = entry.pool ?? [];
  const [active, setActive] = useState(0);
  const [next, setNext] = useState(images.length > 1 ? 1 : 0);
  const [hover, setHover] = useState(false);
  const [cycle, setCycle] = useState(0);
  const pick = (exclude: number) => {
    if (images.length < 2) return 0;
    const r = Math.floor(Math.random() * (images.length - 1));
    return r >= exclude ? r + 1 : r;
  };
  return (
    <article className="col-span-4 h-[34rem] max-lg:col-span-2 max-lg:h-[20rem]">
      <ArmoryFrame c={c} entry={entry} onEnter={() => setHover(true)} onLeave={() => setHover(false)}>
        <div
          key={cycle}
          className="armory-track"
          data-kind="wide"
          data-hover={hover || undefined}
          data-slide={!hover && animating ? "" : undefined}
          onAnimationEnd={(e) => {
            if (e.target !== e.currentTarget) return;
            // The next picture becomes the current one and the slider passes to the next card.
            setActive(next);
            setNext(pick(next));
            setCycle((n) => n + 1);
            onCycleEnd();
          }}
        >
          <div className="armory-slide"><img className="h-[95%] w-[95%]" src={images[active]} alt="" style={{ filter: "drop-shadow(0 0.5rem 0.5rem rgba(0,0,0,0.55))" }} /></div>
          <div className="armory-slide">
            {hover ? <img className="h-[80%] w-[80%]" src={c.image} alt="" /> : <img className="h-[95%] w-[95%]" src={images[next]} alt="" style={{ filter: "drop-shadow(0 0.5rem 0.5rem rgba(0,0,0,0.55))" }} />}
          </div>
        </div>
      </ArmoryFrame>
    </article>
  );
}

function ArmorySection({ cases }: { cases: Case[] }) {
  const bySlug = useMemo(() => new Map(cases.map((c) => [c.slug, c])), [cases]);
  const entries = ARMORY_ENTRIES.filter((e) => bySlug.has(e.slug));
  const wide = entries.filter((e) => e.wide).map((e) => e.slug);
  const [turn, setTurn] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = grid.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const current = wide[turn % Math.max(1, wide.length)];
  return (
    <section className="armory" data-testid="cases-armory-section">
      <picture>
        <source media="(max-width: 992px)" srcSet={`${ARMORY}section-texture-mobile.webp`} />
        <img className="armory-texture" src={`${ARMORY}section-texture-desktop.webp`} alt="" />
      </picture>
      <div className="armory-inner">
        <div className="armory-head">
          <span className="font-oswald text-[2.8rem] uppercase">Коллекция Арсенал</span>
          <span className="armory-tag">Armory</span>
        </div>
        <div ref={grid} className="armory-grid">
          {entries.map((entry) =>
            entry.wide ? (
              <WideArmory key={entry.slug} c={bySlug.get(entry.slug)!} entry={entry} animating={visible && current === entry.slug} onCycleEnd={() => setTurn((t) => t + 1)} />
            ) : (
              <CompactArmory key={entry.slug} c={bySlug.get(entry.slug)!} entry={entry} />
            )
          )}
        </div>
      </div>
    </section>
  );
}

export default function CasesPage({ db }: { db: DB }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  // Sections in the original order, each sorted by price; search filters titles.
  const sections = useMemo(
    () =>
      db.sections
        .map((s) => ({
          section: s,
          cases: db.cases.filter((c) => c.section === s.slug && (!query || c.title.toLowerCase().includes(query))).sort((a, b) => a.price - b.price),
        }))
        .filter((g) => g.cases.length),
    [db, query]
  );

  return (
    <div>
      <div className="cases-search flex min-w-0 items-center justify-center px-[2rem] py-[0.7rem] max-lg:px-[1rem] max-lg:py-0" role="search">
        <div className="flex h-[3rem] w-full max-w-[50rem] items-center gap-[1rem] max-lg:h-[3.6rem] max-lg:max-w-none max-lg:gap-[0.5rem]">
          <div className="relative flex h-[3rem] w-[3rem] shrink-0 items-center justify-center rounded-[0.2rem] max-lg:h-[2.6rem] max-lg:w-[2.6rem]">
            <img src={q ? "/cdn/fa/icons/general/searchIconBlueMob.svg" : "/cdn/fa/icons/general/searchIconMob.svg"} alt="" className="h-[2.4rem] w-[2.4rem] max-lg:h-[2.6rem] max-lg:w-[2.6rem]" />
          </div>
          <div className="relative flex h-[3rem] w-full flex-col items-start justify-center gap-[0.2rem] pt-[0.2rem] max-lg:h-full max-lg:gap-0 max-lg:pt-0">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Поиск кейсов"
              placeholder="Поиск..."
              className="w-full border-none bg-transparent font-sofia text-[1.6rem] font-[600] uppercase leading-[1.9rem] text-white outline-none placeholder:font-sofia placeholder:text-[1.6rem] placeholder:font-[600] placeholder:uppercase placeholder:leading-[1.9rem] placeholder:text-white/55 focus:outline-none focus:ring-0 max-lg:font-[400] max-lg:normal-case max-lg:placeholder:font-[400] max-lg:placeholder:normal-case"
            />
            <div className="pointer-events-none absolute bottom-0 left-0 h-[0.1rem] w-full bg-white/15 max-lg:hidden" />
          </div>
        </div>
      </div>

      <div className="animate-page-in cases-sections pb-[2rem]" data-testid="cases-page-sections">
        {sections.length === 0 && (
          <div className="flex items-center justify-center py-[4rem]" data-testid="cases-no-results">
            <span className="font-sofia text-[1.8rem] text-white/60">Кейсы не найдены</span>
          </div>
        )}
        {sections.map(({ section, cases }) =>
          section.name === ARMORY_TITLE && !query ? (
            <ArmorySection key={section.slug} cases={cases} />
          ) : (
            <div key={section.slug} className="cases-section" data-testid={`cases-section-${section.slug}`}>
              <span className="cases-section-title">{section.name === ARMORY_TITLE ? "Коллекция Арсенал" : section.name}</span>
              <div className="cases-grid">
                {cases.map((c) => <CaseCard key={c.slug} c={c} />)}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
