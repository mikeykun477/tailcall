/**
 * Demo mode data + local simulation.
 *
 * Used when the program is not deployed yet, when the RPC/program fetch
 * fails, or when forced with ?demo=1 / VITE_DEMO_MODE=true (demo video).
 * Demo markets are clearly labelled "Demo data" in the UI. Prices are
 * overlaid with live Hermes prices when reachable; pools/positions are
 * simulated locally and never touch the chain.
 */
import { TOKEN_FEEDS, feedBySymbol } from "../config";
import type { MarketView, PositionView, PricePoint, Side } from "../types";
import { targetPrice } from "../types";

const HOUR = 3600;

function demoMarket(partial: Partial<MarketView> & { tokenSymbol: string }): MarketView {
  const feed = feedBySymbol(partial.tokenSymbol)!;
  const now = Math.floor(Date.now() / 1000);
  return {
    address: partial.address ?? `demo-${partial.tokenSymbol.toLowerCase()}-${partial.marketId ?? "1"}`,
    creator: "DemoCreator1111111111111111111111111111111",
    marketId: partial.marketId ?? "1",
    question: partial.question ?? "",
    tokenMint: feed.mint,
    tokenSymbol: feed.symbol,
    thresholdBps: partial.thresholdBps ?? 1000,
    startPrice: partial.startPrice ?? feed.fallbackPrice,
    startPriceRaw: "0",
    startExponent: -8,
    deadline: partial.deadline ?? now + 12 * HOUR,
    feedId: feed.feedId,
    poolYesSol: partial.poolYesSol ?? 0,
    poolNoSol: partial.poolNoSol ?? 0,
    status: partial.status ?? "open",
    outcome: partial.outcome ?? "none",
    totalClaimedSol: partial.totalClaimedSol ?? 0,
    isDemo: true,
  };
}

export function buildDemoMarkets(): MarketView[] {
  const now = Math.floor(Date.now() / 1000);
  const sol = feedBySymbol("SOL")!;
  const bonk = feedBySymbol("BONK")!;
  const jup = feedBySymbol("JUP")!;
  const wif = feedBySymbol("WIF")!;
  const btc = feedBySymbol("BTC")!;
  const eth = feedBySymbol("ETH")!;

  return [
    demoMarket({
      marketId: "101",
      tokenSymbol: "SOL",
      question: "Will SOL rise at least 20% in the next 24 hours?",
      thresholdBps: 2000,
      startPrice: sol.fallbackPrice * 0.97,
      deadline: now + 18 * HOUR + 1420,
      poolYesSol: 12.45,
      poolNoSol: 8.9,
    }),
    demoMarket({
      marketId: "102",
      tokenSymbol: "BONK",
      question: "Will BONK pump 50% within 7 days?",
      thresholdBps: 5000,
      startPrice: bonk.fallbackPrice * 0.92,
      deadline: now + 6 * 24 * HOUR + 5 * HOUR,
      poolYesSol: 4.2,
      poolNoSol: 6.75,
    }),
    demoMarket({
      marketId: "103",
      tokenSymbol: "JUP",
      question: "Will JUP break +15% in the next 6 hours?",
      thresholdBps: 1500,
      startPrice: jup.fallbackPrice * 1.02,
      deadline: now + 3 * HOUR + 1800,
      poolYesSol: 2.8,
      poolNoSol: 3.15,
    }),
    demoMarket({
      marketId: "104",
      tokenSymbol: "WIF",
      question: "Will WIF drop at least 10% in the next 24 hours?",
      thresholdBps: -1000,
      startPrice: wif.fallbackPrice * 1.05,
      deadline: now + 21 * HOUR,
      poolYesSol: 5.6,
      poolNoSol: 2.35,
    }),
    // Past deadline, awaiting settlement — exercises the Settle flow in demo.
    demoMarket({
      marketId: "105",
      tokenSymbol: "ETH",
      question: "Did ETH rise at least 5% in the last hour?",
      thresholdBps: 500,
      startPrice: eth.fallbackPrice * 0.985,
      deadline: now - 900,
      poolYesSol: 7.3,
      poolNoSol: 4.1,
    }),
    // Settled, YES won — exercises the Claim flow in demo.
    demoMarket({
      marketId: "106",
      tokenSymbol: "BTC",
      question: "Did BTC rise at least 3% yesterday?",
      thresholdBps: 300,
      startPrice: btc.fallbackPrice * 0.96,
      deadline: now - 26 * HOUR,
      poolYesSol: 9.8,
      poolNoSol: 6.2,
      status: "settled",
      outcome: "yes",
      totalClaimedSol: 3.1,
    }),
  ];
}

