/**
 * Demo burner wallet (devnet only).
 *
 * A throwaway Keypair generated in the browser so judges can try TailCall
 * without installing Phantom/Solflare, and so the demo video can be
 * recorded end-to-end. The secret key is stored ONLY in this browser's
 * localStorage and is never transmitted anywhere. It holds devnet SOL
 * with no real-world value — never fund it with real assets.
 */
import {
  Keypair,
  LAMPORTS_PER_SOL,
  type Connection,
  type Transaction,
  type VersionedTransaction,
} from "@solana/web3.js";

const STORAGE_KEY = "tailcall.burner.v1";

export function loadOrCreateBurner(): Keypair {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      if (bytes.length === 64) return Keypair.fromSecretKey(bytes);
    }
  } catch {
    // Corrupt/blocked storage — fall through and generate a fresh burner.
  }
  const kp = Keypair.generate();
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      btoa(String.fromCharCode(...kp.secretKey)),
    );
  } catch {
    // Storage unavailable (private mode): burner lives for this session only.
  }
  return kp;
}

export function resetBurner(): Keypair {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  return loadOrCreateBurner();
}

/**
 * Minimal Anchor-compatible wallet backed by the burner keypair.
 * Implements publicKey + signTransaction + signAllTransactions for both
 * legacy and versioned transactions (PythSolanaReceiver sends versioned).
 */
export class BurnerWallet {
  constructor(readonly keypair: Keypair) {}

  get publicKey() {
    return this.keypair.publicKey;
  }

  async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
    if ("version" in tx) {
      (tx as VersionedTransaction).sign([this.keypair]);
    } else {
      (tx as Transaction).partialSign(this.keypair);
    }
    return tx;
  }

  async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
    for (const tx of txs) await this.signTransaction(tx);
    return txs;
  }
}

export async function fetchBalanceSol(connection: Connection, kp: Keypair): Promise<number> {
  const lamports = await connection.getBalance(kp.publicKey, "confirmed");
  return lamports / LAMPORTS_PER_SOL;
}

export class AirdropRateLimitError extends Error {
  constructor() {
    super(
      "Devnet airdrop rate-limited for this address/IP. Wait a few minutes, " +
        "or use the official faucet at faucet.solana.com.",
    );
    this.name = "AirdropRateLimitError";
  }
}

/** Request 1 devnet SOL. Throws AirdropRateLimitError on faucet throttling. */
export async function requestDevnetAirdrop(connection: Connection, kp: Keypair): Promise<string> {
  try {
    const sig = await connection.requestAirdrop(kp.publicKey, LAMPORTS_PER_SOL);
    const latest = await connection.getLatestBlockhash("confirmed");
    await connection.confirmTransaction(
      { signature: sig, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
      "confirmed",
    );
    return sig;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/429|rate|limit|too many|airdrop/i.test(msg)) throw new AirdropRateLimitError();
    throw e;
  }
}
