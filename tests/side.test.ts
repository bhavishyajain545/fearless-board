import { describe, expect, it } from "vitest";
import { aggregate } from "../src/engine/aggregate";
import { lockIn, newSeries, replaceGame } from "../src/engine/draft";
import type { Context } from "../src/engine/recommend";
import { leagueView, roleTable, shrunk, teamView } from "../src/engine/stats";
import type { GW, SeriesState } from "../src/engine/types";
import { selectionPlan } from "../src/engine/side";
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

interface Records { usBlue: GW; usRed: GW; usFirst: GW; usSecond: GW; themBlue: GW; themRed: GW; themFirst: GW; themSecond: GW }
const EMPTY: GW = [0, 0];

/** Team buckets built by hand; every record not given is empty (a 50% shrunk rate). */
function withRecords(records: Partial<Records>): Context {
  const r: Records = { usBlue: EMPTY, usRed: EMPTY, usFirst: EMPTY, usSecond: EMPTY, themBlue: EMPTY, themRed: EMPTY, themFirst: EMPTY, themSecond: EMPTY, ...records };
  const ctx = ctxOf();
  return {
    ...ctx,
    us: { ...ctx.us, bucket: { ...ctx.us.bucket, blue: r.usBlue, red: r.usRed, first: r.usFirst, second: r.usSecond } },
    them: { ...ctx.them, bucket: { ...ctx.them.bucket, blue: r.themBlue, red: r.themRed, first: r.themFirst, second: r.themSecond } },
  };
}

// Against an empty opposing record (50%), our shrunk rate (w + 5) / (g + 10) gives these margins:
const BELOW: GW = [59, 35]; // 40/69 - 0.5 = 797 basis points
const EXACT: GW = [40, 24]; // 29/50 - 0.5 = 800 basis points (0.07999999999999996 as a float)
const ABOVE: GW = [71, 42]; // 47/81 - 0.5 = 803 basis points

