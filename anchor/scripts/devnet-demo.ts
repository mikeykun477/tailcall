/**
 * TailCall devnet demo script.
 *
 * Creates two example markets on Solana devnet and places example bets:
 *   1. "Will SOL be up at least 1% in the next 3 minutes?"  (settle demo)
 *   2. "Will SOL be up at least 20% in the next 24 hours?"  (long market)
 *
 * The start price is read from the live sponsored Pyth SOL/USD
 * PriceUpdateV2 account on devnet (shard 0), so the demo needs no
 * Hermes API key. Run with: npm run demo:devnet
 * Env: RPC_URL (default https://api.devnet.solana.com)
 */
import * as anchor from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmRawTransaction,
} from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

const PROGRAM_ID = new PublicKey("2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu");
const SOL_USD_FEED_ID =
  "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
// Sponsored Pyth SOL/USD PriceUpdateV2 account on devnet (shard 0):
// PDA([0u16 LE, feedId], pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT)
const SOL_USD_PRICE_UPDATE = new PublicKey(
  "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"
);
const WSOL_MINT = new PublicKey("So11111111111111111111111111111111111111112");

function loadKeypair(p: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

/** Send a transaction and confirm by HTTP polling (no websocket needed). */
async function sendAndConfirmPolling(
  connection: Connection,
  tx: Transaction,
  signers: Keypair[]
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { blockhash, lastValidBlockHeight } =
      await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = signers[0].publicKey;
    tx.sign(...signers);
    const sig = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
    });
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const status = await connection.getSignatureStatuses([sig], {
        searchTransactionHistory: true,
      });
      const s = status.value[0];
      if (s) {
        if (s.err) throw new Error(`tx ${sig} failed: ${JSON.stringify(s.err)}`);
        if (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized") {
          return sig;
        }
      }
      const height = await connection.getBlockHeight("confirmed");
      if (height > lastValidBlockHeight) break; // expired, retry with fresh blockhash
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error("transaction did not confirm after retries");
}

async function readSponsoredPrice(connection: Connection) {
  const info = await connection.getAccountInfo(SOL_USD_PRICE_UPDATE);
  if (!info) throw new Error("sponsored price update account not found");
  const d = info.data;
  const vlevel = d[8 + 32];
  const off = 8 + 32 + (vlevel === 1 ? 1 : 2);
  const price = d.readBigInt64LE(off + 32);
  const exponent = d.readInt32LE(off + 32 + 8 + 8);
  const publishTime = d.readBigInt64LE(off + 32 + 8 + 8 + 4);
  return { price, exponent, publishTime: Number(publishTime) };
}

