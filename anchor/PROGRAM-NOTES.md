# TailCall — Anchor Program Notes

Binary prediction markets on long-tail Solana tokens: bet devnet SOL on a
measurable YES/NO price question, settle with a Pyth price, winners split
the pool parimutuel-style.

## Deployment (Solana devnet)

| Item | Value |
|---|---|
| Program ID | `2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu` |
| Deploy tx | `4WyFKvMUFQFAmLojDZ92dkWiRiZw3fXDoK9P5E46foNWvKN4xNsCLEYbQFLB83TJ2VXeRViB53Ct9p84R73vsbLF` |
| ProgramData | `BCzK5xcTFRfb8VxGaM9mjgoq2s8zdmhTW2iAJ1bYg5nU` |
| Upgrade authority / deployer | `9eVA7Q65SkSuJaiPMaUS3A1jscfRYdwRkFK3E5Lz3UvH` (keypair in `.keys/deployer.json`, mode 600, gitignored) |
| Deployed binary | sbpfv3 build, sha256 `2ff8d8a6ba6723a390889fced204cfcf34b1e98c0f9d99adb5781046ee908c0f` (`target/deploy/tailcall-v3.so`) |
| IDL | `idl/tailcall.json` (+ TS types `idl/tailcall.ts`) |

Explorer: https://explorer.solana.com/address/2wx2Bi213GpfECSDFh1tY7kvsPTPHX9c7W2Wf52EnUFu?cluster=devnet

### Funding note (faucet situation, Dec 2026)

The public devnet RPC faucet is closed (`requestAirdrop` returns HTTP 410
"RPC faucet is closed on this cluster"; the CLI misreports this as a rate
limit). Web faucets ask agents not to use them, and the PoW faucet needs a
seed balance for fees. The deployer was therefore funded with 2.5 devnet
SOL transferred from Mikey's main burn wallet `BA294FXRmLAGHfyr287TTkgVSdu4pM4o4NGBNAAmhp4x`
(tx `Rgf411qrR35WKTeqZzACsmBqDSDAmWFTev9WWRTvC5yLCqYzFseAd2YEF9rkoeejQoNcuUP1kFKtL92fPvced2i`;
main wallet kept ~1.95 devnet SOL). Devnet SOL has no monetary value.

## Demo markets on devnet (see `demo-state.json`)

| # | Market | Question | State |
|---|---|---|---|
| 1 | `D6yChH9iuEu3NEpf3cUHbgQXTtaRSRUK1Byv1rGNSS4y` | SOL +1% in 3 min? (threshold +100 bps, start $59.6244) | **Settled NO** — settle price $59.4955 (−0.22%), publish_time deadline+38s. NO bettor claimed 0.1 SOL. |
| 2 | `6DYkQ3MJkhL69YUueDxrjB9gbNx14Jcm7dtSaYG3Eaym` | SOL +20% in 24h? (threshold +2000 bps) | Open, 0.05 SOL YES bet placed |

Market 1 txs: create `5k3Nv2U9GyrAmrKTFoQU8WPKiEQjhCW2kyX77bcRXGoRHNwwPQJAzwiXKyMNHeCS2MXR2NRdoRc5aHyaoMWgvzmx`,
bets `3jyPbR6i8iz7NWRx1vXfWezsYcVs2SNEVSxqp72ydGbMGtrSEjxs3KdRGTeLoRxxRBzHVUZnSDaRbuvSH8T3Dsm4` (YES 0.06),
`2XC4XSYpLdA73z2dKFynBK1NEav3kGAKuxjQBdJUnknGead95zatmXzLJJoG5kKdVynySjRbSjhW5zp1fNqhZc2Z` (NO 0.04),
settle `5Jy9vHKCSJLNs5yVnZxgCoyvchUvmmqp38r7GPRmwGZ2ACuMv1VUqs8R1SGMzM564FDGAYLMErnCaJuG7PqLmsVR`,
claim `DhYvyngUwX5X1UXskAb6z2k7vdf112o1sU48D8FoRx7J4mDsdtZ2NMtsMbHP7vMpGxmd2yoJzzGDee5rNwrLggi`.

## Pyth integration

- Crate: `pyth-solana-receiver-sdk 1.2.0` with Anchor 0.32.1 (default
  receiver program `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`).
- SOL/USD feed id (same on all chains, verified via Hermes `price_feeds`
  metadata): `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`.
- Sponsored devnet PriceUpdateV2 account (shard 0, push oracle
  `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT`):
  `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` — continuously updated,
  fully verified. The demo settles against this account.
- Hermes price *updates* now return 401 without a Pyth API key, so the
  demo reads start/settle prices from the sponsored on-chain account.
  For a late settle with a historical update, fetch the Hermes update at
  the deadline timestamp (needs API key) and post it with the Pyth
  Solana Receiver TS SDK, then call `settle` with that account.

### Settle semantics (authoritative freshness rule)

`settle` requires, in order: market Open; clock ≥ deadline;
`verification_level == Full`; feed id matches (`get_price_unchecked`);
price > 0; exponent within ±30; and **`publish_time` ∈
[deadline, deadline + 3600]** (`SETTLE_WINDOW_SECS`). The explicit
publish_time window is the authority — there is intentionally **no**
"age vs current clock" check, so a historical update at the deadline
settles a market correctly long after the deadline. Outcome is YES iff
`(settle − start) × 10_000 ≥ threshold_bps × start` after normalizing
both prices to a common exponent in checked i128 (cross-multiplication,
no division, no rounding bias at the boundary).

## Program design

