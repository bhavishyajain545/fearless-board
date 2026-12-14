import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const free = (page: Page) => page.locator('[data-testid="champion-grid"] button[data-state="free"]');

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("./");
  await expect(page.getByTestId("draft-board")).toBeVisible();
  return errors;
}

async function take(page: Page, champ: string) {
  await page.locator(`[data-champ="${champ}"]`).click();
}

/** Completes the current game by always taking the first free champion. Returns the 20 names in order. */
async function draftGame(page: Page): Promise<string[]> {
  const taken: string[] = [];
  for (let i = 0; i < 20; i++) {
    const tile = free(page).first();
    const name = (await tile.getAttribute("data-champ"))!;
    await tile.click();
    taken.push(name);
    if (i < 19) await expect(page.getByTestId("step-label")).toContainText(`step ${i + 2} of 20`);
  }
  await expect(page.getByTestId("step-label")).toContainText("Draft complete");
  return taken;
}

const PICK_STEPS = [6, 7, 8, 9, 10, 11, 16, 17, 18, 19];

test("loads the real statistics with Cloud9 as the home team", async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByLabel("Your team")).toHaveValue("47351");
  await expect(page.getByLabel("Your team").locator("option:checked")).toHaveText("Cloud9 Kia");
  await expect(page.locator('[data-testid="champion-grid"] button[data-champ]')).toHaveCount(156);
  await expect(page.getByTestId("step-label")).toContainText("Your ban");
  await expect(page.getByTestId("intel")).toContainText("Opponent:");
  await expect(page.locator("[data-suggestion]").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("first selection can be swapped independently of map side and survives reload", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("step-label")).toContainText("Your ban");
  await page.getByTestId("swap-first-pick").click();
  await expect(page.getByTestId("step-label")).toContainText("Their ban");
  await expect(page.getByTestId("first-pick")).toHaveText("them");
  await page.reload();
  await expect(page.getByTestId("first-pick")).toHaveText("them");
  await expect(page.getByTestId("step-label")).toContainText("Their ban");

  const drafted: string[] = [];
  for (let i = 0; i < 20; i++) {
    const tile = free(page).first();
    drafted.push((await tile.getAttribute("data-champ"))!);
    await tile.click();
  }
  await expect(page.getByTestId("side-red").locator('[data-step="6"]')).toContainText(drafted[6]);
  await expect(page.getByTestId("side-red")).toContainText("1st pick");
});

test("First Selection planner sets side and draft position, fits the column, and disappears once the draft starts", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await open(page);
  const planner = page.getByTestId("side-planner");
  await expect(planner).toBeVisible();
  await expect(planner).toContainText("First Selection for game 1");
  for (const choice of ["blue", "red", "first", "second"]) await expect(page.getByTestId(`take-${choice}`)).toBeVisible();
  await expect(page.getByTestId("first-pick")).toHaveText("you");
  await expect(page.getByTestId("take-blue")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("take-first")).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("take-red").click();
  await expect(page.getByTestId("our-side")).toHaveText("red side");
  await expect(page.getByTestId("first-pick")).toHaveText("you");
  await expect(page.getByTestId("take-red")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("take-blue")).toHaveAttribute("aria-pressed", "false");

  await page.getByTestId("take-second").click();
  await expect(page.getByTestId("first-pick")).toHaveText("them");
  await expect(page.getByTestId("our-side")).toHaveText("red side");
  await expect(page.getByTestId("take-second")).toHaveAttribute("aria-pressed", "true");

  // records stay on one line, so every row is only as tall as a single compact line of controls
  for (const choice of ["blue", "red", "first", "second"]) {
    const row = page.getByTestId(`option-${choice}`);
    await expect(row.locator("b").first()).toBeVisible();
    const box = (await row.boundingBox())!;
    expect(box.height).toBeLessThan(60);
  }
  await expect(page.locator("[data-suggestion]").first()).toBeInViewport();

  await free(page).first().click();
  await expect(planner).toHaveCount(0);
});

