# TailCall — Final Submission (paste-ready)

> Hackathon: Perps and Prediction Markets (Solana Foundation).
> Deadline: **Tue 8 Dec 2026, 16:00 ET = Wed 9 Dec 2026, 04:00 WIB**.
> Form fields are not public before registration (see `SUBMISSION-REQUIREMENTS.md`),
> so this draft is organized by likely field. Paste each block into the matching
> field; if a field does not exist, fold its text into the description.
> All placeholders are filled and verified on devnet (8 Dec 2026).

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
in under a minute. Pick a token with a Pyth price feed (SOL, BTC, ETH, BONK, JUP,
WIF, POPCAT, MEW), set a threshold move and a deadline — "Will BONK be up at
least 20% in the next 24 hours?" — and bet devnet SOL on YES or NO. The start
price is pinned on-chain from Pyth at creation. Bets pool on-chain; when the
deadline passes, anyone can settle the market against the Pyth price for that
moment, and winners claim a proportional share of the pool. No market maker, no
order book, no trusted resolver: the question, the pool, and the settlement price
are all on-chain and auditable.

How it works:
1. Create — anyone creates a market from a Pyth feed, a signed threshold in basis
   points (+2000 = +20%, negative = a "will it dump?" call), and a deadline. The
   start price is pinned from Pyth in the same transaction flow.
2. Bet — users stake SOL on YES or NO into the market vault. Parimutuel pricing:
   the pool ratio is the live implied odds, so thin long-tail markets function
   with zero market-maker liquidity.
3. Settle — after the deadline, settlement consumes a fully verified Pyth
   PriceUpdateV2 whose publish_time falls in [deadline, deadline + 3600]. The
   program checks the feed ID matches the market and fixes the winning side with
   exact integer math (checked i128 cross-multiplication, no rounding bias).
   Settlement is permissionless — nobody can choose the outcome, and a historical
   Pyth update can settle a market correctly long after the deadline.
4. Claim — winners withdraw floor(stake × total pool / winning pool) in one
   transaction. If the winning pool is empty, every bettor is refunded in full —
   funds can never lock.

Why Solana: long-tail markets live or die on transaction cost. A $2 conviction
bet only makes sense when fees are fractions of a cent and settlement lands in
under a second — Solana's fee and finality profile is what makes micro-stakes
on obscure tokens economically real instead of theoretical. Pyth gives every
market the same settlement-grade price source Solana DeFi already trusts,
including feeds for the long-tail tokens themselves (BONK, WIF, POPCAT, MEW).

What we built during this hackathon (everything below is new, written for this
hackathon):
- An Anchor program on Solana devnet (create_market, place_bet, settle, claim)
  with market/vault/position PDAs, Pyth-verified settlement, proportional claims
  and a full-refund path. 13/13 tests pass (7 unit + 6 LiteSVM integration,
  including settle timing rules and double-claim rejection).
- A web app where a judge can run the full cycle end to end with zero setup:
  live markets load from the program, a built-in devnet burner wallet (or
  Phantom/Solflare) creates markets, bets from two sides, settles with Pyth, and
  claims — every step linked to the Solana explorer.
- Live seeded markets on devnet (SOL, BONK, WIF, JUP, POPCAT, MEW) with
  two-sided pools, plus complete on-chain proof cycles: a market created, bet
  YES + NO from two wallets, settled by Pyth (NO won, -0.22%), and claimed
  (0.10 SOL) — and the demo video's market settled YES with a 0.314 SOL claim.

Architecture: Anchor 0.32 program (Pyth publish-time-window settlement) +
React/TypeScript UI (wallet adapter + burner wallet, live pool odds, one-click
settle/claim). On-time settles read Pyth's sponsored price accounts; late
settles post a historical Hermes update via the Pyth Solana Receiver.
Status: deployed and playable on Solana devnet today.
Program: 2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu
Demo: https://mikeykun477.github.io/tailcall/
Video: https://github.com/mikeykun477/tailcall/releases/download/v1.0-demo/tailcall-demo.mp4

