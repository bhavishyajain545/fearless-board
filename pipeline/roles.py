"""Work out who played which role.

The feeds list five players per team but carry no role field, and the order of the
list is role order only in some events. Roles are inferred instead:

1. Seed: in the events where the list order is stable for almost every player,
   count champion -> position. That gives a first "which role is this champion
   played in" table.
2. Repeat a few times: give each team-game the assignment of its five players to
   the five roles that best fits (champion's role table) x (player's own role
   history), then rebuild both tables from the assignments.

Players almost never change role, so the two tables pin each other down quickly.
`check()` reports how concentrated each player's roles end up.
"""

import collections
import itertools

ROLES = ["top", "jungle", "mid", "bot", "support"]
PERMS = list(itertools.permutations(range(5)))
SEED_MAX_OFF = 0.12


def _seed_events(games):
    index = collections.defaultdict(collections.Counter)
    for game in games:
        for team in game["teams"]:
            for i, player in enumerate(team["players"]):
                index[player["name"]][i] += 1
    off = collections.defaultdict(lambda: [0, 0])
    for game in games:
        for team in game["teams"]:
            for i, player in enumerate(team["players"]):
                usual = index[player["name"]].most_common(1)[0][0]
                off[game["event"]][0] += 1
                off[game["event"]][1] += i != usual
    return {event for event, (n, bad) in off.items() if bad / n <= SEED_MAX_OFF}


def infer(games, rounds=4):
    """Reorders team["players"] of every game into top, jungle, mid, bot, support. Returns the games."""
    seeds = _seed_events(games)
    champ = collections.defaultdict(lambda: [0.0] * 5)
    for game in games:
        if game["event"] not in seeds:
            continue
        for team in game["teams"]:
            for i, player in enumerate(team["players"][:5]):
                if player["champ"]:
                    champ[player["champ"]][i] += 1
    player = collections.defaultdict(lambda: [0.0] * 5)

    def share(table, key, role, floor):
        row = table.get(key)
        if not row:
            return 0.2
        total = sum(row)
        return (row[role] + floor) / (total + 5 * floor) if total else 0.2

    for _ in range(rounds):
        next_champ = collections.defaultdict(lambda: [0.0] * 5)
        next_player = collections.defaultdict(lambda: [0.0] * 5)
        for game in games:
            for team in game["teams"]:
                five = team["players"]
                if len(five) != 5:
                    continue
                best, best_score = None, -1.0
                for perm in PERMS:  # perm[i] = role of player i
                    score = 1.0
                    for i, role in enumerate(perm):
                        score *= share(champ, five[i]["champ"], role, 0.3) * share(player, five[i]["name"], role, 0.5)
                    if score > best_score:
                        best, best_score = perm, score
                team["_roles"] = best
                for i, role in enumerate(best):
                    if five[i]["champ"]:
                        next_champ[five[i]["champ"]][role] += 1
                    next_player[five[i]["name"]][role] += 1
        champ, player = next_champ, next_player

    for game in games:
        for team in game["teams"]:
            roles = team.pop("_roles", None)
            if roles:
                team["players"] = [p for _, p in sorted(zip(roles, team["players"]), key=lambda pair: pair[0])]
    return games


def check(games):
    """Share of player-games in the player's usual role, and the players below 90%."""
    seen = collections.defaultdict(collections.Counter)
    for game in games:
        for team in game["teams"]:
            for i, player in enumerate(team["players"]):
                seen[player["name"]][i] += 1
    total = sum(sum(c.values()) for c in seen.values())
    usual = sum(c.most_common(1)[0][1] for c in seen.values())
    mixed = sorted(
        ((name, {ROLES[k]: v for k, v in c.items()}) for name, c in seen.items()
         if sum(c.values()) >= 10 and c.most_common(1)[0][1] / sum(c.values()) < 0.9),
        key=lambda item: -sum(item[1].values()),
    )
    return usual / total, mixed
