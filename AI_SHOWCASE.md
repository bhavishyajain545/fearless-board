# AI-powered workflow story

> **Status on 14 December 2026, stated plainly.** Everything in this repository so far was written by an AI coding agent (Claude Code, Anthropic's command-line agent) working from a short brief. **No JetBrains tool has contributed to it yet.** The licence codes that come with hackathon registration had not arrived (the welcome email says within 5 business days). One attempt was made with an IntelliJ IDEA 2025.3.4 already on the machine, run headless (`inspect.bat` on `src/`): its trial had ended, so only the spell checker ran, and its 41 findings were all library and CSS words ("lucide", "oklab", "tbody"). Nothing from that run changed the code and no `.idea` folder is committed. The section "JetBrains session" below is empty on purpose and nothing in this file should be read as a claim about JetBrains tools until it is filled in.

## Part 1: what the agent did, and where it had to change course

The brief was one paragraph: a Fearless Draft organiser for coaches, real data where the licence allows, real tests, be honest about what works.

**It read the licence before the data.** The GRID data may not be redistributed, and a derived data set that "allows reconstruction" counts as the data. A static demo cannot load 356 MB of feeds anyway. The agent split the pipeline in two: a local step that reads the feeds into a git-ignored folder, and a counting step whose output is the only thing published. A unit test asserts that the published file holds no per-game record.

**It did not trust a field it had not checked.** The first version took a player's position in the roster list as the role. The first screenshot showed a jungler with a pool of Lucian, Ashe and Caitlyn. The agent measured it: in some events 59% of player slots were out of position. It replaced the assumption with an inference (seed from the events where order is stable, then alternate between champion roles and player roles) and verified it on players whose roles are not in doubt.

**A failing test found a real rule bug.** In Soft Fearless the app allowed a team to ban a champion its opponent could no longer pick. The test that caught it was written from the rule, not from the code.

**It reported a negative result instead of shipping a number.** The win-rate estimate was built, tested on held-out games in time order, and found to be no better than "blue side wins". The agent tried four more variants, found that only team strength helps, and put the feature behind a switch with the test result printed beside it.

**It looked at its own screens.** Playwright screenshots showed the champion grid stretching the page to 3,900 pixels, a selected tab unreadable on hover, and wording ("won 9 of 11 games together") that could be read as the coach's own team's record. All three were fixed.

What a person still had to decide: which idea to build, whether the aggregate statistics are an acceptable reading of the data licence, and everything in Part 2.

## Part 2: JetBrains session

_To be written after the session. Planned work, chosen so that the JetBrains tools do something real rather than open a finished project:_

1. Open the project in WebStorm, run the Vitest and Playwright suites from the IDE, and commit the `.idea` folder.
2. With Junie or JetBrains Air, add a **side-selection planner**: when the loser of a game chooses a side, show for each side what first pick is available to us and what the opponent's first-pick record on blue is, given what is already burned. Engine function, unit tests, a panel in the UI.
3. With Junie or JetBrains Air, add a **patch filter** to the data scope (the patch of every game is already in the extract).
4. Use the IDE's inspections and refactorings on `src/engine/recommend.ts`, and record what they found.

For each: what was asked, what the tool produced, what had to be corrected, with screenshots.
