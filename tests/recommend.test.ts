import { describe, expect, it } from "vitest";
import { aggregate } from "../src/engine/aggregate";
import { addGame, lockIn, newSeries, replaceGame } from "../src/engine/draft";
import { buildPrep, planningContext, prepMarkdown } from "../src/engine/prep";
import type { Context } from "../src/engine/recommend";
import { assignRoles, draftLean, likelyPicks, openRoles, predictOpponent, suggest, suggestBans, suggestPicks } from "../src/engine/recommend";
import { leagueView, roleTable, teamView } from "../src/engine/stats";
import type { SeriesState } from "../src/engine/types";
import { sampleGames } from "./fixtures";

const stats = aggregate(sampleGames(), { minPairGames: 1 });

function ctxOf(series: SeriesState): Context {
  return { stats, series, us: teamView(stats, "A", "all")!, them: teamView(stats, "B", "all")!, league: leagueView(stats, "all"), roles: roleTable(stats) };
}
const fresh = () => ctxOf(newSeries("A", "B", 5, "hard", "all"));
const play = (series: SeriesState, champs: string[]) => champs.reduce((s, c) => lockIn(s, c), series);

describe("roles", () => {
  it("assigns picks to their roles and reports the open ones", () => {
    const roles = roleTable(stats);
    expect(assignRoles(["Hex", "Atlas"], roles)).toEqual(["mid", "top"]);
    expect(openRoles(["Hex", "Atlas", "Mantle"], roles)).toEqual(["jungle", "bot"]);
    expect(openRoles([], roles)).toHaveLength(5);
  });
});

describe("ban suggestions", () => {
  it("targets what the opponent actually plays, with the evidence", () => {
    const bans = suggestBans(fresh());
    expect(bans.length).toBeGreaterThan(0);
    const beta = new Set(Object.keys(fresh().them.bucket.picks));
    expect(beta.has(bans[0].champ)).toBe(true);
    expect(bans[0].reasons[0].text).toMatch(/Beta picked it in \d+ of 12 games/);
  });

  it("never suggests a champion that is banned, picked or burned", () => {
    const top = suggestBans(fresh())[0].champ;
    const after = ctxOf(lockIn(fresh().series, top));
    // step 2 is their ban; move to our next ban
    const ours = ctxOf(lockIn(after.series, suggestBans(after).find((b) => b.champ !== top)!.champ));
    expect(suggestBans(ours).map((b) => b.champ)).not.toContain(top);
  });

  it("warns when the ban would cost us our own pick", () => {
    // Hex is Alpha's game-2 mid and Beta's game-1 mid
    const hex = suggestBans(fresh(), 20).find((b) => b.champ === "Hex");
    expect(hex?.reasons.some((r) => /You play it too/.test(r.text))).toBe(true);
  });
});

describe("second ban phase", () => {
  it("stops suggesting bans for roles the opponent has already filled", () => {
    // we are blue; after 12 steps Beta (red) holds a top, a jungle and a mid
    const s = play(newSeries("A", "B", 5, "hard", "all"), ["x1", "x2", "x3", "x4", "x5", "x6", "Atlas", "Boulder", "Ember", "Dagger", "Glyph", "Hex", "x7"]);
    const ctx = ctxOf(s);
    expect(suggest(ctx)).toMatchObject({ actor: "us", type: "ban" });
    const roles = suggestBans(ctx, 30).map((b) => b.role);
    expect(roles.length).toBeGreaterThan(0);
    expect(roles.every((r) => r === "bot" || r === "support")).toBe(true);
  });
});

describe("Fearless changes the advice", () => {
  // Game 1: Beta picks its five favourite champions (the "1" set), we pick ours.
  const g1 = ["Cinder", "Iris", "Fang", "Lance", "Oath", "x1", "Atlas", "Boulder", "Ember", "Dagger", "Glyph", "Hex", "x2", "x3", "x4", "x5", "Kite", "Javelin", "Mantle", "Nook"];
  const after = () => addGame(replaceGame(play(newSeries("A", "B", 5, "hard", "all"), g1), 0, { ...play(newSeries("A", "B", 5, "hard", "all"), g1).games[0], winner: "us" }), "red");

  it("drops burned champions from bans, picks and predictions", () => {
    const ctx = ctxOf(after());
    const burned = ["Atlas", "Boulder", "Ember", "Dagger", "Glyph", "Hex", "Kite", "Javelin", "Mantle", "Nook"];
    for (const list of [suggestBans(ctx, 30), likelyPicks(ctx, "them"), likelyPicks(ctx, "us"), predictOpponent(ctx, 30)]) {
      for (const item of list) expect(burned).not.toContain(item.champ);
    }
  });

  it("moves the opponent's expected mid pick to what is left", () => {
    const before = likelyPicks(fresh(), "them").filter((l) => l.role === "mid")[0];
    const now = likelyPicks(ctxOf(after()), "them").filter((l) => l.role === "mid")[0];
    expect(before.champ).toBe("Hex");
    expect(now.champ).toBe("Iris");
  });

  it("soft Fearless keeps the opponent's picks available to us", () => {
    const soft = ctxOf({ ...after(), fearless: "soft" });
    // Boulder was picked by Beta (red) in game 1: still open to us, closed to them
    expect(likelyPicks(soft, "us").some((l) => l.champ === "Boulder")).toBe(true);
    expect(likelyPicks(soft, "them").some((l) => l.champ === "Boulder")).toBe(false);
  });
});

