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
import { PublicKey, SystemProgram, type Connection, type Transaction, type VersionedTransaction } from "@solana/web3.js";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import idl from "../idl/tailcall.json";
import { PROGRAM_ID, feedById } from "../config";
import { fetchSettlementUpdate } from "./pyth";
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
  const outcomeKey = (Object.keys(acc.outcome ?? {})[0] ?? "none") as Outcome;
  return {
    address: address.toBase58(),
    creator: (acc.creator as PublicKey).toBase58(),
    marketId: (acc.marketId as BN).toString(),
    question: String(acc.question),
    tokenMint: (acc.tokenMint as PublicKey).toBase58(),
    tokenSymbol: feed?.symbol ?? "???",
    thresholdBps: (acc.thresholdBps as BN).toNumber(),
    startPrice: Number(startPriceRaw) * 10 ** startExponent,
    startPriceRaw,
    startExponent,
    deadline: (acc.deadline as BN).toNumber(),
    feedId,
    poolYesSol: (acc.poolYes as BN).toNumber() / LAMPORTS_PER_SOL,
    poolNoSol: (acc.poolNo as BN).toNumber() / LAMPORTS_PER_SOL,
    status: statusKey === "settled" ? "settled" : "open",
    outcome: outcomeKey,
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
  const signature = await (program.methods as any)
    .createMarket(
      marketId,
      input.question,
      new PublicKey(input.tokenMint),
      new BN(input.thresholdBps),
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
    .rpc();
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
  return (program.methods as any)
    .placeBet(side === "yes" ? { yes: {} } : { no: {} }, lamports)
    .accounts({
      user: wallet.publicKey,
      market,
      position: positionPda(market, wallet.publicKey),
      vault: vaultPda(market),
      systemProgram: SystemProgram.programId,
    })
    .rpc();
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
  await connection.confirmTransaction(signature, "confirmed");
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
  return (program.methods as any)
    .claim()
    .accounts({
      user: wallet.publicKey,
      market,
      position: positionPda(market, wallet.publicKey),
      vault: vaultPda(market),
      systemProgram: SystemProgram.programId,
    })
    .rpc();
}
/* eslint-enable @typescript-eslint/no-explicit-any */
