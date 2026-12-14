"""python -m unittest discover pipeline"""
import random
import unittest

import roles

POOLS = [[f"{role}{i}" for i in range(8)] for role in roles.ROLES]


def make_games(n=300, shuffle_from=100, seed=7):
    """Ten teams with fixed players; from game `shuffle_from` on, the player lists are in random order."""
    rng = random.Random(seed)
    games = []
    for g in range(n):
        teams = []
        for team in rng.sample(range(10), 2):
            players = [{"name": f"t{team}-{role}", "champ": rng.choice(POOLS[r])} for r, role in enumerate(roles.ROLES)]
            if g >= shuffle_from:
                rng.shuffle(players)
            teams.append({"players": players})
        games.append({"event": "ordered" if g < shuffle_from else "shuffled", "teams": teams})
    return games


class RoleInference(unittest.TestCase):
    def test_recovers_roles_from_shuffled_lists(self):
        games = roles.infer(make_games())
        wrong = sum(
            not player["name"].endswith(roles.ROLES[i])
            for game in games for team in game["teams"] for i, player in enumerate(team["players"])
        )
        self.assertEqual(wrong, 0)
        consistency, mixed = roles.check(games)
        self.assertEqual(consistency, 1.0)
        self.assertEqual(mixed, [])

    def test_seed_uses_only_stable_events(self):
        self.assertEqual(roles._seed_events(make_games()), {"ordered"})

    def test_short_rosters_are_left_alone(self):
        games = make_games(20, 20)
        games[0]["teams"][0]["players"].pop()
        before = [p["name"] for p in games[0]["teams"][0]["players"]]
        roles.infer(games)
        self.assertEqual([p["name"] for p in games[0]["teams"][0]["players"]], before)


if __name__ == "__main__":
    unittest.main()
