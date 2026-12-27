import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, ImgHTMLAttributes } from "react";
import type { DB, Item } from "../lib/data";
import { fallbackArtUrl, fmt, fmtInt, itemArtUrl, parseName, rollCase } from "../lib/data";
import { claimableCount } from "../lib/quests";
import { pushDrop, useFeed, useStore } from "../lib/store";
import type { Drop } from "../lib/store";
import { cn } from "../utils/cn";
import { hexA } from "./ui-helpers";
import ProfileMenu from "./ProfileMenu";
import RtpBadge from "./RtpBadge";

export function navigate(path: string) {
  window.location.hash = path;
}

/* ------------------------------------------------------------------ */
/*  Coin + Price (оригинальная иконка coin.svg)                        */
/* ------------------------------------------------------------------ */
export function Coin({ className }: { className?: string }) {
  return <img src="/cdn/fa/icons/general/coin.svg" alt="" className={cn("pointer-events-none inline-block size-[1.6rem] shrink-0", className)} draggable={false} />;
}

export function Price({ value, className, coin = "h-[1.4rem] w-[1.4rem]" }: { value: number; className?: string; coin?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-[0.5rem] font-bold tabular-nums", className)}>
      {fmt(value)}
      <Coin className={coin} />
    </span>
  );
}

const MISSING_ITEM = "/cdn/fa/images/items/emptyModalItem.webp";

export function fallbackItemImage(img: HTMLImageElement) {
  const src = img.getAttribute("src");
  if (src && src !== MISSING_ITEM) img.src = fallbackArtUrl(src) ?? MISSING_ITEM;
}

export function preloadItemImage(item: Item) {
  const img = new Image();
  img.onerror = () => fallbackItemImage(img);
  img.src = itemArtUrl(item.img);
}

