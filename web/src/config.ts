/**
 * TailCall — central configuration.
 *
 * INTEGRATION POINT: when the Anchor team deploys the program, replace
 * PROGRAM_ID_PLACEHOLDER below with the deployed devnet Program ID and drop
 * the final IDL over src/idl/tailcall.json. Nothing else needs to change:
 * the app switches from Demo mode to Live mode automatically once a real
 * program id is configured (see IS_PROGRAM_DEPLOYED).
 */
import { PublicKey } from "@solana/web3.js";

/** Anchor's well-known example id — used ONLY as a clearly-marked placeholder. */
export const PROGRAM_ID_PLACEHOLDER = "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS";

/** Deployed TailCall program id (devnet, deployed 8 Dec 2026). */
export const DEPLOYED_PROGRAM_ID = "2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu";

export const PROGRAM_ID_STRING =
  (import.meta.env.VITE_PROGRAM_ID as string | undefined) ?? DEPLOYED_PROGRAM_ID;

export const PROGRAM_ID = new PublicKey(PROGRAM_ID_STRING);

export const IS_PROGRAM_DEPLOYED = PROGRAM_ID_STRING !== PROGRAM_ID_PLACEHOLDER;

export const CLUSTER = "devnet" as const;

export const RPC_URL =
  (import.meta.env.VITE_RPC_URL as string | undefined) ?? "https://api.devnet.solana.com";

export const HERMES_URL =
  (import.meta.env.VITE_HERMES_URL as string | undefined) ?? "https://hermes.pyth.network";

/** Force demo mode via env or ?demo=1 — used for the demo video recording. */
export const FORCE_DEMO =
  (import.meta.env.VITE_DEMO_MODE as string | undefined) === "true" ||
  (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1");

export interface TokenFeed {
  symbol: string; // e.g. "SOL"
  pair: string; // e.g. "SOL/USD"
  name: string;
  /** Pyth Hermes feed id, 32-byte hex WITHOUT 0x prefix. */
  feedId: string;
  /** Solana mint for the token (reference metadata stored in the market). */
  mint: string;
  /** Accent color used in the UI. */
  color: string;
  /** Fallback price (USD) used only if Hermes is unreachable in demo mode. */
  fallbackPrice: number;
}

/**
 * Pyth feed ids verified against Hermes GET /v2/price_feeds?query=<PAIR>
 * on 2026-12-08. Sources documented in web/FEEDS.md.
 */
export const TOKEN_FEEDS: TokenFeed[] = [
  {
    symbol: "SOL",
    pair: "SOL/USD",
    name: "Solana",
    feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    mint: "So11111111111111111111111111111111111111112",
    color: "#14F195",
    fallbackPrice: 59.3,
  },
  {
    symbol: "BTC",
    pair: "BTC/USD",
    name: "Bitcoin",
    feedId: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
    mint: "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E",
    color: "#F7931A",
    fallbackPrice: 47660,
  },
  {
    symbol: "ETH",
    pair: "ETH/USD",
    name: "Ethereum",
    feedId: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
    mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
    color: "#627EEA",
    fallbackPrice: 1486,
  },
  {
    symbol: "BONK",
    pair: "BONK/USD",
    name: "Bonk",
    feedId: "72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    color: "#F5A623",
    fallbackPrice: 0.00000195,
  },
  {
    symbol: "JUP",
    pair: "JUP/USD",
    name: "Jupiter",
    feedId: "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    color: "#C7F284",
    fallbackPrice: 0.2018,
  },
  {
    symbol: "WIF",
    pair: "WIF/USD",
    name: "dogwifhat",
    feedId: "4ca4beeca86f0d164160323817a4e42b10010a724c2217c6ee41b54cd4cc61fc",
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    color: "#FF8FAB",
    fallbackPrice: 0.125,
  },
  {
    symbol: "POPCAT",
    pair: "POPCAT/USD",
    name: "Popcat",
    feedId: "b9312a7ee50e189ef045aa3c7842e099b061bd9bdc99ac645956c3b660dc8cce",
    mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
    color: "#FFD166",
    fallbackPrice: 0.09,
  },
  {
    symbol: "MEW",
    pair: "MEW/USD",
    name: "cat in a dogs world",
    feedId: "514aed52ca5294177f20187ae883cec4a018619772ddce41efcc36a6448f5d5d",
    mint: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5",
    color: "#8EC5FF",
    fallbackPrice: 0.0011,
  },
];

export function feedById(feedId: string): TokenFeed | undefined {
  const norm = feedId.toLowerCase().replace(/^0x/, "");
  return TOKEN_FEEDS.find((f) => f.feedId === norm);
}

export function feedBySymbol(symbol: string): TokenFeed | undefined {
  return TOKEN_FEEDS.find((f) => f.symbol === symbol.toUpperCase());
}

export const EXPLORER_TX = (sig: string) =>
  `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const EXPLORER_ADDR = (addr: string) =>
  `https://explorer.solana.com/address/${addr}?cluster=devnet`;

/** Settlement window enforced by the program: publish_time ∈ [deadline, deadline + 3600]. */
export const SETTLE_WINDOW_SECONDS = 3600;
