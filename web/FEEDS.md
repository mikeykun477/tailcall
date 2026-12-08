# Pyth price feeds used by TailCall

All feed IDs below were verified on **2026-12-08** against the Hermes
API endpoint `GET https://hermes.pyth.network/v2/price_feeds?query=<PAIR>&asset_type=crypto`
(the `id` field of the returned feed object). The same IDs are stored in
`src/config.ts` (`TOKEN_FEEDS`) and cross-checked with the Pyth docs
popular-feeds list (docs.pyth.network — SOL/USD, BTC/USD, ETH/USD).

| Pair | Feed ID (hex, no 0x) | Hermes symbol | Verification |
|---|---|---|---|
| SOL/USD | `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` | Crypto.SOL/USD | Hermes `price_feeds?query=SOL/USD` + coordinator-confirmed |
| BTC/USD | `e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43` | Crypto.BTC/USD | Hermes `price_feeds?query=BTC/USD` (docs cross-check) |
| ETH/USD | `ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace` | Crypto.ETH/USD | Hermes `price_feeds?query=ETH/USD` (docs cross-check) |
| BONK/USD | `72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419` | Crypto.BONK/USD | Hermes `price_feeds?query=BONK/USD` |
| JUP/USD | `0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996` | Crypto.JUP/USD | Hermes `price_feeds?query=JUP/USD` |
| WIF/USD | `4ca4beeca86f0d164160323817a4e42b10010a724c2217c6ee41b54cd4cc61fc` | Crypto.WIF/USD | Hermes `price_feeds?query=WIF/USD` |

Notes:

- Feed IDs are 32-byte identifiers, identical across chains. On-chain,
  the market stores the ID as `[u8; 32]` (`pyth_feed_id`).
- Latest prices: `GET /v2/updates/price/latest?ids[]=<feed_id>&parsed=true`
  (via `@pythnetwork/hermes-client`).
- Historical updates for late settlement:
  `GET /v2/updates/price/{publish_time}?ids[]=<feed_id>`. The program
  accepts a `PriceUpdateV2` whose `publish_time` is within
  `[deadline, deadline + 3600]`.
- Token mints stored in markets (`token_mint`) are reference metadata;
  settlement is driven solely by the Pyth feed. Mints: SOL (wrapped)
  `So11111111111111111111111111111111111111112`, BTC (Portal)
  `9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E`, ETH (Portal)
  `7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs`, BONK
  `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`, JUP
  `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`, WIF
  `EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm`.
