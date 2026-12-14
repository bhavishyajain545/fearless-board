import { Flame } from "lucide-react";
import { burnedBefore, burnedFor } from "../engine/draft";
import { depthChart } from "../engine/stats";
import { ROLES } from "../engine/types";
import { ChampIcon, Panel, ROLE_SHORT } from "./bits";
import { useCtx } from "./useCtx";

const MODE = { hard: "Hard Fearless", soft: "Soft Fearless", off: "Fearless off" } as const;

export function Tracker() {
  const ctx = useCtx();
  const { series } = ctx;
  const burned = burnedBefore(series, series.current);
  const byGame = new Map<number, typeof burned>();
  for (const b of burned) byGame.set(b.game, [...(byGame.get(b.game) ?? []), b]);
  const goneThem = burnedFor(series, series.current, "them");
  const goneUs = burnedFor(series, series.current, "us");
  const total = ctx.stats.champions.length;

  return (
    <Panel testId="tracker" className="shrink-0" title={<span className="flex items-center gap-2"><Flame size={15} className="text-gold" /> Fearless tracker</span>} right={<span className="text-[11px] font-semibold text-ink-400">{MODE[series.fearless]}</span>}>
      <div className="flex flex-col gap-3 p-3">
        {series.fearless === "off" ? (
          <p className="text-sm text-ink-300">Fearless is off: every game starts from the full pool.</p>
        ) : burned.length === 0 ? (
          <p className="text-sm text-ink-300">Nothing burned yet. From game 2 on, every champion picked earlier in the series shows up here and is locked in the grid.</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-ink-200"><b className="text-white" data-testid="burned-count">{series.fearless === "hard" ? burned.length : goneUs.size}</b> champions gone for you, <b className="text-white">{total - (series.fearless === "hard" ? burned.length : goneUs.size)}</b> left</span>
            </div>
            {[...byGame.entries()].map(([game, list]) => (
              <div key={game}>
                <div className="label mb-1">Picked in game {game}</div>
                <div className="flex flex-wrap gap-1">
                  {list.map((b) => (
                    <span key={b.champ} title={`${b.champ}: picked by ${b.by === "us" ? ctx.us.name : ctx.them.name}`} className="relative">
                      <ChampIcon name={b.champ} size={28} muted />
                      <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2 ring-ink-850" style={{ background: b.by === "us" ? "var(--color-gold)" : "var(--color-ink-300)" }} />
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-[11px] text-ink-400">Dot: gold = picked by you, grey = picked by them.</p>
          </>
        )}
        {series.fearless !== "off" && (
          <div>
            <div className="label mb-1.5">Comfort picks still open (top 6 per role)</div>
            <table className="w-full text-[12px]">
              <thead><tr className="text-ink-400"><th className="w-10 text-left font-semibold">Role</th><th className="text-left font-semibold">{ctx.them.name}</th><th className="text-left font-semibold">You</th></tr></thead>
              <tbody>
                {ROLES.map((role) => {
                  const cell = (view: typeof ctx.us, gone: Set<string>) => {
                    const top = depthChart(view, role).slice(0, 6);
                    const left = top.filter((c) => !gone.has(c.champ)).length;
                    const tone = top.length === 0 ? "text-ink-500" : left <= 2 ? "text-red-side" : left <= 4 ? "text-warn" : "text-good";
                    return <td className={`py-0.5 font-semibold ${tone}`}>{top.length ? `${left} of ${top.length}` : "no data"}</td>;
                  };
                  return <tr key={role} className="border-t border-ink-700/60"><td className="py-0.5 font-bold text-ink-300">{ROLE_SHORT[role]}</td>{cell(ctx.them, goneThem)}{cell(ctx.us, goneUs)}</tr>;
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}
