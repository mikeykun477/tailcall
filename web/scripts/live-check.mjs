import { chromium } from "playwright-core";

const url = process.argv[2] ?? "https://mikeykun477.github.io/tailcall/";
function proxyFromEnv() {
  const raw = process.env.https_proxy ?? process.env.HTTPS_PROXY;
  if (!raw) return undefined;
  const u = new URL(raw);
  // hatch-egress-proxy resolves to an IPv6 address Chromium cannot reach;
  // its IPv4 address is 198.19.0.1 (also in NO_PROXY).
  const host = u.hostname === "hatch-egress-proxy" ? "198.19.0.1" : u.hostname;
  return {
    server: `${u.protocol}//${host}:${u.port}`,
    username: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    bypass: "127.0.0.1,localhost",
  };
}

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROME ?? "/home/hatch/.cache/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell",
  args: ["--no-sandbox"],
  proxy: proxyFromEnv(),
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("console", (m) => console.log(`[console.${m.type()}]`, m.text().slice(0, 300)));
page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 300)));
await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => console.log("goto:", e.message));
await page.waitForTimeout(8000);
const text = await page.evaluate(() => document.body.innerText.slice(0, 2500));
console.log("--- PAGE TEXT ---");
console.log(text);
await page.screenshot({ path: "screenshots/live-check.png", fullPage: true });
await browser.close();