Roadmap after the hackathon: USDC collateral, continuous (AMM) pricing so
positions can exit before expiry, market templates for non-price questions, a
settlement dispute window, and a mainnet launch with audited code.

TailCall is built by Mikey (github.com/mikeykun477), who previously shipped
TailScout, a live Solana long-tail research tool (mikeykun477.github.io/tailscout).
TailScout tells you what the long tail is doing; TailCall lets you put a priced,
settled bet on what it does next. All TailCall code was written during this
hackathon.
```

## 4. Tracks

- **Main track (Prediction markets)** — automatic; every submission is judged.
- **Sponsor track "Best use of the pm-AMM by PREDICT Spark"** — do NOT select.
  TailCall ships a parimutuel pool engine, not a pm-AMM integration; claiming
  the track would be a false claim (see `PM-AMM-ASSESSMENT.md`). The roadmap
  names AMM pricing as the next step, which is the honest framing.

## 5. Links (all verified 8 Dec 2026)

| Field | Value |
|---|---|
| GitHub repo (public) | https://github.com/mikeykun477/tailcall |
| Live demo (devnet) | https://mikeykun477.github.io/tailcall/ |
| Pitch video (1:50, ≤3 min) | https://github.com/mikeykun477/tailcall/releases/download/v1.0-demo/tailcall-demo.mp4 |
| Program address (devnet) | `2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu` — https://explorer.solana.com/address/2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu?cluster=devnet |
| Sample settled market (settle tx) | https://explorer.solana.com/tx/5Jy9vHKCSJLNs5yVnZxgCoyvchUvmmqp38r7GPRmwGZ2ACuMv1VUqs8R1SGMzM564FDGAYLMErnCaJuG7PqLmsVR?cluster=devnet |
| Demo video market (settle + claim) | Market `3J6DUYGGMituTRToQXK7kFr27KkdSTm13AYECpi2q7AM`, settled YES, claim 0.314 SOL |

## 6. Team

- Mikey — builder. GitHub: github.com/mikeykun477. Solo submission.

## 7. Exact final steps for Mikey (click-by-click)

Do these in order. Estimated time: 10–15 minutes. Target: submit before
**Wed 9 Dec 02:00 WIB** (deadline 04:00 WIB) to keep a 2-hour buffer.

1. Open https://hackathons.solana.com/hackathons/perps-and-prediction-markets
2. Click **Register**. Sign in with **Google** (mikeykun477@gmail.com) or
   connect a wallet — either is accepted for builders. (This account must be
   yours; Brandish cannot create it for you.)
3. Back on the hackathon page, click **Submit Project**.
4. **Title**: paste `TailCall`.
5. **Tagline/short description** (if the field exists): paste §2 above.
6. **Description**: paste §3 above exactly.
7. **Links**: paste the GitHub repo, live demo, and video URLs from §5.
   At least one link is required; submit all three.
8. **Sponsor tracks**: select none (see §4 — no pm-AMM claim).
9. **Teammates**: solo; skip invites.
10. Click **Submit**. Confirm the project shows as submitted.
11. **Verify**: reopen the submission and click every link yourself — repo
    public, demo loads live markets, video plays. Fix anything broken; edits
    are allowed until submissions close.
12. Optional but recommended: upload the same MP4 to YouTube (unlisted) and
    swap the video link — some judges prefer YouTube. The GitHub release link
    works as-is if you skip this.

### Pre-submit verification checklist (done by coordinator 8 Dec 2026)

- [x] Every placeholder replaced; no placeholder text remains
- [x] Repo public, README.md final, MIT license present
- [x] Demo loads Live markets from the devnet program (8+ markets, real pools)
- [x] Full cycle proven on devnet twice: create → bet YES + NO → Pyth settle →
      claim, with explorer links (README table + demo market `3J6DUYGG…`)
- [x] Video 1:50 (≤3:00), direct MP4 link, no login needed
- [x] Tests 13/13 pass; program deployed (tx `4WyFKvMF…vsbLF`)
- [x] No unprovable claims (devnet only, no mainnet/users/pm-AMM claims)
