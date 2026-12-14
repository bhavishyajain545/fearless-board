import { AlertTriangle, ArrowLeftRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { conflicts, firstPickTeam, isComplete, other, seriesOver } from "../engine/draft";
import { useApp } from "../store";
import { useCtx } from "./useCtx";

export function GameTabs() {
  const ctx = useCtx();
  const { goTo, nextGame, setSide, setFirstPick, removeLastGame } = useApp();
  const { series } = ctx;
  const game = series.games[series.current];
  const last = series.games[series.games.length - 1];
  const over = seriesOver(series);
  const canAdd = series.games.length < series.bestOf && !over && isComplete(last);
  const why = series.games.length >= series.bestOf ? `A best-of-${series.bestOf} has ${series.bestOf} game${series.bestOf === 1 ? "" : "s"} at most`
    : over ? "The series is decided" : !isComplete(last) ? `Finish the draft of game ${series.games.length} first` : "";
  const issues = conflicts(series);
  const started = game.actions.some((a) => a !== null);

  return (
    <div className="no-print flex flex-col gap-2 px-4 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5" role="tablist" aria-label="Games of the series">
          {series.games.map((g, i) => (
            <button key={i} role="tab" aria-selected={series.current === i} onClick={() => goTo(i)} className="chip !px-3 !py-1.5" data-testid={`game-tab-${i + 1}`}>
              Game {i + 1}
              {g.winner && <span className={`rounded px-1 text-[10px] font-black ${g.winner === "us" ? "bg-good text-ink-950" : "bg-red-side text-ink-950"}`}>{g.winner === "us" ? "W" : "L"}</span>}
              {!g.winner && isComplete(g) && <span className="text-[10px] font-semibold opacity-70">drafted</span>}
            </button>
          ))}
        </div>
        <span title={why}>
          <button className="btn !py-1.5" disabled={!canAdd} data-testid="next-game"
            onClick={() => { try { nextGame(game.ourSide === "blue" ? "red" : "blue"); toast.success(`Game ${series.games.length + 1} started. Check your side.`); } catch (e) { toast.error((e as Error).message); } }}>
            <Plus size={14} /> Next game
          </button>
        </span>
        {series.games.length > 1 && series.current === series.games.length - 1 && (
          <button className="btn !py-1.5" onClick={() => { if (!last.actions.some((a) => a) || window.confirm(`Remove game ${series.games.length} and its draft?`)) removeLastGame(); }} title="Remove the last game"><Trash2 size={14} /></button>
        )}
        <div className="ml-auto flex items-center gap-2 text-[13px] text-ink-300">
          <span>In game {series.current + 1} you are on</span>
          <b style={{ color: game.ourSide === "blue" ? "var(--color-blue-side)" : "var(--color-red-side)" }} data-testid="our-side">{game.ourSide} side</b>
          <button className="btn !py-1.5" data-testid="swap-side"
            onClick={() => { if (!started || window.confirm("Swap sides? The picks and bans stay in their slots and change owner.")) setSide(game.ourSide === "blue" ? "red" : "blue"); }}>
            <ArrowLeftRight size={14} /> Swap
          </button>
          <span>First pick:</span>
          <b data-testid="first-pick">{firstPickTeam(game) === "us" ? "you" : "them"}</b>
          <button className="btn !py-1.5" data-testid="swap-first-pick"
            onClick={() => { if (!started || window.confirm("Swap first pick? The picks and bans stay in their slots and change owner.")) setFirstPick(other(game.firstPick ?? "blue")); }}>
            <ArrowLeftRight size={14} /> Swap
          </button>
        </div>
      </div>
      {issues.length > 0 && (
        <div className="flex gap-2 rounded-xl border border-warn/50 bg-warn/10 px-3 py-2 text-[13px] text-warn" role="alert" data-testid="conflicts">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            <b>This series breaks the Fearless rule.</b> An earlier game was edited after later ones were drafted.
            <ul className="mt-0.5 list-disc pl-4 text-ink-200">{issues.slice(0, 4).map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </div>
      )}
    </div>
  );
}
