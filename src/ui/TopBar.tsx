import { ClipboardList, Download, FlaskConical, RotateCcw, Upload } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { score } from "../engine/draft";
import { patchStartsInScope, SCOPES } from "../engine/stats";
import type { FearlessMode } from "../engine/types";
import { useApp, validateSeries } from "../store";
import { useCtx } from "./useCtx";

export function TopBar({ onPrep }: { onPrep: () => void }) {
  const ctx = useCtx();
  const { patch, resetSeries, load, showLean, toggleLean } = useApp();
  const file = useRef<HTMLInputElement>(null);
  const { series, stats } = ctx;
  const patchOptions = patchStartsInScope(stats, series.scope, [series.ourTeamId, series.oppTeamId]);
  const selectedMinPatch = series.minPatch && patchOptions.includes(series.minPatch) ? series.minPatch : "";
  const s = score(series);
  const teams = [...stats.teams].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen) || a.name.localeCompare(b.name));
  const groups = new Map<string, typeof teams>();
  for (const team of [...teams].sort((a, b) => a.name.localeCompare(b.name))) {
    const league = team.leagues[team.leagues.length - 1] ?? "Other";
    groups.set(league, [...(groups.get(league) ?? []), team]);
  }
  const teamOptions = [...groups.entries()].sort(([a], [b]) => (a === "LCS" ? -1 : b === "LCS" ? 1 : a.localeCompare(b))).map(([league, list]) => (
    <optgroup key={league} label={league}>
      {list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </optgroup>
  ));

  const exportSeries = () => {
    const blob = new Blob([JSON.stringify({ app: "fearless-board", version: 1, series }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `series-${ctx.us.name}-vs-${ctx.them.name}.json`.replace(/\s+/g, "-").toLowerCase();
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importSeries = async (f: File | undefined) => {
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const next = validateSeries(parsed.series ?? parsed);
      if (!stats.teams.some((t) => t.id === next.ourTeamId) || !stats.teams.some((t) => t.id === next.oppTeamId)) throw new Error("The series names a team this data set does not have.");
      load(next);
      toast.success("Series loaded");
    } catch (error) {
      toast.error(error instanceof SyntaxError ? "That file is not valid JSON." : (error as Error).message);
    } finally {
      if (file.current) file.current.value = "";
    }
  };

  return (
    <header className="no-print flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink-700 bg-ink-950/70 px-4 py-2.5 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-side to-[#2563eb] text-sm font-black text-ink-950">F</span>
        <div className="leading-tight">
          <div className="text-[15px] font-bold tracking-tight text-white">Fearless Board</div>
          <div className="text-[11px] text-ink-400">Series-aware draft desk</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex flex-col"><span className="label">You</span>
          <select className="select" aria-label="Your team" value={series.ourTeamId} onChange={(e) => e.target.value !== series.oppTeamId ? patch({ ourTeamId: e.target.value }) : toast.error("Pick two different teams.")}>{teamOptions}</select>
        </label>
        <span className="mt-4 rounded-lg bg-ink-800 px-2.5 py-1 text-sm font-bold text-white tabular-nums" data-testid="scoreline" title="Series score">{s.us} : {s.them}</span>
        <label className="flex flex-col"><span className="label">Opponent</span>
          <select className="select" aria-label="Opponent" value={series.oppTeamId} onChange={(e) => e.target.value !== series.ourTeamId ? patch({ oppTeamId: e.target.value }) : toast.error("Pick two different teams.")}>{teamOptions}</select>
        </label>
        <label className="flex flex-col"><span className="label">Format</span>
          <select className="select" aria-label="Series format" value={series.bestOf} onChange={(e) => {
            const bestOf = Number(e.target.value) as 1 | 3 | 5;
            if (bestOf < series.games.length && !window.confirm(`A best-of-${bestOf} keeps only the first ${bestOf} game${bestOf === 1 ? "" : "s"}. Drop the rest?`)) return;
            patch({ bestOf });
          }}>
            <option value={1}>Best of 1</option><option value={3}>Best of 3</option><option value={5}>Best of 5</option>
          </select>
        </label>
        <label className="flex flex-col"><span className="label">Fearless</span>
          <select className="select" aria-label="Fearless mode" value={series.fearless} onChange={(e) => patch({ fearless: e.target.value as FearlessMode })}
            title="Hard: a champion picked by either team is gone for both for the rest of the series. Soft: a team cannot repeat its own picks. Off: no carry-over.">
            <option value="hard">Hard (pro rule)</option><option value="soft">Soft</option><option value="off">Off</option>
          </select>
        </label>
        <label className="flex flex-col"><span className="label">Data scope</span>
          <select className="select" aria-label="Data scope" value={series.scope} onChange={(e) => patch({ scope: e.target.value })} title={SCOPES.find((x) => x.id === series.scope)?.hint}>
            {SCOPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col"><span className="label">Patch</span>
          <select className="select" aria-label="Minimum patch" value={selectedMinPatch} onChange={(e) => patch({ minPatch: e.target.value || null })}>
            <option value="">All patches</option>
            {patchOptions.map((patchName) => <option key={patchName} value={patchName}>{patchName} and later</option>)}
          </select>
        </label>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <button className="btn" aria-pressed={showLean} onClick={toggleLean} title="Show the experimental draft-lean estimate and its test result"><FlaskConical size={14} /> Lean</button>
        <button className="btn" onClick={exportSeries} title="Save this series to a file you can send to another coach"><Download size={14} /> Save</button>
        <button className="btn" onClick={() => file.current?.click()} title="Load a saved series file"><Upload size={14} /> Load</button>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" data-testid="import-file" onChange={(e) => importSeries(e.target.files?.[0])} />
        <button className="btn" onClick={() => { if (window.confirm("Start the series over? Every game's draft is removed.")) resetSeries(); }} title="Start the series over"><RotateCcw size={14} /> New series</button>
        <button className="btn btn-primary" onClick={onPrep} data-testid="open-prep"><ClipboardList size={15} /> Prep sheet</button>
      </div>
    </header>
  );
}
