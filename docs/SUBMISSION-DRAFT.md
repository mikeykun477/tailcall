# TailCall — Submission Draft (paste-ready)

> Hackathon: Perps and Prediction Markets (Solana Foundation).
> Deadline: **Tue 8 Dec 2026, 16:00 ET = Wed 9 Dec 2026, 04:00 WIB**.
> Form fields are not public before registration (see `SUBMISSION-REQUIREMENTS.md`),
> so this draft is organized by likely field. Paste each block into the matching
> field; if a field does not exist, fold its text into the description.
> Replace every `{{PLACEHOLDER}}` before submitting. Do not claim anything the
> build team cannot verify on devnet.

---

## 1. Project title

```
TailCall
```

## 2. Tagline / one-liner (short description field, if present)

```
Prediction markets for Solana's long tail: bet devnet SOL on measurable price questions, settled trustlessly by Pyth.
```

## 3. Description (main description field)

```
TailCall is a prediction market for Solana's long-tail tokens — the thousands of
assets that will never get a Polymarket listing or an order-book maker, but whose
holders argue about price targets every day.

The problem: long-tail price discovery today is vibes. A trader who believes
"WIF reclaims $0.20 this week" can only post about it or take a leveraged perp
position with liquidation risk. There is no cheap, bounded way to put a small
amount behind a specific, measurable claim — and no public signal that aggregates
what the crowd actually believes about a long-tail token's next move.

The solution: TailCall turns any measurable price question into a binary market
in under a minute. Pick a token with a Pyth price feed (SOL, BONK, WIF, JUP,
POPCAT, MEW and more), set a strike and a deadline — "Will BONK close above
$0.0000030 by Friday?" — and bet devnet SOL on YES or NO. Bets pool on-chain;
when the deadline passes, anyone can settle the market against the Pyth price,
and winners claim a proportional share of the pool. No market maker, no order
book, no trusted resolver: the question, the pool, and the settlement price are
all on-chain and auditable.

How it works:
1. Create — anyone creates a market from a Pyth feed, a strike, and a deadline.
2. Bet — users stake SOL on YES or NO; the pool ratio is the live implied odds.
3. Settle — after the deadline, settlement reads the Pyth price for that feed
   and fixes the winning side. Settlement is permissionless.
4. Claim — winners withdraw their stake plus a proportional share of the losing
   pool, in one transaction.

Why Solana: long-tail markets live or die on transaction cost. A $2 conviction
bet only makes sense when fees are fractions of a cent and settlement lands in
under a second — Solana's fee and finality profile is what makes micro-stakes
on obscure tokens economically real instead of theoretical. Pyth's pull oracle
gives every market the same settlement-grade price source that Solana DeFi
already trusts, including feeds for the long-tail tokens themselves.

What we built during this hackathon (everything below is new):
- An Anchor program on Solana devnet implementing market creation, YES/NO
  staking into per-market pools, Pyth-based settlement, and proportional claims.
- A web app where a judge can connect a devnet wallet, create a market, bet from
  two sides, settle after the deadline, and claim — end to end, no setup beyond
  a devnet wallet.
- A curated set of live long-tail markets (BONK, WIF, JUP, POPCAT, MEW, SOL)
  seeded for the demo, each linked to its Pyth feed and explorer transactions.

Architecture: Anchor program (market + pool PDAs, Pyth price verification at
settlement) ← TypeScript web UI (wallet adapter, live pool odds, one-click
settle/claim). Status: deployed and playable on Solana devnet today.
Program: {{PROGRAM_ADDRESS}} · Demo: {{DEMO_URL}} · Video: {{VIDEO_URL}}

Roadmap after the hackathon: USDC collateral, continuous pricing via an AMM so
positions can exit before expiry, market templates for non-price questions, and
a mainnet launch with dispute windows on settlement.

TailCall is built by Mikey (github.com/mikeykun477), who previously shipped
TailScout, a live Solana long-tail research tool (mikeykun477.github.io/tailscout).
TailScout tells you what the long tail is doing; TailCall lets you put a priced,
settled bet on what it does next. All TailCall code was written during this
hackathon.
```

### [PM-AMM VARIANT — use ONLY if the pm-AMM pivot actually shipped; replace the "How it works" and "What we built" paragraphs above]

