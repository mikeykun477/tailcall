# TailCall

![Solana Devnet](https://img.shields.io/badge/Solana-devnet-9945FF?logo=solana&logoColor=white)
![Anchor](https://img.shields.io/badge/Anchor-program-000000)
![Pyth](https://img.shields.io/badge/Settled%20by-Pyth-8A5CF6)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

**Prediction markets for Solana's long tail.** Bet devnet SOL on measurable
price questions — *"Will BONK close above $0.0000030 by Friday?"* — and let
Pyth settle the result on-chain. No market maker. No trusted resolver. No
listing committee. Just a question, a pool, and a price.

> Built for the Solana Foundation **Perps and Prediction Markets** hackathon.
> Live on devnet: {{DEMO_URL}} · Program: `{{PROGRAM_ADDRESS}}`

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

- **Create** a binary market from any Pyth-fed token (SOL, BONK, WIF, JUP,
  POPCAT, MEW, …), a strike price, and a deadline.
- **Bet** YES or NO with devnet SOL. The pool ratio is the live implied odds —
  no order book, no maker required for thin markets to function.
- **Settle** permissionlessly after the deadline: settlement verifies the Pyth
  price for the market's feed and fixes the winning side on-chain.
- **Claim** your stake plus a proportional share of the losing pool in one
  transaction.

Every step is proven end-to-end on Solana devnet: create → bet YES + NO from
two wallets → settle against a real Pyth price → claim. Explorer links for a
full cycle: {{SETTLE_TX_URL}}.

## How it works

```mermaid
flowchart LR
    A[Creator picks Pyth feed + strike + deadline] --> B[Anchor program creates Market + Pool PDAs]
    B --> C[Bettors stake SOL on YES / NO]
    C --> D{Deadline passed?}
    D -->|Yes| E[Any settler posts Pyth price update]
    E --> F[Program verifies feed + staleness, fixes winner]
    F --> G[Winners claim stake + proportional pool share]
```

1. **Create** — `create_market(feed_id, strike, deadline)` initializes a market
   PDA and its SOL vault. The question is fully specified on-chain: feed,
   strike (integer-scaled to the feed exponent), deadline.
2. **Bet** — `place_bet(side, amount)` stakes SOL into the YES or NO pool.
   Implied odds = pool share; the UI shows them live.
3. **Settle** — after the deadline, `settle` consumes a Pyth `PriceUpdateV2`
   (posted via the Pyth Solana Receiver from a Hermes signed update), checks
   the feed ID matches the market and the price is fresh, then records the
   winning side. Anyone can call it; nobody can choose the outcome.
4. **Claim** — `claim` pays winners `stake + stake × losing_pool / winning_pool`.
   Losing stakes stay in the vault only until claimed; there is no house cut
   in the hackathon build.

## Architecture

| Layer | Tech | Role |
|---|---|---|
| On-chain program | Anchor (Rust) | Markets, pools, Pyth-verified settlement, proportional claims |
| Oracle | Pyth (Hermes + Solana Receiver `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`) | Settlement-grade prices, incl. long-tail feeds (BONK, WIF, POPCAT, MEW) |
| Web UI | React + Vite + TypeScript, Solana wallet adapter | Market list, live odds, create/bet/settle/claim flows |
| Cluster | Solana devnet | Program `{{PROGRAM_ADDRESS}}` |

Settlement safety checks in the program: feed-ID match against the market,
maximum price age, and confidence-interval sanity versus the strike distance —
a stale or mismatched price cannot settle a market.

## Try it in 2 minutes (devnet demo)

1. Open {{DEMO_URL}} and connect a Phantom/Solflare wallet set to **Devnet**
   (Settings → Developer settings → Testnet mode → Solana Devnet).
2. Get devnet SOL from https://faucet.solana.com if your balance is empty.
3. Open a live market (e.g. BONK), bet a small amount on YES or NO, and watch
   the odds move.
4. Create your own market with a 2-minute deadline, bet from a second wallet,
   wait for the deadline, hit **Settle**, then **Claim**. Done — you just ran
   the full TailCall cycle.

## Run it locally

Prerequisites: Rust + Solana CLI + Anchor, Node.js 18+.

```bash
# 1. Program (Anchor)
cd anchor
anchor build
anchor deploy --provider.cluster devnet   # or: anchor test (local validator)

# 2. Web UI (React + Vite)
cd ../web
npm install
npm run dev   # http://localhost:5173
```

Point the web app at your deployed program ID via `web/.env.local`:

```
VITE_PROGRAM_ID={{PROGRAM_ADDRESS}}
VITE_RPC_URL=https://api.devnet.solana.com
```

Production build + GitHub Pages deploy: `npm run deploy`.

## Repository structure

```
tailcall/
├── anchor/        # Anchor program: markets, pools, Pyth settlement, claims
├── web/           # TypeScript web UI (wallet adapter, live odds, flows)
├── docs/          # Submission requirements, demo script, research notes
└── README.md
```

## Status & roadmap

**Today (hackathon build):** devnet program + web UI, full create→bet→settle→
claim cycle live, curated long-tail markets (SOL, BONK, WIF, JUP, POPCAT, MEW).

**Next:** USDC collateral; continuous pricing so positions can exit before
expiry; non-price question templates; settlement dispute window; mainnet.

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
