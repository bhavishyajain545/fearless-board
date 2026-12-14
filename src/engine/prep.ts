import { bansOf, burnedBefore, firstPickTeam, newGame, picksOf, score } from "./draft";
import type { Context, Suggestion } from "./recommend";
import { suggestBans } from "./recommend";
import { depthChart, lineup, pct, rate } from "./stats";
import type { Role, Side } from "./types";
import { ROLES, ROLE_LABEL } from "./types";

export interface PrepSheet {
  title: string;
  generated: string;
  sample: string;
  record: string;
  sideRecord: string;
  depth: { role: Role; player: string | null; champs: { champ: string; g: number; w: number; burned: number | null }[] }[];
  theirBans: { champ: string; n: number; p1: number }[];
  bansAgainst: { champ: string; n: number }[];
  firstPicks: { champ: string; n: number }[];
  firstPickGames: number;
  shift: { champ: string; early: number; late: number; earlyGames: number; lateGames: number }[];
  banPlan: Suggestion[];
  nextGame: number;
  macro: { label: string; value: string }[];
  log: { game: number; ourSide: Side; firstPickTeam: "us" | "them"; ourBans: string[]; ourPicks: string[]; theirBans: string[]; theirPicks: string[]; result: string }[];
  burned: { champ: string; game: number; by: "us" | "them" }[];
  notes: string;
  scoreline: string;
}

/** The context a coach plans the NEXT draft in: the current game if it is untouched, otherwise a fresh one after it. */
export function planningContext(ctx: Context): Context {
  const game = ctx.series.games[ctx.series.current];
  if (game.actions.every((a) => a === null)) return ctx;
  const games = [...ctx.series.games.slice(0, ctx.series.current + 1), newGame(game.ourSide)];
  return { ...ctx, series: { ...ctx.series, games, current: games.length - 1 } };
}

export function buildPrep(ctx: Context, today = new Date().toISOString().slice(0, 10)): PrepSheet {
  const them = ctx.them.bucket;
  const plan = planningContext(ctx);
  const burned = burnedBefore(plan.series, plan.series.current);
  const burnedAt = new Map(burned.map((b) => [b.champ, b.game]));
  const players = lineup(ctx.them);
  const hard = ctx.series.fearless === "hard";
  const depth = ROLES.map((role) => ({
    role,
    player: players[role],
    champs: depthChart(ctx.them, role).slice(0, 7).map((c) => {
      const hit = burned.find((b) => b.champ === c.champ && (hard || b.by === "them"));
      return { ...c, burned: ctx.series.fearless === "off" || !hit ? null : burnedAt.get(c.champ) ?? null };
    }),
  }));
  const earlyGames = them.gameNo[0] + them.gameNo[1];
  const lateGames = them.gameNo[2] + them.gameNo[3] + them.gameNo[4];
  const shift = Object.entries(them.picks)
    .map(([champ, c]) => ({ champ, early: c.gameNo[0] + c.gameNo[1], late: c.gameNo[2] + c.gameNo[3] + c.gameNo[4], earlyGames, lateGames }))
    .filter((x) => x.late >= 2 && lateGames >= 4 && rate(x.late, lateGames) > rate(x.early, earlyGames) * 1.25)
    .sort((a, b) => rate(b.late, lateGames) - rate(b.early, earlyGames) - (rate(a.late, lateGames) - rate(a.early, earlyGames)))
    .slice(0, 6);
  const m = them.macro;
  const macro = m.n
    ? [
        { label: "First blood", value: `${pct(rate(m.blood, m.n))} (${m.blood} of ${m.n})` },
        { label: "First dragon", value: `${pct(rate(m.dragon, m.n))} (${m.dragon} of ${m.n})` },
        { label: "First tower", value: `${pct(rate(m.tower, m.n))} (${m.tower} of ${m.n})` },
        { label: "First Rift Herald", value: `${pct(rate(m.herald, m.n))} (${m.herald} of ${m.n})` },
        { label: "First Baron", value: `${pct(rate(m.baron, m.n))} (${m.baron} of ${m.n})` },
        { label: "Void grubs per game", value: (m.grubs / m.n).toFixed(1) },
        { label: "Average game length", value: `${Math.floor(m.seconds / m.n / 60)}:${String(Math.round((m.seconds / m.n) % 60)).padStart(2, "0")}` },
      ]
    : [];
  const s = score(ctx.series);
  const log = ctx.series.games
    .map((game, i) => {
      const theirSide: Side = game.ourSide === "blue" ? "red" : "blue";
      return {
        game: i + 1,
        ourSide: game.ourSide,
        firstPickTeam: firstPickTeam(game),
        ourBans: bansOf(game, game.ourSide),
        ourPicks: picksOf(game, game.ourSide),
        theirBans: bansOf(game, theirSide),
        theirPicks: picksOf(game, theirSide),
        result: game.winner === "us" ? "Win" : game.winner === "them" ? "Loss" : "Not played",
      };
    })
    .filter((g) => g.ourBans.length + g.ourPicks.length + g.theirBans.length + g.theirPicks.length > 0);
  return {
    title: `${ctx.us.name} vs ${ctx.them.name}`,
    generated: today,
    sample: `${them.games} games of ${ctx.them.name}: ${ctx.them.events.map((e) => e.name).join(", ")}${ctx.series.minPatch !== null ? ` · Patches ${ctx.them.patches ? `${ctx.them.patches[0]} to ${ctx.them.patches[1]}` : "none available"}` : ""}`,
    record: `${them.wins} wins, ${them.games - them.wins} losses (${pct(rate(them.wins, them.games))})`,
    sideRecord: `Blue ${them.blue[1]} of ${them.blue[0]} won, red ${them.red[1]} of ${them.red[0]} won`,
    depth,
    theirBans: Object.entries(them.bans).map(([champ, b]) => ({ champ, n: b.n, p1: b.p1 })).sort((a, b) => b.n - a.n).slice(0, 8),
    bansAgainst: Object.entries(them.bansAgainst).map(([champ, n]) => ({ champ, n })).sort((a, b) => b.n - a.n).slice(0, 8),
    firstPicks: Object.entries(them.picks).filter(([, c]) => c.fp > 0).map(([champ, c]) => ({ champ, n: c.fp })).sort((a, b) => b.n - a.n).slice(0, 5),
    firstPickGames: them.first[0],
    shift,
    banPlan: suggestBans(plan, 6),
    nextGame: plan.series.current + 1,
    macro,
    log,
    burned: ctx.series.fearless === "off" ? [] : burnedBefore(ctx.series, ctx.series.games.length),
    notes: ctx.series.notes,
    scoreline: `${s.us} - ${s.them}`,
  };
}

