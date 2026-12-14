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

  it("loads a saved series without minPatch as unfiltered", () => {
    const { minPatch: _minPatch, ...legacy } = newSeries("A", "B");
    expect(validateSeries(legacy).minPatch).toBeNull();
  });

  it("rejects an invalid firstPick value", () => {
    const series = newSeries("A", "B");
    const invalid = { ...series, games: [{ ...series.games[0], firstPick: "green" }] };

    expect(() => validateSeries(invalid)).toThrow("This file is not a Fearless Board series.");
  });

  it("rejects an invalid minPatch value", () => {
    const invalid = { ...newSeries("A", "B"), minPatch: 16 };
    expect(() => validateSeries(invalid)).toThrow("This file is not a Fearless Board series.");
  });

  it("sets firstPick for the current game", () => {
    useApp.getState().start("A", "B");
    useApp.getState().setFirstPick("red");

    expect(useApp.getState().series?.games[0].firstPick).toBe("red");
  });

  it("chooses side and first pick together as one undo-free change of the current game", () => {
    useApp.getState().start("A", "B");
    useApp.getState().chooseSelection("red", "blue");

    expect(useApp.getState().series?.games[0]).toMatchObject({ ourSide: "red", firstPick: "blue" });
  });

  it("updates the minimum patch through the patch action", () => {
    useApp.getState().start("A", "B");
    useApp.getState().patch({ minPatch: "16.17" });
    expect(useApp.getState().series?.minPatch).toBe("16.17");
  });
});