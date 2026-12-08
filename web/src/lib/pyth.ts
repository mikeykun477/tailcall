/**
 * Pyth Hermes integration.
 *
 * - Latest prices for market cards / create-market start price.
 * - Historical series for sparklines (Hermes /v2/updates/price/{publish_time}).
 * - Settlement price updates: the program only accepts a PriceUpdateV2 whose
 *   publish_time lies in [deadline, deadline + SETTLE_WINDOW_SECONDS].
 *   For an on-time settle we take the latest update; for a late settle we
 *   fetch historical updates at/after the deadline until one lands inside
 *   the window. The binary update is then posted via PythSolanaReceiver
 *   (see anchorClient.settleMarket).
 */
import { HermesClient } from "@pythnetwork/hermes-client";
import { Connection, PublicKey } from "@solana/web3.js";
import { HERMES_URL, RPC_URL, SETTLE_WINDOW_SECONDS } from "../config";
import type { LivePrice, PricePoint } from "../types";

const hermes = new HermesClient(HERMES_URL, {});
const readConnection = new Connection(RPC_URL, "confirmed");

/**
 * Pyth sponsored (push) price feed accounts on devnet: continuously updated
 * PriceUpdateV2 accounts owned by the Pyth push oracle, one per feed at
 * PDA([shard u16 LE = 0, feedId], pushOracle). These need no Hermes API key
 * and are the primary price source; Hermes is the fallback / history source.
 * SOL/USD derivation verified: -> 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE.
 */
export const PYTH_PUSH_ORACLE = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

export function sponsoredFeedAccount(feedId: string): PublicKey {
  const shard = Buffer.alloc(2);
  shard.writeUInt16LE(0);
  const feed = Buffer.from(feedId.replace(/^0x/, ""), "hex");
  return PublicKey.findProgramAddressSync([shard, feed], PYTH_PUSH_ORACLE)[0];
}

export interface SponsoredPrice extends LivePrice {
  account: PublicKey;
  fullyVerified: boolean;
}

/** Parse a PriceUpdateV2 account's price message (Borsh layout per pyth-solana-receiver-sdk). */
export function parsePriceUpdateV2(data: Buffer, expectedFeedId: string): SponsoredPrice | null {
  if (data.length < 41 + 84) return null;
  const level = data[40]; // 0 = Partial { num_signatures: u8 }, 1 = Full
  const header = level === 0 ? 42 : 41;
  if (data.length < header + 84) return null;
  const feedId = data.subarray(header, header + 32).toString("hex");
  if (feedId !== expectedFeedId.toLowerCase().replace(/^0x/, "")) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const price = view.getBigInt64(header + 32, true);
  const conf = view.getBigUint64(header + 40, true);
  const exponent = view.getInt32(header + 48, true);
  const publishTime = Number(view.getBigInt64(header + 52, true));
  return {
    account: PublicKey.default,
    fullyVerified: level === 1,
    price: Number(price) * 10 ** exponent,
    conf: Number(conf) * 10 ** exponent,
    publishTime,
    rawPrice: price.toString(),
    exponent,
  };
}

export async function fetchSponsoredPrice(
  feedId: string,
  connection: Connection = readConnection,
): Promise<SponsoredPrice | null> {
  const account = sponsoredFeedAccount(feedId);
  const info = await connection.getAccountInfo(account, "confirmed");
  if (!info) return null;
  const parsed = parsePriceUpdateV2(info.data, feedId);
  if (!parsed) return null;
  return { ...parsed, account };
}

interface ParsedPrice {
  id: string;
  price: { price: string; conf: string; expo: number; publish_time: number };
}

function toLivePrice(p: ParsedPrice): LivePrice {
  const expo = p.price.expo;
  const price = Number(p.price.price) * 10 ** expo;
  const conf = Number(p.price.conf) * 10 ** expo;
  return {
    price,
    conf,
    publishTime: p.price.publish_time,
    rawPrice: p.price.price,
    exponent: expo,
  };
}

/** Latest prices for a set of feed ids. Sponsored on-chain accounts first, Hermes fallback. */
export async function fetchLatestPrices(feedIds: string[]): Promise<Map<string, LivePrice>> {
  const out = new Map<string, LivePrice>();
  if (feedIds.length === 0) return out;
  const sponsored = await Promise.allSettled(feedIds.map((id) => fetchSponsoredPrice(id)));
  sponsored.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value) out.set(feedIds[i].toLowerCase(), r.value);
  });
  const missing = feedIds.filter((id) => !out.has(id.toLowerCase()));
  if (missing.length > 0) {
    try {
      const res = await hermes.getLatestPriceUpdates(missing, { parsed: true });
      for (const p of (res.parsed ?? []) as ParsedPrice[]) {
        out.set(p.id.toLowerCase(), toLivePrice(p));
      }
    } catch {
      // Hermes unreachable (or API key required) — sponsored prices already cover what we have.
    }
  }
  return out;
}

