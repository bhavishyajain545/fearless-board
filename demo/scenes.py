"""Scenes of the demo video: narration text and what the browser does.

Each scene's `act` gets the page and the length of its narration in seconds and
fills about that long. Nothing is staged: every scene drives the real app.
"""

CURSOR = """
(() => {
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;z-index:99999;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;' +
    'background:rgba(245,196,81,.35);border:2px solid #f5c451;pointer-events:none;transition:transform .12s;left:-50px;top:-50px';
  const attach = () => document.body && document.body.appendChild(dot);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', attach) : attach();
  addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
  addEventListener('mousedown', () => { dot.style.transform = 'scale(.6)'; }, true);
  addEventListener('mouseup', () => { dot.style.transform = 'scale(1)'; }, true);
})();
"""


import time


class Clock:
    """Keeps a scene on its narration: `at(0.4)` waits until 40% of the scene's time has passed."""

    def __init__(self, page, seconds):
        self.page, self.seconds, self.start = page, seconds, time.time()

    def at(self, fraction):
        left = self.start + self.seconds * fraction - time.time()
        if left > 0:
            self.page.wait_for_timeout(int(left * 1000))


def point(page, locator, steps=8):
    locator = locator.first
    locator.scroll_into_view_if_needed()
    box = locator.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + min(box["height"] / 2, 60)
    page.mouse.move(x, y, steps=steps)
    return x, y


def click(page, locator):
    """Move the visible cursor to the element, then click where it is."""
    x, y = point(page, locator)
    page.wait_for_timeout(150)
    page.mouse.click(x, y)
    page.wait_for_timeout(180)


def suggestion(page, n=0):
    return page.locator("[data-suggestion]").nth(n)


def step_label(page):
    return page.get_by_test_id("step-label").inner_text()


def take(page, quick=False):
    """Lock the top suggestion and wait for the draft to move on."""
    before = step_label(page)
    if quick:
        x, y = point(page, suggestion(page), 2)
        page.mouse.click(x, y)
    else:
        click(page, suggestion(page))
    for _ in range(40):
        if step_label(page) != before:
            return
        page.wait_for_timeout(50)
    raise RuntimeError(f"the draft did not advance from: {before}")


def intro(page, seconds):
    clock = Clock(page, seconds)
    clock.at(0.55)
    point(page, page.get_by_test_id("draft-board"), 20)
    clock.at(1)


def opponent(page, seconds):
    clock = Clock(page, seconds)
    intel = page.get_by_test_id("intel")
    point(page, intel.locator("[data-role=top]"), 16)
    clock.at(0.3)
    point(page, intel.locator("[data-role=mid]"), 16)
    clock.at(0.55)
    click(page, intel.get_by_role("tab", name="Bans"))
    clock.at(0.95)
    click(page, intel.get_by_role("tab", name="Pools"))
    clock.at(1)


def bans(page, seconds):
    clock = Clock(page, seconds)
    point(page, suggestion(page), 16)
    clock.at(0.62)
    take(page)  # our ban 1
    point(page, page.get_by_test_id("suggestions"), 10)
    clock.at(0.84)
    take(page)  # their ban 1
    for _ in range(4):  # rest of the first ban phase
        take(page)
    clock.at(1)


def picks(page, seconds):
    clock = Clock(page, seconds)
    point(page, suggestion(page), 16)
    clock.at(0.45)
    take(page)  # B1
    take(page)  # R1
    take(page)  # R2
    clock.at(0.7)
    take(page)  # B2
    # B3 through the keyboard: slash, a few letters, Enter
    name = suggestion(page).get_attribute("data-suggestion")
    page.keyboard.press("/")
    page.keyboard.type(name[:4], delay=110)
    clock.at(0.92)
    page.keyboard.press("Enter")
    clock.at(1)


def finish(page, seconds):
    clock = Clock(page, seconds)
    while "Draft complete" not in step_label(page):
        take(page, quick=True)
    click(page, page.get_by_role("button", name="We won"))
    click(page, page.get_by_test_id("next-game"))
    clock.at(0.3)
    point(page, page.locator('[data-state="fearless"]'), 16)
    clock.at(0.52)
    point(page, page.get_by_test_id("intel").locator("[data-burned]"), 16)
    clock.at(0.74)
    point(page, page.get_by_test_id("tracker"), 16)
    clock.at(1)


