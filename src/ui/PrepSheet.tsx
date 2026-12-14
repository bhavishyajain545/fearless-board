import { Copy, Download, Printer, X } from "lucide-react";
import { useEffect, useMemo } from "react";
import { toast } from "sonner";
import { buildPrep, prepMarkdown } from "../engine/prep";
import { pct, rate } from "../engine/stats";
import { ROLE_LABEL } from "../engine/types";
import { useApp } from "../store";
import { useCtx } from "./useCtx";

const MODE = { hard: "Hard Fearless", soft: "Soft Fearless", off: "off" } as const;

export function PrepSheet({ onClose }: { onClose: () => void }) {
  const ctx = useCtx();
  const patch = useApp((s) => s.patch);
  const prep = useMemo(() => buildPrep(ctx), [ctx]);
  const markdown = useMemo(() => prepMarkdown(prep, MODE[ctx.series.fearless]), [prep, ctx.series.fearless]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      toast.success("Prep sheet copied as Markdown");
    } catch {
      toast.error("The browser blocked the clipboard. Use Download instead.");
    }
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
    a.download = `prep-${prep.title}.md`.replace(/\s+/g, "-").toLowerCase();
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="print-root fixed inset-0 z-40 overflow-y-auto bg-ink-950/95 px-4 py-6 backdrop-blur" role="dialog" aria-modal="true" aria-label="Prep sheet" data-testid="prep-sheet">
      <div className="mx-auto max-w-[920px]">
        <div className="no-print mb-4 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-bold text-white">Prep sheet</h2>
          <button className="btn" onClick={() => window.print()}><Printer size={14} /> Print or save as PDF</button>
          <button className="btn" onClick={copy} data-testid="copy-md"><Copy size={14} /> Copy Markdown</button>
          <button className="btn" onClick={download} data-testid="download-md"><Download size={14} /> Download .md</button>
          <button className="btn" onClick={onClose} aria-label="Close prep sheet"><X size={14} /> Close</button>
        </div>

        <article className="panel p-6 text-[13px] leading-relaxed text-ink-200">
          <header className="border-b border-ink-700 pb-3">
            <h1 className="text-2xl font-bold tracking-tight text-white">{prep.title}</h1>
            <p className="mt-1 text-ink-300">Prepared {prep.generated} · Fearless: {MODE[ctx.series.fearless]} · Series score {prep.scoreline}</p>
            <p className="mt-1 text-ink-400">Sample: {prep.sample}. Record {prep.record}. {prep.sideRecord}.</p>
          </header>

          <section className="print-avoid mt-4">
            <h3 className="text-[15px] font-bold text-white">Ban plan for game {prep.nextGame}</h3>
            <ol className="mt-2 flex flex-col gap-1.5">
              {prep.banPlan.map((b, i) => (
                <li key={b.champ} className="flex gap-2"><span className="w-5 font-bold text-gold">{i + 1}.</span><span><b className="text-white">{b.champ}</b>{b.role ? ` (${ROLE_LABEL[b.role]})` : ""}: {b.reasons.map((r) => r.text).join("; ")}</span></li>
              ))}
              {prep.banPlan.length === 0 && <li className="text-ink-400">Not enough history in this data scope.</li>}
            </ol>
          </section>

          <section className="print-avoid mt-5">
            <h3 className="text-[15px] font-bold text-white">Their champion pools by role</h3>
            <p className="text-ink-400">Games and win-loss per champion. Struck through = burned in this series.</p>
            <table className="mt-2 w-full border-collapse">
              <tbody>
                {prep.depth.map((d) => (
                  <tr key={d.role} className="border-t border-ink-700 align-top">
                    <th className="w-[150px] py-1.5 pr-3 text-left font-semibold text-white">{ROLE_LABEL[d.role]}<div className="font-normal text-ink-400">{d.player}</div></th>
                    <td className="py-1.5">
                      {d.champs.length === 0 ? <span className="text-ink-500">no games</span> : d.champs.map((c, i) => (
                        <span key={c.champ}>{i > 0 && ", "}{c.burned ? <s className="burned text-ink-500">{c.champ} (G{c.burned})</s> : <span><b className="text-ink-100">{c.champ}</b> {c.g} ({c.w}-{c.g - c.w})</span>}</span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <section className="print-avoid">
              <h3 className="text-[15px] font-bold text-white">They ban</h3>
              <p>{prep.theirBans.map((b) => `${b.champ} ${b.n} (${b.p1} first phase)`).join(", ") || "Nothing on record."}</p>
            </section>
            <section className="print-avoid">
              <h3 className="text-[15px] font-bold text-white">Banned against them</h3>
              <p>{prep.bansAgainst.map((b) => `${b.champ} ${b.n}`).join(", ") || "Nothing on record."}</p>
            </section>
            <section className="print-avoid">
              <h3 className="text-[15px] font-bold text-white">Their first picks when drafting first</h3>
              <p>{prep.firstPicks.map((b) => `${b.champ} ${b.n}`).join(", ") || "Nothing on record."} <span className="text-ink-400">({prep.firstPickGames} games)</span></p>
            </section>
            <section className="print-avoid">
              <h3 className="text-[15px] font-bold text-white">What changes in games 3 to 5</h3>
              {prep.shift.length === 0 ? <p className="text-ink-400">No clear shift in this scope.</p> : (
                <ul>{prep.shift.map((s) => <li key={s.champ}><b className="text-ink-100">{s.champ}</b>: {pct(rate(s.late, s.lateGames))} late ({s.late} of {s.lateGames}) vs {pct(rate(s.early, s.earlyGames))} early ({s.early} of {s.earlyGames})</li>)}</ul>
              )}
            </section>
          </div>

          {prep.macro.length > 0 && (
            <section className="print-avoid mt-5">
              <h3 className="text-[15px] font-bold text-white">Macro context</h3>
              <p>{prep.macro.map((m) => `${m.label} ${m.value}`).join(" · ")}</p>
            </section>
          )}

          {prep.log.length > 0 && (
            <section className="print-avoid mt-5">
              <h3 className="text-[15px] font-bold text-white">Series so far</h3>
              {prep.log.map((g) => (
                <div key={g.game} className="mt-1.5 border-t border-ink-700 pt-1.5">
                  <b className="text-white">Game {g.game}</b> <span className="text-ink-400">({g.result}, we were {g.ourSide}, {g.firstPickTeam === "us" ? "we" : "they"} had first pick)</span>
                  <div>Our picks: {g.ourPicks.join(", ") || "-"} · bans: {g.ourBans.join(", ") || "-"}</div>
                  <div>Their picks: {g.theirPicks.join(", ") || "-"} · bans: {g.theirBans.join(", ") || "-"}</div>
                </div>
              ))}
            </section>
          )}

          <section className="mt-5">
            <h3 className="text-[15px] font-bold text-white">Coach notes</h3>
            <textarea
              value={ctx.series.notes}
              onChange={(e) => patch({ notes: e.target.value })}
              placeholder="Win conditions, things to say to the players, what to watch in game 1..."
              aria-label="Coach notes"
              className="no-print mt-1 min-h-[90px] w-full rounded-lg border border-ink-600 bg-ink-900 p-2.5 text-[13px] text-ink-100 placeholder:text-ink-500 focus:border-gold focus:outline-none"
            />
            <p className="hidden whitespace-pre-wrap print:block">{ctx.series.notes || "-"}</p>
          </section>

          <footer className="mt-5 border-t border-ink-700 pt-2 text-[11px] text-ink-400">
            Counts come from official GRID esports data provided for the Sky's The Limit 2026 hackathon ({ctx.stats.from} to {ctx.stats.to}). Fearless Board is not endorsed by Riot Games.
          </footer>
        </article>
      </div>
    </div>
  );
}