describe("pick suggestions", () => {
  const atOurPick = () => ctxOf(play(newSeries("A", "B", 5, "hard", "all"), ["x1", "x2", "x3", "x4", "x5", "x6"]));

  it("offers only champions for roles we still need", () => {
    const first = suggestPicks(atOurPick());
    expect(first[0].role).not.toBeNull();
    const s = play(atOurPick().series, ["Atlas", "Boulder", "Ember"]); // B1 top, their R1 R2
    const next = suggestPicks(ctxOf(s), 30);
    expect(next.length).toBeGreaterThan(0);
    expect(next.every((p) => p.role !== "top")).toBe(true);
    expect(next.map((p) => p.champ)).not.toContain("Cinder"); // a top laner
  });

  it("prefers our comfort picks and says why", () => {
    const top = suggestPicks(atOurPick())[0];
    expect(Object.keys(atOurPick().us.bucket.picks)).toContain(top.champ);
    expect(top.reasons.some((r) => /has played it \d+ times? for you/.test(r.text))).toBe(true);
  });

  it("flags a champion we have never played", () => {
    const all = suggestPicks(atOurPick(), 50);
    const unknown = all.find((p) => p.champ === "Lance")!; // only Beta plays Lance
    expect(unknown.reasons.some((r) => r.tone === "warn" && /No games on it/.test(r.text))).toBe(true);
  });
});

describe("suggest", () => {
  it("follows the step: our ban, their ban, picks, then nothing", () => {
    let s = newSeries("A", "B", 5, "hard", "all");
    expect(suggest(ctxOf(s))).toMatchObject({ actor: "us", type: "ban" });
    s = lockIn(s, "x1");
    expect(suggest(ctxOf(s))).toMatchObject({ actor: "them", type: "ban" });
    s = play(s, ["x2", "x3", "x4", "x5", "x6"]);
    expect(suggest(ctxOf(s))).toMatchObject({ actor: "us", type: "pick", label: "B1" });
    s = play(s, ["Atlas", "Boulder", "Ember", "Dagger", "Glyph", "Hex", "y1", "y2", "y3", "y4", "Kite", "Javelin", "Mantle", "Nook"]);
    expect(suggest(ctxOf(s))).toBeNull();
  });

  it("is on the other foot when we are red", () => {
    const s = newSeries("A", "B", 5, "hard", "all");
    const red = replaceGame(s, 0, { ...s.games[0], ourSide: "red" });
    expect(suggest(ctxOf(red))).toMatchObject({ actor: "them", type: "ban" });
  });

  it("suggests our ban when our red-side team drafts first", () => {
    const series = newSeries("A", "B", 5, "hard", "all");
    const redFirst = replaceGame(series, 0, { ...series.games[0], ourSide: "red", firstPick: "red" });
    expect(suggest(ctxOf(redFirst))).toMatchObject({ actor: "us", type: "ban" });
  });
});

describe("draft lean", () => {
  const league = leagueView(stats, "all");
  it("is 50% with no picks and no scale", () => {
    expect(draftLean(stats, league, [], [], 0.3).blue).toBe(0.5);
  });
  it("leans toward the side with the better records, and is symmetric", () => {
    const strong = ["Atlas", "Dagger", "Glyph", "Javelin", "Mantle"], weak = ["Boulder", "Ember", "Hex", "Kite", "Nook"];
    const a = draftLean(stats, league, strong, weak, 0.3);
    const b = draftLean(stats, league, weak, strong, 0.3);
    expect(a.blue).toBeGreaterThan(b.blue);
    expect(a.parts.champs).toBeCloseTo(-b.parts.champs);
    expect(a.parts.versus).toBeCloseTo(-b.parts.versus);
  });
  it("stays a probability", () => {
    const p = draftLean(stats, league, ["Atlas"], ["nobody"], 5).blue;
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
  });
});

describe("prep sheet", () => {
  it("plans the next game and marks burned champions", () => {
    const g1 = ["Cinder", "Iris", "Fang", "Lance", "Oath", "x1", "Atlas", "Boulder", "Ember", "Dagger", "Glyph", "Hex", "x2", "x3", "x4", "x5", "Kite", "Javelin", "Mantle", "Nook"];
    let s = play(newSeries("A", "B", 5, "hard", "all"), g1);
    s = { ...replaceGame(s, 0, { ...s.games[0], winner: "us" }), notes: "Play through bot." };
    const ctx = ctxOf(s);
    expect(planningContext(ctx).series.current).toBe(1);
    const prep = buildPrep(ctx, "2026-12-14");
    expect(prep.nextGame).toBe(2);
    expect(prep.scoreline).toBe("1 - 0");
    expect(prep.depth.find((d) => d.role === "mid")!.champs.find((c) => c.champ === "Hex")!.burned).toBe(1);
    expect(prep.banPlan.map((b) => b.champ)).not.toContain("Hex");
    expect(prep.log).toHaveLength(1);
    expect(prep.log[0].ourPicks).toEqual(["Atlas", "Dagger", "Glyph", "Javelin", "Mantle"]);
    expect(prep.log[0].firstPickTeam).toBe("us");
    expect(prep.firstPickGames).toBe(ctx.them.bucket.first[0]);
    const md = prepMarkdown(prep, "Hard Fearless");
    expect(md).toContain("# Draft prep: Alpha vs Beta");
    expect(md).toContain("## Ban plan for game 2");
    expect(md).toContain("~~Hex~~ (G1)");
    expect(md).toContain("Play through bot.");
    expect(md).toContain("First dragon");
    expect(md).toContain("Their first picks when drafting first");
    expect(md).toContain("we had first pick");
  });

  it("works before anything is drafted", () => {
    const prep = buildPrep(fresh(), "2026-12-14");
    expect(prep.nextGame).toBe(1);
    expect(prep.log).toEqual([]);
    expect(prep.burned).toEqual([]);
    expect(prep.theirBans[0]).toMatchObject({ champ: "Cinder", n: 6 });
  });
});
