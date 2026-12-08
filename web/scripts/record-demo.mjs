// Record the TailCall demo video (Live mode, real devnet transactions).
//
// Prerequisites (coordinator prepares these):
//   - Demo deployed (GitHub Pages) with the real Program ID configured.
//   - Two funded devnet burner keypairs (A = creator/YES, B = NO).
//   - A pre-seeded short-deadline market (tools/seed-demo-market.mjs) whose
//     deadline lands during recording, bets on both sides, threshold chosen
//     so YES is the near-certain winner (e.g. -50%).
//
// Env:
//   DEMO_URL      default https://mikeykun477.github.io/tailcall/
//   BURNER_A_B64  base64 64-byte secret key, wallet A (never commit)
//   BURNER_B_B64  base64 64-byte secret key, wallet B (never commit)
//   SHORT_MARKET  address of the pre-seeded short-deadline market
//   CHROME_PATH   default ~/.cache/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell
//   OUT_DIR       default ../assets/raw-recording
//
// Output: OUT_DIR/video.webm + OUT_DIR/steps.json (caption timings).
// Post-process: tools/caption-video.sh burns overlays and exports MP4.
import { chromium } from "playwright-core";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, writeFileSync, renameSync, readdirSync, readFileSync } from "node:fs";

const BASE = (process.env.DEMO_URL ?? "https://mikeykun477.github.io/tailcall/").replace(/\/?$/, "/");
function burnerB64(b64Env, fileEnv) {
  if (process.env[b64Env]) return process.env[b64Env];
  const p = process.env[fileEnv];
  if (!p) return undefined;
  const bytes = JSON.parse(readFileSync(p, "utf8"));
  return Buffer.from(Uint8Array.from(bytes)).toString("base64");
}
const A = burnerB64("BURNER_A_B64", "BURNER_A_FILE");
const B = burnerB64("BURNER_B_B64", "BURNER_B_FILE");
const SHORT_MARKET = process.env.SHORT_MARKET;
if (!A || !B || !SHORT_MARKET) {
  console.error("Missing BURNER_A_B64, BURNER_B_B64 or SHORT_MARKET env");
  process.exit(1);
}
const exe =
  process.env.CHROME_PATH ??
  join(homedir(), ".cache/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell");
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT_DIR ?? join(here, "..", "..", "assets", "raw-recording");
mkdirSync(OUT, { recursive: true });

const t0 = Date.now();
const steps = [];
const mark = (caption) => {
  const t = (Date.now() - t0) / 1000;
  steps.push({ t: Number(t.toFixed(1)), caption });
  console.log(`[${t.toFixed(1)}s] ${caption}`);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
const context = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
});
const page = await context.newPage();

async function useBurner(b64) {
  // Set localStorage directly (NOT addInitScript — an init script would
  // re-apply wallet A on every reload and silently undo the B switch),
  // then reload so the app re-reads the burner keypair on mount.
  await page.goto(`${BASE}#/`, { waitUntil: "domcontentloaded" }).catch(() => {});
  await page.evaluate((v) => window.localStorage.setItem("tailcall.burner.v1", v), b64);
  await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
}

