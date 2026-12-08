/**
 * Anchor client for the TailCall program (devnet).
 *
 * PDA layout (contract with the Anchor team):
 *   Market   seeds ["market", creator, market_id u64 LE]
 *   Vault    seeds ["vault", market]            — holds bet SOL
 *   Position seeds ["position", market, user]
 *
 * Settlement uses the Pyth pull-oracle flow:
 *   Hermes price update (latest, or historical at the deadline for late
 *   settles) → PythSolanaReceiver posts it as a PriceUpdateV2 account →
 *   TailCall `settle` reads that account in the same transaction batch.
 *   The program validates publish_time ∈ [deadline, deadline + 3600].
 */
import { AnchorProvider, BN, Program, type Idl } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, Transaction, type Connection, type VersionedTransaction } from "@solana/web3.js";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import idl from "../idl/tailcall.json";
import { PROGRAM_ID, feedById } from "../config";
import { fetchSettlementUpdate, fetchSponsoredPrice } from "./pyth";
import type { MarketView, Outcome, PositionView, Side } from "../types";

export interface WalletLike {
  publicKey: PublicKey | null;
  signTransaction?<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions?<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
}

const LAMPORTS_PER_SOL = 1_000_000_000;

export function getProgram(connection: Connection, wallet: WalletLike): Program {
  const provider = new AnchorProvider(
    connection,
    wallet as never,
    AnchorProvider.defaultOptions(),
  );
  // The IDL address is kept in sync with config.PROGRAM_ID by the coordinator
  // on deploy; override defensively so config.ts stays the single source.
  const idlWithAddress = { ...(idl as Idl), address: PROGRAM_ID.toBase58() } as Idl;
  return new Program(idlWithAddress, provider);
}

/**
 * Send a transaction and confirm by HTTP polling (getSignatureStatuses).
 * Anchor's default sendAndConfirm relies on a websocket signature
 * subscription, which is fragile on some networks/RPC setups; polling is
 * robust everywhere and confirms in ~1-2s on devnet.
 */
export async function sendAndConfirmPolling(
  connection: Connection,
  wallet: WalletLike,
  tx: Transaction,
): Promise<string> {
  if (!wallet.publicKey || !wallet.signTransaction) throw new Error("Wallet cannot sign");
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = wallet.publicKey;
  const signed = await wallet.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
  });
  const deadlineMs = Date.now() + 90_000;
  while (Date.now() < deadlineMs) {
    const status = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const s = status.value[0];
    if (s) {
      if (s.err) throw new Error(`Transaction failed: ${JSON.stringify(s.err)}`);
      if (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized") {
        return signature;
      }
    }
    const height = await connection.getBlockHeight("confirmed");
    if (height > lastValidBlockHeight) {
      throw new Error("Transaction expired before confirming — please retry");
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error("Transaction did not confirm in time — check the explorer before retrying");
}

export function marketPda(creator: PublicKey, marketId: BN): PublicKey {
  const idLe = marketId.toArrayLike(Buffer, "le", 8);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), creator.toBuffer(), idLe],
    PROGRAM_ID,
  )[0];
}

export function vaultPda(market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), market.toBuffer()],
    PROGRAM_ID,
  )[0];
}

export function positionPda(market: PublicKey, user: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), market.toBuffer(), user.toBuffer()],
    PROGRAM_ID,
  )[0];
}

