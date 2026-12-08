/**
 * TailCall devnet settle script (reference flow for the frontend).
 *
 * Settles a market with the sponsored Pyth SOL/USD PriceUpdateV2 account
 * on devnet (shard 0, continuously updated by the Pyth push oracle), then
 * claims for both demo wallets. The TailCall program accepts any fully
 * verified PriceUpdateV2 whose publish_time is inside
 * [deadline, deadline + 3600], so run this within an hour after the
 * deadline. For a later settle, post a historical Hermes update at the
 * deadline timestamp with the Pyth Solana Receiver SDK instead (Hermes
 * price updates currently require a Pyth API key).
 *
 * Usage: npm run settle:devnet -- <market_pubkey>
 * Env: RPC_URL (default https://api.devnet.solana.com)
 */
import * as anchor from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

const SOL_USD_PRICE_UPDATE = new PublicKey(
  "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"
);

function loadKeypair(p: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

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
      if (height > lastValidBlockHeight) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error("transaction did not confirm after retries");
}

async function main() {
  const marketArg = process.argv[2];
  if (!marketArg) throw new Error("usage: settle:devnet -- <market_pubkey>");
  const market = new PublicKey(marketArg);

  const rpc = process.env.RPC_URL ?? "https://api.devnet.solana.com";
  const connection = new Connection(rpc, "confirmed");
  const deployer = loadKeypair(path.join(__dirname, "..", ".keys", "deployer.json"));
  const bettor2 = loadKeypair(path.join(__dirname, "..", ".keys", "bettor2.json"));
  const wallet = new anchor.Wallet(deployer);
  const provider = new anchor.AnchorProvider(connection, wallet, { commitment: "confirmed" });
  const idl = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "idl", "tailcall.json"), "utf8")
  );
  const program = new anchor.Program(idl, provider);

  const state: any = await (program.account as any).market.fetch(market);
  console.log(
    `Market ${market.toBase58()} deadline=${state.deadline.toString()} status=${JSON.stringify(state.status)} poolYes=${state.poolYes.toString()} poolNo=${state.poolNo.toString()}`
  );

  const settleIx = await program.methods
    .settle()
    .accountsPartial({
      settler: deployer.publicKey,
      market,
      priceUpdate: SOL_USD_PRICE_UPDATE,
    })
    .instruction();
  const settleSig = await sendAndConfirmPolling(
    connection,
    new Transaction().add(settleIx),
    [deployer]
  );
  console.log(`settle tx=${settleSig}`);

  const settled: any = await (program.account as any).market.fetch(market);
  console.log(
    `outcome=${settled.outcome} settlePrice=${settled.settlePrice.toString()} settleExponent=${settled.settleExponent} publishTime=${settled.settlePublishTime.toString()}`
  );

  const [vault] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), market.toBuffer()],
    program.programId
  );
  for (const claimer of [deployer, bettor2]) {
    const [position] = PublicKey.findProgramAddressSync(
      [Buffer.from("position"), market.toBuffer(), claimer.publicKey.toBuffer()],
      program.programId
    );
    const before = await connection.getBalance(claimer.publicKey);
    try {
      const claimIx = await program.methods
        .claim()
        .accountsPartial({ claimer: claimer.publicKey, market, vault, position })
        .instruction();
      const claimSig = await sendAndConfirmPolling(
        connection,
        new Transaction().add(claimIx),
        [claimer]
      );
      const after = await connection.getBalance(claimer.publicKey);
      console.log(
        `claim ${claimer.publicKey.toBase58()} tx=${claimSig} balance ${before} -> ${after}`
      );
    } catch (e) {
      console.log(
        `claim ${claimer.publicKey.toBase58()} skipped: ${(e as Error).message.slice(0, 200)}`
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
