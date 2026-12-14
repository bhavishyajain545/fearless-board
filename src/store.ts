import { create } from "zustand";
import { persist } from "zustand/middleware";
import { STEPS, addGame, lockIn, newGame, newSeries, replaceGame, undo } from "./engine/draft";
import type { SeriesState, Side } from "./engine/types";

interface AppState {
  series: SeriesState | null;
  /** champions typed in by the coach that the data set does not know (new releases) */
  extraChampions: string[];
  showLean: boolean;
  start: (ourTeamId: string, oppTeamId: string) => void;
  patch: (change: Partial<Pick<SeriesState, "ourTeamId" | "oppTeamId" | "bestOf" | "fearless" | "scope" | "minPatch" | "notes">>) => void;
  lock: (champ: string) => void;
  undo: () => void;
  goTo: (game: number) => void;
  setSide: (side: Side) => void;
  setFirstPick: (side: Side) => void;
  chooseSelection: (ourSide: Side, firstPick: Side) => void;
  setWinner: (winner: "us" | "them" | null) => void;
  nextGame: (side: Side) => void;
  removeLastGame: () => void;
  clearGame: () => void;
  resetSeries: () => void;
  load: (series: SeriesState) => void;
  addChampion: (name: string) => void;
  toggleLean: () => void;
}

/** Throws with a readable message if the object is not a usable saved series. */
export function validateSeries(x: unknown): SeriesState {
  const s = x as SeriesState;
  const ok =
    s && typeof s === "object" && typeof s.ourTeamId === "string" && typeof s.oppTeamId === "string" &&
    [1, 3, 5].includes(s.bestOf) && ["hard", "soft", "off"].includes(s.fearless) && Array.isArray(s.games) && s.games.length >= 1 &&
    s.games.length <= s.bestOf &&
    (s.minPatch === undefined || s.minPatch === null || typeof s.minPatch === "string") &&
    s.games.every((g) => g && (g.ourSide === "blue" || g.ourSide === "red") &&
      (g.firstPick === undefined || g.firstPick === "blue" || g.firstPick === "red") && Array.isArray(g.actions) && g.actions.length === STEPS &&
      g.actions.every((a) => a === null || typeof a === "string"));
  if (!ok) throw new Error("This file is not a Fearless Board series.");
  return {
    ourTeamId: s.ourTeamId, oppTeamId: s.oppTeamId, bestOf: s.bestOf, fearless: s.fearless,
    scope: typeof s.scope === "string" ? s.scope : "recent",
    minPatch: typeof s.minPatch === "string" ? s.minPatch : null,
    notes: typeof s.notes === "string" ? s.notes : "",
    current: Math.min(Math.max(Number(s.current) || 0, 0), s.games.length - 1),
    games: s.games.map((g) => ({ ourSide: g.ourSide, firstPick: g.firstPick ?? "blue", actions: g.actions.slice(), winner: g.winner === "us" || g.winner === "them" ? g.winner : null, notes: typeof g.notes === "string" ? g.notes : "" })),
  };
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => {
      const change = (fn: (s: SeriesState) => SeriesState) => {
        const series = get().series;
        if (series) set({ series: fn(series) });
      };
      return {
        series: null,
        extraChampions: [],
        showLean: false,
        start: (ourTeamId, oppTeamId) => set({ series: newSeries(ourTeamId, oppTeamId) }),
        patch: (p) => change((s) => {
          const next = { ...s, ...p };
          // A shorter series cannot keep games beyond its length.
          if (next.games.length > next.bestOf) {
            next.games = next.games.slice(0, next.bestOf);
            next.current = Math.min(next.current, next.games.length - 1);
          }
          return next;
        }),
        lock: (champ) => change((s) => lockIn(s, champ)),
        undo: () => change(undo),
        goTo: (game) => change((s) => ({ ...s, current: Math.min(Math.max(game, 0), s.games.length - 1) })),
        setSide: (side) => change((s) => replaceGame(s, s.current, { ...s.games[s.current], ourSide: side })),
        setFirstPick: (side) => change((s) => replaceGame(s, s.current, { ...s.games[s.current], firstPick: side })),
        chooseSelection: (ourSide, firstPick) => change((s) => replaceGame(s, s.current, { ...s.games[s.current], ourSide, firstPick })),
        setWinner: (winner) => change((s) => replaceGame(s, s.current, { ...s.games[s.current], winner })),
        nextGame: (side) => change((s) => addGame(s, side)),
        removeLastGame: () => change((s) => (s.games.length > 1 ? { ...s, games: s.games.slice(0, -1), current: Math.min(s.current, s.games.length - 2) } : s)),
        clearGame: () => change((s) => replaceGame(s, s.current, { ...newGame(s.games[s.current].ourSide, s.games[s.current].firstPick ?? "blue") })),
        resetSeries: () => change((s) => ({ ...newSeries(s.ourTeamId, s.oppTeamId, s.bestOf, s.fearless, s.scope) })),
        load: (series) => set({ series }),
        addChampion: (name) => {
          const clean = name.trim().replace(/\s+/g, " ").slice(0, 30);
          if (clean && !get().extraChampions.some((c) => c.toLowerCase() === clean.toLowerCase())) set({ extraChampions: [...get().extraChampions, clean] });
        },
        toggleLean: () => set({ showLean: !get().showLean }),
      };
    },
    {
      name: "fearless-board-v1",
      version: 2,
      migrate: (persistedState, version) => {
        const persisted = persistedState as AppState;
        if (version < 2 && persisted.series) {
          return { ...persisted, series: { ...persisted.series, minPatch: persisted.series.minPatch ?? null } };
        }
        return persisted;
      },
    },
  ),
);
