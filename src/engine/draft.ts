import type { DraftStep, FearlessMode, GameState, SeriesState, Side } from "./types";

/** Tournament draft: 3 bans each, 3 picks each (1-2-2-1), 2 bans each, 2 picks each (1-2-1). */
const PATTERN: [Side, "ban" | "pick"][] = [
  ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"],
  ["blue", "pick"], ["red", "pick"], ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
  ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"],
  ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
];

function buildOrder(firstPick: Side): DraftStep[] {
  const count: Record<string, number> = {};
  const pattern = firstPick === "blue" ? PATTERN : PATTERN.map(([side, type]) => [side === "blue" ? "red" : "blue", type] as [Side, "ban" | "pick"]);
  return pattern.map(([side, type], index) => {
    const key = `${side}-${type}`;
    count[key] = (count[key] ?? 0) + 1;
    const letter = side === "blue" ? "B" : "R";
    return {
      index,
      side,
      type,
      label: type === "pick" ? `${letter}${count[key]}` : `${letter} ban ${count[key]}`,
      phase: index < 12 ? 1 : 2,
    };
  });
}

const ORDERS: Record<Side, DraftStep[]> = { blue: buildOrder("blue"), red: buildOrder("red") };

export function draftOrder(firstPick: Side): DraftStep[] {
  return ORDERS[firstPick];
}

/** Use the saved game's order, treating pre-2026 games without firstPick as blue-first. */
export function stepsOf(game: GameState): DraftStep[] {
  return draftOrder(game.firstPick ?? "blue");
}

export const STEPS = PATTERN.length;

export function newGame(ourSide: Side = "blue", firstPick: Side = "blue"): GameState {
  return { ourSide, firstPick, actions: Array(STEPS).fill(null), winner: null, notes: "" };
}

export function newSeries(ourTeamId: string, oppTeamId: string, bestOf: 1 | 3 | 5 = 5, fearless: FearlessMode = "hard", scope = "recent"): SeriesState {
  return { ourTeamId, oppTeamId, bestOf, fearless, scope, minPatch: null, games: [newGame("blue")], current: 0, notes: "" };
}

/** Index of the next empty step, or -1 when the draft is complete. */
export function nextStep(game: GameState): number {
  return game.actions.findIndex((a) => a === null);
}

export function isComplete(game: GameState): boolean {
  return nextStep(game) === -1;
}

export function picksOf(game: GameState, side: Side): string[] {
  return stepsOf(game).filter((s) => s.side === side && s.type === "pick").map((s) => game.actions[s.index]).filter((c): c is string => !!c);
}

export function bansOf(game: GameState, side: Side): string[] {
  return stepsOf(game).filter((s) => s.side === side && s.type === "ban").map((s) => game.actions[s.index]).filter((c): c is string => !!c);
}

export const other = (side: Side): Side => (side === "blue" ? "red" : "blue");

/** Which team ("us" / "them") acts at a step of this game. */
export function actorAt(game: GameState, step: number): "us" | "them" {
  return stepsOf(game)[step].side === game.ourSide ? "us" : "them";
}

export function firstPickTeam(game: GameState): "us" | "them" {
  return (game.firstPick ?? "blue") === game.ourSide ? "us" : "them";
}

export interface Burned {
  champ: string;
  game: number;
  by: "us" | "them";
}

/** Every champion picked in games before `upTo` (0-based), with who picked it and when. */
export function burnedBefore(series: SeriesState, upTo: number): Burned[] {
  const out: Burned[] = [];
  series.games.slice(0, upTo).forEach((game, index) => {
    for (const step of stepsOf(game)) {
      const champ = game.actions[step.index];
      if (step.type === "pick" && champ) out.push({ champ, game: index + 1, by: step.side === game.ourSide ? "us" : "them" });
    }
  });
  return out;
}

export type Unavailable =
  | { reason: "picked" | "banned"; side: Side }
  | { reason: "fearless"; game: number; by: "us" | "them" };

/**
 * Why a champion cannot be taken at this point of game `gameIndex` by team `forTeam`.
 * Bans do not carry over between games; only picks are burned by Fearless.
 */
export function unavailable(series: SeriesState, gameIndex: number, champ: string, forTeam: "us" | "them"): Unavailable | null {
  const game = series.games[gameIndex];
  for (const step of stepsOf(game)) {
    if (game.actions[step.index] === champ) return { reason: step.type === "pick" ? "picked" : "banned", side: step.side };
  }
  if (series.fearless === "off") return null;
  for (const burn of burnedBefore(series, gameIndex)) {
    if (burn.champ !== champ) continue;
    if (series.fearless === "hard" || burn.by === forTeam) return { reason: "fearless", game: burn.game, by: burn.by };
  }
  return null;
}

