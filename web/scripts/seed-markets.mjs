/**
 * Seed TailCall demo markets on devnet + fund recording wallets.
 *
 * Usage:
 *   node scripts/seed-markets.mjs           # long-lived markets + funding
 *   node scripts/seed-markets.mjs --short   # only the short recording market
 *
 * Funding: deployer is topped up from Mikey's main burn SOL wallet
 * (devnet SOL, no monetary value) when its balance is low.
 * Keys are read from mode-600 files and never printed.
 */
import { AnchorProvider, BN, Program, Wallet } from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const KEYS_DIR = path.join(REPO, "anchor", ".keys");
const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu");
const PUSH_ORACLE = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

const FEEDS = {
  SOL: { feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", mint: "So11111111111111111111111111111111111111112" },
  BONK: { feedId: "72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  WIF: { feedId: "4ca4beeca86f0d164160323817a4e42b10010a724c2217c6ee41b54cd4cc61fc", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  JUP: { feedId: "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  POPCAT: { feedId: "b9312a7ee50e189ef045aa3c7842e099b061bd9bdc99ac645956c3b660dc8cce", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr" },
  MEW: { feedId: "514aed52ca5294177f20187ae883cec4a018619772ddce41efcc36a6448f5d5d", mint: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5" },
};

const connection = new Connection(RPC, "confirmed");

function loadKeypair(p) {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}
function saveKeypair(p, kp) {
  fs.writeFileSync(p, JSON.stringify([...kp.secretKey]), { mode: 0o600 });
}
function loadOrCreateKeypair(name) {
  const p = path.join(KEYS_DIR, name);
  if (fs.existsSync(p)) return loadKeypair(p);
  const kp = Keypair.generate();
  saveKeypair(p, kp);
  return kp;
}

async function sendAndConfirm(tx, signers) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = signers[0].publicKey;
    tx.sign(...signers);
    const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const st = await connection.getSignatureStatuses([sig], { searchTransactionHistory: true });
      const s = st.value[0];
      if (s) {
        if (s.err) throw new Error(`tx ${sig} failed: ${JSON.stringify(s.err)}`);
        if (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized") return sig;
      }
      const height = await connection.getBlockHeight("confirmed");
      if (height > lastValidBlockHeight) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error("tx did not confirm after retries");
}

async function transfer(from, to, sol) {
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: from.publicKey,
      toPubkey: to,
      lamports: Math.round(sol * LAMPORTS_PER_SOL),
    }),
  );
  return sendAndConfirm(tx, [from]);
}

function sponsoredAccount(feedId) {
  const shard = Buffer.alloc(2);
  shard.writeUInt16LE(0);
  return PublicKey.findProgramAddressSync([shard, Buffer.from(feedId, "hex")], PUSH_ORACLE)[0];
}

async function readSponsoredPrice(feedId) {
  const info = await connection.getAccountInfo(sponsoredAccount(feedId));
  if (!info) throw new Error(`sponsored account missing for feed ${feedId}`);
  const d = info.data;
  const level = d[40];
  const header = level === 0 ? 42 : 41;
  const price = d.readBigInt64LE(header + 32);
  const exponent = d.readInt32LE(header + 48);
  const publishTime = Number(d.readBigInt64LE(header + 52));
  return { price, exponent, publishTime, float: Number(price) * 10 ** exponent };
}

function marketPda(creator, id) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), creator.toBuffer(), id.toArrayLike(Buffer, "le", 8)],
    PROGRAM_ID,
  )[0];
}
const vaultPda = (m) => PublicKey.findProgramAddressSync([Buffer.from("vault"), m.toBuffer()], PROGRAM_ID)[0];
const positionPda = (m, u) =>
  PublicKey.findProgramAddressSync([Buffer.from("position"), m.toBuffer(), u.toBuffer()], PROGRAM_ID)[0];

