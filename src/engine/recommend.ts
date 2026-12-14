import { actorAt, burnedFor, nextStep, picksOf, seriesOver, stepsOf, unavailable } from "./draft";
import { pairKey } from "./aggregate";
import type { LeagueView, TeamView } from "./stats";
import { lineup, pct, rate, shrunk } from "./stats";
import type { GW, Role, SeriesState, Stats } from "./types";
import { ROLES, ROLE_LABEL } from "./types";

export interface Context {
  stats: Stats;
  series: SeriesState;
  us: TeamView;
  them: TeamView;
  league: LeagueView;
  /** champion -> role shares over the whole data set */
  roles: Record<string, number[]>;
}

export interface Reason {
  text: string;
  tone: "good" | "warn" | "info";
}

export interface Suggestion {
  champ: string;
  score: number;
  role: Role | null;
  reasons: Reason[];
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const PERMS: number[][] = (() => {
  const out: number[][] = [];
  const walk = (rest: number[], acc: number[]) => {
    if (!rest.length) return void out.push(acc);
    rest.forEach((x, i) => walk([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x]));
  };
  walk([0, 1, 2, 3, 4], []);
  return out;
})();

/**
 * The most plausible role for each picked champion (best assignment over all orders),
 * so that a flex pick does not hide which roles are still open.
 */
export function assignRoles(picks: string[], roles: Record<string, number[]>): (Role | null)[] {
  if (!picks.length) return [];
  let best: number[] | null = null;
  let bestScore = -1;
  for (const perm of PERMS) {
    let s = 1;
    for (let i = 0; i < picks.length; i++) s *= (roles[picks[i]]?.[perm[i]] ?? 0) + 0.02;
    if (s > bestScore) { bestScore = s; best = perm; }
  }
  return picks.map((_, i) => ROLES[best![i]]);
}

export function openRoles(picks: string[], roles: Record<string, number[]>): Role[] {
  const taken = new Set(assignRoles(picks, roles));
  return ROLES.filter((r) => !taken.has(r));
}

function teamOf(ctx: Context, who: "us" | "them") {
  return who === "us" ? ctx.us : ctx.them;
}

function currentPicks(ctx: Context, who: "us" | "them"): string[] {
  const game = ctx.series.games[ctx.series.current];
  const side = who === "us" ? game.ourSide : game.ourSide === "blue" ? "red" : "blue";
  return picksOf(game, side);
}

export function isFree(ctx: Context, champ: string, who: "us" | "them"): boolean {
  return unavailable(ctx.series, ctx.series.current, champ, who) === null;
}

export interface Likely {
  champ: string;
  role: Role;
  /** share of the team's expected picks in that role, among champions still available */
  p: number;
  /** the team's games on the champion in that role (the evidence) */
  g: number;
}

/**
 * What a team is likely to pick next: for each role it has not filled, its own history in that
 * role restricted to champions still available, with a light league-wide prior so that a team
 * whose comfort picks are burned still gets a sensible answer.
 */
export function likelyPicks(ctx: Context, who: "us" | "them"): Likely[] {
  const team = teamOf(ctx, who);
  const open = openRoles(currentPicks(ctx, who), ctx.roles);
  const out: Likely[] = [];
  for (const role of open) {
    const i = ROLES.indexOf(role);
    const weights: { champ: string; w: number; g: number }[] = [];
    for (const champ of ctx.stats.champions) {
      if (!isFree(ctx, champ, who)) continue;
      const own = team.bucket.picks[champ]?.role[i] ?? 0;
      const lc = ctx.league.champs[champ];
      const prior = lc && ctx.league.games ? (lc.role[i] / ctx.league.games) * 3 : 0;
      const w = own + prior;
      if (w > 0.05) weights.push({ champ, w, g: own });
    }
    const total = weights.reduce((a, b) => a + b.w, 0);
    for (const x of weights) out.push({ champ: x.champ, role, p: x.w / total, g: x.g });
  }
  return out.sort((a, b) => b.p - a.p);
}

function bestLikely(list: Likely[]): Map<string, Likely> {
  const map = new Map<string, Likely>();
  for (const item of list) {
    const seen = map.get(item.champ);
    if (!seen || item.p > seen.p) map.set(item.champ, item);
  }
  return map;
}

function metaStrength(ctx: Context, champ: string): { value: number; presence: number; wr: number; g: number } {
  const c = ctx.league.champs[champ];
  if (!c || !ctx.league.games) return { value: 0, presence: 0, wr: 0.5, g: 0 };
  const presence = clamp01((c.g + c.bans) / ctx.league.games);
  const wr = shrunk([c.g, c.w], 20);
  return { value: 0.5 * presence + 0.5 * clamp01((wr - 0.4) / 0.2), presence, wr, g: c.g };
}

/** How much of a player's remaining pool one champion is. */
function poolShare(ctx: Context, who: "us" | "them", role: Role, champ: string): { share: number; player: string | null; left: number; burned: string[] } {
  const team = teamOf(ctx, who);
  const player = lineup(team)[role];
  if (!player) return { share: 0, player: null, left: 0, burned: [] };
  const pool = Object.entries(team.bucket.players[player].champs).sort((a, b) => b[1][0] - a[1][0]);
  const gone = burnedFor(ctx.series, ctx.series.current, who);
  const free = pool.filter(([c]) => isFree(ctx, c, who));
  const total = free.reduce((a, [, gw]) => a + gw[0], 0);
  const mine = team.bucket.players[player].champs[champ]?.[0] ?? 0;
  return {
    share: total ? mine / total : 0,
    player,
    left: free.length,
    burned: pool.slice(0, 5).map(([c]) => c).filter((c) => gone.has(c)),
  };
}

export function suggestBans(ctx: Context, limit = 8): Suggestion[] {
  const likely = bestLikely(likelyPicks(ctx, "them"));
  const them = ctx.them.bucket;
  const us = ctx.us.bucket;
  const lateGame = ctx.series.current >= 2;
  const theirPicks = currentPicks(ctx, "them");
  const out: Suggestion[] = [];
  for (const champ of ctx.stats.champions) {
    if (!isFree(ctx, champ, "them")) continue;
    const reasons: Reason[] = [];
    const cell = them.picks[champ];
    const hit = likely.get(champ);
    // Once they have started picking, a champion that fits none of their open roles is not worth a ban.
    if (theirPicks.length > 0 && !hit && ctx.roles[champ]) continue;
    const meta = metaStrength(ctx, champ);
    const role = hit?.role ?? null;
    const A = hit ? clamp01(hit.p * 2.5) : 0;
    let B = 0;
    let C = 0;
    if (cell && cell.g > 0) {
      const wr = shrunk([cell.g, cell.w]);
      C = clamp01((wr - 0.4) / 0.3) * Math.min(1, cell.g / 5);
      reasons.push({
        text: `${ctx.them.name} picked it in ${cell.g} of ${them.games} games (${pct(rate(cell.g, them.games))}), won ${cell.w} of ${cell.g}`,
        tone: cell.w / cell.g >= 0.55 && cell.g >= 4 ? "warn" : "info",
      });
      const late = cell.gameNo.slice(2).reduce((a, b) => a + b, 0);
      const lateGames = them.gameNo.slice(2).reduce((a, b) => a + b, 0);
      if (lateGame && lateGames >= 5 && late / lateGames > (cell.g / them.games) * 1.3 && late >= 2) {
        reasons.push({ text: `More common for them in games 3 to 5: ${late} of ${lateGames} such games`, tone: "warn" });
      }
    }
    if (hit && role) {
      const pool = poolShare(ctx, "them", role, champ);
      B = clamp01(pool.share * 2);
      if (pool.player && pool.share >= 0.15) {
        reasons.push({
          text: `${pct(pool.share)} of ${pool.player}'s remaining ${ROLE_LABEL[role]} games are on it` + (pool.burned.length ? ` (${pool.burned.join(", ")} already burned)` : ""),
          tone: "warn",
        });
      }
      if (hit.g === 0 && A > 0.1) reasons.push({ text: `Their usual ${ROLE_LABEL[role]} picks are gone; it is one of the strongest left in the league`, tone: "info" });
    }
    if (meta.g >= 8) {
      reasons.push({ text: `League: picked or banned in ${pct(meta.presence)} of games, ${pct(rate(ctx.league.champs[champ].w, meta.g))} win rate over ${meta.g} games`, tone: "info" });
    }
    const ours = us.picks[champ];
    const oursShare = ours ? rate(ours.g, us.games) : 0;
    if (ours && ours.g >= 3 && oursShare >= 0.08) {
      reasons.push({ text: `You play it too (${ours.g} games, won ${ours.w}): banning it costs you a pick`, tone: "warn" });
    }
    const against = them.bansAgainst[champ] ?? 0;
    if (against >= 4 && rate(against, them.games) >= 0.15) {
      reasons.push({ text: `Other teams banned it against them in ${against} of ${them.games} games`, tone: "info" });
    }
    const score = 100 * (0.4 * A + 0.2 * B + 0.15 * C + 0.25 * meta.value) - 30 * oursShare;
    if (score > 5 && reasons.length) out.push({ champ, score, role, reasons });
  }
  return out.sort((a, b) => b.score - a.score || a.champ.localeCompare(b.champ)).slice(0, limit);
}

function pairEdge(table: Record<string, GW>, a: string, b: string, versus: boolean): { edge: number; g: number; w: number } | null {
  const cell = table[pairKey(a, b)];
  if (!cell) return null;
  // versus cells store the wins of the alphabetically first champion
  const w = versus && a > b ? cell[0] - cell[1] : cell[1];
  return { edge: shrunk([cell[0], w]) - 0.5, g: cell[0], w };
}

export function suggestPicks(ctx: Context, limit = 8): Suggestion[] {
  const mine = currentPicks(ctx, "us");
  const theirs = currentPicks(ctx, "them");
  const open = openRoles(mine, ctx.roles);
  const deny = bestLikely(likelyPicks(ctx, "them"));
  const us = ctx.us.bucket;
  const players = lineup(ctx.us);
  const moreGames = !seriesOver(ctx.series) && ctx.series.current + 1 < ctx.series.bestOf && ctx.series.fearless !== "off";
  const topInRole: Record<string, number> = {};
  for (const role of open) {
    const i = ROLES.indexOf(role);
    topInRole[role] = Math.max(1, ...Object.entries(us.picks).filter(([c]) => isFree(ctx, c, "us")).map(([, c]) => c.role[i]));
  }
  const out: Suggestion[] = [];
  for (const champ of ctx.stats.champions) {
    if (!isFree(ctx, champ, "us")) continue;
    const shares = ctx.roles[champ];
    if (!shares) continue;
    const role = open.filter((r) => shares[ROLES.indexOf(r)] >= 0.1).sort((a, b) => shares[ROLES.indexOf(b)] - shares[ROLES.indexOf(a)])[0];
    if (!role) continue;
    const i = ROLES.indexOf(role);
    const reasons: Reason[] = [];
    const cell = us.picks[champ];
    const g = cell?.role[i] ?? 0;
    const w = cell?.rw[i] ?? 0;
    const comfort = g / topInRole[role];
    if (g > 0) {
      reasons.push({ text: `${players[role] ?? "Your " + ROLE_LABEL[role]} has played it ${g} time${g === 1 ? "" : "s"} for you (won ${w})`, tone: g >= 3 && w / g >= 0.5 ? "good" : "info" });
    } else {
      reasons.push({ text: `No games on it for your ${ROLE_LABEL[role]} in this data scope`, tone: "warn" });
    }
    const meta = metaStrength(ctx, champ);
    if (meta.g >= 8) reasons.push({ text: `League: ${pct(rate(ctx.league.champs[champ].w, meta.g))} win rate over ${meta.g} games, in ${pct(meta.presence)} of drafts`, tone: meta.wr >= 0.52 ? "good" : "info" });

    let synergy = 0, sn = 0;
    for (const ally of mine) {
      const e = pairEdge(ctx.stats.pairs, champ, ally, false);
      if (!e) continue;
      synergy += e.edge; sn++;
      if (e.g >= 6 && Math.abs(e.edge) >= 0.05) reasons.push({ text: `All teams, paired with ${ally}: won ${e.w} of ${e.g} games`, tone: e.edge > 0 ? "good" : "warn" });
    }
    let counter = 0, cn = 0;
    for (const enemy of theirs) {
      const e = pairEdge(ctx.stats.versus, champ, enemy, true);
      if (!e) continue;
      counter += e.edge; cn++;
      if (e.g >= 6 && Math.abs(e.edge) >= 0.05) reasons.push({ text: `All teams, against ${enemy}: won ${e.w} of ${e.g} games`, tone: e.edge > 0 ? "good" : "warn" });
    }
    const S = sn ? synergy / sn : 0;
    const V = cn ? counter / cn : 0;
    const d = deny.get(champ);
    const D = d ? clamp01(d.p * 2.5) : 0;
    if (d && d.g >= 3 && d.p >= 0.08) reasons.push({ text: `Also takes it from ${ctx.them.name} (${d.g} games in ${ROLE_LABEL[d.role]})`, tone: "good" });
    const flex = shares.filter((s) => s >= 0.2).length >= 2;
    if (flex && mine.length < 3) reasons.push({ text: `Flex: played in ${ROLES.filter((_, k) => shares[k] >= 0.2).map((r) => ROLE_LABEL[r]).join(" and ")}, hides your plan`, tone: "good" });
    if (moreGames && g > 0 && g === topInRole[role] && g >= 4) {
      reasons.push({ text: `Your most played ${ROLE_LABEL[role]} pick still available: once picked it is gone for the rest of the series`, tone: "warn" });
    }
    const score = 100 * (0.3 * clamp01(comfort) + 0.25 * meta.value + 0.15 * D + (flex && mine.length < 3 ? 0.03 : 0)) + 50 * (S + V);
    out.push({ champ, score, role, reasons });
  }
  return out.sort((a, b) => b.score - a.score || a.champ.localeCompare(b.champ)).slice(0, limit);
}

/** What the opponent is likely to do at their step. */
export function predictOpponent(ctx: Context, limit = 6): Suggestion[] {
  const game = ctx.series.games[ctx.series.current];
  const stepIndex = nextStep(game);
  if (stepIndex === -1) return [];
  const step = stepsOf(game)[stepIndex];
  const them = ctx.them.bucket;
  if (step.type === "pick") {
    return likelyPicks(ctx, "them").slice(0, limit).map((l) => ({
      champ: l.champ,
      score: l.p * 100,
      role: l.role,
      reasons: [{
        text: l.g > 0 ? `${l.g} of their games in ${ROLE_LABEL[l.role]} among champions still available` : `No history in ${ROLE_LABEL[l.role]}; strongest league pick left`,
        tone: "info" as const,
      }],
    }));
  }
  const ourLikely = bestLikely(likelyPicks(ctx, "us"));
  const out: Suggestion[] = [];
  for (const champ of ctx.stats.champions) {
    if (!isFree(ctx, champ, "us")) continue;
    const ban = them.bans[champ];
    const share = ban ? rate(ban.n, them.games) : 0;
    const l = ourLikely.get(champ);
    const score = 100 * (0.6 * clamp01(share * 2) + 0.4 * clamp01((l?.p ?? 0) * 2.5));
    const reasons: Reason[] = [];
    if (ban && ban.n > 0) reasons.push({ text: `They banned it in ${ban.n} of ${them.games} games (${ban.p1} in the first ban phase)`, tone: "info" });
    if (l && l.g >= 3) reasons.push({ text: `It is one of your likely ${ROLE_LABEL[l.role]} picks (${l.g} games)`, tone: "warn" });
    if (score > 4 && reasons.length) out.push({ champ, score, role: l?.role ?? null, reasons });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Suggestions for whoever acts now. */
export function suggest(ctx: Context): { actor: "us" | "them"; type: "ban" | "pick"; label: string; items: Suggestion[] } | null {
  const game = ctx.series.games[ctx.series.current];
  const stepIndex = nextStep(game);
  if (stepIndex === -1) return null;
  const step = stepsOf(game)[stepIndex];
  const actor = actorAt(game, stepIndex);
  const items = actor === "them" ? predictOpponent(ctx) : step.type === "ban" ? suggestBans(ctx) : suggestPicks(ctx);
  return { actor, type: step.type, label: step.label, items };
}

// ------------------------------------------------------------------ draft lean

const logit = (p: number) => Math.log(p / (1 - p));

/**
 * A transparent draft-only estimate of blue's chance to win: champion win rates, pair
 * records and match-up records, each pulled hard toward 50% for small samples, summed in
 * log-odds and scaled by a factor fitted on held-out games (see scripts/backtest.ts).
 * It knows nothing about the teams' strength, only about the champions.
 */
export function draftLean(stats: Stats, league: LeagueView, blue: string[], red: string[], scale = stats.model?.scale ?? 0.3): { blue: number; parts: { champs: number; pairs: number; versus: number; side: number } } {
  const champ = (c: string) => {
    const cell = league.champs[c];
    return cell ? logit(shrunk([cell.g, cell.w], 30)) : 0;
  };
  const pairSum = (team: string[]) => {
    let s = 0;
    for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
      const cell = stats.pairs[pairKey(team[i], team[j])];
      if (cell) s += logit(shrunk(cell, 30));
    }
    return s;
  };
  let versus = 0;
  for (const a of blue) for (const b of red) {
    const cell = stats.versus[pairKey(a, b)];
    if (!cell) continue;
    const winsA = a < b ? cell[1] : cell[0] - cell[1];
    versus += logit(shrunk([cell[0], winsA], 30));
  }
  const champs = blue.reduce((s, c) => s + champ(c), 0) - red.reduce((s, c) => s + champ(c), 0);
  const pairs = pairSum(blue) - pairSum(red);
  const side = blue.length + red.length > 0 && league.games ? logit(clamp01(shrunk([league.games, league.blueWins], 30))) : 0;
  const x = scale * (champs + pairs + versus) + side;
  return { blue: 1 / (1 + Math.exp(-x)), parts: { champs, pairs, versus, side } };
}