test("a full draft, then Fearless locks all ten picks in game 2", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("next-game")).toBeDisabled();
  const g1 = await draftGame(page);
  const picks = PICK_STEPS.map((i) => g1[i]);
  const bans = g1.filter((_, i) => !PICK_STEPS.includes(i));
  await page.getByRole("button", { name: "We won" }).click();
  await expect(page.getByTestId("scoreline")).toHaveText("1 : 0");
  await page.getByTestId("next-game").click();
  await expect(page.getByTestId("game-tab-2")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("our-side")).toHaveText("red side");
  await expect(page.getByTestId("burned-count")).toHaveText("10");
  for (const champ of picks) {
    const tile = page.locator(`[data-champ="${champ}"]`);
    await expect(tile).toBeDisabled();
    await expect(tile).toHaveAttribute("data-state", "fearless");
    await expect(tile).toContainText("G1");
  }
  for (const champ of bans) await expect(page.locator(`[data-champ="${champ}"]`)).toBeEnabled();
  // suggestions and predictions never offer a burned champion, at any step of game 2
  for (let i = 0; i < 20; i++) {
    const offered = await page.locator("[data-suggestion]").evaluateAll((els) => els.map((e) => e.getAttribute("data-suggestion")));
    for (const champ of offered) expect(picks).not.toContain(champ);
    await free(page).first().click();
  }
  // game 1 is still there, untouched
  await page.getByTestId("game-tab-1").click();
  await expect(page.getByTestId("side-blue")).toContainText(picks[0]);
});

test("search, Enter, undo and Ctrl+Z", async ({ page }) => {
  await open(page);
  await page.keyboard.press("/");
  await expect(page.getByLabel("Search champions")).toBeFocused();
  await page.keyboard.type("ksan");
  await expect(page.locator('[data-testid="champion-grid"] button[data-champ]')).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("step-label")).toContainText("step 2 of 20");
  await expect(page.locator(`[data-champ="K'Sante"]`)).toHaveAttribute("data-state", "banned");
  await expect(page.getByLabel("Search champions")).toHaveValue("");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByTestId("step-label")).toContainText("step 1 of 20");
  await expect(page.locator(`[data-champ="K'Sante"]`)).toBeEnabled();
  await take(page, "Ahri");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("step-label")).toContainText("step 1 of 20");
});

test("role filter and available-only filter", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Support" }).click();
  const supports = await page.locator('[data-testid="champion-grid"] button[data-champ]').count();
  expect(supports).toBeGreaterThan(10);
  expect(supports).toBeLessThan(80);
  await expect(page.locator('[data-champ="Nautilus"]')).toBeVisible();
  await expect(page.locator(`[data-champ="K'Sante"]`)).toHaveCount(0);
  await page.getByRole("tab", { name: "All" }).click();
  await take(page, "Nautilus");
  await page.getByRole("button", { name: "Available only" }).click();
  await expect(page.locator('[data-champ="Nautilus"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="champion-grid"] button[data-champ]')).toHaveCount(155);
});

test("clicking a suggestion locks it, and the advice follows the side", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("suggestions")).toContainText("Suggested bans for you");
  const first = (await page.locator("[data-suggestion]").first().getAttribute("data-suggestion"))!;
  await expect(page.locator("[data-suggestion]").first()).toContainText(/picked it in \d+ of \d+ games/);
  await page.locator("[data-suggestion]").first().click();
  await expect(page.locator(`[data-champ="${first}"]`)).toHaveAttribute("data-state", "banned");
  await expect(page.getByTestId("suggestions")).toContainText("may ban");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("swap-side").click();
  await expect(page.getByTestId("our-side")).toHaveText("red side");
  // the ban we made is now blue's = theirs, and it is our turn (red ban 1)
  await expect(page.getByTestId("step-label")).toContainText("Your ban");
  await expect(page.getByTestId("side-red")).toContainText("YOU");
});

