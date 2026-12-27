import { useEffect, useState } from "react";
import type { DB } from "./lib/data";
import { loadDB } from "./lib/data";
import { Footer, Header, LiveDrop, useFakeFeed } from "./components/chrome";
import UpgradePage from "./pages/Upgrade";
import CasesPage from "./pages/Cases";
import CasePage from "./pages/CasePage";
import InventoryPage from "./pages/Inventory";
import RewardsPage from "./pages/Rewards";
import ClickerPage from "./pages/Clicker";

function getRoute() {
  const path = window.location.hash.slice(1) || window.location.pathname.replace(/^\/ru(?=\/|$)/, "");
  return (path.replace(/\/$/, "") || "/").replace(/^\/cases\//, "/case/");
}

function useRoute() {
  const [route, setRoute] = useState(getRoute);
  useEffect(() => {
    const onRoute = () => {
      setRoute(getRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onRoute);
    return () => window.removeEventListener("hashchange", onRoute);
  }, []);
  return route;
}

export default function App() {
  const route = useRoute();
  const [path, query] = route.split("?", 2);
  const [db, setDb] = useState<DB | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    loadDB().then(setDb).catch(() => setErr(true));
  }, []);
  useFakeFeed(db);

  let page: React.ReactNode = null;
  if (db) {
    if (path.startsWith("/case/")) page = <CasePage key={path} db={db} slug={path.slice(6)} />;
    else if (path === "/cases") page = <CasesPage db={db} />;
    else if (path === "/inventory") page = <InventoryPage db={db} />;
    else if (path === "/rewards") page = <RewardsPage db={db} />;
    else if (path === "/clicker") page = <ClickerPage key={route} db={db} returnCase={new URLSearchParams(query).get("case") ?? undefined} initialTab={new URLSearchParams(query).get("tab") === "quests" ? "quests" : "clicker"} />;
    else page = <UpgradePage key={route} db={db} initialItems={new URLSearchParams(query).get("items")?.split(",").filter(Boolean)} />;
  }

  return (
    <div className="site-shell" data-catalog={path === "/cases" && !!db ? "" : undefined}>
      <picture>
        <source media="(max-width: 992px)" srcSet="/cdn/fa/images/main/bgMob-cache.webp" />
        <img
          src="/cdn/fa/images/main/bg-cache.webp"
          alt=""
          fetchPriority="high"
          className="site-backdrop"
        />
      </picture>
      <Header route={path} />
      {db && <LiveDrop db={db} />}
      <div className="site-content">
        <main className="site-main">
          {page}
          {!db && !err && (
            <div className="flex h-[60vh] items-center justify-center" role="status" aria-label="Загрузка базы кейсов">
              <div className="h-[4rem] w-[4rem] animate-spin rounded-full border-2 border-white/10 border-t-[#44C987]" />
            </div>
          )}
          {err && (
            <div className="py-[10rem] text-center text-[1.6rem] text-white/70" role="alert">
              Не удалось загрузить базу кейсов. <button className="text-navactive underline" onClick={() => window.location.reload()}>Повторить</button>
            </div>
          )}
        </main>
        <Footer />
      </div>
    </div>
  );
}
