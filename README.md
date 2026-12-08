# TailCall

![Solana Devnet](https://img.shields.io/badge/Solana-devnet-9945FF?logo=solana&logoColor=white)
![Anchor](https://img.shields.io/badge/Anchor-0.32-000000)
![Pyth](https://img.shields.io/badge/Settled%20by-Pyth-8A5CF6)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

**Prediction markets for Solana's long tail.** Bet devnet SOL on measurable
price questions — *"Will BONK be up at least 20% in the next 24 hours?"* — and
let Pyth settle the result on-chain. No market maker. No trusted resolver. No
listing committee. Just a question, a pool, and a price.

> Built for the Solana Foundation **Perps and Prediction Markets** hackathon.
> **Live demo:** https://mikeykun477.github.io/tailcall/ ·
> **Program (devnet):** [`2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu`](https://explorer.solana.com/address/2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu?cluster=devnet) ·
> **Demo video (1:50):** https://github.com/mikeykun477/tailcall/releases/download/v1.0-demo/tailcall-demo.mp4

![TailCall live markets](web/screenshots/01-markets-live.png)

## Why TailCall exists

Polymarket owns the world's big questions. But Solana's long tail — thousands
of tokens whose holders argue about price targets every day — has no market
for its questions. A trader who believes "WIF reclaims $0.20 this week" can
only post about it, or take a leveraged perp with liquidation risk. There is
no cheap, bounded way to back a specific, measurable claim, and no public
signal aggregating what the crowd actually believes.

TailCall is that missing instrument: a product a trader can actually use to
validate a long-tail thesis with a bet. Create a market in under a minute,
stake a few cents' worth of SOL, and get a settled, auditable answer when the
deadline passes. Micro-stakes only make economic sense where fees are
fractions of a cent and settlement lands in under a second — that is Solana,
and that is why this product belongs here.

## What you can do

- **Create** a binary market on any of 8 Pyth feeds (SOL, BTC, ETH, BONK, JUP,
  WIF, POPCAT, MEW): pick a threshold move (e.g. +20%, or −5% for a "will it
  dump?" call) and a deadline. The start price is pinned on-chain from Pyth at
  creation.
- **Bet** YES or NO with devnet SOL. The pool ratio is the live implied odds —
  parimutuel pricing means thin long-tail markets work with zero market-maker
  liquidity.
- **Settle** permissionlessly after the deadline: the program reads a fully
  verified Pyth price whose publish time falls in the settlement window and
  fixes the winning side. Nobody can choose the outcome.
- **Claim** your proportional share of the whole pool in one transaction.
  If the winning pool is empty, every bettor is refunded in full — funds can
  never lock.

Every step is proven end-to-end on Solana devnet. A complete cycle — create,
two-sided bets, Pyth settle, claim — is on-chain:

| Step | Transaction |
|---|---|
| Deploy program | [`4WyFKvMF…vsbLF`](https://explorer.solana.com/tx/4WyFKvMUFQFAmLojDZ92dkWiRiZw3fXDoK9P5E46foNWvKN4xNsCLEYbQFLB83TJ2VXeRViB53Ct9p84R73vsbLF?cluster=devnet) |
| Create market (SOL +1%, 3 min) | [`5k3Nv2U9…vzmx`](https://explorer.solana.com/tx/5k3Nv2U9GyrAmrKTFoQU8WPKiEQjhCW2kyX77bcRXGoRHNwwPQJAzwiXKyMNHeCS2MXR2NRdoRc5aHyaoMWgvzmx?cluster=devnet) |
| Bet YES 0.06 SOL | [`3jyPbR6i…3Dsm4`](https://explorer.solana.com/tx/3jyPbR6i8iz7NWRx1vXfWezsYcVs2SNEVSxqp72ydGbMGtrSEjxs3KdRGTeLoRxxRBzHVUZnSDaRbuvSH8T3Dsm4?cluster=devnet) |
| Bet NO 0.04 SOL | [`2XC4XSYp…fNqhZ`](https://explorer.solana.com/tx/2XC4XSYpLdA73z2dKFynBK1NEav3kGAKuxjQBdJUnknGead95zatmXzLJJoG5kKdVynySjRbSjhW5zp1fNqhZc2Z?cluster=devnet) |
| Settle with Pyth (NO won, −0.22%) | [`5Jy9vHKC…msVR`](https://explorer.solana.com/tx/5Jy9vHKCSJLNs5yVnZxgCoyvchUvmmqp38r7GPRmwGZ2ACuMv1VUqs8R1SGMzM564FDGAYLMErnCaJuG7PqLmsVR?cluster=devnet) |
| Winner claims 0.10 SOL | [`DhYvyngU…Lggi`](https://explorer.solana.com/tx/DhYvyngUwX5X1UXskAb6z2k7vdf112o1sU48D8FoRx7J4mDsdtZ2NMtsMbHP7vMpGxmd2yoJzzGDee5rNwrLggi?cluster=devnet) |

## How it works

```mermaid
flowchart LR
    A[Creator picks Pyth feed + threshold % + deadline] --> B[Program pins start price, opens Market + Vault PDAs]
    B --> C[Bettors stake SOL on YES / NO]
    C --> D{Deadline passed?}
    D -->|Yes| E[Anyone settles with a Pyth price in the window]
    E --> F[Program verifies feed + publish_time, fixes winner]
    F --> G[Winners claim proportional pool share]
```

1. **Create** — `create_market(market_id, question, token_mint, threshold_bps,
   start_price, start_exponent, deadline, pyth_feed_id)`. The question is
   fully specified on-chain: Pyth feed, signed threshold in basis points
   (+2000 = +20%), start price, deadline.
2. **Bet** — `place_bet(side, amount)` stakes SOL into the market vault and
   records a per-user `Position` PDA. Implied YES probability = YES pool /
   total pool; the UI shows live odds and your payout estimate.
3. **Settle** — `settle()` consumes a Pyth `PriceUpdateV2` account and
   enforces, in order: market open, clock ≥ deadline, verification level
   **Full**, feed ID matches the market, price > 0, and
   **`publish_time` ∈ [deadline, deadline + 3600]**. The publish-time window
   is the freshness authority (no age-vs-clock check), so a historical Hermes
   update at the deadline can settle a market correctly long after the fact.
   Outcome is YES iff `(settle − start) × 10_000 ≥ threshold_bps × start`,
   computed in checked i128 cross-multiplication — no division, no rounding
   bias at the boundary. In the UI, on-time settles read Pyth's continuously
   updated sponsored price accounts (no API key needed); late settles post a
   historical Hermes update through the Pyth Solana Receiver
   (`rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`).
4. **Claim** — `claim()` pays winners
   `floor(winning_stake × total_pool / winning_pool)` (u128 math). Double
   claims are rejected; if the winning pool is 0, everyone is refunded their
   full stake. No house cut in this build.

![Market detail with live odds](web/screenshots/02-market-detail-live.png)

## Architecture

| Layer | Tech | Role |
|---|---|---|
| On-chain program | Anchor 0.32 (Rust), `pyth-solana-receiver-sdk` 1.2.0 | Markets, vaults, positions, Pyth-verified settlement, proportional claims |
| Oracle | Pyth — sponsored push accounts + Hermes/Solana Receiver pull flow | Settlement-grade prices, incl. long-tail feeds (BONK, WIF, POPCAT, MEW) |
| Web UI | React 19 + Vite + TypeScript, Solana wallet adapter + built-in devnet burner wallet | Market list, live odds, create/bet/settle/claim flows |
| Cluster | Solana devnet | Program `2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu` |

Program PDAs: `Market` = `["market", creator, market_id u64 LE]`,
`Vault` = `["vault", market]`, `Position` = `["position", market, user]`.
Four events (`MarketCreated`, `BetPlaced`, `MarketSettled`, `Claimed`) and 22
named error codes. Full technical notes: [`anchor/PROGRAM-NOTES.md`](anchor/PROGRAM-NOTES.md).

**Tests: 13/13 pass** (`cargo test --manifest-path anchor/programs/tailcall/Cargo.toml`)
— 7 unit tests (threshold boundary, mixed exponents, negative thresholds,
payout floor + pool conservation) and 6 LiteSVM integration tests (create +
two-sided bets, YES wins with exact proportional payouts, NO wins, double
claim rejected, bet after deadline rejected, all settle timing rules
including historical in-window late settle, empty-winning-pool refunds).
Pyth is mocked in tests as a receiver-owned account with byte-exact
`PriceUpdateV2` layout, so the real deserialization + owner check runs.

## Try it in 2 minutes (devnet demo)

1. Open https://mikeykun477.github.io/tailcall/ — live markets load straight
   from the devnet program, no wallet needed to browse.
2. Click **Use burner wallet** (a devnet-only keypair generated in your
   browser; nothing to install), or connect Phantom/Solflare on Devnet.
3. Need SOL? The burner has an **Airdrop 1 SOL** button; Phantom users can
   use https://faucet.solana.com.
4. Open a live market (e.g. BONK +20%), bet a small amount on YES or NO, and
   watch the odds move.
5. Create your own market with a short deadline, bet from the burner, wait
   for the deadline, hit **Settle**, then **Claim**. Done — you just ran the
   full TailCall cycle on-chain.

![Create a market](web/screenshots/03-create-market-live.png)

## Run it locally

Prerequisites: Rust + Solana CLI + Anchor 0.32, Node.js 18+.

```bash
# 1. Program tests (LiteSVM, no validator needed)
cargo test --manifest-path anchor/programs/tailcall/Cargo.toml

# 2. Web UI
cd web
npm install
npm run dev   # http://localhost:5173
```

The web app defaults to the deployed devnet program above. Override with
`web/.env.local`:

```
VITE_PROGRAM_ID=2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu
VITE_RPC_URL=https://api.devnet.solana.com
```

Production build + GitHub Pages deploy: `npm run deploy` (gh-pages branch).
Demo markets can be seeded with `node web/scripts/seed-markets.mjs`.
Rebuilding/redeploying the program: see the build notes in
[`anchor/PROGRAM-NOTES.md`](anchor/PROGRAM-NOTES.md) (sbpfv3 for devnet,
sbpfv2 for LiteSVM tests, pinned `Cargo.lock`).

## Repository structure

```
tailcall/
├── anchor/        # Anchor program (Rust): markets, vaults, Pyth settlement, claims
│   ├── programs/tailcall/   # program source + LiteSVM tests
│   ├── idl/                 # IDL (json + ts)
│   └── PROGRAM-NOTES.md     # deployment, settle semantics, build quirks
├── web/           # React + Vite + TS UI (wallet adapter, burner wallet, live odds)
│   ├── src/idl/             # program IDL consumed by the UI
│   └── scripts/             # seed markets, record demo, screenshots
├── docs/          # submission requirements, demo script, research notes
└── assets/        # demo video
```

## Status & roadmap

**Today (hackathon build):** devnet program + web UI, full
create→bet→settle→claim cycle proven on-chain, 8 Pyth feeds with live seeded
markets (SOL, BONK, WIF, JUP, POPCAT, MEW), 13/13 tests passing.

**Next:** USDC collateral; continuous (LMSR/AMM) pricing so positions can
exit before expiry; non-price question templates (e.g. "will token X launch
on a major CEX by …"); settlement dispute window; mainnet deployment with
audited code.

## Built by

Mikey ([github.com/mikeykun477](https://github.com/mikeykun477)) — previously
shipped [TailScout](https://mikeykun477.github.io/tailscout), a live Solana
long-tail research tool. TailScout tells you what the long tail is doing;
TailCall lets you put a priced, settled bet on what it does next. All TailCall
code was written during this hackathon.

## Credits

- [Solana](https://solana.com) — the chain that makes micro-stakes viable.
- [Pyth Network](https://pyth.network) — settlement prices for the long tail.
- [Anchor](https://www.anchor-lang.com) — program framework.

## License

MIT — see [LICENSE](./LICENSE).
