"""Step 1 of the data pipeline: read the licensed GRID feeds from a LOCAL clone
of the hackathon data repository and write one compact record per game to
data-local/games.json.

data-local/ is git-ignored on purpose. That file holds per-game drafts, which
are an extract of the licensed data and must never be committed or published.
Only the aggregate statistics built from it (step 2, scripts/build-stats.ts)
are committed.

    python pipeline/extract.py            # uses STL_DATA_DIR or ../../hackathon-data/stl-hackathon-2026-grid-starter

Needs Python 3.14+ (zstd in the standard library) or `pip install zstandard`.
"""

import csv
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import roles

try:
    from compression import zstd  # Python 3.14+
except ImportError:  # pragma: no cover
    import zstandard as zstd

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("STL_DATA_DIR", ROOT.parent.parent / "hackathon-data" / "stl-hackathon-2026-grid-starter"))
OUT = ROOT / "data-local"

DRAKES = {
    "slayMountainDrake", "slayOceanDrake", "slayCloudDrake", "slayInfernalDrake",
    "slayHextechDrake", "slayChemtechDrake", "slayElderDragon",
}


def read_series(path):
    """Final full state of each feed session, plus who took each first objective per game."""
    sessions = []
    final = None
    firsts = {}  # game id -> {objective: player or team id}
    game_id = None
    rolled_back = set()
    with zstd.open(path, "rt", encoding="utf-8") as feed:
        for line in feed:
            envelope = json.loads(line)
            for event in envelope["events"]:
                kind = event["type"]
                if kind == "grid-started-feed" and final is not None:
                    sessions.append((final, firsts, rolled_back))
                    final, firsts, rolled_back = None, {}, set()
                if event.get("includesFullState") and event.get("seriesState"):
                    final = event["seriesState"]
                if kind == "series-started-game":
                    game_id = event["target"]["id"]
                elif kind == "series-!started-game":
                    rolled_back.add(event["target"]["id"])
                elif game_id:
                    mark = firsts.setdefault(game_id, {})
                    action = event.get("action", "")
                    actor = event["actor"]
                    if kind == "player-killed-player":
                        mark.setdefault("blood", actor["id"])
                    elif kind == "player-completed-destroyTower" or kind == "team-completed-destroyTower":
                        mark.setdefault("tower", actor["id"])
                    elif action == "completed":
                        what = kind.split("-completed-")[-1]
                        if what in DRAKES:
                            mark.setdefault("dragon", actor["id"])
                        elif what == "slayRiftHerald":
                            mark.setdefault("herald", actor["id"])
                        elif what == "slayBaron":
                            mark.setdefault("baron", actor["id"])
                        elif what == "slayVoidGrub":
                            mark.setdefault("grubs", []).append(actor["id"])
    if final is not None:
        sessions.append((final, firsts, rolled_back))
    return sessions


def games_of(series_row):
    path = DATA_DIR / series_row["file"]
    out = []
    for session_no, (state, firsts, rolled_back) in enumerate(read_series(path), start=1):
        if not state.get("valid", True):
            continue
        for game in state.get("games", []):
            if game["id"] in rolled_back or not game.get("finished"):
                continue
            teams = game.get("teams", [])
            if len(teams) != 2 or not any(t.get("won") for t in teams):
                continue
            owner = {}
            for team in teams:
                owner[team["id"]] = team["id"]
                for player in team.get("players", []):
                    owner[player["id"]] = team["id"]
            mark = firsts.get(game["id"], {})
            first = {k: owner.get(v) for k, v in mark.items() if k != "grubs"}
            grubs = {}
            for who in mark.get("grubs", []):
                team_id = owner.get(who)
                grubs[team_id] = grubs.get(team_id, 0) + 1
            draft = [
                {
                    "n": action["sequenceNumber"],
                    "type": action["type"],
                    "team": action["drafter"]["id"],
                    "champ": action["draftable"]["name"],
                }
                for action in sorted(game.get("draftActions", []), key=lambda a: int(a["sequenceNumber"]))
            ]
            out.append({
                "series": series_row["series_id"],
                "event": series_row["event"],
                "stage": series_row["stage"],
                "date": series_row["scheduled_start"][:10],
                "format": (state.get("format") or {}).get("nameShortened") if isinstance(state.get("format"), dict) else state.get("format"),
                "session": session_no,
                "game": game["sequenceNumber"],
                "patch": game.get("titleVersion", {}).get("name") if isinstance(game.get("titleVersion"), dict) else game.get("titleVersion"),
                "duration": game.get("duration"),
                "draft": draft,
                "first": first,
                "grubs": grubs,
                "teams": [
                    {
                        "id": team["id"],
                        "name": team["name"],
                        "side": team["side"],
                        "won": bool(team.get("won")),
                        "players": [
                            {"id": p["id"], "name": p["name"].strip(), "champ": p["character"]["name"]}
                            for p in team.get("players", [])
                            # a substitute who did not play is listed without a champion
                            if (p.get("character") or {}).get("name")
                        ],
                    }
                    for team in teams
                ],
            })
    return out


def main():
    index = DATA_DIR / "lol" / "series.csv"
    if not index.exists():
        sys.exit(f"Data not found at {DATA_DIR}. Clone the hackathon data repo and set STL_DATA_DIR.")
    with open(index, newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    games = []
    failed = []
    with ProcessPoolExecutor() as pool:
        for row, result in zip(rows, pool.map(safe, rows, chunksize=4)):
            if isinstance(result, str):
                failed.append((row["series_id"], result))
            else:
                games.extend(result)
    roles.infer(games)
    consistency, mixed = roles.check(games)
    print(f"roles inferred: {consistency:.1%} of player-games are in the player's usual role")
    for name, spread in mixed[:10]:
        print(f"  mixed roles: {name} {spread}")
    OUT.mkdir(exist_ok=True)
    (OUT / "games.json").write_text(json.dumps(games), encoding="utf-8")
    print(f"{len(rows)} series, {len(games)} finished valid games written to {OUT / 'games.json'}")
    for series_id, error in failed:
        print(f"  skipped {series_id}: {error}")


def safe(row):
    try:
        return games_of(row)
    except Exception as error:  # one bad file must not stop the run
        return f"{type(error).__name__}: {error}"


if __name__ == "__main__":
    main()
