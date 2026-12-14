import type { BanCell, ChampCell, EventInfo, LeagueBucket, PatchRange, PickCell, RawGame, Stats, TeamBucket, TeamEntry } from "./types";

export const MIN_BUCKET_GAMES = 5;

export function comparePatch(a: string, b: string): number {
  if (a === b) return 0;
  if (a === "unknown") return -1;
  if (b === "unknown") return 1;
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  if (left.every(Number.isFinite) && right.every(Number.isFinite)) {
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      if (left[i] !== right[i]) return left[i] - right[i];
    }
    return left.length - right.length;
  }
  return a.localeCompare(b, undefined, { numeric: true });
}

export const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function emptyBucket(): TeamBucket {
  return {
    games: 0, wins: 0, blue: [0, 0], red: [0, 0], first: [0, 0], second: [0, 0],
    sideOrder: { blueFirst: [0, 0], blueSecond: [0, 0], redFirst: [0, 0], redSecond: [0, 0] }, gameNo: [0, 0, 0, 0, 0],
    picks: {}, bans: {}, bansAgainst: {}, players: {},
    macro: { blood: 0, dragon: 0, tower: 0, herald: 0, baron: 0, grubs: 0, seconds: 0, n: 0 },
  };
}

const emptyPick = (): PickCell => ({ g: 0, w: 0, role: [0, 0, 0, 0, 0], rw: [0, 0, 0, 0, 0], gameNo: [0, 0, 0, 0, 0], blue: 0, p1: 0, fp: 0 });
const emptyBan = (): BanCell => ({ n: 0, gameNo: [0, 0, 0, 0, 0], blue: 0, p1: 0 });
const emptyChamp = (): ChampCell => ({ g: 0, w: 0, bans: 0, role: [0, 0, 0, 0, 0] });

function add(target: number[], source: number[]) {
  for (let i = 0; i < source.length; i++) target[i] = (target[i] ?? 0) + source[i];
}

function mergeTeamBucket(target: TeamBucket, source: TeamBucket) {
  target.games += source.games;
  target.wins += source.wins;
  add(target.blue, source.blue); add(target.red, source.red); add(target.first, source.first); add(target.second, source.second);
  for (const key of Object.keys(target.sideOrder) as (keyof TeamBucket["sideOrder"])[]) add(target.sideOrder[key], source.sideOrder[key]);
  add(target.gameNo, source.gameNo);
  for (const [champ, cell] of Object.entries(source.picks)) {
    const merged = (target.picks[champ] ??= emptyPick());
    merged.g += cell.g; merged.w += cell.w; merged.blue += cell.blue; merged.p1 += cell.p1; merged.fp += cell.fp;
    add(merged.role, cell.role); add(merged.rw, cell.rw); add(merged.gameNo, cell.gameNo);
  }
  for (const [champ, cell] of Object.entries(source.bans)) {
    const merged = (target.bans[champ] ??= emptyBan());
    merged.n += cell.n; merged.blue += cell.blue; merged.p1 += cell.p1;
    add(merged.gameNo, cell.gameNo);
  }
  for (const [champ, n] of Object.entries(source.bansAgainst)) target.bansAgainst[champ] = (target.bansAgainst[champ] ?? 0) + n;
  for (const [name, cell] of Object.entries(source.players)) {
    const merged = (target.players[name] ??= { role: [0, 0, 0, 0, 0], g: 0, champs: {} });
    merged.g += cell.g; add(merged.role, cell.role);
    for (const [champ, gw] of Object.entries(cell.champs)) {
      const current = (merged.champs[champ] ??= [0, 0]);
      current[0] += gw[0]; current[1] += gw[1];
    }
  }
  for (const key of Object.keys(target.macro) as (keyof TeamBucket["macro"])[]) target.macro[key] += source.macro[key];
}

function mergeLeagueBucket(target: LeagueBucket, source: LeagueBucket) {
  target.games += source.games;
  target.blueWins += source.blueWins;
  for (const [champ, cell] of Object.entries(source.champs)) {
    const merged = (target.champs[champ] ??= emptyChamp());
    merged.g += cell.g; merged.w += cell.w; merged.bans += cell.bans;
    add(merged.role, cell.role);
  }
}

function patchRanges<T extends { games: number }>(
  buckets: Map<string, T>,
  empty: () => T,
  merge: (target: T, source: T) => void,
): PatchRange<T>[] {
  const ranges: PatchRange<T>[] = [];
  let current: T | null = null;
  let from = "";
  let to = "";
  for (const [patch, bucket] of [...buckets.entries()].sort(([a], [b]) => comparePatch(a, b))) {
    if (!current) {
      current = empty();
      from = patch;
    }
    merge(current, bucket);
    to = patch;
    if (current.games >= MIN_BUCKET_GAMES) {
      ranges.push({ from, to, bucket: current });
      current = null;
    }
  }
  if (current && ranges.length) {
    const tail = ranges[ranges.length - 1];
    merge(tail.bucket, current);
    tail.to = to;
  }
  return ranges;
}

