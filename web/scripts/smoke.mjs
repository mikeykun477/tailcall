// Smoke test: demo-mode flows via the stable data-testid selectors.
// Usage: npm run preview (another shell) && node scripts/smoke.mjs
import { chromium } from "playwright-core";
import { homedir } from "node:os";
import { join } from "node:path";

const BASE = process.env.PREVIEW_URL ?? "http://localhost:4173";
const exe =
  process.env.CHROME_PATH ??
  join(homedir(), ".cache/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell");

const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const results = [];
const check = (name, ok) => {
  results.push(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) process.exitCode = 1;
};

await page.goto(`${BASE}/?demo=1#/`, { waitUntil: "networkidle" }).catch(() => {});
await page.waitForSelector('[data-testid="market-card"]', { timeout: 30_000 });
check("market cards render", (await page.locator('[data-testid="market-card"]').count()) >= 6);

// Burner wallet activates and shows airdrop button
await page.click('[data-testid="burner-wallet"] button');
await page.waitForSelector('[data-testid="airdrop-button"]', { timeout: 10_000 });
check("burner wallet + airdrop button", true);

// Open first market, place a demo bet
await page.click('[data-testid="market-card"]');
await page.waitForSelector('[data-testid="place-bet"]', { timeout: 10_000 });
await page.click('[data-testid="bet-no"]');
await page.fill('[data-testid="bet-amount"]', "0.25");
await page.click('[data-testid="place-bet"]');
await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 10_000 });
check("demo bet toast", true);
const posText = await page.locator('[data-testid="position-panel"]').innerText();
check("position updated (NO 0.250)", posText.includes("0.250"));

// Create a demo market
await page.click('[data-testid="create-market-button"]');
await page.waitForSelector('[data-testid="create-form"]', { timeout: 10_000 });
await page.selectOption('[data-testid="feed-select"]', "BONK");
await page.fill('[data-testid="threshold-input"]', "50");
await page.selectOption('[data-testid="duration-select"]', "86400");
await page.click('[data-testid="submit-create"]');
await page
  .waitForFunction(() => window.location.hash.includes("/market/"), { timeout: 15_000 })
  .catch(() => {});
check("demo create market", page.url().includes("/market/"));

// Settle-ready demo market (ETH, past deadline) -> settle -> claim path exists
await page.goto(`${BASE}/?demo=1#/market/demo-eth-105`, { waitUntil: "networkidle" }).catch(() => {});
await page.waitForSelector('[data-testid="settle-button"]:not([disabled])', { timeout: 15_000 });
await page.click('[data-testid="settle-button"]');
await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 10_000 });
check("demo settle", true);

// Settled BTC market has a pre-seeded winning position -> claim
await page.goto(`${BASE}/?demo=1#/market/demo-btc-106`, { waitUntil: "networkidle" }).catch(() => {});
await page.waitForSelector('[data-testid="claim-button"]:not([disabled])', { timeout: 15_000 });
await page.click('[data-testid="claim-button"]');
await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 10_000 });
check("demo claim", true);

console.log(results.join("\n"));
await browser.close();
