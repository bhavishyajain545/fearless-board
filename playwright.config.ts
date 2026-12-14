import { defineConfig } from "@playwright/test";

const external = process.env.BASE_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: external ?? "http://localhost:4173/",
    viewport: { width: 1600, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: external ? undefined : { command: "npm run preview", url: "http://localhost:4173/", reuseExistingServer: true, timeout: 60_000 },
});
