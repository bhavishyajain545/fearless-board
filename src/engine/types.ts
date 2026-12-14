export type Side = "blue" | "red";
export type ActionType = "ban" | "pick";
export const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { top: "Top", jungle: "Jungle", mid: "Mid", bot: "Bot", support: "Support" };

/** How champions carry over between games of a series. */
export type FearlessMode =
  /** Any champion picked by either team is gone for both teams for the rest of the series (current pro rule). */
  | "hard"
  /** A team cannot re-pick its own champions; the other team still can. */
  | "soft"
  /** Every game starts from the full pool. */
  | "off";

export interface DraftStep {
  index: number;
  side: Side;
  type: ActionType;
  /** Short label a coach would say out loud: B1, R3, "Blue ban 2". */
  label: string;
  phase: 1 | 2;
}

export interface GameState {
  /** Which side OUR team drafts on in this game. */
  ourSide: Side;
  /** Map side of the team that bans and picks first. */
  firstPick: Side;
  /** Champion name per step of this game's draft order; null = not done yet. */
  actions: (string | null)[];
  winner: "us" | "them" | null;
  notes: string;
}

export interface SeriesState {
  ourTeamId: string;
  oppTeamId: string;
  bestOf: 1 | 3 | 5;
  fearless: FearlessMode;
  scope: string;
  minPatch: string | null;
  games: GameState[];
  current: number;
  notes: string;
}

// ---------------------------------------------------------------- statistics

/** [games, wins] */
export type GW = [number, number];

export interface PickCell {
  g: number;
  w: number;
  /** games per role, ROLES order */
  role: number[];
  /** wins per role, ROLES order */
  rw: number[];
  /** games per game number of the series (index 0 = game 1) */
  gameNo: number[];
  blue: number;
  /** picked in the first pick phase (first three picks of the team) */
  p1: number;
  /** taken as this team's first pick when drafting first */
  fp: number;
}

export interface BanCell {
  n: number;
  gameNo: number[];
  blue: number;
  /** banned in the first ban phase */
  p1: number;
}

export interface PlayerCell {
  role: number[];
  g: number;
  champs: Record<string, GW>;
}

export interface Macro {
  blood: number;
  dragon: number;
  tower: number;
  herald: number;
  baron: number;
  grubs: number;
  seconds: number;
  /** games where objective data was present */
  n: number;
}

/** Additive block of one team's numbers for one event. Blocks merge by summing. */
export interface TeamBucket {
  games: number;
  wins: number;
  blue: GW;
  red: GW;
  first: GW;
  second: GW;
  sideOrder: { blueFirst: GW; blueSecond: GW; redFirst: GW; redSecond: GW };
  gameNo: number[];
  picks: Record<string, PickCell>;
  bans: Record<string, BanCell>;
  bansAgainst: Record<string, number>;
  players: Record<string, PlayerCell>;
  macro: Macro;
}

export type PatchRange<T> = { from: string; to: string; bucket: T };

export interface TeamEntry {
  id: string;
  name: string;
  leagues: string[];
  lastSeen: string;
  /** event id -> privacy-preserving patch ranges */
  events: Record<string, PatchRange<TeamBucket>[]>;
}

export interface ChampCell {
  g: number;
  w: number;
  bans: number;
  role: number[];
}

export interface LeagueBucket {
  games: number;
  blueWins: number;
  champs: Record<string, ChampCell>;
}

export interface EventInfo {
  id: string;
  name: string;
  league: string;
  year: number;
  from: string;
  to: string;
  games: number;
  patches: string[];
}

export interface Stats {
  generated: string;
  source: string;
  games: number;
  series: number;
  from: string;
  to: string;
  events: EventInfo[];
  champions: string[];
  patches: string[];
  teams: TeamEntry[];
  /** event id -> privacy-preserving league-wide patch ranges */
  league: Record<string, PatchRange<LeagueBucket>[]>;
  /** "A|B" (A < B alphabetically, same team) -> [games, wins] */
  pairs: Record<string, GW>;
  /** "A|B" (A < B alphabetically, opposite teams) -> [games, wins of A] */
  versus: Record<string, GW>;
  model?: ModelInfo;
}

export interface ModelInfo {
  scale: number;
  trainGames: number;
  testGames: number;
  split: string;
  accuracy: number;
  brier: number;
  baselineAccuracy: number;
  baselineBrier: number;
}

/** One game as the local pipeline extracts it (never committed). */
export interface RawGame {
  series: string;
  event: string;
  stage: string;
  date: string;
  format: string;
  session: number;
  game: number;
  patch: string;
  duration: string | null;
  draft: { n: number | string; type: ActionType; team: string; champ: string }[];
  first: Partial<Record<"blood" | "dragon" | "tower" | "herald" | "baron", string>>;
  grubs: Record<string, number>;
  teams: { id: string; name: string; side: Side; won: boolean; players: { id: string; name: string; champ: string | null }[] }[];
}