export function prepMarkdown(p: PrepSheet, fearless: string): string {
  const lines: string[] = [];
  const push = (...x: string[]) => lines.push(...x);
  push(`# Draft prep: ${p.title}`, "", `Prepared ${p.generated}. Fearless: ${fearless}. Series score ${p.scoreline}.`, "", `Sample: ${p.sample}.`, `Record: ${p.record}. ${p.sideRecord}.`, "");
  push(`## Ban plan for game ${p.nextGame}`, "");
  p.banPlan.forEach((b, i) => push(`${i + 1}. **${b.champ}**${b.role ? ` (${ROLE_LABEL[b.role]})` : ""}: ${b.reasons.map((r) => r.text).join("; ")}`));
  push("", "## Their champion pools by role", "", "Struck through = already burned in this series.", "");
  for (const d of p.depth) {
    push(`- **${ROLE_LABEL[d.role]}${d.player ? ` (${d.player})` : ""}:** ` + (d.champs.map((c) => (c.burned ? `~~${c.champ}~~ (G${c.burned})` : `${c.champ} ${c.w}-${c.g - c.w}`)).join(", ") || "no games"));
  }
  push("", "## Their bans", "", p.theirBans.map((b) => `${b.champ} ${b.n} (${b.p1} in first phase)`).join(", ") || "none", "");
  push("## Banned against them", "", p.bansAgainst.map((b) => `${b.champ} ${b.n}`).join(", ") || "none", "");
  push(`## Their first picks when drafting first (${p.firstPickGames} games)`, "", p.firstPicks.map((b) => `${b.champ} ${b.n}`).join(", ") || "none", "");
  if (p.shift.length) {
    push("## What changes in games 3 to 5", "");
    for (const s of p.shift) push(`- ${s.champ}: ${s.late} of ${s.lateGames} late games (${pct(rate(s.late, s.lateGames))}) vs ${s.early} of ${s.earlyGames} early games (${pct(rate(s.early, s.earlyGames))})`);
    push("");
  }
  if (p.macro.length) {
    push("## Macro context", "");
    for (const m of p.macro) push(`- ${m.label}: ${m.value}`);
    push("");
  }
  if (p.log.length) {
    push("## Series so far", "");
    for (const g of p.log) {
      push(`### Game ${g.game} (${g.result}, we were ${g.ourSide}, ${g.firstPickTeam === "us" ? "we" : "they"} had first pick)`, "", `- Our bans: ${g.ourBans.join(", ") || "-"}`, `- Our picks: ${g.ourPicks.join(", ") || "-"}`, `- Their bans: ${g.theirBans.join(", ") || "-"}`, `- Their picks: ${g.theirPicks.join(", ") || "-"}`, "");
    }
  }
  if (p.burned.length) push("## Burned by Fearless", "", p.burned.map((b) => `${b.champ} (G${b.game}, ${b.by === "us" ? "us" : "them"})`).join(", "), "");
  if (p.notes.trim()) push("## Coach notes", "", p.notes.trim(), "");
  return lines.join("\n");
}