test("the series survives a reload", async ({ page }) => {
  await open(page);
  await take(page, "Ahri");
  await take(page, "Azir");
  await page.getByLabel("Series format").selectOption("3");
  await page.reload();
  await expect(page.getByTestId("step-label")).toContainText("step 3 of 20");
  await expect(page.locator('[data-champ="Ahri"]')).toHaveAttribute("data-state", "banned");
  await expect(page.getByLabel("Series format")).toHaveValue("3");
});

test("best of 3 ends after two wins", async ({ page }) => {
  await open(page);
  await page.getByLabel("Series format").selectOption("3");
  await draftGame(page);
  await page.getByRole("button", { name: "We won" }).click();
  await page.getByTestId("next-game").click();
  await draftGame(page);
  await page.getByRole("button", { name: "We won" }).click();
  await expect(page.getByTestId("scoreline")).toHaveText("2 : 0");
  await expect(page.getByTestId("next-game")).toBeDisabled();
  await expect(page.getByTestId("game-tab-3")).toHaveCount(0);
});

test("soft and off modes change what is locked", async ({ page }) => {
  await open(page);
  const g1 = await draftGame(page);
  await page.getByTestId("next-game").click();
  // game 2: we are red, blue (them) bans first -> the pool that matters is OURS
  const ourPick = g1[6]; // B1, we were blue
  const theirPick = g1[7]; // R1
  await expect(page.locator(`[data-champ="${ourPick}"]`)).toBeDisabled();
  await expect(page.locator(`[data-champ="${theirPick}"]`)).toBeDisabled();
  await page.getByLabel("Fearless mode").selectOption("soft");
  await expect(page.locator(`[data-champ="${ourPick}"]`)).toBeDisabled();
  await expect(page.locator(`[data-champ="${theirPick}"]`)).toBeEnabled();
  await page.getByLabel("Fearless mode").selectOption("off");
  await expect(page.locator(`[data-champ="${ourPick}"]`)).toBeEnabled();
  await expect(page.getByTestId("tracker")).toContainText("Fearless is off");
});

test("editing game 1 into a conflict raises a warning", async ({ page }) => {
  await open(page);
  await draftGame(page);
  await page.getByTestId("next-game").click();
  const g2 = await draftGame(page);
  await expect(page.getByTestId("conflicts")).toHaveCount(0);
  await page.getByTestId("game-tab-1").click();
  await page.getByRole("button", { name: "Undo", exact: true }).click(); // frees R5 of game 1
  await take(page, g2[19]); // a champion picked in game 2
  await expect(page.getByTestId("conflicts")).toContainText(`Game 2: ${g2[19]}`);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByTestId("conflicts")).toHaveCount(0);
});

test("prep sheet: content, notes and Markdown download", async ({ page }) => {
  await open(page);
  const g1 = await draftGame(page);
  await page.getByRole("button", { name: "They won" }).click();
  await page.getByTestId("open-prep").click();
  const sheet = page.getByTestId("prep-sheet");
  await expect(sheet).toContainText("Cloud9 Kia vs");
  await expect(sheet).toContainText("Ban plan for game 2");
  await expect(sheet).toContainText("Their champion pools by role");
  await expect(sheet).toContainText("Series so far");
  await expect(sheet).toContainText("Series score 0 - 1");
  await sheet.getByLabel("Coach notes").fill("Protect bot lane early.");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-md").click()]);
  const text = readFileSync((await download.path())!, "utf8");
  expect(download.suggestedFilename()).toMatch(/^prep-cloud9-kia-vs-.*\.md$/);
  expect(text).toContain("# Draft prep: Cloud9 Kia vs");
  expect(text).toContain("## Ban plan for game 2");
  expect(text).toContain("Protect bot lane early.");
  expect(text).toContain(`Our picks: ${[g1[6], g1[9], g1[10], g1[17], g1[18]].join(", ")}`);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test("save to a file, start over, load it back; a bad file is refused", async ({ page }) => {
  await open(page);
  await take(page, "Ahri");
  await take(page, "Azir");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  const path = (await download.path())!;
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "New series" }).click();
  await expect(page.getByTestId("step-label")).toContainText("step 1 of 20");
  await page.getByTestId("import-file").setInputFiles(path);
  await expect(page.getByTestId("step-label")).toContainText("step 3 of 20");
  await page.getByTestId("import-file").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"series":{"games":"no"}}') });
  await expect(page.getByText("This file is not a Fearless Board series.")).toBeVisible();
  await page.getByTestId("import-file").setInputFiles({ name: "bad2.json", mimeType: "application/json", buffer: Buffer.from("not json") });
  await expect(page.getByText("That file is not valid JSON.")).toBeVisible();
  await expect(page.getByTestId("step-label")).toContainText("step 3 of 20");
});

