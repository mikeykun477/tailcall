import { chromium } from "playwright-core";

const BASE = process.argv[2] ?? "http://127.0.0.1:4174/";
const browser = await chromium.launch({
  executablePath: "/home/hatch/.cache/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto(`${BASE}#/`, { waitUntil: "networkidle" }).catch(() => {});
await page.waitForSelector('[data-testid="market-card"]', { timeout: 60000 });
await page.waitForTimeout(4000);
await page.screenshot({ path: "screenshots/01-markets-live.png", fullPage: true });
await page.click('[data-testid="market-card"] >> nth=0');
await page.waitForSelector('[data-testid="place-bet"]', { timeout: 30000 });
await page.waitForTimeout(4000);
await page.screenshot({ path: "screenshots/02-market-detail-live.png", fullPage: true });
await page.goto(`${BASE}#/create`, { waitUntil: "networkidle" }).catch(() => {});
await page.waitForSelector('[data-testid="create-form"]', { timeout: 30000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: "screenshots/03-create-market-live.png", fullPage: true });
console.log("shots done");
await browser.close();
