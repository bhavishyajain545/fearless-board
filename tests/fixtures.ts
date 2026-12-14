import type { RawGame, Side } from "../src/engine/types";

/** Invented games with invented champion names: no licensed data in the test suite. */
const TOP = ["Atlas", "Boulder", "Cinder"], JNG = ["Dagger", "Ember", "Fang"], MID = ["Glyph", "Hex", "Iris"], BOT = ["Javelin", "Kite", "Lance"], SUP = ["Mantle", "Nook", "Oath"];
export const POOL = [TOP, JNG, MID, BOT, SUP];
export const ALL = POOL.flat();

let counter = 0;

export function game(opts: {
  series: string; game: number; date?: string; event?: string;
  blue: { id: string; name: string; picks: string[]; bans?: string[]; won: boolean };
  red: { id: string; name: string; picks: string[]; bans?: string[] };
  firstPick?: Side;
  first?: RawGame["first"];
}): RawGame {
  const { blue, red } = opts;
  const blueFirstOrder: [Side, "ban" | "pick"][] = [
    ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"],
    ["blue", "pick"], ["red", "pick"], ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
    ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"],
    ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
  ];
  const order = opts.firstPick === "red"
    ? blueFirstOrder.map(([side, type]): [Side, "ban" | "pick"] => [side === "blue" ? "red" : "blue", type])
    : blueFirstOrder;
  const queue = { "blue-ban": [...(blue.bans ?? [])], "red-ban": [...(red.bans ?? [])], "blue-pick": [...blue.picks], "red-pick": [...red.picks] };
  const draft: RawGame["draft"] = [];
  order.forEach(([side, type], i) => {
    const champ = queue[`${side}-${type}`].shift();
    if (champ) draft.push({ n: i + 1, type, team: side === "blue" ? blue.id : red.id, champ });
  });
  const players = (id: string, picks: string[]) => picks.map((champ, i) => ({ id: `${id}-p${i}`, name: `${id}-player-${i}`, champ }));
  counter++;
  return {
    series: opts.series, event: opts.event ?? "Test League - Split 1 2026", stage: "Regular Season", date: opts.date ?? `2026-01-${String((counter % 27) + 1).padStart(2, "0")}`,
    format: "best-of-3", session: 1, game: opts.game, patch: "16.1", duration: "PT30M0S", draft,
    first: opts.first ?? { blood: blue.id, dragon: red.id, tower: blue.id },
    grubs: { [blue.id]: 4, [red.id]: 2 },
    teams: [
      { id: blue.id, name: blue.name, side: "blue", won: blue.won, players: players(blue.id, blue.picks) },
      { id: red.id, name: red.name, side: "red", won: !blue.won, players: players(red.id, red.picks) },
    ],
  };
}

const pick = (i: number) => POOL.map((role) => role[i % 3]);

/** Two teams, A and B, six series of two games. A loves the "0" champions, B the "1" champions. */
export function sampleGames(): RawGame[] {
  const out: RawGame[] = [];
  for (let s = 0; s < 6; s++) {
    out.push(game({ series: `s${s}`, game: 1, blue: { id: "A", name: "Alpha", picks: pick(0), bans: ["Hex", "Kite", "Nook"], won: true }, red: { id: "B", name: "Beta", picks: pick(1), bans: ["Cinder"] } }));
    out.push(game({ series: `s${s}`, game: 2, blue: { id: "B", name: "Beta", picks: s % 2 ? pick(2) : ["Cinder", "Fang", "Iris", "Lance", "Oath"], bans: ["Atlas"], won: s % 3 === 0 }, red: { id: "A", name: "Alpha", picks: ["Boulder", "Ember", "Hex", "Kite", "Nook"], bans: ["Iris"] } }));
  }
  return out;
}
