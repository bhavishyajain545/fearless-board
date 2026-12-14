import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { aggregate, comparePatch, isoSeconds, MIN_BUCKET_GAMES, pairKey } from "../src/engine/aggregate";
import { depthChart, eventsInScope, leagueView, lineup, mainRole, mergeBuckets, roleTable, rolesOf, shrunk, teamView } from "../src/engine/stats";
import type { Stats, TeamBucket, TeamEntry } from "../src/engine/types";
import { game, sampleGames } from "./fixtures";

const stats = aggregate(sampleGames(), { minPairGames: 1 });
const A = stats.teams.find((t) => t.id === "A")!;
const firstBucket = (team: TeamEntry) => Object.values(team.events)[0][0].bucket;

function gamesForPatches(groups: { patch: string; count: number; event?: string }[]) {
  let index = 0;
  return groups.flatMap(({ patch, count, event = "Test League - Split 1 2026" }) =>
    Array.from({ length: count }, () => {
      index++;
      const raw = game({
        series: `synthetic-${index}`, game: 1, date: `2026-01-${String(Math.min(index, 28)).padStart(2, "0")}`, event,
        blue: { id: "A", name: "Alpha", picks: ["Atlas", "Dagger", "Glyph", "Javelin", "Mantle"], won: index % 2 === 0 },
        red: { id: "B", name: "Beta", picks: ["Boulder", "Ember", "Hex", "Kite", "Nook"] },
      });
      return { ...raw, patch };
    }),
  );
}