export function ItemImage({ alt = "", src, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  return <img {...props} src={src && itemArtUrl(src)} alt={alt} draggable={false} onError={(event) => fallbackItemImage(event.currentTarget)} />;
}

/* ------------------------------------------------------------------ */
/*  Зелёная кнопка как в оригинале (buttonBg + buttonNet overlays)     */
/* ------------------------------------------------------------------ */
export function GreenButton({
  children,
  className,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled}
      className={cn(
        "custom-transition relative z-[1] flex items-center justify-center gap-[1rem] overflow-hidden rounded-[0.2rem] border-[0.1rem] border-solid px-[2rem] font-bold uppercase",
        disabled
          ? "cursor-not-allowed border-white/15 bg-[#4B4B4F] text-white/40 shadow-[inset_0_0_1.66rem_rgba(125,125,125,0.45)]"
          : "border-[#44C987] bg-[#13432C] text-[#44C987] shadow-[inset_0_0_1.66rem_rgba(68,201,135,0.45)] hover:bg-[#1D5A3A] hover:shadow-[inset_0_0_1.66rem_rgba(68,201,135,0.65)]",
        className
      )}
    >
      <img
        src="/cdn/fa/images/general/buttonBg.webp"
        alt=""
        className={cn("pointer-events-none absolute left-[-32.65rem] top-[-35.55rem] z-0 max-h-[75.5rem] max-w-[75.5rem]", disabled && "grayscale")}
      />
      <img
        src="/cdn/fa/icons/general/buttonNet.svg"
        alt=""
        className={cn("pointer-events-none absolute left-[-5.9rem] top-[-6.52rem] z-0 max-h-[17.4rem] max-w-[20.3rem]", disabled && "grayscale")}
      />
      {disabled && <span className="pointer-events-none absolute inset-0 bg-black/20" aria-hidden="true" />}
      <span className="relative z-[2] flex items-center justify-center gap-[1rem]">{children}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Онлайн-счётчик                                                     */
/* ------------------------------------------------------------------ */
function useOnline() {
  const [n, setN] = useState(3847);
  useEffect(() => {
    const t = setInterval(() => setN((v) => Math.max(3600, Math.min(4100, v + Math.round((Math.random() - 0.48) * 14)))), 2000);
    return () => clearInterval(t);
  }, []);
  return n;
}

export function OnlineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 28 28" fill="none" aria-hidden>
      <path
        d="M13.998 9.9209C15.3785 9.92116 16.498 11.0403 16.498 12.4209C16.4979 13.4448 15.8813 14.3235 15 14.71V26H13V14.7119C12.1162 14.3266 11.4981 13.4466 11.498 12.4209C11.498 11.0402 12.6173 9.9209 13.998 9.9209Z"
        fill="currentColor"
      />
      <path
        d="M9.74278 16.728C8.90367 15.8889 8.33222 14.8198 8.10071 13.6559C7.8692 12.492 7.98802 11.2856 8.44215 10.1893C8.89627 9.09289 9.66531 8.15582 10.652 7.49653C11.6387 6.83725 12.7987 6.48535 13.9854 6.48535C15.1721 6.48535 16.3321 6.83725 17.3188 7.49653C18.3055 8.15582 19.0746 9.09289 19.5287 10.1893C19.9828 11.2856 20.1016 12.492 19.8701 13.6559C19.6386 14.8198 19.0672 15.8889 18.2281 16.728"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M7.21757 19.1531C5.88897 17.8245 4.98419 16.1317 4.61763 14.2889C4.25107 12.4461 4.4392 10.536 5.15823 8.80005C5.87727 7.06416 7.0949 5.58046 8.65717 4.53659C10.2194 3.49271 12.0562 2.93555 13.9351 2.93555C15.814 2.93555 17.6507 3.49271 19.213 4.53659C20.7753 5.58046 21.9929 7.06416 22.7119 8.80005C23.431 10.536 23.6191 12.4461 23.2525 14.2889C22.886 16.1317 21.9812 17.8245 20.6526 19.1531"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Шапка                                                              */
/* ------------------------------------------------------------------ */
const NAV = [
  { path: "/inventory", key: "inventory", label: "Инвентарь" },
  { path: "/cases", key: "cases", label: "Кейсы" },
  { path: "/", key: "upgrades", label: "Апгрейды" },
  { path: "/rewards", key: "rewards", label: "Награды" },
];

export function Header({ route }: { route: string }) {
  const balance = useStore((s) => s.balance);
  const questsReady = useStore((s) => claimableCount(s.quests));
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const active = (p: string) =>
    route === p || (p === "/cases" && route.startsWith("/case/")) || (p === "/" && /^\/upgrades?$/.test(route));

  useEffect(() => {
    setMenu(false);
  }, [route]);

  useEffect(() => {
    if (!menu) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [menu]);

  return (
    <header className="site-header">
        <div className="site-header-bar relative z-[1] flex shrink-0 items-center justify-between px-[2rem] backdrop-blur-[2rem] max-lg:gap-[0.6rem] max-lg:pl-[0.5rem] max-lg:pr-[1rem]">
          <a href="#/" className="relative z-[1] flex items-center" aria-label="Кейсер, симулятор">
            <img src="/cdn/fa/icons/header/logo_text_ru.webp" alt="Кейсер" className="pointer-events-none h-[4.825rem] w-auto object-contain max-lg:h-[3.6rem] max-lg:max-w-[11.875rem]" fetchPriority="high" />
            <span className="ml-[0.7rem] self-end pb-[0.3rem] text-[0.9rem] font-bold uppercase tracking-wider text-white/60 max-lg:hidden">Симулятор</span>
          </a>

          <nav className="absolute left-1/2 z-[1] flex -translate-x-1/2 items-center gap-[3rem] max-lg:hidden" aria-label="Навигация">
            {NAV.map((n, i) => (
              <span key={n.key} className="flex items-center gap-[3rem]">
                <a
                  href={`#${n.path}`}
                  aria-current={active(n.path) ? "page" : undefined}
                  className={cn(
                    "custom-transition relative z-[1] flex h-[3.6rem] w-[12rem] items-center justify-center font-oswald text-[2.4rem] font-[400] uppercase leading-[3.6rem]",
                    active(n.path) ? "text-[#83D8FF]" : "text-white hover:text-[#BFFFFF]"
                  )}
                >
                  {n.label}
                  {active(n.path) && (
                    <img src="/cdn/fa/icons/header/activeState.webp" alt="" className="pointer-events-none absolute max-h-[7.1rem] max-w-[36rem]" />
                  )}
                </a>
                {i < NAV.length - 1 && <div className="h-[3rem] w-[0.2rem] bg-white/50" />}
              </span>
            ))}
          </nav>

          <div className="relative z-[1] flex items-center gap-[1rem] max-lg:gap-[0.6rem]">
            <RtpBadge />
            <div className="flex h-[3rem] items-center gap-[0.5rem] border-y border-transparent bg-linear-to-l from-black/45 to-transparent pl-[2rem] pr-[0.4rem] max-lg:pl-[0.7rem]" style={{ borderImage: "linear-gradient(270deg, #44c987, transparent) 1" }} title="Виртуальный баланс">
              <Coin className="h-[2.4rem] w-[2.4rem] max-lg:h-[1.6rem] max-lg:w-[1.6rem]" />
              <span className="font-oswald text-[2rem] tabular-nums text-white max-lg:text-[1.6rem]" data-testid="wallet-balance">{fmt(balance)}</span>
              <a
                href={questsReady > 0 ? "#/clicker?tab=quests" : "#/clicker"}
                aria-label={questsReady > 0 ? `Заработать баланс: заданий к получению — ${questsReady}` : "Заработать баланс в кликере"}
                title={questsReady > 0 ? `Заданий к получению: ${questsReady}` : "Кликер: +5 ₽ за клик, а ещё задания с наградами"}
                className="custom-transition relative flex h-[2.8rem] w-[2.8rem] items-center justify-center hover:bg-[#44c987]/20"
                data-testid="wallet-earn-link"
              >
                <img src="/cdn/fa/icons/header/plusIcon.svg" alt="" className="pointer-events-none h-[2.4rem] w-[2.4rem] max-lg:h-[2rem] max-lg:w-[2rem]" />
                {questsReady > 0 && (
                  <span className="pointer-events-none absolute -right-[0.4rem] -top-[0.6rem] grid h-[1.7rem] min-w-[1.7rem] place-items-center rounded-full bg-[#FFAE39] px-[0.4rem] font-sofia text-[1.1rem] font-bold leading-none text-[#2a1500]" data-testid="wallet-quests-dot">{questsReady}</span>
                )}
              </a>
            </div>
            <ProfileMenu />
            <button ref={menuButton} type="button" aria-label={menu ? "Закрыть меню" : "Открыть меню"} aria-expanded={menu} aria-controls={menu ? "site-mobile-menu" : undefined} onClick={() => setMenu((v) => !v)} className="relative flex h-[3.2rem] w-[3.2rem] flex-col items-center justify-center gap-[0.3rem] lg:hidden">
              <span className={cn("block h-[0.2rem] w-[2.2rem] origin-center rounded-full bg-white transition-all duration-300", menu && "translate-y-[0.5rem] rotate-45")} />
              <span className={cn("block h-[0.2rem] w-[2.2rem] rounded-full bg-white transition-all duration-300", menu && "opacity-0")} />
              <span className={cn("block h-[0.2rem] w-[2.2rem] origin-center rounded-full bg-white transition-all duration-300", menu && "-translate-y-[0.5rem] -rotate-45")} />
            </button>
          </div>

          <img src="/cdn/fa/images/header/headerBG.webp" alt="" className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover" fetchPriority="high" />
        </div>

      {menu && (
        <div className="site-drawer lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMenu(false)} />
          <nav id="site-mobile-menu" aria-label="Мобильная навигация" className="absolute right-0 top-0 flex h-full w-[26rem] flex-col gap-[0.5rem] overflow-y-auto bg-[#1c2026] p-[2rem] shadow-2xl">
          {NAV.map((n) => (
            <a
              key={n.key}
              href={`#${n.path}`}
              onClick={() => setMenu(false)}
              aria-current={active(n.path) ? "page" : undefined}
              className={cn(
                "rounded-[0.4rem] px-[1.5rem] py-[1.2rem] font-oswald text-[2rem] uppercase",
                active(n.path) ? "bg-white/10 text-[#83D8FF]" : "text-white/80"
              )}
            >
              {n.label}
            </a>
          ))}
          <a href="#/clicker" onClick={() => setMenu(false)} className="rounded-[0.4rem] bg-[#44C987]/15 px-[1.5rem] py-[1.2rem] font-oswald text-[2rem] uppercase text-[#44C987]">
            + Заработать баланс
          </a>
          <span className="mt-auto text-[1.3rem] text-white/60">Фанатский симулятор. Без реальных денег.</span>
          </nav>
        </div>
      )}
    </header>
  );
}

/* ------------------------------------------------------------------ */
/*  Live-лента дропов (левый сайдбар)                                  */
/* ------------------------------------------------------------------ */
const NICKS = [
  "s1mple_fan", "Kirill2009", "ez4ence", "dima_awp", "ПРО100", "x0rn", "LuckyBoy", "kozak", "noname", "m0nesy_jr",
  "Vlad", "artem.exe", "GOD_OF_AK", "zxc", "ludoman", "фармер", "Malder", "Sanya", "pudge", "ivan_cs", "TOXIC",
  "Олег", "nik1ta", "KennyS", "headshot", "сашка", "rush_b", "Sh1ro_fan", "donk_fan", "Jame",
];

export function useFakeFeed(db: DB | null) {
  useEffect(() => {
    if (!db) return;
    let t = 0;
    const tick = () => {
      const pool = db.cases;
      let c = pool[Math.floor(Math.random() * pool.length)];
      if (c.price > 3000 && Math.random() < 0.8) c = pool[Math.floor(Math.random() * pool.length)];
      const item = rollCase(c, db);
      pushDrop({
        itemId: item.id,
        caseSlug: c.slug,
        nick: NICKS[Math.floor(Math.random() * NICKS.length)],
        source: Math.random() < 0.15 ? "upgrade" : "case",
      });
      t = window.setTimeout(tick, 1400 + Math.random() * 2800);
    };
    for (let i = 0; i < 12; i++) {
      const c = db.cases[Math.floor(Math.random() * db.cases.length)];
      pushDrop({ itemId: rollCase(c, db).id, caseSlug: c.slug, nick: NICKS[i % NICKS.length], source: "case" });
    }
    tick();
    return () => clearTimeout(t);
  }, [db]);
}

export function LiveDrop({ db }: { db: DB }) {
  const feed = useFeed();
  const online = useOnline();
  const [tab, setTab] = useState<"all" | "hot">("all");
  const rows = tab === "all" ? feed : feed.filter((d) => (db.items.get(d.itemId)?.price ?? 0) >= 3000);
  // Drops present when the feed first renders do not slide in; later ones do, as on the original.
  const initialKeys = useRef<Set<string>>(new Set(feed.map((d) => d.key)));
  const desktopList = useRef<HTMLDivElement>(null);
  const mobileList = useRef<HTMLDivElement>(null);
  useFlip(desktopList, rows);
  useFlip(mobileList, rows);

  const tabButtons = ([{ id: "all", label: "Все дропы" }, { id: "hot", label: "Горячие дропы" }] as const).map(({ id, label }) => (
    <button key={id} type="button" aria-label={label} aria-pressed={tab === id} onClick={() => setTab(id)} className={cn("flex min-h-0 flex-1 items-center justify-center rounded-[0.1rem] transition-colors", tab === id ? "bg-[#83d8ff]/20" : "hover:bg-white/5")}>
      <img src={`/cdn/fa/icons/liveDrop/${id}${tab === id ? "Blue" : "Gray"}.svg`} alt="" className="pointer-events-none size-[2.4rem] max-lg:size-[1.826rem]" />
    </button>
  ));

  const row = (d: (typeof feed)[number], compact = false) => {
    const item = db.items.get(d.itemId);
    if (!item) return null;
    return <LiveDropItem key={d.key} drop={d} item={item} compact={compact} fresh={!initialKeys.current.has(d.key)} />;
  };

  return (
    <>
      {/* desktop sidebar */}
      <aside className="live-sidebar fixed bottom-0 left-0 z-30 flex shrink-0 flex-col max-lg:hidden" aria-label="Симулированная лента дропов">
        <div className="relative isolate flex min-h-0 w-full flex-1 flex-col overflow-hidden">
          <div className="pointer-events-none absolute inset-0 z-0 bg-[rgba(0,0,0,0.01)] backdrop-blur-[0.75rem]" />
          <div className="relative z-[1] flex min-h-0 w-full flex-1 flex-col">
            <div className="flex h-[5.2rem] w-full shrink-0 items-center justify-between border-y border-white/10 bg-black/45 p-[2rem]" title="Виртуальный онлайн">
              <span className="shrink-0 font-sofia text-[2rem] font-[500] uppercase leading-[2.4rem] text-white opacity-50">Online</span>
              <div className="flex h-[2.8rem] items-center gap-[0.5rem]">
                <OnlineIcon className="h-[2.8rem] w-[2.8rem] shrink-0 text-[#83D8FF]" />
                <span className="inline-block min-w-[7ch] text-left font-sofia text-[2rem] font-[700] tabular-nums leading-[2.4rem] text-white">
                  {fmtInt(online)}
                </span>
              </div>
            </div>
            <div className="flex h-[5.2rem] w-full shrink-0 bg-black/45 shadow-[0_0.5rem_1rem_rgba(0,0,0,0.15)]">
              {tabButtons}
            </div>
            <div
              className="no-scrollbar relative z-[2] flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-black/20 bg-no-repeat pb-[0.5rem]"
              style={{ backgroundImage: "url(/cdn/fa/images/liveDrop/overlay.webp)", backgroundSize: "100% 100%" }}
            >
              <div ref={desktopList} className="flex flex-col" data-testid="live-drop-list">{rows.map((drop) => row(drop))}</div>
            </div>
            <a href="https://t.me/casebattleart" target="_blank" rel="noreferrer" aria-label="Telegram оригинального проекта" className="flex h-[5.2rem] shrink-0 items-center justify-center bg-black/45 hover:bg-white/5">
              <img src="/cdn/fa/icons/socials/telegramIcon.svg" alt="Telegram" className="h-[2.3rem] w-[2.8rem]" />
            </a>
          </div>
        </div>
      </aside>

      <aside className="live-mobile fixed inset-x-0 z-30 flex h-[7rem] border-b border-white/10 bg-[#707880] lg:hidden" aria-label="Симулированная лента дропов">
        <div className="flex w-[3.652rem] shrink-0 flex-col bg-black/35 p-[0.152rem]">{tabButtons}</div>
        <div ref={mobileList} className="no-scrollbar flex min-w-0 flex-1 overflow-x-auto bg-black/20">{rows.slice(0, 12).map((drop) => row(drop, true))}</div>
      </aside>
    </>
  );
}


/* ------------------------------------------------------------------ */
/*  Live drop item and animations, ported from the original            */
/* ------------------------------------------------------------------ */
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Existing drops glide to their new place when a drop is added (FLIP, 560 ms). */
function useFlip(list: React.RefObject<HTMLDivElement | null>, deps: unknown) {
  const last = useRef<Map<string, { left: number; top: number }>>(new Map());
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const nodes = [...el.querySelectorAll<HTMLElement>("[data-live-drop-id]")];
    const now = new Map(nodes.map((n) => [n.dataset.liveDropId!, { left: n.offsetLeft, top: n.offsetTop }]));
    if (!reducedMotion()) {
      for (const node of nodes) {
        const before = last.current.get(node.dataset.liveDropId!);
        const after = now.get(node.dataset.liveDropId!)!;
        if (!before) continue;
        const x = before.left - after.left;
        const y = before.top - after.top;
        if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) {
          node.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "translate(0, 0)" }], { duration: 560, easing: "cubic-bezier(0.22, 0.99, 0.36, 1)" });
        }
      }
    }
    last.current = now;
  }, [list, deps]);
}

