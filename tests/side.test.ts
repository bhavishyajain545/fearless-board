import { describe, expect, it } from "vitest";
import { aggregate } from "../src/engine/aggregate";
import { lockIn, newSeries, replaceGame } from "../src/engine/draft";
import type { Context } from "../src/engine/recommend";
import { leagueView, roleTable, teamView } from "../src/engine/stats";
import type { GW, SeriesState } from "../src/engine/types";
import { sidePlan } from "../src/engine/side";
import { sampleGames } from "./fixtures";

const stats = aggregate(sampleGames(), { minPairGames: 1 });

function ctxOf(series: SeriesState = newSeries("A", "B", 5, "hard", "all")): Context {
  return { stats, series, us: teamView(stats, "A", "all")!, them: teamView(stats, "B", "all")!, league: leagueView(stats, "all"), roles: roleTable(stats) };
}

const GAME_ONE_PICKS = ["Cinder", "Iris", "Fang", "Lance", "Oath", "x1", "Atlas", "Boulder", "Ember", "Dagger", "Glyph", "Hex", "x2", "x3", "x4", "x5", "Kite", "Javelin", "Mantle", "Nook"];

function afterGameOne(fearless: "hard" | "soft"): Context {
  const series = GAME_ONE_PICKS.reduce((s, champ) => lockIn(s, champ), newSeries("A", "B", 5, fearless, "all"));
  return ctxOf(replaceGame(series, 0, { ...series.games[0], winner: "us" }));
}

function withRecords(ctx: Context, records: { usBlue: GW; usRed: GW; themBlue: GW; themRed: GW }): Context {
  return {
    ...ctx,
    us: { ...ctx.us, bucket: { ...ctx.us.bucket, blue: records.usBlue, red: records.usRed } },
    them: { ...ctx.them, bucket: { ...ctx.them.bucket, blue: records.themBlue, red: records.themRed } },
  };
}

describe("side planner", () => {
  it("reports the right records and champion first-pick targets for each side", () => {
    const plan = sidePlan(ctxOf());

    expect(plan.game).toBe(1);
    expect(plan.options[0]).toMatchObject({ side: "blue", ourRecord: [6, 6], theirRecord: [6, 0] });
    expect(plan.options[1]).toMatchObject({ side: "red", ourRecord: [6, 4], theirRecord: [6, 2] });
    expect(plan.options[0].firstPicks).toEqual([
      { champ: "Hex", role: "mid", games: 6, note: "4-2 for you" },
      { champ: "Kite", role: "bot", games: 6, note: "4-2 for you" },
      { champ: "Nook", role: "support", games: 6, note: "4-2 for you" },
    ]);
    expect(plan.options[1].firstPicks).toEqual([
      { champ: "Cinder", role: "top", games: 6, note: "first-picked 6 of 6 games with first pick" },
      { champ: "Boulder", role: "top", games: 6, note: "6 games, never first-picked" },
      { champ: "Ember", role: "jungle", games: 6, note: "6 games, never first-picked" },
    ]);
  });

  it("lists the eight most present champions in order with their league presence", () => {
    const contested = sidePlan(ctxOf()).contested;

    expect(contested).toHaveLength(8);
    expect(contested).toEqual([
      { champ: "Hex", presence: 1.5, open: true },
      { champ: "Kite", presence: 1.5, open: true },
      { champ: "Nook", presence: 1.5, open: true },
      { champ: "Atlas", presence: 1, open: true },
      { champ: "Boulder", presence: 1, open: true },
      { champ: "Cinder", presence: 1, open: true },
      { champ: "Ember", presence: 1, open: true },
      { champ: "Iris", presence: 1, open: true },
    ]);
  });

  it("excludes game-one picks from both first-pick lists and marks them closed under hard Fearless", () => {
    const plan = sidePlan(afterGameOne("hard"));
    const plannedPicks = plan.options.flatMap((option) => option.firstPicks.map((pick) => pick.champ));

    expect(plan.game).toBe(2);
    expect(plannedPicks).not.toContain("Atlas");
    expect(plannedPicks).not.toContain("Boulder");
    expect(plan.contested.find((champ) => champ.champ === "Boulder")?.open).toBe(false);
  });

  it("keeps an opponent's game-one pick open for us under soft Fearless", () => {
    const plan = sidePlan(afterGameOne("soft"));

    expect(plan.game).toBe(2);
    expect(plan.contested.find((champ) => champ.champ === "Boulder")?.open).toBe(true);
  });

  it("leans blue when the edge separation reaches 0.08 and includes both records", () => {
    const ctx = withRecords(ctxOf(), {
      usBlue: [15, 9], usRed: [10, 5], themBlue: [10, 5], themRed: [15, 7],
    });
    const plan = sidePlan(ctx);

    expect(plan.lean).toBe("blue");
    expect(plan.leanReason).toContain("9-6");
    expect(plan.leanReason).toContain("7-8");
    expect(plan.leanReason).toMatch(/\.$/);
  });

  it("leans red when its edge is larger", () => {
    const ctx = withRecords(ctxOf(), {
      usBlue: [20, 10], usRed: [20, 18], themBlue: [20, 10], themRed: [20, 10],
    });

    expect(sidePlan(ctx).lean).toBe("red");
  });

  it("does not lean when the edge separation is below 0.08 or equal", () => {
    const below = withRecords(ctxOf(), {
      usBlue: [20, 12], usRed: [20, 10], themBlue: [20, 10], themRed: [20, 10],
    });
    const equal = withRecords(ctxOf(), {
      usBlue: [0, 0], usRed: [0, 0], themBlue: [0, 0], themRed: [0, 0],
    });

    expect(sidePlan(below).lean).toBeNull();
    expect(sidePlan(below).leanReason).toMatch(/first-pick targets/);
    expect(sidePlan(equal).lean).toBeNull();
  });
});