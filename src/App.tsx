import { useEffect, useMemo, useState } from "react";
import { Toaster } from "sonner";
import type { Context } from "./engine/recommend";
import { leagueView, patchStartsInScope, roleTable, teamView } from "./engine/stats";
import type { Stats } from "./engine/types";
import { useApp } from "./store";
import { DraftBoard } from "./ui/DraftBoard";
import { GameTabs } from "./ui/GameTabs";
import { Intel } from "./ui/Intel";
import { PrepSheet } from "./ui/PrepSheet";
import { SidePlanner } from "./ui/SidePlanner";
import { Suggestions } from "./ui/Suggestions";
import { TopBar } from "./ui/TopBar";
import { Tracker } from "./ui/Tracker";
import { Ctx } from "./ui/useCtx";

/** Cloud9's League of Legends team in the data set. */
const HOME_TEAM = "47351";

export default function App() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prep, setPrep] = useState(false);
  const { series, start, extraChampions } = useApp();

  useEffect(() => {
    fetch("./data/stats.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`stats.json: HTTP ${r.status}`))))
      .then(setStats)
      .catch((e) => setError((e as Error).message));
  }, []);

  // First visit, or a saved series whose teams are not in this data set: start a fresh one.
  useEffect(() => {
    if (!stats) return;
    const known = (id?: string) => !!id && stats.teams.some((t) => t.id === id);
    if (series && known(series.ourTeamId) && known(series.oppTeamId)) return;
    const home = stats.teams.find((t) => t.id === HOME_TEAM) ?? stats.teams[0];
    // Default opponent: the team from our league with the most games this season.
    const year = Math.max(...stats.events.map((e) => e.year));
    const league = home.leagues[home.leagues.length - 1];
    const seasonGames = (t: (typeof stats.teams)[number]) =>
      stats.events.filter((e) => e.year === year && e.league === league).reduce((sum, e) =>
        sum + (t.events[e.id]?.reduce((eventSum, range) => eventSum + range.bucket.games, 0) ?? 0), 0);
    const rival = [...stats.teams].filter((t) => t.id !== home.id).sort((x, y) => seasonGames(y) - seasonGames(x) || x.name.localeCompare(y.name))[0];
    start(home.id, rival.id);
  }, [stats, series, start]);

  const ctx = useMemo<Context | null>(() => {
    if (!stats || !series) return null;
    const merged = extraChampions.length
      ? { ...stats, champions: [...new Set([...stats.champions, ...extraChampions])].sort((a, b) => a.localeCompare(b)) }
      : stats;
    const options = patchStartsInScope(merged, series.scope, [series.ourTeamId, series.oppTeamId]);
    const minPatch = series.minPatch && options.includes(series.minPatch) ? series.minPatch : null;
    const effectiveSeries = minPatch === series.minPatch ? series : { ...series, minPatch };
    const us = teamView(merged, series.ourTeamId, series.scope, minPatch);
    const them = teamView(merged, series.oppTeamId, series.scope, minPatch);
    if (!us || !them) return null;
    return { stats: merged, series: effectiveSeries, us, them, league: leagueView(merged, series.scope, minPatch), roles: roleTable(merged) };
  }, [stats, series, extraChampions]);

  if (error) {
    return (
      <main className="flex h-full items-center justify-center p-6">
        <div className="panel max-w-md p-6 text-sm text-ink-200" role="alert">
          <h1 className="text-lg font-bold text-white">The statistics file did not load</h1>
          <p className="mt-2">{error}</p>
          <p className="mt-2 text-ink-400">If you run the app from source, build it first with <code>npm run data:extract</code> and <code>npm run data:stats</code>, or use the copy committed in <code>public/data</code>.</p>
        </div>
      </main>
    );
  }
  if (!ctx) {
    return <main className="flex h-full items-center justify-center text-sm text-ink-400" aria-busy="true">Loading the draft desk…</main>;
  }

  return (
    <Ctx.Provider value={ctx}>
      <Toaster theme="dark" position="top-center" richColors closeButton />
      <div className="flex min-h-full flex-col xl:h-screen xl:min-h-0">
        <TopBar onPrep={() => setPrep(true)} />
        <GameTabs />
        <main className="no-print grid flex-1 grid-cols-1 gap-3 p-4 xl:min-h-0 xl:grid-cols-[330px_minmax(0,1fr)_350px] xl:grid-rows-1 xl:overflow-hidden xl:pb-2">
          <div className="order-2 flex min-h-0 flex-col xl:order-1 xl:h-full"><Intel /></div>
          <div className="order-1 flex min-h-0 flex-col xl:order-2 xl:h-full"><DraftBoard /></div>
          <div className="order-3 flex min-h-0 flex-col gap-3 xl:h-full xl:overflow-y-auto xl:pr-1">
            {ctx.series.games[ctx.series.current].actions.every((action) => action === null) && <SidePlanner />}
            <Suggestions />
            <Tracker />
          </div>
        </main>
        <footer className="no-print px-4 pb-2 text-[10.5px] leading-snug text-ink-500">
          {ctx.stats.games.toLocaleString()} professional games, {ctx.stats.from} to {ctx.stats.to}. Statistics aggregated from official GRID esports data provided for the Sky's The Limit 2026 hackathon; the app ships counts only, no match data.
          Fearless Board isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing League of Legends. It uses no game artwork.
        </footer>
        {prep && <PrepSheet onClose={() => setPrep(false)} />}
      </div>
    </Ctx.Provider>
  );
}
