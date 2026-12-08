// Capture demo-mode screenshots with the locally cached Chromium headless shell.
// Usage: npm run preview (in another shell) && node scripts/screenshots.mjs
import { chromium } from "playwright-core";
import { homedir } from "node:os";
import { join } from "node:path";

const BASE = process.env.PREVIEW_URL ?? "http://localhost:4173";
const exe =
  process.env.CHROME_PATH ??
  join(homedir(), ".cache/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell");

const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

async function shot(name, url, readySelector) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
  if (readySelector) await page.waitForSelector(readySelector, { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(2500); // let Hermes prices land
  await page.screenshot({ path: `screenshots/${name}.png`, fullPage: false });
  console.log("saved", name);
}

await shot("01-markets-demo", `${BASE}/?demo=1#/`, '[data-testid="market-card"]');

// Open the first market card for the detail view.
await page.click('[data-testid="market-card"]');
await page.waitForSelector('[data-testid="position-panel"]', { timeout: 30_000 }).catch(() => {});
await page.waitForTimeout(2500);
await page.screenshot({ path: "screenshots/02-market-detail.png" });
console.log("saved 02-market-detail");

await shot("03-create-market", `${BASE}/?demo=1#/create`, '[data-testid="create-form"]');

await browser.close();