/** Seeded pseudo-random sparkline so demo charts look alive offline. */
export function demoSeries(market: MarketView, livePrice?: number): PricePoint[] {
  const end = livePrice ?? market.startPrice * 1.03;
  const points = 28;
  const now = Math.floor(Date.now() / 1000);
  const windowSec = Math.max(3600, Math.min(24 * HOUR, market.deadline - (now - 24 * HOUR)));
  let seed = [...market.address].reduce((a, c) => a + c.charCodeAt(0), 7);
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const out: PricePoint[] = [];
  let p = market.startPrice;
  for (let i = 0; i < points; i++) {
    const drift = (end - p) / (points - i);
    p = p + drift + (rand() - 0.48) * market.startPrice * 0.006;
    out.push({ t: now - windowSec + Math.floor((windowSec * i) / (points - 1)), price: p });
  }
  out[out.length - 1] = { t: now, price: end };
  return out;
}

export interface DemoState {
  markets: MarketView[];
  positions: Record<string, PositionView>;
}

export function initialDemoState(): DemoState {
  const markets = buildDemoMarkets();
  return {
    markets,
    positions: {
      // Pre-seeded winning position on the settled BTC market so Claim works
      // immediately in the demo recording.
      [markets[5].address]: { yesSol: 1.5, noSol: 0, claimed: false },
      [markets[0].address]: { yesSol: 0.5, noSol: 0, claimed: false },
    },
  };
}

export function demoPlaceBet(state: DemoState, address: string, side: Side, amountSol: number): DemoState {
  const markets = state.markets.map((m) =>
    m.address === address
      ? {
          ...m,
          poolYesSol: m.poolYesSol + (side === "yes" ? amountSol : 0),
          poolNoSol: m.poolNoSol + (side === "no" ? amountSol : 0),
        }
      : m,
  );
  const prev = state.positions[address] ?? { yesSol: 0, noSol: 0, claimed: false };
  return {
    markets,
    positions: {
      ...state.positions,
      [address]: {
        ...prev,
        yesSol: prev.yesSol + (side === "yes" ? amountSol : 0),
        noSol: prev.noSol + (side === "no" ? amountSol : 0),
      },
    },
  };
}

export function demoSettle(state: DemoState, address: string, currentPrice: number): DemoState {
  const markets = state.markets.map((m) => {
    if (m.address !== address) return m;
    const target = targetPrice(m);
    const yesWins = m.thresholdBps >= 0 ? currentPrice >= target : currentPrice <= target;
    return { ...m, status: "settled" as const, outcome: yesWins ? ("yes" as const) : ("no" as const) };
  });
  return { ...state, markets };
}

export function demoClaim(state: DemoState, address: string): { state: DemoState; payout: number } {
  const m = state.markets.find((x) => x.address === address);
  const pos = state.positions[address];
  if (!m || !pos || pos.claimed || m.status !== "settled") return { state, payout: 0 };
  const winningStake = m.outcome === "yes" ? pos.yesSol : pos.noSol;
  const winningPool = m.outcome === "yes" ? m.poolYesSol : m.poolNoSol;
  const total = m.poolYesSol + m.poolNoSol;
  const payout = winningStake > 0 && winningPool > 0 ? (winningStake * total) / winningPool : 0;
  return {
    payout,
    state: {
      markets: state.markets.map((x) =>
        x.address === address ? { ...x, totalClaimedSol: x.totalClaimedSol + payout } : x,
      ),
      positions: { ...state.positions, [address]: { ...pos, claimed: true } },
    },
  };
}

export function demoCreateMarket(
  state: DemoState,
  input: {
    question: string;
    tokenSymbol: string;
    thresholdBps: number;
    startPrice: number;
    durationSec: number;
  },
): { state: DemoState; market: MarketView } {
  const id = String(1000 + state.markets.length + Math.floor(Math.random() * 900));
  const market = demoMarket({
    marketId: id,
    tokenSymbol: input.tokenSymbol,
    question: input.question,
    thresholdBps: input.thresholdBps,
    startPrice: input.startPrice,
    deadline: Math.floor(Date.now() / 1000) + input.durationSec,
    poolYesSol: 0,
    poolNoSol: 0,
  });
  return { state: { ...state, markets: [market, ...state.markets] }, market };
}

export { TOKEN_FEEDS };