/**
 * Whose pool decides what can be taken at a step: the picking team for a pick, and the
 * OTHER team for a ban (banning a champion the opponent cannot pick anyway is a wasted ban).
 * The two differ only in soft Fearless.
 */
export function poolOwnerAt(game: GameState, step: number): "us" | "them" {
  const actor = actorAt(game, step);
  if (stepsOf(game)[step].type === "pick") return actor;
  return actor === "us" ? "them" : "us";
}

/** Can this champion be taken at the current step of the game? */
export function canTake(series: SeriesState, gameIndex: number, champ: string): boolean {
  const game = series.games[gameIndex];
  const step = nextStep(game);
  if (step === -1) return false;
  return unavailable(series, gameIndex, champ, poolOwnerAt(game, step)) === null;
}

/** Returns a new series with the champion locked into the current step; throws if it is not allowed. */
export function lockIn(series: SeriesState, champ: string): SeriesState {
  const game = series.games[series.current];
  const step = nextStep(game);
  if (step === -1) throw new Error("The draft for this game is already complete.");
  if (!canTake(series, series.current, champ)) throw new Error(`${champ} is not available.`);
  const actions = game.actions.slice();
  actions[step] = champ;
  return replaceGame(series, series.current, { ...game, actions });
}

/** Removes the most recent action of the current game. */
export function undo(series: SeriesState): SeriesState {
  const game = series.games[series.current];
  let last = -1;
  game.actions.forEach((a, i) => { if (a !== null) last = i; });
  if (last === -1) return series;
  const actions = game.actions.slice();
  actions[last] = null;
  return replaceGame(series, series.current, { ...game, actions });
}

export function replaceGame(series: SeriesState, index: number, game: GameState): SeriesState {
  const games = series.games.slice();
  games[index] = game;
  return { ...series, games };
}

export function score(series: SeriesState): { us: number; them: number } {
  let us = 0, them = 0;
  for (const game of series.games) {
    if (game.winner === "us") us++;
    else if (game.winner === "them") them++;
  }
  return { us, them };
}

export function winsNeeded(series: SeriesState): number {
  return Math.ceil(series.bestOf / 2);
}

export function seriesOver(series: SeriesState): boolean {
  const s = score(series);
  return s.us >= winsNeeded(series) || s.them >= winsNeeded(series);
}

/** Adds the next game (if the series allows it) and makes it current. */
export function addGame(series: SeriesState, ourSide: Side, firstPick: Side = "blue"): SeriesState {
  if (series.games.length >= series.bestOf) throw new Error(`A best-of-${series.bestOf} has at most ${series.bestOf} games.`);
  if (seriesOver(series)) throw new Error("The series is already decided.");
  return { ...series, games: [...series.games, newGame(ourSide, firstPick)], current: series.games.length };
}

/**
 * Editing an earlier game can make later games illegal under Fearless (a champion picked
 * later is now burned earlier). Returns one message per conflict; empty = consistent.
 */
export function conflicts(series: SeriesState): string[] {
  const out: string[] = [];
  if (series.fearless === "off") return out;
  series.games.forEach((game, index) => {
    const burned = burnedBefore(series, index);
    for (const step of stepsOf(game)) {
      const champ = game.actions[step.index];
      if (!champ || step.type !== "pick") continue;
      const team = step.side === game.ourSide ? "us" : "them";
      const hit = burned.find((b) => b.champ === champ && (series.fearless === "hard" || b.by === team));
      if (hit) out.push(`Game ${index + 1}: ${champ} (${step.label}) was already picked in game ${hit.game}.`);
    }
    const seen = new Map<string, string>();
    for (const step of stepsOf(game)) {
      const champ = game.actions[step.index];
      if (!champ) continue;
      if (seen.has(champ)) out.push(`Game ${index + 1}: ${champ} appears twice (${seen.get(champ)} and ${step.label}).`);
      seen.set(champ, step.label);
    }
  });
  return out;
}

/** Champions no longer pickable by `team` when game `gameIndex` starts. */
export function burnedFor(series: SeriesState, gameIndex: number, team: "us" | "them"): Set<string> {
  const out = new Set<string>();
  if (series.fearless === "off") return out;
  for (const burn of burnedBefore(series, gameIndex)) {
    if (series.fearless === "hard" || burn.by === team) out.add(burn.champ);
  }
  return out;
}
