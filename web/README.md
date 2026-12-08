# TailCall — Web Frontend

Prediction markets for long-tail Solana tokens. Bet devnet SOL on binary
price questions (“Will BONK pump 50% in 7 days?”); markets settle
automatically from Pyth oracle prices and winners split the pool
proportionally (parimutuel).

- **Stack:** Vite + React + TypeScript, Anchor client (`@coral-xyz/anchor`),
  Solana wallet-adapter (Phantom + Solflare), Pyth Hermes + Pyth Solana
  Receiver for settlement.
- **Network:** Solana **devnet** only.
- **Live demo (after deploy):** https://mikeykun477.github.io/tailcall/

## Quick start

```bash
cd web
npm install
npm run dev        # http://localhost:5173
```

Production build + local preview:

```bash
npm run build      # type-checks (tsc) and builds to dist/
npm run preview    # serves dist/ locally
```

## Demo mode vs Live mode

The header has a **Demo / Live** toggle.

- **Demo mode** — markets are simulated locally (clearly labelled
  “Demo data”), prices still come live from Pyth Hermes, and
  bet/settle/claim actions run as local simulations. This is the mode
  used for the demo video and it always works, even before the program
  is deployed.
- **Live mode** — markets are loaded from the on-chain program via
  `program.account.market.all()` and every action sends a real devnet
  transaction. If the program is not deployed yet (placeholder Program
  ID) or the RPC call fails, the app falls back to Demo mode with an
  explanatory toast.

Force demo mode with `?demo=1` in the URL or `VITE_DEMO_MODE=true`.

### Try it without a wallet extension — burner wallet

Click **“Use burner wallet”** in the header. The app generates a
throwaway devnet keypair in your browser (stored only in localStorage,
never transmitted), shows its balance, and offers **“Airdrop 1 SOL”**
(devnet RPC `requestAirdrop`). All actions — create market, bet, settle,
claim — can be signed with this burner wallet through a custom Anchor
wallet adapter. If the airdrop is rate-limited, use
[faucet.solana.com](https://faucet.solana.com).

> Demo burner wallet — devnet only, no real funds. Never send real
> assets to it.

## Configuration

All configuration is centralised in `src/config.ts`:

| Setting | Where | Notes |
|---|---|---|
| Program ID | `PROGRAM_ID_STRING` in `src/config.ts`, or `VITE_PROGRAM_ID` env | Replace the placeholder after the Anchor deploy; the app then defaults to Live mode automatically. |
| IDL | `src/idl/tailcall.json` | Drop the final Anchor IDL over this file on integration. |
| RPC endpoint | `VITE_RPC_URL` env | Defaults to `https://api.devnet.solana.com`. |
| Hermes endpoint | `VITE_HERMES_URL` env | Defaults to `https://hermes.pyth.network`. |
| Token feeds | `TOKEN_FEEDS` in `src/config.ts` | Feed IDs verified from Hermes — see `FEEDS.md`. |

See `.env.example`.

## How settlement works (Pyth)

1. Anyone clicks **Settle** after the deadline.
2. The app fetches a Hermes price update whose `publish_time` lies in
   `[deadline, deadline + 3600]` — the *latest* update for on-time
   settles, a *historical* update (`/v2/updates/price/{publish_time}`)
   for late settles. See `src/lib/pyth.ts` (`fetchSettlementUpdate`).
3. `PythSolanaReceiver` posts the update on-chain, producing a
   `PriceUpdateV2` account, and the TailCall `settle` instruction
   consumes that account in the same transaction batch
   (`src/lib/anchorClient.ts` → `settleMarket`).
4. The program compares the settled price with
   `start_price × (1 + threshold_bps / 10000)` and records the outcome.
   Winners then `claim` their proportional share from the vault.

## Deploy to GitHub Pages

The build is configured for the project subpath
`https://mikeykun477.github.io/tailcall/`:

- `vite.config.ts` uses `base: './'` (relative assets — safe under any
  subpath).
- Routing is hash-based (`#/`, `#/create`, `#/market/<address>`), so
  deep links never 404 on GitHub Pages.
- Public assets use relative paths.

Deploy (from `web/`):

```bash
npm install
npm run deploy     # builds, then publishes dist/ to the gh-pages branch
```

`npm run deploy` uses the `gh-pages` package against the `origin`
remote of this repo (github.com/mikeykun477/tailcall). After it
finishes, enable GitHub Pages → *Deploy from a branch* → `gh-pages` /
`/ (root)` if not already enabled. The site then serves at
https://mikeykun477.github.io/tailcall/.

> Coordinator note: run the final deploy only after the real Program ID
> + IDL are integrated (see Configuration), so the published demo runs
> in Live mode by default.

## Project layout

```
web/
  src/
    config.ts            # Program ID, RPC, Pyth feeds (integration point)
    idl/tailcall.json    # Anchor IDL (replace on integration)
    types.ts             # Market/position view types + payout math
    lib/
      anchorClient.ts    # Program calls: create/bet/settle/claim, PDAs
      pyth.ts            # Hermes prices, history, settlement updates
      burner.ts          # Devnet burner wallet + airdrop
      demo.ts            # Demo markets + local simulation
      format.ts          # Number/date formatting
    components/          # Header, MarketCard, CreateMarket, MarketDetail, Toast, Sparkline
    App.tsx              # Routing (hash), Demo/Live state, actions
    main.tsx             # Wallet providers (Phantom + Solflare, devnet)
  FEEDS.md               # Pyth feed IDs + verification sources
  screenshots/           # UI screenshots (demo mode)
```

## Automation selectors

Stable `data-testid` hooks for Playwright demo recording:
`connect-wallet`, `burner-wallet`, `airdrop-button`,
`create-market-button`, `create-form` (`feed-select`, `threshold-input`,
`duration-select`, `question-input`, `submit-create`), `market-card`,
`bet-yes`, `bet-no`, `bet-amount`, `place-bet`, `settle-button`,
`claim-button`, `position-panel`, `tx-toast`.