function feedIdHex(bytes: number[] | Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): number[] {
  const clean = hex.replace(/^0x/, "");
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function decodeMarket(address: PublicKey, acc: any): MarketView {
  const feedId = feedIdHex(acc.pythFeedId as number[]);
  const feed = feedById(feedId);
  const startExponent = Number(acc.startExponent);
  const startPriceRaw = (acc.startPrice as BN).toString();
  const statusKey = Object.keys(acc.status ?? {})[0] ?? "open";
  // Final IDL: outcome is Option<bool> (null until settled).
  const outcome: Outcome = acc.outcome == null ? "none" : acc.outcome ? "yes" : "no";
  return {
    address: address.toBase58(),
    creator: (acc.creator as PublicKey).toBase58(),
    marketId: (acc.marketId as BN).toString(),
    question: String(acc.question),
    tokenMint: (acc.tokenMint as PublicKey).toBase58(),
    tokenSymbol: feed?.symbol ?? "???",
    thresholdBps: Number(acc.thresholdBps),
    startPrice: Number(startPriceRaw) * 10 ** startExponent,
    startPriceRaw,
    startExponent,
    deadline: (acc.deadline as BN).toNumber(),
    feedId,
    poolYesSol: (acc.poolYes as BN).toNumber() / LAMPORTS_PER_SOL,
    poolNoSol: (acc.poolNo as BN).toNumber() / LAMPORTS_PER_SOL,
    status: statusKey === "settled" ? "settled" : "open",
    outcome,
    totalClaimedSol: (acc.totalClaimed as BN).toNumber() / LAMPORTS_PER_SOL,
    isDemo: false,
  };
}

export async function fetchMarkets(connection: Connection, wallet: WalletLike): Promise<MarketView[]> {
  const program = getProgram(connection, wallet);
  const all = await (program.account as any).market.all();
  const markets = all.map((entry: any) => decodeMarket(entry.publicKey, entry.account));
  markets.sort((a: MarketView, b: MarketView) => b.deadline - a.deadline);
  return markets;
}

export async function fetchPosition(
  connection: Connection,
  wallet: WalletLike,
  market: PublicKey,
  user: PublicKey,
): Promise<PositionView | null> {
  const program = getProgram(connection, wallet);
  const pda = positionPda(market, user);
  try {
    const acc = await (program.account as any).position.fetch(pda);
    return {
      yesSol: (acc.yesAmount as BN).toNumber() / LAMPORTS_PER_SOL,
      noSol: (acc.noAmount as BN).toNumber() / LAMPORTS_PER_SOL,
      claimed: Boolean(acc.claimed),
    };
  } catch {
    return null; // position account does not exist yet
  }
}

export interface CreateMarketInput {
  question: string;
  tokenMint: string;
  thresholdBps: number;
  startPriceRaw: string;
  startExponent: number;
  deadline: number;
  feedId: string;
}

export async function createMarket(
  connection: Connection,
  wallet: WalletLike,
  input: CreateMarketInput,
): Promise<{ signature: string; market: PublicKey }> {
  if (!wallet.publicKey) throw new Error("Wallet not connected");
  const program = getProgram(connection, wallet);
  const marketId = new BN(Date.now());
  const market = marketPda(wallet.publicKey, marketId);
  const vault = vaultPda(market);
  const tx = await (program.methods as any)
    .createMarket(
      marketId,
      input.question,
      new PublicKey(input.tokenMint),
      input.thresholdBps,
      new BN(input.startPriceRaw),
      input.startExponent,
      new BN(input.deadline),
      hexToBytes(input.feedId),
    )
    .accounts({
      creator: wallet.publicKey,
      market,
      vault,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  const signature = await sendAndConfirmPolling(connection, wallet, tx);
  return { signature, market };
}

export async function placeBet(
  connection: Connection,
  wallet: WalletLike,
  marketAddress: string,
  side: Side,
  amountSol: number,
): Promise<string> {
  if (!wallet.publicKey) throw new Error("Wallet not connected");
  const program = getProgram(connection, wallet);
  const market = new PublicKey(marketAddress);
  const lamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
  const tx = await (program.methods as any)
    .placeBet(side === "yes" ? { yes: {} } : { no: {} }, lamports)
    .accounts({
      bettor: wallet.publicKey,
      market,
      vault: vaultPda(market),
      position: positionPda(market, wallet.publicKey),
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  return sendAndConfirmPolling(connection, wallet, tx);
}

/**
 * Settle a market with a fresh Pyth price update.
 *
 * 1. Fetch a Hermes update inside [deadline, deadline + 3600]
 *    (latest for on-time settles, historical for late settles).
 * 2. Post it through PythSolanaReceiver, which creates the PriceUpdateV2
 *    account, and append the TailCall `settle` instruction consuming it.
 * 3. Send the versioned transaction batch and return the final signature.
 */
export async function settleMarket(
  connection: Connection,
  wallet: WalletLike,
  market: MarketView,
): Promise<{ signature: string; publishTime: number; historical: boolean }> {
  if (!wallet.publicKey) throw new Error("Wallet not connected");
  const program = getProgram(connection, wallet);
  const marketPk = new PublicKey(market.address);

  // Fast path: the sponsored Pyth price account is continuously updated and
  // fully verified. If its publish_time is inside the settlement window,
  // settle directly against it (no Hermes API key needed). This covers
  // every on-time settle (within 1h after the deadline). The sponsored
  // account ticks on its own cadence, so if its latest publish_time still
  // predates the deadline we poll briefly until a post-deadline price lands.
  let sponsored = await fetchSponsoredPrice(market.feedId, connection).catch(() => null);
  const pollDeadlineMs = Date.now() + 120_000;
  while (
    sponsored &&
    sponsored.fullyVerified &&
    sponsored.publishTime < market.deadline &&
    Date.now() < pollDeadlineMs
  ) {
    await new Promise((r) => setTimeout(r, 3000));
    sponsored = (await fetchSponsoredPrice(market.feedId, connection).catch(() => null)) ?? sponsored;
  }
  if (
    sponsored &&
    sponsored.fullyVerified &&
    sponsored.publishTime >= market.deadline &&
    sponsored.publishTime <= market.deadline + 3600
  ) {
    const tx = await (program.methods as any)
      .settle()
      .accounts({
        settler: wallet.publicKey,
        market: marketPk,
        priceUpdate: sponsored.account,
      })
      .transaction();
    const signature = await sendAndConfirmPolling(connection, wallet, tx);
    return { signature, publishTime: sponsored.publishTime, historical: false };
  }

  // Late settle: fetch a historical Hermes update at the deadline and post
  // it through the Pyth Solana Receiver (requires Hermes access).
  const update = await fetchSettlementUpdate(market.feedId, market.deadline);

  const receiver = new PythSolanaReceiver({
    connection,
    wallet: wallet as never,
  });

  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  await builder.addPostPriceUpdates(update.priceUpdateData);
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount) => {
    const priceUpdate = getPriceUpdateAccount(market.feedId);
    const instruction = await (program.methods as any)
      .settle()
      .accounts({
        settler: wallet.publicKey,
        market: marketPk,
        priceUpdate,
      })
      .instruction();
    return [{ instruction, signers: [] }];
  });

  const txs = await builder.buildVersionedTransactions({
    computeUnitPriceMicroLamports: 50_000,
  });
  const signatures = await receiver.provider.sendAll(txs, { skipPreflight: true });
  const signature = signatures[signatures.length - 1];
  if (!signature) throw new Error("Settlement transaction batch returned no signature");
  // HTTP-polling confirm (websocket subscriptions are fragile on some RPCs).
  const deadlineMs = Date.now() + 90_000;
  let confirmed = false;
  while (Date.now() < deadlineMs) {
    const status = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const s = status.value[0];
    if (s) {
      if (s.err) throw new Error(`Settlement failed: ${JSON.stringify(s.err)}`);
      if (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized") {
        confirmed = true;
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  if (!confirmed) throw new Error("Settlement did not confirm in time — check the explorer");
  return { signature, publishTime: update.publishTime, historical: update.historical };
}

export async function claimWinnings(
  connection: Connection,
  wallet: WalletLike,
  marketAddress: string,
): Promise<string> {
  if (!wallet.publicKey) throw new Error("Wallet not connected");
  const program = getProgram(connection, wallet);
  const market = new PublicKey(marketAddress);
  const tx = await (program.methods as any)
    .claim()
    .accounts({
      claimer: wallet.publicKey,
      market,
      vault: vaultPda(market),
      position: positionPda(market, wallet.publicKey),
    })
    .transaction();
  return sendAndConfirmPolling(connection, wallet, tx);
}
/* eslint-enable @typescript-eslint/no-explicit-any */