function LiveDropItem({ drop, item, compact, fresh }: { drop: Drop; item: Item; compact: boolean; fresh: boolean }) {
  const row = useRef<HTMLAnchorElement>(null);
  const [title, subtitle = ""] = item.name.split("|").map((part) => part.trim().replace(/^\((.*)\)$/, "$1"));
  useLayoutEffect(() => {
    const el = row.current;
    if (!fresh || !el || reducedMotion()) return;
    // The original's slide-in with a small bounce.
    const animation = el.animate(
      [
        { transform: "translateX(-2.8rem)", opacity: 0, offset: 0 },
        { transform: "translateX(0)", opacity: 1, offset: 0.72 },
        { transform: "translateX(0.55rem)", opacity: 1, offset: 0.82 },
        { transform: "translateX(-0.22rem)", opacity: 1, offset: 0.9 },
        { transform: "translateX(0.1rem)", opacity: 1, offset: 0.96 },
        { transform: "translateX(0)", opacity: 1, offset: 1 },
      ],
      { duration: 920, easing: "cubic-bezier(0.25, 0.82, 0.3, 1)", fill: "both" }
    );
    return () => animation.cancel();
  }, [fresh]);
  const picture = (
    <div className={cn("relative h-[7rem] min-h-[7rem] w-[9.4rem] shrink-0", compact && "w-full")}>
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden px-[0.3rem]">
        <div className="absolute inset-0 z-0 bg-[linear-gradient(180deg,#454645_0%,#939393_100%)]" />
        <div className="absolute bottom-0 left-0 z-[2] h-[0.4rem] w-full" style={{ backgroundColor: item.color }} />
        <ItemImage src={item.img} loading="lazy" className="relative z-[1] max-h-[6.533rem] w-[8.4rem] object-contain" />
      </div>
    </div>
  );
  return (
    <a
      ref={row}
      href={drop.caseSlug ? `#/case/${drop.caseSlug}` : "#/"}
      data-live-drop-id={drop.key}
      title={`${item.name} — ${fmt(item.price)}`}
      className={cn(
        "live-drop-row group relative flex shrink-0",
        compact ? "h-full w-[8.837rem] border-r border-white/10" : "h-[9rem] min-h-[9rem] w-full min-w-0 items-center gap-[1rem] p-[1rem]",
        drop.mine && "bg-[#44C987]/10"
      )}
    >
      {picture}
      {compact ? (
        <span className="absolute bottom-[0.6rem] left-[0.7rem] right-[0.4rem] z-[5] flex min-w-0 flex-col leading-[1.2rem]">
          <span className="truncate font-sofia text-[1rem] font-semibold uppercase text-white [text-shadow:1px_1px_2px_rgba(0,0,0,0.25)]">{title}</span>
          <span className="truncate font-sofia text-[1rem] font-medium text-white/55">{subtitle}</span>
        </span>
      ) : (
        <span className="relative flex h-full min-w-0 flex-1 flex-col justify-center">
          <span className="custom-transition flex min-w-0 flex-col opacity-100 group-hover:opacity-0">
            <span className="truncate font-sofia text-[1.6rem] font-semibold uppercase leading-[1.9rem] text-white [text-shadow:1px_1px_2px_rgba(0,0,0,0.25)]">{title}</span>
            <span className="truncate font-sofia text-[1.4rem] font-medium leading-[1.7rem] text-white/55 [text-shadow:1px_1px_2px_rgba(0,0,0,0.25)]">{subtitle}</span>
          </span>
          <span className="custom-transition pointer-events-none absolute top-[0rem] flex flex-col gap-[0.5rem] text-left opacity-0 group-hover:opacity-100">
            <span className="h-[3.6rem] w-[3.6rem] overflow-hidden rounded-[0.15rem] border border-[#44C987] bg-white">
              <img src="/cdn/fa/images/general/steamUserPlaceholder.webp" alt="" className="h-full w-full object-cover" />
            </span>
            <span className="max-w-[8rem] truncate text-[1.4rem] text-white/65">{drop.mine ? "Вы" : drop.nick}</span>
          </span>
        </span>
      )}
    </a>
  );
}