```
How it works: TailCall markets run on the PREDICT pm-AMM (program
GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y). Creating a question seeds a
pm-AMM binary market whose initial price is derived from the distance between
the strike and the live Pyth price; traders buy YES/NO outcome tokens through
the pm-AMM curve, so every market has a continuous price and an exit from the
first second. What TailCall adds is the piece the pm-AMM deliberately leaves
open: resolution. Our keeper watches each market's deadline, posts the Pyth
price update on-chain as public proof, and resolves the market by a
deterministic rule published before trading opened. Winners claim 1 USDC per
winning token from the pm-AMM vault.

Why the pm-AMM (and not parimutuel, LMSR, or an order book): long-tail markets
are thin and short-lived. An order book will never attract a maker for "MEW
above $0.001 this week?"; a parimutuel pool gives no continuous price and no
exit before expiry; a constant-product or LMSR pool bleeds its LPs unevenly
and concentrates losses exactly where outcome tokens are most volatile — near
50% and near expiry. The pm-AMM's uniform-LVR curve concentrates liquidity
around 50%, where at-the-money long-tail questions carry the most information,
and its dynamic schedule withdraws liquidity as expiry approaches, so LPs face
constant expected arbitrage losses instead of a wipeout at resolution. A
price-versus-strike question is also exactly the Gaussian score-dynamics model
the pm-AMM was derived for. TailCall's Pyth resolution layer supplies the
oracle the engine lacks; the pm-AMM supplies the pricing our first parimutuel
prototype could not.

Traction on devnet so far: {{N_MARKETS}} markets, {{N_WALLETS}} wallets,
{{N_TRADES}} trades, {{VOLUME}} mUSDC volume, {{FEES}} mUSDC in pm-AMM fees —
all verifiable on-chain: {{STATS_URL}}.
```

## 4. Tracks

- **Main track (Prediction markets)** — automatic; every submission is judged.
- **Sponsor track "Best use of the pm-AMM by PREDICT Spark"** — select **only**
  if the pm-AMM variant above is the shipped product (pm-AMM as core engine +
  Pyth resolver + real devnet traction numbers). Otherwise leave unselected and
  delete the variant text. See `PM-AMM-ASSESSMENT.md`.
- OrbitFlare / Helius RPC: mention in the description only if actually used
  ("Built on Helius devnet RPC" — delete if not true).

## 5. Links (fill before submitting)

| Field | Value |
|---|---|
| GitHub repo (public) | {{REPO_URL}} |
| Live demo (devnet) | {{DEMO_URL}} |
| Pitch video (≤3 min) | {{VIDEO_URL}} |
| Technical video (optional, ≤5 min) | {{TECH_VIDEO_URL or delete}} |
| Program address (devnet) | {{PROGRAM_ADDRESS}} — explorer: {{EXPLORER_URL}} |
| Sample settled market tx | {{SETTLE_TX_URL}} |

## 6. Team

- Mikey — builder. GitHub: github.com/mikeykun477. Invite teammates by username
  from the submit form if the form asks.

## 7. Exact final steps for Mikey (click-by-click)

Do these in order. Estimated time: 10–15 minutes once links are ready.

1. Open https://hackathons.solana.com/hackathons/perps-and-prediction-markets
2. Click **Register** (top of page / hackathon page). Sign in with **Google**
   (mikeykun477@gmail.com) or connect a wallet — either is accepted for builders.
3. Back on the hackathon page, click **Submit Project**.
4. **Title**: paste `TailCall`.
5. **Tagline/short description** (if the field exists): paste §2 above.
6. **Description**: paste §3 above (main version, or the pm-AMM variant only if
   the pivot shipped — never both).
7. **Links**: paste GitHub repo, live demo, and video URLs from §5. At least one
   link is required; submit all three.
8. **Sponsor tracks**: select the pm-AMM track **only** under the §4 condition.
   Otherwise select none.
9. **Teammates**: invite by username if needed; solo submission is fine.
10. Click **Submit** (or Save draft first if any link is still pending, then
    Submit). Confirm the project appears as submitted.
11. **Verify**: reopen the submission and click every link yourself — repo
    public, demo loads, video plays. Fix anything broken; edits are allowed
    until submissions close.
12. Submit **well before Wed 9 Dec 04:00 WIB**. Do not wait for the last hour;
    use the edit window only for link fixes.

### Pre-submit verification checklist (coordinator + Mikey)

- [ ] Every `{{PLACEHOLDER}}` replaced; no placeholder text remains in the form
- [ ] Repo is public, README.md final (from README.draft.md), MIT license present
- [ ] Demo works in a fresh browser profile with a fresh devnet wallet
- [ ] One full cycle proven on devnet: create → bet YES + NO → settle → claim,
      with explorer links saved
- [ ] Video ≤3:00, link opens without login
- [ ] No claim in the text that devnet cannot prove (no mainnet, no users, no
      pm-AMM unless shipped)
