import { describe, expect, it } from "vitest";
import { newSeries } from "../src/engine/draft";
import { useApp, validateSeries } from "../src/store";

describe("saved series compatibility", () => {
  it("loads a saved game without firstPick as blue-first", () => {
    const series = newSeries("A", "B");
    const legacy = {
      ...series,
      games: series.games.map(({ firstPick: _firstPick, ...game }) => game),
    };

    expect(validateSeries(legacy).games[0].firstPick).toBe("blue");
  });

  it("rejects an invalid firstPick value", () => {
    const series = newSeries("A", "B");
    const invalid = { ...series, games: [{ ...series.games[0], firstPick: "green" }] };

    expect(() => validateSeries(invalid)).toThrow("This file is not a Fearless Board series.");
  });

  it("sets firstPick for the current game", () => {
    useApp.getState().start("A", "B");
    useApp.getState().setFirstPick("red");

    expect(useApp.getState().series?.games[0].firstPick).toBe("red");
  });
});