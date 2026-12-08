export type Side = "yes" | "no";
export type MarketStatus = "open" | "settled";
export type Outcome = "none" | "yes" | "no";

export interface MarketView {
  /** Market PDA address (base58). Demo markets use clearly-marked demo ids. */
  address: string;
  creator: string;
  marketId: string;
  question: string;
  tokenMint: string;
  tokenSymbol: string;
  /** Signed threshold in basis points vs start price. +2000 = +20%. */
  thresholdBps: number;
  /** Start price as a float (USD), decoded from start_price × 10^start_exponent. */
  startPrice: number;
  startPriceRaw: string;
  startExponent: number;
  /** Unix seconds. */
  deadline: number;
  /** Pyth feed id hex, no 0x. */
  feedId: string;
  poolYesSol: number;
  poolNoSol: number;
  status: MarketStatus;
  outcome: Outcome;
  totalClaimedSol: number;
  isDemo: boolean;
}

export interface PositionView {
  yesSol: number;
  noSol: number;
  claimed: boolean;
}

export interface PricePoint {
  /** Unix seconds */
  t: number;
  price: number;
}

export interface LivePrice {
  price: number;
  conf: number;
  publishTime: number;
  rawPrice: string;
  exponent: number;
}

export function targetPrice(m: Pick<MarketView, "startPrice" | "thresholdBps">): number {
  return m.startPrice * (1 + m.thresholdBps / 10_000);
}

/** Implied YES probability from pools (parimutuel). 0.5 when pool is empty. */
export function impliedYes(m: Pick<MarketView, "poolYesSol" | "poolNoSol">): number {
  const total = m.poolYesSol + m.poolNoSol;
  if (total <= 0) return 0.5;
  return m.poolYesSol / total;
}

/**
 * Estimated payout if `side` wins after adding `amountSol` to that side.
 * Parimutuel: winner receives stake × totalPool / winningPool.
 */
export function estimatePayout(
  m: Pick<MarketView, "poolYesSol" | "poolNoSol">,
  side: Side,
  amountSol: number,
): number {
  if (amountSol <= 0) return 0;
  const yes = m.poolYesSol + (side === "yes" ? amountSol : 0);
  const no = m.poolNoSol + (side === "no" ? amountSol : 0);
  const winningPool = side === "yes" ? yes : no;
  if (winningPool <= 0) return amountSol;
  return (amountSol * (yes + no)) / winningPool;
}