/* ------------------------------------------------------------------ */
/*  Футер (как в оригинале)                                            */
/* ------------------------------------------------------------------ */
export function Footer() {
  const opened = useStore((s) => s.casesOpened);
  const clicks = useStore((s) => s.clicks);
  const upgrades = useStore((s) => s.upgradesMade);
  return (
    <footer className="mx-auto mt-auto flex w-full max-w-[152rem] flex-col gap-[2rem] bg-black/25 px-[4rem] pb-[2rem] pt-[4rem] backdrop-blur-[3.75rem] max-lg:px-[2rem] max-lg:pt-[2rem]">
      <div className="flex flex-wrap justify-between gap-[2rem]">
        <div className="flex flex-col items-start gap-[1rem]">
          <img src="/cdn/fa/icons/header/logo_text_ru.webp" alt="Кейсер" className="h-[3.2rem] w-auto" />
          <span className="text-[1.4rem] text-white/65">Фанатский симулятор, не связан с Caser или Valve.</span>
          <span className="text-[1.4rem] text-white/65">Баланс и предметы виртуальные. Входа через Steam, платежей и вывода нет.</span>
        </div>
        <nav aria-label="Ссылки в подвале" className="flex flex-wrap items-start gap-x-[2rem] gap-y-[0.6rem] text-[1.5rem] text-white/70">
          {NAV.map((item) => <a key={item.key} href={`#${item.path}`} className="hover:text-white">{item.label}</a>)}
          <a href="#/clicker" className="hover:text-white">Кликер</a>
        </nav>
      </div>
      <div className="flex flex-wrap items-center gap-x-[4rem] gap-y-[1rem] border-t border-white/10 pt-[2rem] text-[1.5rem] text-white/65">
        {[["cases", "Открыто кейсов", opened], ["upgrade", "Сделано апгрейдов", upgrades], ["allGamers", "Кликов", clicks]].map(([icon, label, count]) => (
          <span key={icon} className="flex items-center gap-[1rem]">
            <img src={`/cdn/fa/icons/footer/${icon}.svg`} alt="" className="size-[2.4rem]" />
            <b className="text-white">{fmtInt(Number(count))}</b>{label}
          </span>
        ))}
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/*  Карточка предмета (каталог/инвентарь)                              */
/* ------------------------------------------------------------------ */
export function ItemCard({
  item,
  onClick,
  selected,
  disabled,
  footer,
  className,
}: {
  item: Item;
  onClick?: () => void;
  selected?: boolean;
  disabled?: boolean;
  footer?: React.ReactNode;
  className?: string;
}) {
  const p = parseName(item.name);
  const face = (
    <>
      <span className="flex items-center justify-between px-[1rem] pt-[0.8rem] text-[1.1rem] font-bold uppercase text-white/55">
        <span className="flex gap-[0.4rem]">
          {p.stattrak && <span className="text-[#ff993d]">ST</span>}
          {p.souvenir && <span className="text-[#ffd700]">SV</span>}
          {p.exterior}
        </span>
        <Price value={item.price} className="text-[1.2rem] text-white/90" coin="h-[1.2rem] w-[1.2rem]" />
      </span>
      <span className="flex h-[9rem] items-center justify-center px-[1rem]">
        <ItemImage src={item.img} loading="lazy" className="max-h-full max-w-full object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,.6)] transition group-hover:scale-105" />
      </span>
      <span className="block px-[1rem] pb-[1.2rem]">
        <span className="block truncate text-[1.2rem] text-white/65">{p.weapon}</span>
        <span className="block truncate text-[1.3rem] font-semibold text-white">{p.skin || "\u00a0"}</span>
      </span>
    </>
  );
  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-[0.2rem] border bg-black/25 transition",
        onClick && !disabled && "hover:bg-white/[0.04] focus-within:border-navactive",
        selected ? "border-[#44C987] shadow-[0_0_1.5rem_rgba(68,201,135,0.35)]" : "border-white/10",
        disabled && "opacity-40",
        className
      )}
      style={{ backgroundImage: `radial-gradient(ellipse at 50% 115%, ${hexA(item.color, 0.32)}, transparent 65%)` }}
    >
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[0.3rem]" style={{ background: item.color }} />
      {onClick ? <button type="button" aria-label={item.name} aria-pressed={!!selected} onClick={onClick} disabled={disabled} className="block w-full text-left focus-visible:outline-offset-[-2px]">{face}</button> : face}
      {footer}
    </div>
  );
}