test("changing the opponent and the data scope changes the evidence", async ({ page }) => {
  await open(page);
  const before = await page.getByTestId("intel").innerText();
  const options = await page.getByLabel("Opponent", { exact: true }).locator("option").evaluateAll((els) => els.map((e) => [(e as HTMLOptionElement).value, e.textContent]));
  const t1 = options.find(([, name]) => name === "T1")!;
  await page.getByLabel("Opponent", { exact: true }).selectOption(t1[0]!);
  await expect(page.getByTestId("intel")).toContainText("Opponent: T1");
  await expect(page.getByTestId("intel")).toContainText("Faker");
  expect(await page.getByTestId("intel").innerText()).not.toBe(before);
  const recent = await page.getByTestId("intel").innerText();
  await page.getByLabel("Data scope").selectOption("all");
  await expect.poll(() => page.getByTestId("intel").innerText()).not.toBe(recent);
  // the same team cannot be on both sides
  await page.getByLabel("Opponent", { exact: true }).selectOption("47351");
  await expect(page.getByText("Pick two different teams.")).toBeVisible();
});

test("minimum patch filter reduces the opponent sample and reports included patches", async ({ page }) => {
  await open(page);
  const badge = page.getByTestId("intel").locator("header").getByText(/^n=/);
  const initial = Number((await badge.innerText()).replace("n=", ""));
  const filter = page.getByLabel("Minimum patch");
  const options = await filter.locator("option").count();
  expect(options).toBeGreaterThan(1);
  await filter.selectOption({ index: 1 });
  await expect.poll(async () => Number((await badge.innerText()).replace("n=", ""))).toBeLessThan(initial);
  await expect(page.getByTestId("intel")).toContainText("Patches");
});

test("opponent tabs show bans, series shift and macro context", async ({ page }) => {
  await open(page);
  const intel = page.getByTestId("intel");
  await intel.getByRole("tab", { name: "Bans" }).click();
  await expect(intel).toContainText("They ban");
  await expect(intel).toContainText("Banned against them");
  await intel.getByRole("tab", { name: "Series shift" }).click();
  await expect(intel).toContainText("games 3 to 5");
  await intel.getByRole("tab", { name: "Macro" }).click();
  await expect(intel).toContainText("First dragon");
  await expect(intel).toContainText("Average game length");
});

test("a champion missing from the data can be added", async ({ page }) => {
  await open(page);
  await page.getByLabel("Search champions").fill("Newcomer");
  await page.getByRole("button", { name: 'Add "Newcomer" as a champion' }).click();
  await take(page, "Newcomer");
  await expect(page.locator('[data-champ="Newcomer"]')).toHaveAttribute("data-state", "banned");
});

test("the experimental lean is off by default and states its test result", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("lean")).toHaveCount(0);
  await page.getByRole("button", { name: "Lean", exact: true }).click();
  await expect(page.getByTestId("lean")).toContainText("held-out games");
  await expect(page.getByTestId("lean")).toContainText("not a prediction");
});

test("usable on a phone-sized screen without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await free(page).first().click();
  await expect(page.getByTestId("step-label")).toContainText("step 2 of 20");
});