def shift(page, seconds):
    clock = Clock(page, seconds)
    intel = page.get_by_test_id("intel")
    click(page, intel.get_by_role("tab", name="Series shift"))
    clock.at(0.62)
    click(page, intel.get_by_role("tab", name="Macro"))
    clock.at(1)
    click(page, intel.get_by_role("tab", name="Pools"))


def prep(page, seconds):
    clock = Clock(page, seconds)
    click(page, page.get_by_test_id("open-prep"))
    sheet = page.get_by_test_id("prep-sheet")
    clock.at(0.4)
    sheet.evaluate("el => el.scrollTo({ top: 380, behavior: 'smooth' })")
    clock.at(0.7)
    sheet.evaluate("el => el.scrollTo({ top: 0, behavior: 'smooth' })")
    point(page, sheet.get_by_test_id("copy-md"), 14)
    clock.at(1)
    click(page, sheet.get_by_role("button", name="Close"))


def honest(page, seconds):
    clock = Clock(page, seconds)
    point(page, page.locator("footer"), 16)
    clock.at(0.42)
    click(page, page.get_by_role("button", name="Lean", exact=True))
    point(page, page.get_by_test_id("lean"), 14)
    clock.at(1)


def closing(page, seconds):
    clock = Clock(page, seconds)
    click(page, page.get_by_role("button", name="Lean", exact=True))
    point(page, page.get_by_test_id("draft-board"), 20)
    clock.at(1.25)


SCENES = [
    {"id": "intro", "act": intro, "narration": (
        "In Fearless Draft, every champion picked is gone for the rest of the series. "
        "By game four, thirty champions are out, and a coach has about thirty seconds for each decision. "
        "Most staffs track that in a spreadsheet. This is Fearless Board, a draft desk that keeps track of the series for you."
    )},
    {"id": "opponent", "act": opponent, "narration": (
        "Choose the opponent. On the left is their record from their latest games: "
        "every player's pool, with games and wins on each champion. "
        "And their ban habits: what they ban, and what other teams ban against them."
    )},
    {"id": "bans", "act": bans, "narration": (
        "The draft follows the tournament order. On your ban, the desk ranks the options and gives its reasons, with the counts: "
        "how often they pick it, how much of that player's remaining pool it is, and a warning when the ban would cost you your own pick. "
        "One click locks it in. On their turn, the same panel shows what they usually do."
    )},
    {"id": "picks", "act": picks, "narration": (
        "Picks work the same way. Only champions for the roles you still need, "
        "with your own player's record on each, and how it has done with your picks and against theirs. "
        "Or use the keyboard: slash, a few letters, enter."
    )},
    {"id": "finish", "act": finish, "narration": (
        "Finish the draft, record the result, and start game two. "
        "Now Fearless applies. All ten picks are locked in the grid, marked with the game that burned them. "
        "The opponent's pools are struck through, and the next choice moves up. "
        "The tracker counts how many comfort picks each team has left in every role. "
        "Every suggestion from here on uses only what is still available."
    )},
    {"id": "shift", "act": shift, "narration": (
        "Series shift shows which champions they reach for more in games three to five than in games one and two. "
        "And there is macro context: first objectives, and game length."
    )},
    {"id": "prep", "act": prep, "narration": (
        "One click builds the prep sheet: a ban plan for the next game, their pools, their bans, the series so far, and your notes. "
        "Print it, or copy it as Markdown."
    )},
    {"id": "honest", "act": honest, "narration": (
        "The numbers come from one thousand six hundred ninety-seven professional games of official GRID data. The site ships counts only, no match data. "
        "We also built a win prediction from the draft, and tested it on games it had not seen. "
        "It was no better than always saying blue side. So it is off by default, and it says so."
    )},
    {"id": "closing", "act": closing, "narration": (
        "Fearless Board. The draft desk that remembers the series."
    )},
]