describe("selection planner", () => {
  it("reports the four records, in order, with their edges", () => {
    const plan = selectionPlan(ctxOf());

    expect(plan.game).toBe(1);
    expect(plan.options.map((option) => option.choice)).toEqual(["blue", "red", "first", "second"]);
    expect(plan.options[0]).toMatchObject({ choice: "blue", ourRecord: [6, 6], theirRecord: [6, 0] });
    expect(plan.options[1]).toMatchObject({ choice: "red", ourRecord: [6, 4], theirRecord: [6, 2] });
    expect(plan.options[2]).toMatchObject({ choice: "first", ourRecord: [6, 6], theirRecord: [6, 0] });
    expect(plan.options[3]).toMatchObject({ choice: "second", ourRecord: [6, 4], theirRecord: [6, 2] });
    for (const option of plan.options) expect(option.edge).toBeCloseTo(shrunk(option.ourRecord, 10) - shrunk(option.theirRecord, 10), 12);
  });

  it("pairs each choice with what is left to the opponent", () => {
    const plan = selectionPlan(withRecords({
      usBlue: [10, 5], usRed: [11, 5], usFirst: [12, 5], usSecond: [13, 5],
      themBlue: [20, 9], themRed: [21, 9], themFirst: [22, 9], themSecond: [23, 9],
    }));

    expect(plan.options.map((option) => [option.ourRecord, option.theirRecord])).toEqual([
      [[10, 5], [21, 9]], // blue vs their red
      [[11, 5], [20, 9]], // red vs their blue
      [[12, 5], [23, 9]], // first vs their second
      [[13, 5], [22, 9]], // second vs their first
    ]);
  });

  it("lists first-pick targets for both drafting orders", () => {
    const plan = selectionPlan(ctxOf());

    expect(plan.ourFirstPicks).toEqual([
      { champ: "Hex", role: "mid", games: 6, note: "4-2 for you" },
      { champ: "Kite", role: "bot", games: 6, note: "4-2 for you" },
      { champ: "Nook", role: "support", games: 6, note: "4-2 for you" },
    ]);
    expect(plan.theirFirstPicks).toEqual([
      { champ: "Cinder", role: "top", games: 6, note: "first-picked 6 of 6 games with first pick" },
      { champ: "Boulder", role: "top", games: 6, note: "6 games, never first-picked" },
      { champ: "Ember", role: "jungle", games: 6, note: "6 games, never first-picked" },
    ]);
  });

  it("lists the eight most present champions in order with their league presence", () => {
    const contested = selectionPlan(ctxOf()).contested;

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

  it("excludes game-one picks from both lists and marks them closed under hard Fearless", () => {
    const plan = selectionPlan(afterGameOne("hard"));
    const listed = [...plan.ourFirstPicks, ...plan.theirFirstPicks].map((pick) => pick.champ);

    expect(plan.game).toBe(2);
    for (const burned of ["Atlas", "Boulder", "Ember", "Dagger", "Glyph", "Hex", "Kite", "Javelin", "Mantle", "Nook"]) expect(listed).not.toContain(burned);
    expect(listed).toContain("Cinder"); // only banned in game one, so still open
    expect(plan.contested.find((champ) => champ.champ === "Boulder")?.open).toBe(false);
    expect(plan.contested.find((champ) => champ.champ === "Atlas")?.open).toBe(false);
  });

  it("keeps an opponent's game-one pick open for us under soft Fearless", () => {
    const plan = selectionPlan(afterGameOne("soft"));

    expect(plan.game).toBe(2);
    expect(plan.contested.find((champ) => champ.champ === "Boulder")?.open).toBe(true);
    expect(plan.contested.find((champ) => champ.champ === "Atlas")?.open).toBe(false);
  });

  describe("best choice", () => {
    it("has no best choice just below the 800 basis point threshold", () => {
      const plan = selectionPlan(withRecords({ usBlue: BELOW }));

      expect(plan.best).toBeNull();
      expect(plan.reason).toMatch(/do not separate/);
      expect(plan.reason).toMatch(/first-pick targets/);
    });

    it("qualifies exactly at the threshold, in spite of float rounding", () => {
      expect(shrunk(EXACT, 10) - 0.5).toBeLessThan(0.08);
      expect(selectionPlan(withRecords({ usBlue: EXACT })).best).toBe("blue");
      expect(selectionPlan(withRecords({ usFirst: EXACT })).best).toBe("first");
    });

    it("qualifies above the threshold and picks the option with the larger edge", () => {
      expect(selectionPlan(withRecords({ usBlue: ABOVE })).best).toBe("blue");
      expect(selectionPlan(withRecords({ usRed: ABOVE })).best).toBe("red");
      expect(selectionPlan(withRecords({ usSecond: ABOVE })).best).toBe("second");
      // a weak record of theirs on blue makes red (where they are left on blue) the better choice
      expect(selectionPlan(withRecords({ themBlue: [59, 20] })).best).toBe("red");
    });

    it("has no best choice when nothing is known", () => {
      expect(selectionPlan(withRecords({})).best).toBeNull();
    });

    it("takes the pair with the larger margin", () => {
      const order = selectionPlan(withRecords({ usBlue: EXACT, usSecond: [40, 28] }));
      const side = selectionPlan(withRecords({ usRed: [40, 28], usFirst: EXACT }));

      expect(order.best).toBe("second");
      expect(side.best).toBe("red");
    });

    it("prefers the side pair when both margins are equal", () => {
      expect(selectionPlan(withRecords({ usBlue: EXACT, usFirst: EXACT })).best).toBe("blue");
      expect(selectionPlan(withRecords({ usRed: EXACT, usSecond: EXACT })).best).toBe("red");
    });

    it("still uses the order pair when only it qualifies", () => {
      expect(selectionPlan(withRecords({ usBlue: BELOW, usFirst: EXACT })).best).toBe("first");
    });

    it("names the choice and states both records with their game counts", () => {
      const plan = selectionPlan(withRecords({ usFirst: [17, 12], themSecond: [15, 6] }));

      expect(plan.best).toBe("first");
      expect(plan.reason).toBe("Draft first: you are 12-5 (17 games) when drafting first, they are 6-9 (15 games) when drafting second.");
    });

    it("describes a side choice with the opponent's other side", () => {
      const plan = selectionPlan(withRecords({ usRed: [17, 12], themBlue: [15, 6] }));

      expect(plan.best).toBe("red");
      expect(plan.reason).toBe("Red side: you are 12-5 (17 games) on red side, they are 6-9 (15 games) on blue side.");
    });
  });
});
