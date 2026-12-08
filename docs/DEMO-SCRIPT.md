# TailCall — Demo Video Script (60–90 seconds)

> Format: screen recording, no human voice required. English overlay text +
> royalty-free music. Target length 75 seconds (pitch-video limit is 3:00, so
> this fits with room to spare). A spoken version is in §4 if Mikey wants to
> record his own voice later.
> Preconditions for recording: demo deployed, two funded devnet wallets ready
> (Wallet A = creator/YES, Wallet B = NO), one market pre-created with a short
> deadline (2–3 minutes) so settle/claim happen live. All amounts devnet SOL.

## 1. Shot list (second by second)

| Time | Shot (what's on screen) | Action | Overlay text (EN) |
|---|---|---|---|
| 0:00–0:05 | TailCall landing / market list | Open demo URL; cursor sweeps the live market cards (BONK, WIF, JUP, POPCAT, MEW) | "TailCall — prediction markets for Solana's long tail" |
| 0:05–0:12 | Market list, zoom on one card | Hover a card: question, strike, deadline, pool odds | "Thousands of tokens. No market for your price call — until now." |
| 0:12–0:20 | Wallet connect | Click Connect → Phantom (devnet) → connected state + devnet SOL balance | "Connect a devnet wallet. Fees: fractions of a cent." |
| 0:20–0:32 | Create market form | Pick BONK/USD feed → strike → deadline (2 min) → Create → tx confirmed toast | "Create a measurable question in under a minute. Settled by Pyth." |
| 0:32–0:44 | New market page | Wallet A bets YES (e.g. 0.5 SOL); odds bar moves; tx confirmed | "Bet YES. The pool ratio is the live odds." |
| 0:44–0:54 | Same market, Wallet B | Switch wallet → bet NO (e.g. 0.3 SOL); odds rebalance | "A second wallet takes the other side. No market maker needed." |
| 0:54–1:02 | Market page, countdown | Deadline hits zero; "Settle" button activates; Pyth price shown next to strike | "Deadline reached. Settlement reads the Pyth price — anyone can trigger it." |
| 1:02–1:10 | Settle tx | Click Settle → confirmed → winning side banner (YES wins) | "Pyth says YES. The result is fixed on-chain." |
| 1:10–1:20 | Claim | Wallet A clicks Claim → SOL arrives; balance before/after visible | "Winners claim stake + a proportional share of the pool." |
| 1:20–1:30 | Explorer + end card | Quick cut: Solana Explorer devnet tx list → end card with logo, demo URL, program address | "TailCall. Built on Solana. Live on devnet today." + {{DEMO_URL}} |

Total: 90 seconds at the slow end; tighten pauses to land at ~75s. If a step
must be cut, cut 0:05–0:12 (fold its overlay into 0:00–0:05) — never cut
settle or claim; end-to-end proof is the point.

## 2. Overlay text rules

- One overlay per shot, max ~12 words, large sans-serif, bottom-third, high
  contrast (white text, dark translucent backing).
- Show real numbers where possible (odds %, SOL amounts, Pyth price vs strike).
- End card (last 5s): "TailCall" + demo URL + "Solana devnet" + program address
  (shortened). No QR code needed; URL text is enough.

## 3. Music

- Royalty-free / CC0 instrumental, low volume under overlays (no voice to duck
  under). Suggested sources: Pixabay Music, Uppbeat free tier, or YouTube Audio
  Library — pick one track, keep the license note in the video description.
- If no track is cleared in time, ship silent-with-overlays rather than risk a
  copyright claim; overlays carry the story alone.

## 4. Spoken narration version (optional — Mikey records later)

Read at a calm pace; total ≈ 80 seconds. Indonesian first (natural for Mikey),
English alternative below it.

**Bahasa Indonesia:**

> "Ini TailCall — prediction market untuk token long-tail Solana. Ribuan token
> tidak akan pernah dapat listing di prediction market besar, padahal holdernya
> berdebat soal target harga setiap hari. Di TailCall, siapa pun bisa membuat
> pertanyaan terukur dalam waktu kurang dari semenit: pilih token dengan feed
> Pyth, tentukan strike dan deadline. Saya bet YES dengan SOL devnet — rasio
> pool adalah odds-nya, live. Wallet kedua mengambil sisi NO. Tidak perlu
> market maker. Saat deadline lewat, settlement membaca harga Pyth, dan siapa
> pun bisa memicunya. Pyth bilang YES. Pemenang claim stake plus bagian
> proporsional dari pool — satu transaksi. Semua on-chain, semua bisa diaudit.
> TailCall: dibangun di Solana, live di devnet hari ini."

**English (if preferred):**

> "This is TailCall — prediction markets for Solana's long tail. Thousands of
> tokens will never get a big prediction-market listing, yet their holders argue
> about price targets every day. On TailCall, anyone creates a measurable
> question in under a minute: pick a token with a Pyth feed, set a strike and a
> deadline. I bet YES with devnet SOL — the pool ratio is the live odds. A
> second wallet takes NO. No market maker needed. At the deadline, settlement
> reads the Pyth price, and anyone can trigger it. Pyth says YES. Winners claim
> their stake plus a proportional share of the pool — one transaction.
> Everything on-chain, everything auditable. TailCall: built on Solana, live on
> devnet today."

## 5. Recording plan (coordinator executes)

**Preferred: Playwright headless video (deterministic, repeatable).**

1. Pre-seed devnet state with a script: fund Wallet A/B, pre-create the demo
   market with a 2–3 minute deadline timed to the recording, so settle/claim
   occur on camera without waiting.
2. Playwright script drives the real demo UI (no mock pages): open demo →
   connect (injected test wallet / wallet-adapter test mode) → create market →
   bet YES → switch account → bet NO → wait for deadline → settle → claim →
   explorer tab. Record at 1920×1080 (`recordVideo`), deviceScaleFactor 1,
   slowMo ~150–250ms so actions read clearly.
3. Post-process with ffmpeg: trim dead air to the §1 timings, burn in overlay
   text (drawtext or ASS subtitles), add music track, loudness-normalize,
   export MP4 (H.264, 1080p).
4. Upload unlisted (YouTube/Loom/Vimeo), verify playback logged-out, paste URL
   into `SUBMISSION-DRAFT.md` §5.

**Fallback: OBS manual recording.**

- OBS scene: browser window capture 1920×1080, 30fps; record the same §1 flow
  by hand with two Phantom devnet profiles; same ffmpeg overlay/music pass.
- Use this if wallet-adapter automation fights the headless route; do not spend
  more than ~30 minutes fighting automation — manual is fine.

**Quality gates before upload:**

- [ ] Recorded in **Live mode** (real program ID configured), never `?demo=1` / demo mode
- [ ] Every tx in the video is a real devnet tx (no mocked success states)
- [ ] Pyth price and strike both visible at settle moment
- [ ] Claim shows balance actually increasing
- [ ] Length ≤3:00 (target 1:15–1:30), overlays legible on a phone screen
- [ ] No private keys, seed phrases, or personal tabs visible in any frame