/** "PT28M59.998S" -> seconds */
export function isoSeconds(text: string | null | undefined): number {
  if (!text) return 0;
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(text);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface AggregateOptions {
  /** Pairs and match-ups seen in fewer games than this are dropped (they are noise, and it keeps the file small). */
  minPairGames?: number;
  source?: string;
  generated?: string;
}

/**
 * Turns per-game records into the additive statistics the app ships with.
 * The output holds counts only: no game, series or draft can be rebuilt from it.
 */
export function aggregate(games: RawGame[], options: AggregateOptions = {}): Stats {
  const minPair = options.minPairGames ?? 4;
  const events = new Map<string, EventInfo>();
  const teams = new Map<string, TeamEntry>();
  const teamPatchBuckets = new Map<string, Record<string, Map<string, TeamBucket>>>();
  const leaguePatchBuckets: Record<string, Map<string, LeagueBucket>> = {};
  const eventPatches = new Map<string, Set<string>>();
  const allPatches = new Set<string>();
  const pairs: Record<string, [number, number]> = {};
  const versus: Record<string, [number, number]> = {};
  const champions = new Set<string>();
  const seriesIds = new Set<string>();

  for (const game of games) {
    if (game.teams.length !== 2) continue;
    seriesIds.add(`${game.series}/${game.session}`);
    const patch = game.patch?.trim() || "unknown";
    allPatches.add(patch);
    const eventId = slug(game.event);
    let event = events.get(eventId);
    if (!event) {
      const year = Number(/(20\d\d)/.exec(game.event)?.[1] ?? game.date.slice(0, 4));
      event = { id: eventId, name: game.event, league: game.event.split(" - ")[0], year, from: game.date, to: game.date, games: 0, patches: [] };
      events.set(eventId, event);
    }
    let seenPatches = eventPatches.get(eventId);
    if (!seenPatches) {
      seenPatches = new Set();
      eventPatches.set(eventId, seenPatches);
    }
    seenPatches.add(patch);
    event.games++;
    if (game.date < event.from) event.from = game.date;
    if (game.date > event.to) event.to = game.date;

    const patchLeague = (leaguePatchBuckets[eventId] ??= new Map());
    let lb = patchLeague.get(patch);
    if (!lb) {
      lb = { games: 0, blueWins: 0, champs: {} };
      patchLeague.set(patch, lb);
    }
    lb.games++;
    const gameNo = Math.min(Math.max(game.game, 1), 5) - 1;

    const orderedDraft = [...game.draft].sort((a, b) => Number(a.n) - Number(b.n));
    const firstAction = orderedDraft[0];
    const firstDraftTeam = firstAction && game.teams.some((team) => team.id === firstAction.team) ? firstAction.team : null;
    const firstPickedChamp = orderedDraft.find((action) => action.type === "pick")?.champ ?? null;
    const bans: Record<string, string[]> = {};
    const pickOrder: Record<string, string[]> = {};
    for (const action of orderedDraft) {
      champions.add(action.champ);
      if (action.type === "ban") (bans[action.team] ??= []).push(action.champ);
      else {
        (pickOrder[action.team] ??= []).push(action.champ);
      }
    }

    for (const team of game.teams) {
      const opponent = game.teams.find((t) => t !== team)!;
      let entry = teams.get(team.id);
      if (!entry) {
        entry = { id: team.id, name: team.name, leagues: [], lastSeen: game.date, events: {} };
        teams.set(team.id, entry);
        teamPatchBuckets.set(team.id, {});
      }
      if (game.date >= entry.lastSeen) {
        entry.lastSeen = game.date;
        entry.name = team.name;
      }
      if (!entry.leagues.includes(event.league)) entry.leagues.push(event.league);
      const eventBuckets = teamPatchBuckets.get(team.id)!;
      const patchBuckets = (eventBuckets[eventId] ??= new Map());
      let bucket = patchBuckets.get(patch);
      if (!bucket) {
        bucket = emptyBucket();
        patchBuckets.set(patch, bucket);
      }
      const won = team.won ? 1 : 0;
      bucket.games++;
      bucket.wins += won;
      bucket[team.side][0]++;
      bucket[team.side][1] += won;
      bucket.gameNo[gameNo]++;
      if (firstDraftTeam) {
        const draftingFirst = team.id === firstDraftTeam;
        const record = draftingFirst ? bucket.first : bucket.second;
        record[0]++;
        record[1] += won;
        const sideOrder = `${team.side}${draftingFirst ? "First" : "Second"}` as keyof TeamBucket["sideOrder"];
        bucket.sideOrder[sideOrder][0]++;
        bucket.sideOrder[sideOrder][1] += won;
      }
      if (team.side === "blue" && team.won) lb.blueWins++;

      const order = pickOrder[team.id] ?? [];
      team.players.forEach((player, roleIndex) => {
        const champ = player.champ;
        if (!champ || roleIndex > 4) return;
        champions.add(champ);
        const cell = (bucket.picks[champ] ??= emptyPick());
        cell.g++;
        cell.w += won;
        cell.role[roleIndex]++;
        cell.rw[roleIndex] += won;
        cell.gameNo[gameNo]++;
        if (team.side === "blue") cell.blue++;
        const at = order.indexOf(champ);
        if (at > -1 && at < 3) cell.p1++;
        if (team.id === firstDraftTeam && champ === firstPickedChamp) cell.fp++;

        const who = (bucket.players[player.name] ??= { role: [0, 0, 0, 0, 0], g: 0, champs: {} });
        who.g++;
        who.role[roleIndex]++;
        const mine = (who.champs[champ] ??= [0, 0]);
        mine[0]++;
        mine[1] += won;

        const lc = (lb.champs[champ] ??= emptyChamp());
        lc.g++;
        lc.w += won;
        lc.role[roleIndex]++;
      });

      (bans[team.id] ?? []).forEach((champ, i) => {
        const cell = (bucket.bans[champ] ??= emptyBan());
        cell.n++;
        cell.gameNo[gameNo]++;
        if (team.side === "blue") cell.blue++;
        if (i < 3) cell.p1++;
        (lb.champs[champ] ??= emptyChamp()).bans++;
      });
      for (const champ of bans[opponent.id] ?? []) bucket.bansAgainst[champ] = (bucket.bansAgainst[champ] ?? 0) + 1;

      const first = game.first ?? {};
      if (Object.keys(first).length > 0) {
        bucket.macro.n++;
        for (const key of ["blood", "dragon", "tower", "herald", "baron"] as const) {
          if (first[key] === team.id) bucket.macro[key]++;
        }
        bucket.macro.grubs += game.grubs?.[team.id] ?? 0;
        bucket.macro.seconds += isoSeconds(game.duration);
      }

      const mine = team.players.map((p) => p.champ).filter((c): c is string => !!c);
      for (let i = 0; i < mine.length; i++) {
        for (let j = i + 1; j < mine.length; j++) {
          const cell = (pairs[pairKey(mine[i], mine[j])] ??= [0, 0]);
          cell[0]++;
          cell[1] += won;
        }
      }
    }

    const [a, b] = game.teams;
    for (const pa of a.players) {
      for (const pb of b.players) {
        if (!pa.champ || !pb.champ || pa.champ === pb.champ) continue;
        const cell = (versus[pairKey(pa.champ, pb.champ)] ??= [0, 0]);
        cell[0]++;
        const first = pa.champ < pb.champ ? a : b;
        if (first.won) cell[1]++;
      }
    }
  }

  const keep = (table: Record<string, [number, number]>) =>
    Object.fromEntries(Object.entries(table).filter(([, v]) => v[0] >= minPair).sort(([x], [y]) => x.localeCompare(y)));
  const dates = games.map((g) => g.date).sort();
  const rangedTeams = [...teams.values()].map((team) => {
    const eventBuckets = teamPatchBuckets.get(team.id)!;
    const rangedEvents = Object.fromEntries(Object.entries(eventBuckets)
      .map(([eventId, buckets]) => [eventId, patchRanges(buckets, emptyBucket, mergeTeamBucket)] as const)
      .filter(([, ranges]) => ranges.length > 0));
    return { ...team, events: rangedEvents };
  }).filter((team) => Object.keys(team.events).length > 0);
  const league = Object.fromEntries(Object.entries(leaguePatchBuckets)
    .map(([eventId, buckets]) => [eventId, patchRanges(buckets, () => ({ games: 0, blueWins: 0, champs: {} }), mergeLeagueBucket)] as const));
  for (const event of events.values()) event.patches = [...(eventPatches.get(event.id) ?? [])].sort(comparePatch);
  return {
    generated: options.generated ?? new Date().toISOString().slice(0, 10),
    source: options.source ?? "",
    games: games.length,
    series: seriesIds.size,
    from: dates[0] ?? "",
    to: dates[dates.length - 1] ?? "",
    events: [...events.values()].sort((x, y) => x.from.localeCompare(y.from)),
    champions: [...champions].sort((x, y) => x.localeCompare(y)),
    patches: [...allPatches].sort(comparePatch),
    teams: rangedTeams.sort((x, y) => x.name.localeCompare(y.name)),
    league,
    pairs: keep(pairs),
    versus: keep(versus),
  };
}
