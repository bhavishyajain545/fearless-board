import { chromium } from "@playwright/test";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto(process.env.BASE_URL ?? "http://localhost:4173/");
await page.getByTestId("draft-board").waitFor();
const times = [];
for (let i = 0; i < 20; i++) {
  const t = await page.evaluate(async () => {
    const tile = document.querySelector('[data-testid="champion-grid"] button[data-state="free"]');
    const label = document.querySelector('[data-testid="step-label"]');
    const before = label.textContent;
    const t0 = performance.now();
    tile.click();
    while (label.textContent === before) await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(r));
    return performance.now() - t0;
  });
  times.push(Math.round(t));
}
console.log("ms per lock-in:", times.join(" "));
await browser.close();