Accounts (PDAs):
- `Market` — seeds `["market", creator, market_id u64 LE]`. Fields:
  creator, token_mint, question (≤200 bytes), threshold_bps (−10_000..=1_000_000),
  start_price i128 + start_exponent i32, deadline i64, pyth_feed_id [u8;32],
  pool_yes/pool_no/total_claimed u64, status Open/Settled, outcome Option<bool>,
  market_id, created_at, settle_price/settle_exponent/settle_publish_time, bumps.
- `Vault` — seeds `["vault", market]`, program-owned; holds bet SOL plus
  its rent-exempt minimum (payouts only draw from pools).
- `Position` — seeds `["position", market, user]`; yes_amount, no_amount, claimed.

Instructions:
- `create_market(market_id, question, token_mint, threshold_bps, start_price, start_exponent, deadline, pyth_feed_id)` — validates question length, positive start price, exponent range, threshold range, future deadline.
- `place_bet(side, amount)` — Open + clock < deadline only; system transfer to vault; `init_if_needed` position.
- `settle()` — anyone; Pyth checks above; sets outcome + settle price fields.
- `claim()` — winners only: `floor(winning_stake × total_pool / winning_pool)` in u128; dust (≤ a few lamports) stays in the vault. **If the winning pool is 0, every bettor is refunded their full stake** (funds can never lock). Double claims rejected via `claimed` flag.

Events: `MarketCreated`, `BetPlaced`, `MarketSettled`, `Claimed`.
Errors: 22 named `TailCallError` codes (see IDL `errors`).

A user may bet both sides; only the winning-side stake earns a payout,
the losing-side stake goes to the winners (standard parimutuel).

## Tests

`cargo test --manifest-path programs/tailcall/Cargo.toml` — **13/13 pass**
(7 unit + 6 LiteSVM integration):

- Unit: outcome threshold boundary, mixed exponents, negative thresholds,
  non-positive price rejection, payout floor + pool conservation.
- LiteSVM (`programs/tailcall/tests/litesvm.rs`): create + two-sided bets,
  YES wins with exact proportional payouts (4 SOL / 2 SOL), NO wins,
  double-claim rejected, bet after deadline rejected, settle timing rules
  (too early, publish_time before deadline, after window, wrong feed,
  partial verification, historical in-window update settles late, double
  settle rejected), empty-winning-pool refunds, claim-before-settle and
  invalid-arg rejections.

Pyth in tests: a LiteSVM account owned by the Pyth receiver program is
seeded with bytes laid out exactly as `PriceUpdateV2` serializes
(discriminator + Borsh fields, verified against the SDK source), so the
real `Account<'info, PriceUpdateV2>` deserialization + owner check runs.
Clock is controlled via `set_sysvar` (LiteSVM `warp_to_slot` does not move
`unix_timestamp`).

## Build & deploy (reproducing)

Toolchain used: rustup stable (host 1.100), Solana CLI 2.3.0 + 4.4.2,
Anchor CLI 0.32.1 (avm), `anchor-lang 0.32.3`, platform-tools v1.57.

Quirks in this environment (2026 crates vs old SBF cargo):
- `cargo update` pins in `Cargo.lock`: `anchor-lang` unified to 0.32.3 and
  `solana-program` to 2.3.0 (pythnet-sdk's loose `>=` specs otherwise pull
  anchor-lang 1.2.2 / solana-program 6.0.0); `blake3 1.5.5`, `zeroize 1.8.1`,
  `zeroize_derive 1.4.2` (newer releases need edition2024, unsupported by
  the cargo 1.84 in platform-tools ≤ v1.51.1).
- Program SBF build uses cargo-build-sbf 4.5.0 / platform-tools v1.57
  (Rust 1.95) directly, because Anchor 0.32.1's pinned Solana 2.3.0
  toolchain cannot parse edition2024 manifests:
  - tests: `cargo-build-sbf --tools-version v1.57 --arch v2` → `target/deploy/tailcall.so` (LiteSVM 0.7.1 runs sbpfv2 only)
  - devnet: `cargo-build-sbf --tools-version v1.57 --arch v3` → `target/deploy/tailcall-v3.so` (devnet rejects sbpfv2 deployments; deploy with Solana CLI 4.4.2 `--use-rpc`)
- IDL: `anchor idl build -o target/idl/tailcall.json`, types: `anchor idl type`.
- RAM-constrained env: build with `CARGO_BUILD_JOBS=2`, `TMPDIR` on disk
  (`/tmp` is a 512M tmpfs).

Scripts (`scripts/`): `devnet-demo.ts` (create markets + bets, reads start
price from the sponsored Pyth account), `devnet-settle.ts` (settle +
claims). Both confirm transactions by HTTP polling (websockets are
unreliable through this environment's proxy). Run: `npm install`,
`npm run demo:devnet`, `npm run settle:devnet -- <market>`.

## Frontend integration checklist

- Program ID + IDL above; market PDA seeds `["market", creator, u64le(marketId)]`,
  vault `["vault", market]`, position `["position", market, user]`.
- `createMarket` args: `startPrice` is `i128` (pass `anchor.BN`), price =
  startPrice × 10^startExponent; read it from the sponsored Pyth account
  (or Hermes with API key) at creation time.
- `placeBet({ yes: {} } | { no: {} }, amountLamports)`.
- Settle: pass the sponsored price update account
  `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` (SOL/USD devnet) or a
  freshly posted Hermes update whose publish_time is in
  [deadline, deadline+3600]. For other tokens, derive the sponsored
  account as PDA([0u16 LE, feedId], push oracle) and check it exists/fresh.
- Odds display: implied YES probability = poolYes / (poolYes + poolNo);
  payout multiplier for a YES bet = totalPool / poolYes.
