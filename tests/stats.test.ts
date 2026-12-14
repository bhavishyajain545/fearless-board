import { describe, expect, it } from "vitest";
import { aggregate, isoSeconds, pairKey } from "../src/engine/aggregate";
import { depthChart, eventsInScope, leagueView, lineup, mainRole, mergeBuckets, roleTable, rolesOf, shrunk, teamView } from "../src/engine/stats";
import { game, sampleGames } from "./fixtures";

const stats = aggregate(sampleGames(), { minPairGames: 1 });
const A = stats.teams.find((t) => t.id === "A")!;

describe("aggregate", () => {
  it("counts games, wins and sides per team", () => {
    const b = Object.values(A.events)[0];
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
    const atlas = Object.values(A.events)[0].picks.Atlas;
    expect(atlas).toMatchObject({ g: 6, w: 6, role: [6, 0, 0, 0, 0], rw: [6, 0, 0, 0, 0], gameNo: [6, 0, 0, 0, 0], blue: 6, fp: 6, p1: 6 });
    const hex = Object.values(A.events)[0].picks.Hex;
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
    const result = aggregate([redFirst], { minPairGames: 1 });
    const alpha = result.teams.find((team) => team.id === "A")!.events["test-league-split-1-2026"];
    const beta = result.teams.find((team) => team.id === "B")!.events["test-league-split-1-2026"];
    expect(beta.picks.Boulder.fp).toBe(1);
    expect(alpha.picks.Atlas.fp).toBe(0);
    expect(beta.first).toEqual([1, 1]);
    expect(alpha.second).toEqual([1, 0]);
    expect(beta.sideOrder.redFirst).toEqual([1, 1]);
    expect(alpha.sideOrder.blueSecond).toEqual([1, 0]);
  });

  it("does not assign first/second records to games without draft actions", () => {
    const noDraft = { ...sampleGames()[0], draft: [] };
    const result = aggregate([noDraft], { minPairGames: 1 });
    for (const team of result.teams) {
      const bucket = Object.values(team.events)[0];
      expect(bucket.first).toEqual([0, 0]);
      expect(bucket.second).toEqual([0, 0]);
      expect(Object.values(bucket.sideOrder).reduce((sum, record) => sum + record[0], 0)).toBe(0);
    }
  });

  it("records bans made and bans faced", () => {
    const b = Object.values(A.events)[0];
    expect(b.bans.Hex).toMatchObject({ n: 6, blue: 6, p1: 6 });
    expect(b.bans.Iris).toMatchObject({ n: 6, blue: 0 });
    expect(b.bansAgainst).toEqual({ Cinder: 6, Atlas: 6 });
  });

  it("records macro firsts only for the team that took them", () => {
    const m = Object.values(A.events)[0].macro;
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
    expect(mergeBuckets(Object.values(team.events))).toEqual(Object.values(A.events)[0]);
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
    const flex = aggregate([
      game({ series: "x", game: 1, blue: { id: "A", name: "Alpha", picks: ["Atlas", "Dagger", "Glyph", "Javelin", "Mantle"], won: true }, red: { id: "B", name: "Beta", picks: ["Glyph2", "Atlas2", "Boulder", "Kite", "Nook"] } }),
      game({ series: "y", game: 1, blue: { id: "A", name: "Alpha", picks: ["Glyph", "Dagger", "Atlas", "Javelin", "Mantle"], won: true }, red: { id: "B", name: "Beta", picks: ["Glyph2", "Atlas2", "Boulder", "Kite", "Nook"] } }),
    ]);
    expect(rolesOf(roleTable(flex).Atlas)).toEqual(["top", "mid"]);
  });

  it("shrinks small samples toward 50%", () => {
    expect(shrunk([0, 0])).toBe(0.5);
    expect(shrunk([2, 2])).toBeCloseTo(7 / 12);
    expect(shrunk([200, 200])).toBeGreaterThan(0.97);
    expect(shrunk(undefined)).toBe(0.5);
  });
});