try {
  // 1) Landing + market list (wallet A)
  await useBurner(A);
  await page.goto(`${BASE}#/`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector('[data-testid="market-card"]', { timeout: 60_000 });
  mark("TailCall — prediction markets for Solana's long tail");
  await pause(4000);
  mark("Thousands of tokens. No market for your price call — until now.");
  await pause(3500);

  // 2) Activate burner wallet
  await page.click('[data-testid="burner-wallet"] button');
  await page.waitForSelector('[data-testid="airdrop-button"]', { timeout: 15_000 });
  mark("Connect a devnet wallet. Fees: fractions of a cent.");
  await pause(3000);

  // 3) Create a market (SOL +5%, 1h)
  await page.click('[data-testid="create-market-button"]');
  await page.waitForSelector('[data-testid="create-form"]', { timeout: 15_000 });
  await page.selectOption('[data-testid="feed-select"]', "SOL");
  await page.fill('[data-testid="threshold-input"]', "5");
  await page.selectOption('[data-testid="duration-select"]', "3600");
  mark("Create a measurable question in under a minute. Settled by Pyth.");
  await page.click('[data-testid="submit-create"]');
  try {
    await page.waitForFunction(() => window.location.hash.includes("/market/"), undefined, { timeout: 120_000 });
  } catch (e) {
    const toasts = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="tx-toast"]')].map((el) => el.textContent),
    );
    console.log("CREATE FAILED. Toasts:", JSON.stringify(toasts));
    await page.screenshot({ path: join(OUT, "create-failed.png") });
    throw e;
  }
  await pause(2500);

  // 4) Bet YES on the new market (wallet A)
  await page.waitForSelector('[data-testid="place-bet"]', { timeout: 30_000 });
  await page.click('[data-testid="bet-yes"]');
  await page.fill('[data-testid="bet-amount"]', "0.2");
  mark("Bet YES. The pool ratio is the live odds.");
  await page.click('[data-testid="place-bet"]');
  await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 90_000 });
  await pause(2500);

  // 5) Short-deadline market: wallet A bets YES, wallet B bets NO, then settle + claim
  await page.goto(`${BASE}#/market/${SHORT_MARKET}`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector('[data-testid="place-bet"]', { timeout: 60_000 });
  mark("On the 3-minute market, wallet A backs YES…");
  await page.click('[data-testid="bet-yes"]');
  await page.fill('[data-testid="bet-amount"]', "0.2");
  await page.click('[data-testid="place-bet"]');
  await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 90_000 });
  await pause(2000);
  mark("…and a second wallet takes the other side. No market maker needed.");
  await pause(2500);
  // Switch to wallet B for the NO bet (fresh page state with B's burner)
  await page.evaluate((v) => window.localStorage.setItem("tailcall.burner.v1", v), B);
  await page.reload({ waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector('[data-testid="place-bet"]', { timeout: 60_000 });
  await page.waitForSelector('[data-testid="burner-wallet"] button', { timeout: 30_000 });
  await page.click('[data-testid="burner-wallet"] button');
  await page.waitForSelector('[data-testid="airdrop-button"]', { timeout: 15_000 });
  await page.click('[data-testid="bet-no"]');
  await page.fill('[data-testid="bet-amount"]', "0.1");
  await page.click('[data-testid="place-bet"]');
  await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 90_000 });
  await pause(2000);

  // 6) Wait for deadline, settle as wallet A
  mark("Deadline reached. Settlement reads the Pyth price.");
  await page.evaluate((v) => window.localStorage.setItem("tailcall.burner.v1", v), A);
  await page.reload({ waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector('[data-testid="burner-wallet"] button', { timeout: 30_000 });
  await page.click('[data-testid="burner-wallet"] button');
  await page.waitForSelector('[data-testid="airdrop-button"]', { timeout: 15_000 });
  await page.waitForSelector('[data-testid="settle-button"]:not([disabled])', { timeout: 240_000 });
  await pause(1500);
  await page.click('[data-testid="settle-button"]');
  await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 120_000 });
  mark("Pyth fixes the result on-chain. Anyone can trigger it.");
  await pause(3000);

  // 7) Claim winnings (wallet A)
  await page.waitForSelector('[data-testid="claim-button"]:not([disabled])', { timeout: 60_000 });
  mark("Winners claim stake plus a proportional share of the pool.");
  await page.click('[data-testid="claim-button"]');
  await page.waitForSelector('[data-testid="tx-toast"] .toast-success', { timeout: 90_000 });
  await pause(3500);

  // 8) End card
  mark("Built on Solana. Live on devnet today.");
  await pause(3000);
} finally {
  writeFileSync(join(OUT, "steps.json"), JSON.stringify(steps, null, 2));
  await context.close();
  await browser.close();
  const webms = readdirSync(OUT).filter((f) => f.endsWith(".webm"));
  if (webms.length) renameSync(join(OUT, webms[0]), join(OUT, "video.webm"));
  console.log(`Recording saved to ${OUT}/video.webm with ${steps.length} caption steps`);
}
