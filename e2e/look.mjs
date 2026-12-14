// Ad-hoc screenshots for visual review: node e2e/look.mjs
import { chromium } from "@playwright/test";
const base = process.env.BASE_URL ?? "http://localhost:4173/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(base);
await page.getByTestId("draft-board").waitFor();
await page.screenshot({ path: "e2e/shots/01-start.png" });
for (let i = 0; i < 9; i++) { await page.locator("[data-suggestion]").first().click(); await page.waitForTimeout(250); }
await page.screenshot({ path: "e2e/shots/02-mid.png" });
for (let i = 0; i < 11; i++) { await page.locator("[data-suggestion]").first().click(); await page.waitForTimeout(150); }
await page.getByRole("button", { name: "We won" }).click();
await page.getByTestId("next-game").click();
await page.waitForTimeout(600);
await page.screenshot({ path: "e2e/shots/03-game2.png" });
await page.getByTestId("open-prep").click();
await page.waitForTimeout(400);
await page.screenshot({ path: "e2e/shots/04-prep.png", fullPage: true });
console.log("errors:", errors);
await browser.close();