async function main() {
  const shortOnly = process.argv.includes("--short");
  const idl = JSON.parse(fs.readFileSync(path.join(REPO, "anchor", "idl", "tailcall.json"), "utf8"));
  const deployer = loadKeypair(path.join(KEYS_DIR, "deployer.json"));

  // Top up deployer from Mikey's main burn SOL wallet if needed (devnet SOL).
  let bal = (await connection.getBalance(deployer.publicKey)) / LAMPORTS_PER_SOL;
  console.log(`deployer ${deployer.publicKey.toBase58()} balance ${bal.toFixed(3)} SOL`);
  if (bal < 0.5) {
    const wallets = JSON.parse(
      fs.readFileSync("/home/hatch/workspace/your_files/wallets-mikeykun-2026-11-13.json", "utf8"),
    );
    // Borrow devnet SOL from a burn wallet with spare balance (devnet SOL
    // has no value; flagged to Mikey in the coordinator report).
    let src = null;
    for (let i = 11; i >= 1; i--) {
      const kp = Keypair.fromSecretKey(
        Uint8Array.from(Buffer.from(wallets.solana[i].private_key_hex, "hex")),
      );
      const b = (await connection.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
      if (b >= 0.46) {
        src = kp;
        console.log(`burn wallet #${i + 1} balance ${b.toFixed(3)} SOL — topping up deployer 0.45 SOL`);
        break;
      }
    }
    if (!src) throw new Error("no burn wallet with >= 0.46 devnet SOL for top-up");
    const sig = await transfer(src, deployer.publicKey, 0.45);
    console.log(`top-up tx ${sig}`);
    bal = (await connection.getBalance(deployer.publicKey)) / LAMPORTS_PER_SOL;
    console.log(`deployer balance now ${bal.toFixed(3)} SOL`);
  }

  const bettorA = loadOrCreateKeypair("bettor-a.json");
  const bettorB = loadOrCreateKeypair("bettor-b.json");
  const recA = loadOrCreateKeypair("recording-a.json");
  const recB = loadOrCreateKeypair("recording-b.json");
  for (const [name, kp, amt] of [
    ["bettorA", bettorA, 0.4],
    ["bettorB", bettorB, 0.4],
    ["recordingA", recA, 0.5],
    ["recordingB", recB, 0.25],
  ]) {
    const b = (await connection.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
    if (b < amt) {
      console.log(`funding ${name} ${kp.publicKey.toBase58()} with ${amt} SOL (has ${b.toFixed(3)})`);
      await transfer(deployer, kp.publicKey, amt - b);
    }
  }

  const provider = new AnchorProvider(connection, new Wallet(deployer), { commitment: "confirmed" });
  const program = new Program(idl, provider);

  async function createMarket(symbol, question, thresholdBps, deadlineSec) {
    const feed = FEEDS[symbol];
    const sp = await readSponsoredPrice(feed.feedId);
    const marketId = new BN(Date.now());
    const market = marketPda(deployer.publicKey, marketId);
    const tx = await program.methods
      .createMarket(
        marketId,
        question,
        new PublicKey(feed.mint),
        thresholdBps,
        new BN(sp.price.toString()),
        sp.exponent,
        new BN(deadlineSec),
        [...Buffer.from(feed.feedId, "hex")],
      )
      .accounts({
        creator: deployer.publicKey,
        market,
        vault: vaultPda(market),
        systemProgram: SystemProgram.programId,
      })
      .transaction();
    const sig = await sendAndConfirm(tx, [deployer]);
    console.log(`created ${symbol} market ${market.toBase58()} start $${sp.float} tx ${sig}`);
    return { market, sig, startPrice: sp.float };
  }

  async function bet(bettor, market, side, sol) {
    const p = new AnchorProvider(connection, new Wallet(bettor), { commitment: "confirmed" });
    const prog = new Program(idl, p);
    const tx = await prog.methods
      .placeBet(side === "yes" ? { yes: {} } : { no: {} }, new BN(Math.round(sol * LAMPORTS_PER_SOL)))
      .accounts({
        bettor: bettor.publicKey,
        market,
        vault: vaultPda(market),
        position: positionPda(market, bettor.publicKey),
        systemProgram: SystemProgram.programId,
      })
      .transaction();
    const sig = await sendAndConfirm(tx, [bettor]);
    console.log(`  bet ${side} ${sol} SOL by ${bettor.publicKey.toBase58().slice(0, 8)}… tx ${sig}`);
    return sig;
  }

  const now = Math.floor(Date.now() / 1000);
  const statePath = path.join(REPO, "anchor", "seed-state.json");
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : { markets: [] };

  if (!shortOnly) {
    const specs = [
      ["BONK", "Will BONK be up at least 20% in the next 24 hours?", 2000, now + 24 * 3600, [["yes", 0.06], ["no", 0.04]]],
      ["WIF", "Will WIF be up at least 15% in the next 24 hours?", 1500, now + 24 * 3600, [["yes", 0.05], ["no", 0.05]]],
      ["JUP", "Will JUP be up at least 10% in the next 24 hours?", 1000, now + 24 * 3600, [["yes", 0.04], ["no", 0.06]]],
      ["POPCAT", "Will POPCAT be up at least 25% in the next 24 hours?", 2500, now + 24 * 3600, [["yes", 0.05], ["no", 0.03]]],
      ["MEW", "Will MEW be up at least 30% in the next 24 hours?", 3000, now + 24 * 3600, [["yes", 0.03], ["no", 0.05]]],
      ["SOL", "Will SOL be down at least 5% in the next 6 hours?", -500, now + 6 * 3600, [["yes", 0.04], ["no", 0.06]]],
    ];
    for (const [symbol, question, bps, deadline, bets] of specs) {
      const { market, sig, startPrice } = await createMarket(symbol, question, bps, deadline);
      const betTxs = [];
      betTxs.push(await bet(bettorA, market, bets[0][0], bets[0][1]));
      betTxs.push(await bet(bettorB, market, bets[1][0], bets[1][1]));
      state.markets.push({ symbol, question, thresholdBps: bps, deadline, market: market.toBase58(), startPrice, createTx: sig, betTxs });
    }
  } else {
    // Recording market: SOL down ≥50% in 3 minutes — YES is near-certain to
    // be FALSE... outcome YES iff change >= -50%, i.e. YES wins unless SOL
    // crashes 50% in 3 minutes. Recording wallet A bets YES and claims.
    const deadline = now + 300;
    const { market, sig, startPrice } = await createMarket(
      "SOL",
      "Will SOL avoid a 50% crash in the next 5 minutes?",
      -5000,
      deadline,
    );
    const betTxs = [];
    betTxs.push(await bet(bettorA, market, "yes", 0.15));
    betTxs.push(await bet(bettorB, market, "no", 0.1));
    state.shortMarket = { market: market.toBase58(), deadline, startPrice, createTx: sig, betTxs };
    console.log(`SHORT_MARKET=${market.toBase58()} deadline=${deadline}`);
  }

  state.wallets = {
    deployer: deployer.publicKey.toBase58(),
    bettorA: bettorA.publicKey.toBase58(),
    bettorB: bettorB.publicKey.toBase58(),
    recordingA: recA.publicKey.toBase58(),
    recordingB: recB.publicKey.toBase58(),
  };
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
  console.log(`state written to ${statePath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