async function main() {
  const rpc = process.env.RPC_URL ?? "https://api.devnet.solana.com";
  const connection = new Connection(rpc, "confirmed");
  const deployer = loadKeypair(path.join(__dirname, "..", ".keys", "deployer.json"));
  const bettor2Path = path.join(__dirname, "..", ".keys", "bettor2.json");
  const bettor2 = fs.existsSync(bettor2Path)
    ? loadKeypair(bettor2Path)
    : Keypair.generate();
  if (!fs.existsSync(bettor2Path)) {
    fs.writeFileSync(bettor2Path, JSON.stringify(Array.from(bettor2.secretKey)), { mode: 0o600 });
  }

  const wallet = new anchor.Wallet(deployer);
  const provider = new anchor.AnchorProvider(connection, wallet, { commitment: "confirmed" });
  const idl = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "idl", "tailcall.json"), "utf8")
  );
  const program = new anchor.Program(idl, provider);

  const { price, exponent, publishTime } = await readSponsoredPrice(connection);
  console.log(`SOL/USD sponsored Pyth: price=${price} exponent=${exponent} publishTime=${publishTime}`);

  // Fund bettor2 with 0.1 SOL for its NO bet.
  const bettor2Balance = await connection.getBalance(bettor2.publicKey);
  if (bettor2Balance < 50_000_000) {
    const fundTx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: deployer.publicKey,
        toPubkey: bettor2.publicKey,
        lamports: 100_000_000,
      })
    );
    const fundSig = await sendAndConfirmPolling(connection, fundTx, [deployer]);
    console.log(`funded bettor2 ${bettor2.publicKey.toBase58()} tx=${fundSig}`);
  }

  const feedBytes = Buffer.from(SOL_USD_FEED_ID, "hex");
  const now = Math.floor(Date.now() / 1000);
  const state: any = { programId: PROGRAM_ID.toBase58(), markets: [] };

  const markets = [
    {
      marketId: 1,
      question: "Will SOL be up at least 1% in the next 3 minutes?",
      thresholdBps: 100,
      deadline: now + 180,
      bets: [
        { who: deployer, side: { yes: {} }, amount: 60_000_000, label: "deployer YES 0.06" },
        { who: bettor2, side: { no: {} }, amount: 40_000_000, label: "bettor2 NO 0.04" },
      ],
    },
    {
      marketId: 2,
      question: "Will SOL be up at least 20% in the next 24 hours?",
      thresholdBps: 2000,
      deadline: now + 24 * 3600,
      bets: [
        { who: deployer, side: { yes: {} }, amount: 50_000_000, label: "deployer YES 0.05" },
      ],
    },
  ];

  for (const m of markets) {
    const [market] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("market"),
        deployer.publicKey.toBuffer(),
        new anchor.BN(m.marketId).toArrayLike(Buffer, "le", 8),
      ],
      PROGRAM_ID
    );
    const [vault] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), market.toBuffer()],
      PROGRAM_ID
    );

    const existing = await connection.getAccountInfo(market);
    let createSig: string | null = null;
    if (!existing) {
      const ix = await program.methods
        .createMarket(
          new anchor.BN(m.marketId),
          m.question,
          WSOL_MINT,
          m.thresholdBps,
          new anchor.BN(price.toString()),
          exponent,
          new anchor.BN(m.deadline),
          Array.from(feedBytes)
        )
        .accountsPartial({
          creator: deployer.publicKey,
          market,
          vault,
          systemProgram: SystemProgram.programId,
        })
        .instruction();
      createSig = await sendAndConfirmPolling(
        connection,
        new Transaction().add(ix),
        [deployer]
      );
      console.log(`Market ${m.marketId} created: ${market.toBase58()} tx=${createSig}`);
    } else {
      console.log(`Market ${m.marketId} already exists: ${market.toBase58()}`);
    }

    const betTxs: string[] = [];
    for (const b of m.bets) {
      const [position] = PublicKey.findProgramAddressSync(
        [Buffer.from("position"), market.toBuffer(), b.who.publicKey.toBuffer()],
        PROGRAM_ID
      );
      const ix = await program.methods
        .placeBet(b.side, new anchor.BN(b.amount))
        .accountsPartial({
          bettor: b.who.publicKey,
          market,
          vault,
          position,
          systemProgram: SystemProgram.programId,
        })
        .instruction();
      const sig = await sendAndConfirmPolling(connection, new Transaction().add(ix), [b.who]);
      console.log(`  bet ${b.label} tx=${sig}`);
      betTxs.push(sig);
    }

    const marketState: any = await (program.account as any).market.fetch(market);
    console.log(
      `  poolYes=${marketState.poolYes.toString()} poolNo=${marketState.poolNo.toString()} deadline=${marketState.deadline.toString()}`
    );
    state.markets.push({
      marketId: m.marketId,
      market: market.toBase58(),
      vault: vault.toBase58(),
      question: m.question,
      thresholdBps: m.thresholdBps,
      deadline: m.deadline,
      startPrice: price.toString(),
      startExponent: exponent,
      createTx: createSig,
      betTxs,
    });
  }

  fs.writeFileSync(
    path.join(__dirname, "..", "demo-state.json"),
    JSON.stringify(state, null, 2)
  );
  console.log("demo-state.json written");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
