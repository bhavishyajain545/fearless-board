import { emptyBucket } from "./aggregate";
import type { ChampCell, EventInfo, GW, Role, Stats, TeamBucket, TeamEntry } from "./types";
import { ROLES } from "./types";

export interface Scope {
  id: string;
  label: string;
  hint: string;
}

export const SCOPES: Scope[] = [
  { id: "recent", label: "Recent form", hint: "Each team's latest events, newest first, until at least 30 games are covered" },
  { id: "season", label: "This season", hint: "Every event of the latest season in the data" },
  { id: "all", label: "All data", hint: "Everything in the data set (2025 and 2026 seasons)" },
];

const RECENT_MIN_GAMES = 30;

function add(a: number[], b: number[]) {
  for (let i = 0; i < b.length; i++) a[i] = (a[i] ?? 0) + b[i];
}

export function mergeBuckets(buckets: TeamBucket[]): TeamBucket {
  const out = emptyBucket();
  for (const b of buckets) {
    out.games += b.games;
    out.wins += b.wins;
    add(out.blue, b.blue);
    add(out.red, b.red);
    add(out.first, b.first);
    add(out.second, b.second);
    for (const key of Object.keys(out.sideOrder) as (keyof TeamBucket["sideOrder"])[]) add(out.sideOrder[key], b.sideOrder[key]);
    add(out.gameNo, b.gameNo);
    for (const [champ, cell] of Object.entries(b.picks)) {
      const t = (out.picks[champ] ??= { g: 0, w: 0, role: [0, 0, 0, 0, 0], rw: [0, 0, 0, 0, 0], gameNo: [0, 0, 0, 0, 0], blue: 0, p1: 0, fp: 0 });
      t.g += cell.g; t.w += cell.w; t.blue += cell.blue; t.p1 += cell.p1; t.fp += cell.fp;
      add(t.role, cell.role); add(t.rw, cell.rw); add(t.gameNo, cell.gameNo);
    }
    for (const [champ, cell] of Object.entries(b.bans)) {
      const t = (out.bans[champ] ??= { n: 0, gameNo: [0, 0, 0, 0, 0], blue: 0, p1: 0 });
      t.n += cell.n; t.blue += cell.blue; t.p1 += cell.p1;
      add(t.gameNo, cell.gameNo);
    }
    for (const [champ, n] of Object.entries(b.bansAgainst)) out.bansAgainst[champ] = (out.bansAgainst[champ] ?? 0) + n;
    for (const [name, cell] of Object.entries(b.players)) {
      const t = (out.players[name] ??= { role: [0, 0, 0, 0, 0], g: 0, champs: {} });
      t.g += cell.g;
      add(t.role, cell.role);
      for (const [champ, gw] of Object.entries(cell.champs)) {
        const c = (t.champs[champ] ??= [0, 0]);
        c[0] += gw[0]; c[1] += gw[1];
      }
    }
    for (const key of Object.keys(out.macro) as (keyof TeamBucket["macro"])[]) out.macro[key] += b.macro[key];
  }
  return out;
}

export function eventsInScope(stats: Stats, scope: string, team?: TeamEntry): EventInfo[] {
  const latestYear = Math.max(...stats.events.map((e) => e.year));
  const mine = team ? stats.events.filter((e) => team.events[e.id]) : stats.events;
  if (scope === "all") return mine;
  if (scope === "season") return mine.filter((e) => e.year === latestYear);
  // recent
  if (!team) return stats.events.filter((e) => e.year === latestYear);
  const newestFirst = [...mine].sort((a, b) => b.to.localeCompare(a.to));
  const out: EventInfo[] = [];
  let games = 0;
  for (const event of newestFirst) {
    out.push(event);
    games += team.events[event.id].games;
    if (games >= RECENT_MIN_GAMES) break;
  }
  return out;
}

export interface TeamView {
  id: string;
  name: string;
  bucket: TeamBucket;
  events: EventInfo[];
}

export function teamView(stats: Stats, teamId: string, scope: string): TeamView | null {
  const team = stats.teams.find((t) => t.id === teamId);
  if (!team) return null;
  const events = eventsInScope(stats, scope, team);
  return { id: team.id, name: team.name, events, bucket: mergeBuckets(events.map((e) => team.events[e.id])) };
}

export interface LeagueView {
  games: number;
  blueWins: number;
  champs: Record<string, ChampCell>;
  events: EventInfo[];
}

export function leagueView(stats: Stats, scope: string): LeagueView {
  const events = eventsInScope(stats, scope);
  const out: LeagueView = { games: 0, blueWins: 0, champs: {}, events };
  for (const event of events) {
    const b = stats.league[event.id];
    if (!b) continue;
    out.games += b.games;
    out.blueWins += b.blueWins;
    for (const [champ, cell] of Object.entries(b.champs)) {
      const t = (out.champs[champ] ??= { g: 0, w: 0, bans: 0, role: [0, 0, 0, 0, 0] });
      t.g += cell.g; t.w += cell.w; t.bans += cell.bans;
      add(t.role, cell.role);
    }
  }
  return out;
}

/** Role shares over the whole data set (roles change slowly, and more games means fewer gaps). */
export function roleTable(stats: Stats): Record<string, number[]> {
  const total: Record<string, number[]> = {};
  for (const bucket of Object.values(stats.league)) {
    for (const [champ, cell] of Object.entries(bucket.champs)) add((total[champ] ??= [0, 0, 0, 0, 0]), cell.role);
  }
  const out: Record<string, number[]> = {};
  for (const [champ, counts] of Object.entries(total)) {
    const sum = counts.reduce((a, b) => a + b, 0);
    out[champ] = sum ? counts.map((c) => c / sum) : [0, 0, 0, 0, 0];
  }
  return out;
}

/** Roles a champion is really played in: at least 10% of its games (and always its main one). */
export function rolesOf(shares: number[] | undefined): Role[] {
  if (!shares || shares.every((s) => s === 0)) return [];
  const max = Math.max(...shares);
  return ROLES.filter((_, i) => shares[i] >= 0.1 || shares[i] === max);
}

export function mainRole(shares: number[] | undefined): Role | null {
  if (!shares || shares.every((s) => s === 0)) return null;
  return ROLES[shares.indexOf(Math.max(...shares))];
}

/** Win rate pulled toward 50% when the sample is small: (wins + k/2) / (games + k). */
export function shrunk(gw: GW | undefined, k = 10): number {
  if (!gw) return 0.5;
  return (gw[1] + k / 2) / (gw[0] + k);
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const rate = (n: number, d: number) => (d > 0 ? n / d : 0);

/** A team's main player per role in this view (most games in the role). */
export function lineup(view: TeamView): Record<Role, string | null> {
  const out = { top: null, jungle: null, mid: null, bot: null, support: null } as Record<Role, string | null>;
  ROLES.forEach((role, i) => {
    let best = 0;
    for (const [name, cell] of Object.entries(view.bucket.players)) {
      if (cell.role[i] > best) { best = cell.role[i]; out[role] = name; }
    }
  });
  return out;
}

/** A team's champions in a role, most played first. */
export function depthChart(view: TeamView, role: Role): { champ: string; g: number; w: number }[] {
  const i = ROLES.indexOf(role);
  return Object.entries(view.bucket.picks)
    .filter(([, c]) => c.role[i] > 0)
    .map(([champ, c]) => ({ champ, g: c.role[i], w: c.rw[i] }))
    .sort((a, b) => b.g - a.g || a.champ.localeCompare(b.champ));
}
