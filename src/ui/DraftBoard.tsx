import { AnimatePresence, motion } from "motion/react";
import { Check, Eraser, Undo2 } from "lucide-react";
import { useEffect } from "react";
import { actorAt, isComplete, nextStep, picksOf, stepsOf } from "../engine/draft";
import { assignRoles, draftLean } from "../engine/recommend";
import type { Side } from "../engine/types";
import { useApp } from "../store";
import { ChampIcon, Panel, RoleTag } from "./bits";
import { ChampionGrid } from "./ChampionGrid";
import { useCtx } from "./useCtx";

function SideColumn({ side }: { side: Side }) {
  const ctx = useCtx();
  const game = ctx.series.games[ctx.series.current];
  const current = nextStep(game);
  const order = stepsOf(game);
  const ours = game.ourSide === side;
  const team = ours ? ctx.us : ctx.them;
  const color = side === "blue" ? "var(--color-blue-side)" : "var(--color-red-side)";
  const bans = order.filter((s) => s.side === side && s.type === "ban");
  const picks = order.filter((s) => s.side === side && s.type === "pick");
  const roles = assignRoles(picksOf(game, side), ctx.roles);
  let filled = -1;
  return (
    <div className="flex w-full flex-col gap-2 lg:w-[212px] lg:shrink-0" data-testid={`side-${side}`}>
      <div className="rounded-xl border px-3 py-2" style={{ borderColor: color, background: `color-mix(in oklab, ${color} 12%, transparent)` }}>
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-widest uppercase" style={{ color }}>{side} side</span>
          {(game.firstPick ?? "blue") === side && <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold">1st pick</span>}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${ours ? "bg-gold text-ink-950" : "bg-ink-700 text-ink-300"}`}>{ours ? "YOU" : "OPPONENT"}</span>
        </div>
        <div className="truncate text-sm font-semibold text-white" title={team.name}>{team.name}</div>
      </div>
      <div>
        <div className="label mb-1 px-1">Bans</div>
        <div className="flex gap-1.5">
          {bans.map((s) => {
            const champ = game.actions[s.index];
            return (
              <div key={s.index} title={champ ? `${s.label}: ${champ}` : s.label} data-step={s.index}
                className={`flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border bg-ink-900 ${current === s.index ? "now" : "border-ink-700"}`}>
                {champ ? <span className="relative"><ChampIcon name={champ} size={34} muted /><span className="absolute inset-0 flex items-center justify-center text-[18px] font-black text-red-side/90">⁄</span></span> : <span className="text-[10px] text-ink-500">{s.phase === 2 ? "II" : ""}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="label px-1">Picks</div>
        {picks.map((s) => {
          const champ = game.actions[s.index];
          if (champ) filled++;
          const role = champ ? roles[filled] : null;
          return (
            <div key={s.index} data-step={s.index}
              className={`flex h-[52px] items-center gap-2.5 rounded-xl border bg-ink-900 px-2 ${current === s.index ? "now" : "border-ink-700"}`}>
              <span className="w-6 text-center text-[11px] font-bold" style={{ color }}>{s.label}</span>
              <AnimatePresence mode="wait">
                {champ ? (
                  <motion.div key={champ} initial={{ opacity: 0, x: side === "blue" ? -8 : 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="flex min-w-0 flex-1 items-center gap-2">
                    <ChampIcon name={champ} size={38} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{champ}</span>
                    <RoleTag role={role} />
                  </motion.div>
                ) : (
                  <span className="text-xs text-ink-500">{current === s.index ? (ours ? "Your pick" : "Their pick") : ""}</span>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LeanBar() {
  const ctx = useCtx();
  const game = ctx.series.games[ctx.series.current];
  const lean = draftLean(ctx.stats, ctx.league, picksOf(game, "blue"), picksOf(game, "red"));
  const m = ctx.stats.model;
  const blue = Math.round(lean.blue * 100);
  return (
    <div className="mx-3 mt-3 rounded-xl border border-ink-700 bg-ink-900 px-3 py-2" data-testid="lean">
      <div className="flex items-center justify-between text-[11px] font-semibold">
        <span className="text-blue-side">Blue {blue}%</span>
        <span className="label">Experimental draft lean</span>
        <span className="text-red-side">Red {100 - blue}%</span>
      </div>
      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-red-side/70">
        <span className="h-full bg-blue-side transition-all" style={{ width: `${blue}%` }} />
      </div>
      {m && (
        <p className="mt-1.5 text-[11px] leading-snug text-ink-400">
          Champion records only; it does not know the teams. On {m.testGames} held-out games it called {Math.round(m.accuracy * 100)}% right; always saying "blue side" called {Math.round(m.baselineAccuracy * 100)}%. Treat it as a curiosity, not a prediction.
        </p>
      )}
    </div>
  );
}

export function DraftBoard() {
  const ctx = useCtx();
  const { undo, clearGame, setWinner, showLean } = useApp();
  const game = ctx.series.games[ctx.series.current];
  const stepIndex = nextStep(game);
  const complete = isComplete(game);
  const step = complete ? null : stepsOf(game)[stepIndex];
  const actor = complete ? null : actorAt(game, stepIndex);
  const started = game.actions.some((a) => a !== null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ["TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName) || ((e.target as HTMLInputElement)?.tagName === "INPUT" && (e.target as HTMLInputElement).value !== "");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  return (
    <Panel className="min-h-[560px] flex-1 xl:min-h-0" testId="draft-board"
      title={
        <span className="flex items-center gap-2" data-testid="step-label">
          <span className="text-ink-400">Game {ctx.series.current + 1}</span>
          {step ? (
            <>
              <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${actor === "us" ? "bg-gold text-ink-950" : "bg-ink-700 text-ink-200"}`}>
                {actor === "us" ? "Your" : "Their"} {step.type}
              </span>
              <span className="text-ink-300">{step.label}</span>
              <span className="text-xs text-ink-500">step {stepIndex + 1} of 20</span>
            </>
          ) : (
            <span className="flex items-center gap-1 rounded-md bg-good/15 px-2 py-0.5 text-xs font-bold text-good"><Check size={13} /> Draft complete</span>
          )}
        </span>
      }
      right={
        <span className="flex items-center gap-1.5">
          <button className="btn !px-2.5 !py-1.5" onClick={undo} disabled={!started} title="Undo the last action (Ctrl+Z)"><Undo2 size={14} /> Undo</button>
          <button className="btn !px-2.5 !py-1.5" onClick={() => { if (window.confirm("Clear every pick and ban of this game?")) clearGame(); }} disabled={!started} title="Clear this game's draft"><Eraser size={14} /> Clear</button>
        </span>
      }
    >
      {showLean && <LeanBar />}
      {complete && (
        <div className="mx-3 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink-700 bg-ink-900 px-3 py-2 text-sm" data-testid="result">
          <span className="text-ink-300">Result of game {ctx.series.current + 1}:</span>
          <button className="chip" aria-pressed={game.winner === "us"} onClick={() => setWinner(game.winner === "us" ? null : "us")}>We won</button>
          <button className="chip" aria-pressed={game.winner === "them"} onClick={() => setWinner(game.winner === "them" ? null : "them")}>They won</button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row lg:max-xl:h-[640px]">
        <SideColumn side="blue" />
        <div className="flex h-[60vh] min-h-[380px] min-w-0 flex-1 flex-col rounded-xl border border-ink-700 bg-ink-900/60 lg:h-auto xl:min-h-0">
          <ChampionGrid />
        </div>
        <SideColumn side="red" />
      </div>
    </Panel>
  );
}