export async function fetchLatestPrice(feedId: string): Promise<LivePrice> {
  const sponsored = await fetchSponsoredPrice(feedId).catch(() => null);
  if (sponsored) return sponsored;
  const map = await fetchLatestPrices([feedId]);
  const hit = map.get(feedId.toLowerCase());
  if (!hit) throw new Error(`No Pyth price available for feed ${feedId} (sponsored account + Hermes both failed)`);
  return hit;
}

/**
 * Historical series for the sparkline: samples the price at `points`
 * timestamps spread over the last `windowSeconds`.
 * Hermes returns, for a requested publish_time, the most recent update at
 * or before that time — good enough for a trend line.
 */
export async function fetchPriceSeries(
  feedId: string,
  windowSeconds = 24 * 3600,
  points = 24,
): Promise<PricePoint[]> {
  const now = Math.floor(Date.now() / 1000);
  const step = Math.floor(windowSeconds / points);
  const stamps: number[] = [];
  for (let i = points - 1; i >= 0; i--) stamps.push(now - i * step);

  const series: PricePoint[] = [];
  // Sequential-ish in small batches to stay friendly with Hermes rate limits.
  const batchSize = 6;
  for (let i = 0; i < stamps.length; i += batchSize) {
    const batch = stamps.slice(i, i + batchSize);
    const results = await Promise.allSettled(
      batch.map(async (ts) => {
        const res = await hermes.getPriceUpdatesAtTimestamp(ts, [feedId], { parsed: true });
        const parsed = (res.parsed ?? []) as ParsedPrice[];
        if (parsed.length === 0) return null;
        const lp = toLivePrice(parsed[0]);
        return { t: lp.publishTime, price: lp.price } as PricePoint;
      }),
    );
    for (const r of results) {
      if (r.status === "fulfilled" && r.value) series.push(r.value);
    }
    // Fail fast when Hermes is unreachable so the UI can show its fallback
    // series immediately instead of waiting on 24 doomed requests.
    if (i === 0 && series.length === 0) throw new Error("Hermes history unavailable");
  }
  series.sort((a, b) => a.t - b.t);
  // De-duplicate identical timestamps (feed may not tick between samples).
  return series.filter((p, i) => i === 0 || p.t !== series[i - 1].t);
}

export interface SettlementUpdate {
  /** Base64-encoded binary price update data for PythSolanaReceiver. */
  priceUpdateData: string[];
  publishTime: number;
  price: LivePrice;
  /** True when the historical (deadline) update was used instead of latest. */
  historical: boolean;
}

/**
 * Pick a Hermes price update whose publish_time is inside the program's
 * settlement window [deadline, deadline + SETTLE_WINDOW_SECONDS].
 *
 * Strategy:
 *  1. If "now" is inside the window, the latest update should qualify.
 *  2. Otherwise (late settle), probe historical timestamps inside the
 *     window. Hermes' at-timestamp endpoint returns the newest update with
 *     publish_time <= requested time, so probing deadline+60, +300, …
 *     walks forward until an update at/after the deadline is found.
 */
export async function fetchSettlementUpdate(
  feedId: string,
  deadline: number,
): Promise<SettlementUpdate> {
  const inWindow = (t: number) => t >= deadline && t <= deadline + SETTLE_WINDOW_SECONDS;
  const now = Math.floor(Date.now() / 1000);

  if (now >= deadline && inWindow(now)) {
    const res = await hermes.getLatestPriceUpdates([feedId], {
      encoding: "base64",
      parsed: true,
    });
    const parsed = (res.parsed ?? []) as ParsedPrice[];
    if (parsed.length > 0 && inWindow(parsed[0].price.publish_time)) {
      return {
        priceUpdateData: res.binary.data,
        publishTime: parsed[0].price.publish_time,
        price: toLivePrice(parsed[0]),
        historical: false,
      };
    }
    // Latest tick predates the deadline (quiet feed) — fall through to probes.
  }

  const probes = [15, 60, 300, 900, 1800, 2700, SETTLE_WINDOW_SECONDS];
  let lastSeen: number | null = null;
  for (const offset of probes) {
    const ts = deadline + offset;
    if (ts > now && now >= deadline) break; // cannot fetch the future
    const res = await hermes.getPriceUpdatesAtTimestamp(ts, [feedId], {
      encoding: "base64",
      parsed: true,
    });
    const parsed = (res.parsed ?? []) as ParsedPrice[];
    if (parsed.length === 0) continue;
    const t = parsed[0].price.publish_time;
    lastSeen = t;
    if (inWindow(t)) {
      return {
        priceUpdateData: res.binary.data,
        publishTime: t,
        price: toLivePrice(parsed[0]),
        historical: true,
      };
    }
  }

  throw new Error(
    `No Hermes price update with publish_time inside the settlement window ` +
      `[${new Date(deadline * 1000).toISOString()}, ${new Date(
        (deadline + SETTLE_WINDOW_SECONDS) * 1000,
      ).toISOString()}]. Last publish_time seen: ${lastSeen ?? "none"}. ` +
      `The feed may have been quiet around the deadline — try settling again, ` +
      `or check the feed on hermes.pyth.network.`,
  );
}
