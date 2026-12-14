import { describe, expect, it } from "vitest";
import { addGame, burnedFor, canTake, conflicts, draftOrder, firstPickTeam, lockIn, newGame, newSeries, nextStep, picksOf, bansOf, replaceGame, score, seriesOver, stepsOf, unavailable, undo, actorAt } from "../src/engine/draft";
import type { GameState, SeriesState } from "../src/engine/types";

const names = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

function fill(series: SeriesState, champs: string[]): SeriesState {
  return champs.reduce((s, c) => lockIn(s, c), series);
}

describe("draft order", () => {
  it("keeps the existing blue-first tournament order", () => {
    const order = draftOrder("blue");
    expect(order).toHaveLength(20);
    expect(order.map((s) => `${s.side[0]}${s.type[0]}`).join(" ")).toBe("bb rb bb rb bb rb bp rp rp bp bp rp rb bb rb bb rp bp bp rp");
    expect(order.filter((s) => s.type === "pick").map((s) => s.label)).toEqual(["B1", "R1", "R2", "B2", "B3", "R3", "R4", "B4", "B5", "R5"]);
    for (const side of ["blue", "red"] as const) {
      expect(order.filter((s) => s.side === side && s.type === "ban")).toHaveLength(5);
      expect(order.filter((s) => s.side === side && s.type === "pick")).toHaveLength(5);
    }
  });

  it("builds a matching red-first order while keeping labels attached to map sides", () => {
    const order = draftOrder("red");
    expect(order.map((s) => `${s.side[0]}${s.type[0]}`).join(" ")).toBe("rb bb rb bb rb bb rp bp bp rp rp bp bb rb bb rb bp rp rp bp");
    expect(order.filter((s) => s.type === "pick").map((s) => s.label)).toEqual(["R1", "B1", "B2", "R2", "R3", "B3", "B4", "R4", "R5", "B5"]);
    expect(order.filter((s) => s.type === "ban").map((s) => s.label)).toEqual(["R ban 1", "B ban 1", "R ban 2", "B ban 2", "R ban 3", "B ban 3", "B ban 4", "R ban 4", "B ban 5", "R ban 5"]);
    expect(order.find((s) => s.type === "pick")?.label).toBe("R1");
    for (const side of ["blue", "red"] as const) {
      expect(order.filter((s) => s.side === side && s.type === "ban")).toHaveLength(5);
      expect(order.filter((s) => s.side === side && s.type === "pick")).toHaveLength(5);
    }
  });

  it("uses blue-first order for older games without firstPick", () => {
    const oldGame = { ...newGame(), firstPick: undefined } as unknown as GameState;
    expect(stepsOf(oldGame)).toEqual(draftOrder("blue"));
  });
});

describe("a single game", () => {
  it("locks champions in order and rejects duplicates", () => {
    let s = newSeries("A", "B");
    s = lockIn(s, "X");
    expect(nextStep(s.games[0])).toBe(1);
    expect(() => lockIn(s, "X")).toThrow(/not available/);
    expect(unavailable(s, 0, "X", "them")).toEqual({ reason: "banned", side: "blue" });
  });

  it("undo removes the latest action only", () => {
    let s = fill(newSeries("A", "B"), ["X", "Y", "Z"]);
    s = undo(s);
    expect(s.games[0].actions.slice(0, 3)).toEqual(["X", "Y", null]);
    expect(undo(undo(undo(s))).games[0].actions.every((a) => a === null)).toBe(true);
  });

  it("refuses a 21st action", () => {
    const s = fill(newSeries("A", "B"), names("c", 20));
    expect(() => lockIn(s, "extra")).toThrow(/complete/);
    expect(picksOf(s.games[0], "blue")).toHaveLength(5);
    expect(bansOf(s.games[0], "red")).toHaveLength(5);
  });

  it("knows who acts for every map-side and first-pick combination", () => {
    for (const ourSide of ["blue", "red"] as const) {
      for (const firstPick of ["blue", "red"] as const) {
        const game = newGame(ourSide, firstPick);
        expect(actorAt(game, 0)).toBe(ourSide === firstPick ? "us" : "them");
        expect(firstPickTeam(game)).toBe(ourSide === firstPick ? "us" : "them");
      }
    }
  });

  it("reads picks and bans by map side when red drafts first", () => {
    const game = newGame("blue", "red");
    game.actions = names("c", 20);
    const order = draftOrder("red");
    expect(picksOf(game, "red")).toEqual(order.filter((s) => s.side === "red" && s.type === "pick").map((s) => game.actions[s.index]));
    expect(bansOf(game, "blue")).toEqual(order.filter((s) => s.side === "blue" && s.type === "ban").map((s) => game.actions[s.index]));
  });
});