describe("aggregate", () => {
  it("compares numeric patch parts and sorts unknown first", () => {
    expect(comparePatch("15.9", "15.10")).toBeLessThan(0);
    expect(comparePatch("15.10", "16.1")).toBeLessThan(0);
    expect(comparePatch("unknown", "15.1")).toBeLessThan(0);
    expect(comparePatch("15.9", "15.9")).toBe(0);
  });

  it("counts games, wins and sides per team", () => {
    const b = firstBucket(A);
    expect(stats.games).toBe(12);
    expect(stats.series).toBe(6);
    expect(b.games).toBe(12);
    expect(b.blue[0]).toBe(6);
    expect(b.red[0]).toBe(6);
    expect(b.wins).toBe(6 + 4); // all six game 1s, and the game 2s Beta did not win
    expect(b.gameNo).toEqual([6, 6, 0, 0, 0]);
    expect(b.first).toEqual([6, 6]);
    expect(b.second).toEqual([6, 4]);
    expect(b.sideOrder).toEqual({ blueFirst: [6, 6], blueSecond: [0, 0], redFirst: [0, 0], redSecond: [6, 4] });
    expect(b.first[0] + b.second[0]).toBe(b.games);
    expect(Object.values(b.sideOrder).reduce((sum, record) => sum + record[0], 0)).toBe(b.games);
  });

  it("records picks with role, game number, phase and first pick", () => {
    const atlas = firstBucket(A).picks.Atlas;
    expect(atlas).toMatchObject({ g: 6, w: 6, role: [6, 0, 0, 0, 0], rw: [6, 0, 0, 0, 0], gameNo: [6, 0, 0, 0, 0], blue: 6, fp: 6, p1: 6 });
    const hex = firstBucket(A).picks.Hex;
    expect(hex.role).toEqual([0, 0, 6, 0, 0]);
    expect(hex.fp).toBe(0);
  });

  it("counts a red-side first pick for the red team, independent of map side", () => {
    const raw = game({
      series: "red-first", game: 1, firstPick: "red",
      blue: { id: "A", name: "Alpha", picks: ["Atlas", "Dagger", "Glyph", "Javelin", "Mantle"], won: false },
      red: { id: "B", name: "Beta", picks: ["Boulder", "Ember", "Hex", "Kite", "Nook"] },
    });
    const redFirst = { ...raw, draft: [...raw.draft].reverse() };
    const result = aggregate(Array.from({ length: 5 }, (_, i) => ({ ...redFirst, series: `red-first-${i}` })), { minPairGames: 1 });
    const alpha = result.teams.find((team) => team.id === "A")!.events["test-league-split-1-2026"][0].bucket;
    const beta = result.teams.find((team) => team.id === "B")!.events["test-league-split-1-2026"][0].bucket;
    expect(beta.picks.Boulder.fp).toBe(5);
    expect(alpha.picks.Atlas.fp).toBe(0);
    expect(beta.first).toEqual([5, 5]);
    expect(alpha.second).toEqual([5, 0]);
    expect(beta.sideOrder.redFirst).toEqual([5, 5]);
    expect(alpha.sideOrder.blueSecond).toEqual([5, 0]);
  });

  it("does not assign first/second records to games without draft actions", () => {
    const noDraft = { ...sampleGames()[0], draft: [] };
    const result = aggregate(Array.from({ length: 5 }, (_, i) => ({ ...noDraft, series: `no-draft-${i}` })), { minPairGames: 1 });
    for (const team of result.teams) {
      const bucket = firstBucket(team);
      expect(bucket.first).toEqual([0, 0]);
      expect(bucket.second).toEqual([0, 0]);
      expect(Object.values(bucket.sideOrder).reduce((sum, record) => sum + record[0], 0)).toBe(0);
    }
  });

  it("records bans made and bans faced", () => {
    const b = firstBucket(A);
    expect(b.bans.Hex).toMatchObject({ n: 6, blue: 6, p1: 6 });
    expect(b.bans.Iris).toMatchObject({ n: 6, blue: 0 });
    expect(b.bansAgainst).toEqual({ Cinder: 6, Atlas: 6 });
  });

  it("records macro firsts only for the team that took them", () => {
    const m = firstBucket(A).macro;
    expect(m.n).toBe(12);
    expect(m.blood).toBe(6); // blue in game 1
    expect(m.dragon).toBe(6); // red in game 2
    expect(m.seconds).toBe(12 * 1800);
  });

  it("keeps pair and match-up records from both points of view", () => {
    expect(stats.pairs[pairKey("Atlas", "Dagger")]).toEqual([6, 6]);
    const v = stats.versus[pairKey("Atlas", "Boulder")]; // Atlas (Alpha, won) vs Boulder (Beta) in game 1
    expect(v).toEqual([6, 6]);
    const w = stats.versus[pairKey("Boulder", "Atlas")];
    expect(w).toBe(v);
  });

  it("drops rare pairs by default", () => {
    const s = aggregate(sampleGames());
    expect(Object.values(s.pairs).every((p) => p[0] >= 4)).toBe(true);
  });

  it("holds no per-game record", () => {
    const text = JSON.stringify(stats);
    expect(text).not.toContain("draft");
    expect(text).not.toMatch(/"series":\s*"/);
    expect(text).not.toContain("s0");
  });

  it("groups whole patches into ranges of at least five and merges a short tail", () => {
    const input = gamesForPatches([
      { patch: "15.9", count: 5 },
      { patch: "15.10", count: 5 },
      { patch: "16.1", count: 2 },
    ]);
    const result = aggregate(input, { minPairGames: 1 });
    const ranges = result.teams.find((team) => team.id === "A")!.events["test-league-split-1-2026"];

    expect(ranges.map(({ from, to, bucket }) => [from, to, bucket.games])).toEqual([
      ["15.9", "15.9", 5],
      ["15.10", "16.1", 7],
    ]);
    expect(ranges.every((range) => range.bucket.games >= MIN_BUCKET_GAMES)).toBe(true);
    expect(ranges.map(({ from, to }) => [from, to])).not.toContainEqual(["15.10", "15.10"]);
    expect(result.league["test-league-split-1-2026"].map((range) => range.bucket.games)).toEqual([5, 7]);
    expect(result.patches).toEqual(["15.9", "15.10", "16.1"]);
    expect(result.events[0].patches).toEqual(["15.9", "15.10", "16.1"]);
  });

  it("keeps a patch intact even when it exceeds multiple bucket thresholds", () => {
    const result = aggregate(gamesForPatches([{ patch: "16.1", count: 12 }]), { minPairGames: 1 });
    const ranges = result.teams.find((team) => team.id === "A")!.events["test-league-split-1-2026"];
    expect(ranges).toHaveLength(1);
    expect(ranges[0].bucket.games).toBe(12);
  });

  it("maps missing or empty game patches to unknown", () => {
    const raw = sampleGames().slice(0, 5);
    const result = aggregate(raw.map((entry, index) => ({ ...entry, patch: index === 0 ? "" : undefined as unknown as string })), { minPairGames: 1 });
    expect(result.patches).toEqual(["unknown"]);
    expect(result.events[0].patches).toEqual(["unknown"]);
    expect(result.teams[0].events["test-league-split-1-2026"][0].from).toBe("unknown");
  });

  it("omits teams with fewer than five event games but retains league and pair counts", () => {
    const result = aggregate(gamesForPatches([{ patch: "16.1", count: 4 }]), { minPairGames: 1 });
    expect(result.teams).toHaveLength(0);
    expect(result.league["test-league-split-1-2026"]).toEqual([]);
    expect(Object.values(result.pairs).some(([games]) => games === 4)).toBe(true);
    expect(Object.values(result.versus).some(([games]) => games === 4)).toBe(true);
  });

  it("merging every team range preserves all additive team totals", () => {
    const result = aggregate(gamesForPatches([
      { patch: "15.9", count: 5 }, { patch: "15.10", count: 2 }, { patch: "16.1", count: 5 },
    ]), { minPairGames: 1 });
    const team = result.teams.find((entry) => entry.id === "A")!;
    const merged = mergeBuckets(Object.values(team.events).flatMap((ranges) => ranges.map((range) => range.bucket)));
    const unsplit = firstBucket(aggregate(gamesForPatches([{ patch: "16.1", count: 12 }]), { minPairGames: 1 }).teams.find((entry) => entry.id === "A")!);
    const comparable = (bucket: TeamBucket) => ({
      games: bucket.games, wins: bucket.wins, blue: bucket.blue, red: bucket.red, first: bucket.first, second: bucket.second,
      sideOrder: bucket.sideOrder, picks: bucket.picks, bans: bucket.bans,
    });
    expect(comparable(merged)).toEqual(comparable(unsplit));
  });

  it("publishes no team or league bucket below five games", () => {
    const published = JSON.parse(readFileSync(new URL("../public/data/stats.json", import.meta.url), "utf8")) as Stats;
    const teamRanges = published.teams.flatMap((team) => Object.values(team.events).flat());
    const leagueRanges = Object.values(published.league).flat();
    expect(teamRanges.length).toBeGreaterThan(0);
    expect(leagueRanges.length).toBeGreaterThan(0);
    expect(teamRanges.every((range) => range.bucket.games >= MIN_BUCKET_GAMES)).toBe(true);
    expect(leagueRanges.every((range) => range.bucket.games >= MIN_BUCKET_GAMES)).toBe(true);
  });

  it("parses durations", () => {
    expect(isoSeconds("PT28M59.998S")).toBeCloseTo(1739.998);
    expect(isoSeconds("PT1H2M3S")).toBe(3723);
    expect(isoSeconds(null)).toBe(0);
    expect(isoSeconds("nonsense")).toBe(0);
  });
});

describe("views", () => {
  it("merging buckets is the same as aggregating everything at once", () => {
    const games = sampleGames();
    const first = games.slice(0, 6).map((g) => ({ ...g, event: "Test League - Split 1 2025", date: "2025-03-01" }));
    const split = aggregate([...first, ...games.slice(6)], { minPairGames: 1 });
    const team = split.teams.find((t) => t.id === "A")!;
    expect(Object.keys(team.events)).toHaveLength(2);
    expect(mergeBuckets(Object.values(team.events).flatMap((ranges) => ranges.map((range) => range.bucket)))).toEqual(firstBucket(A));
  });

  it("scopes pick the right events", () => {
    const games = sampleGames();
    const old = games.slice(0, 6).map((g) => ({ ...g, event: "Test League - Split 1 2025", date: "2025-03-01" }));
    const s = aggregate([...old, ...games.slice(6)]);
    const team = s.teams.find((t) => t.id === "A")!;
    expect(eventsInScope(s, "all", team)).toHaveLength(2);
    expect(eventsInScope(s, "season", team).map((e) => e.year)).toEqual([2026]);
    // recent: newest first until 30 games; 6 + 6 < 30 so both are taken
    expect(eventsInScope(s, "recent", team)).toHaveLength(2);
    expect(teamView(s, "A", "season")!.bucket.games).toBe(6);
    expect(teamView(s, "nobody", "all")).toBeNull();
    expect(leagueView(s, "season").games).toBe(6);
  });

  it("filters team and league views by minimum range start patch", () => {
    const s = aggregate(gamesForPatches([{ patch: "16.1", count: 5 }, { patch: "16.2", count: 5 }]), { minPairGames: 1 });
    const team = teamView(s, "A", "all", "16.2")!;
    const league = leagueView(s, "all", "16.2");
    expect(team.bucket.games).toBe(5);
    expect(team.patches).toEqual(["16.2", "16.2"]);
    expect(league.games).toBe(5);
    expect(league.patches).toEqual(["16.2", "16.2"]);
    expect(teamView(s, "A", "all", "17.1")!.patches).toBeNull();
    expect(leagueView(s, "all", "17.1").patches).toBeNull();
  });

  it("counts only passing ranges toward recent scope's 30-game target", () => {
    const old = gamesForPatches([{ patch: "16.1", count: 20, event: "Test League - Old 2025" }]);
    const recent = gamesForPatches([{ patch: "16.2", count: 20, event: "Test League - New 2026" }]).map((g, i) => ({
      ...g, date: `2026-02-${String(i + 1).padStart(2, "0")}`,
    }));
    const s = aggregate([...old, ...recent], { minPairGames: 1 });
    const team = s.teams.find((entry) => entry.id === "A")!;
    expect(eventsInScope(s, "recent", team)).toHaveLength(2);
    expect(eventsInScope(s, "recent", team, "16.2").map((event) => event.name)).toEqual(["Test League - New 2026"]);
    expect(teamView(s, "A", "recent", "16.2")!.bucket.games).toBe(20);
  });

  it("the league view's recent scope is the latest season, with and without a minimum patch", () => {
    const old = gamesForPatches([{ patch: "16.1", count: 20, event: "Test League - Old 2025" }]);
    const early = gamesForPatches([{ patch: "16.2", count: 6, event: "Test League - Spring 2026" }]).map((g, i) => ({ ...g, date: `2026-02-${String(i + 1).padStart(2, "0")}` }));
    const late = gamesForPatches([{ patch: "16.3", count: 6, event: "Test League - Summer 2026" }]).map((g, i) => ({ ...g, date: `2026-06-${String(i + 1).padStart(2, "0")}` }));
    const s = aggregate([...old, ...early, ...late], { minPairGames: 1 });

    // 12 games in 2 events is below the 30-game target, but the 2025 event is not in the latest season anyway
    expect(eventsInScope(s, "recent").map((e) => e.name)).toEqual(eventsInScope(s, "season").map((e) => e.name));
    expect(eventsInScope(s, "recent")).toHaveLength(2);
    expect(leagueView(s, "recent")).toEqual(leagueView(s, "season"));
    expect(leagueView(s, "recent").games).toBe(12);
    expect(leagueView(s, "recent", "16.3")).toEqual(leagueView(s, "season", "16.3"));
    expect(leagueView(s, "recent", "16.3").games).toBe(6);
    expect(leagueView(s, "recent", "17.1")).toEqual(leagueView(s, "season", "17.1"));
  });

  it("derives roles, line-up and depth chart", () => {
    const roles = roleTable(stats);
    expect(mainRole(roles.Atlas)).toBe("top");
    expect(rolesOf(roles.Hex)).toEqual(["mid"]);
    expect(rolesOf(undefined)).toEqual([]);
    const view = teamView(stats, "A", "all")!;
    expect(lineup(view).mid).toBe("A-player-2");
    expect(depthChart(view, "top").map((c) => [c.champ, c.g, c.w])).toEqual([["Atlas", 6, 6], ["Boulder", 6, 4]]);
  });

  it("a champion played in two roles is flex", () => {
    const roleGames = [
      game({ series: "x", game: 1, blue: { id: "A", name: "Alpha", picks: ["Atlas", "Dagger", "Glyph", "Javelin", "Mantle"], won: true }, red: { id: "B", name: "Beta", picks: ["Glyph2", "Atlas2", "Boulder", "Kite", "Nook"] } }),
      game({ series: "y", game: 1, blue: { id: "A", name: "Alpha", picks: ["Glyph", "Dagger", "Atlas", "Javelin", "Mantle"], won: true }, red: { id: "B", name: "Beta", picks: ["Glyph2", "Atlas2", "Boulder", "Kite", "Nook"] } }),
    ];
    const flex = aggregate(Array.from({ length: 5 }, (_, i) => ({ ...roleGames[i % 2], series: `flex-${i}` })));
    expect(rolesOf(roleTable(flex).Atlas)).toEqual(["top", "mid"]);
  });

  it("shrinks small samples toward 50%", () => {
    expect(shrunk([0, 0])).toBe(0.5);
    expect(shrunk([2, 2])).toBeCloseTo(7 / 12);
    expect(shrunk([200, 200])).toBeGreaterThan(0.97);
    expect(shrunk(undefined)).toBe(0.5);
  });
});