describe("Fearless across a series", () => {
  const g1 = names("g1-", 20);
  const blueOrder = draftOrder("blue");
  const g1Picks = blueOrder.filter((s) => s.type === "pick").map((s) => g1[s.index]);
  const g1Bans = blueOrder.filter((s) => s.type === "ban").map((s) => g1[s.index]);
  const twoGames = (mode: SeriesState["fearless"], firstPick: "blue" | "red" = "blue") => addGame({ ...fill(newSeries("A", "B", 5, mode), g1) }, "red", firstPick);

  it("hard: all ten picks are gone for both teams, bans are not", () => {
    const s = twoGames("hard");
    expect(burnedFor(s, 1, "us").size).toBe(10);
    expect(burnedFor(s, 1, "them").size).toBe(10);
    for (const c of g1Picks) {
      expect(canTake(s, 1, c)).toBe(false);
      expect(() => lockIn(s, c)).toThrow();
    }
    for (const c of g1Bans) expect(canTake(s, 1, c)).toBe(true);
    expect(unavailable(s, 1, g1Picks[0], "us")).toMatchObject({ reason: "fearless", game: 1 });
  });

  it("soft: a team loses only its own picks", () => {
    const s = twoGames("soft");
    const ours = picksOf(s.games[0], "blue"); // we were blue in game 1
    const theirs = picksOf(s.games[0], "red");
    expect([...burnedFor(s, 1, "us")].sort()).toEqual([...ours].sort());
    expect([...burnedFor(s, 1, "them")].sort()).toEqual([...theirs].sort());
    // Game 2: we are red, so blue (them) bans first. They may ban what WE can still pick: their own old picks.
    expect(canTake(s, 1, theirs[0])).toBe(true);
    // ...but banning one of our burned picks would be a wasted ban, so it is refused.
    expect(canTake(s, 1, ours[0])).toBe(false);
  });

  it("off: nothing carries over", () => {
    const s = twoGames("off");
    expect(burnedFor(s, 1, "us").size).toBe(0);
    for (const c of g1Picks) expect(canTake(s, 1, c)).toBe(true);
  });

  it("accumulates over five games", () => {
    let s = newSeries("A", "B", 5, "hard");
    for (let g = 0; g < 5; g++) {
      s = fill(s, names(`g${g}-`, 20));
      if (g < 4) s = addGame(s, g % 2 ? "blue" : "red");
    }
    expect(burnedFor(s, 4, "us").size).toBe(40);
    expect(conflicts(s)).toEqual([]);
  });

  it("flags an earlier game edited into a conflict", () => {
    let s = twoGames("hard");
    s = fill(s, names("g2-", 20));
    const game1 = { ...s.games[0], actions: s.games[0].actions.slice() };
    const pickStep = draftOrder("blue").find((x) => x.type === "pick")!.index;
    game1.actions[pickStep] = s.games[1].actions[pickStep]; // game 1 now picks what game 2 picks
    const issues = conflicts(replaceGame(s, 0, game1));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/Game 2: g2-6 .* already picked in game 1/);
  });

  it("keeps Fearless, availability and conflicts correct when the current draft is red-first", () => {
    const firstOrder = draftOrder("red");
    const firstActions = names("rf1-", 20);
    const initial = newGame("blue", "red");
    const first = fill(replaceGame(newSeries("A", "B", 5, "hard"), 0, initial), firstActions);
    const second = addGame(first, "red", "red");
    const theirs = picksOf(first.games[0], "red");
    const ours = picksOf(first.games[0], "blue");
    expect(canTake(second, 1, theirs[0])).toBe(false);
    expect(unavailable(second, 1, theirs[0], "them")).toMatchObject({ reason: "fearless" });
    expect(canTake({ ...second, fearless: "soft" }, 1, theirs[0])).toBe(false);
    expect(canTake({ ...second, fearless: "soft" }, 1, ours[0])).toBe(true);

    const secondFilled = fill(second, names("rf2-", 20));
    const changed = { ...secondFilled.games[0], actions: secondFilled.games[0].actions.slice() };
    const pickStep = firstOrder.find((step) => step.type === "pick")!.index;
    changed.actions[pickStep] = secondFilled.games[1].actions[pickStep];
    expect(conflicts(replaceGame(secondFilled, 0, changed))).toHaveLength(1);
  });
});

describe("series bookkeeping", () => {
  it("counts the score and stops when decided", () => {
    let s = fill(newSeries("A", "B", 3), names("a", 20));
    s = replaceGame(s, 0, { ...s.games[0], winner: "us" });
    s = fill(addGame(s, "red"), names("b", 20));
    s = replaceGame(s, 1, { ...s.games[1], winner: "us" });
    expect(score(s)).toEqual({ us: 2, them: 0 });
    expect(seriesOver(s)).toBe(true);
    expect(() => addGame(s, "blue")).toThrow(/decided/);
  });

  it("never exceeds the series length", () => {
    const s = newSeries("A", "B", 1);
    expect(() => addGame(s, "red")).toThrow(/at most 1/);
  });
});
