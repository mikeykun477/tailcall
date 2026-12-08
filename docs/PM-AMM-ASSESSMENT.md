# Penilaian Bounty PREDICT Spark pm-AMM untuk TailCall

> Sumber: https://predict-pm-amm.dev, https://predict-pm-amm.dev/hackathon.md,
> halaman bounty di https://hackathons.solana.com/hackathons/perps-and-prediction-markets.
> Diteliti 8 Des 2026.

## 1. Apa itu pm-AMM

pm-AMM adalah AMM yang dirancang khusus untuk token outcome (YES membayar $1 bila
event terjadi, $0 bila tidak), dari paper Paradigm Nov 2024 (Moallemi & Robinson).
Masalah yang dipecahkannya: AMM generik (constant-product Uniswap, LMSR Hanson)
memberi likuiditas yang salah bentuk untuk aset outcome — LP bocor nilai secara
tidak merata dan hampir pasti kehilangan semuanya di expiry, karena volatilitas
token outcome memuncak saat harga mendekati 50% dan deadline mendekat.

pm-AMM adalah *uniform AMM* dalam kerangka loss-versus-rebalancing (LVR): kerugian
yang diharapkan dari arbitrase adalah fraksi konstan dari nilai pool, berapa pun
harga saat ini. Varian **dynamic** menarik likuiditas seiring waktu mengikuti
√(T−t) sehingga kerugian per satuan waktu konstan sepanjang umur market; LP
mengakhiri dengan ekspektasi setengah kekayaan awal, bukan nol. Likuiditas
terkonsentrasi di sekitar 50% dan ditarik di ekstrem.

**Predict** mengimplementasikannya di Solana sebagai infrastruktur terbuka:
satu program Anchor (34 instruksi), collateral USDC, 266 test (Rust unit,
TypeScript integration, Python reference oracle).

## 2. Yang sudah ter-deploy (devnet siap pakai)

| Item | Nilai |
|---|---|
| Program ID (devnet = mainnet, ID sama) | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Collateral devnet | mock USDC (mUSDC) `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`, 6 desimal, ada faucet |
| Fee swap | 2% di leg USDC (50% protokol / 50% creator market); swap YES↔NO gratis |
| Settlement | 1 token menang = 1 USDC tanpa fee; YES+NO selalu bisa di-redeem 1:1 |
| Solvency | Dicek on-chain tiap swap: vault harus selalu menutup semua token menang outstanding |
| SDK | `@pm-amm/sdk` (TypeScript) membungkus 34 instruksi + math pricing tanpa dependensi chain |
| Reference app devnet | https://pm-amm-devnet.vercel.app (dengan faucet mUSDC) |
| Faucet API | `POST https://pm-amm-devnet.vercel.app/api/faucet` → 1.000 mUSDC (+ SOL devnet bila perlu), 1 klaim/wallet/jam |
| Quickstart | `curl` 2 file → `npm install && node index.cjs` → wallet devnet terdanai, market live 50 mUSDC, beli YES, link market tercetak |
| Burner wallet kit | Wallet in-browser terdanai otomatis (1.000 mUSDC + 0,02 SOL) agar juri bisa trade satu ketuk tanpa install wallet |
| Durasi minimum | Market ≥300 detik; siklus penuh create→trade→resolve→claim ±5 menit |

Lima tipe market: binary (seed 50%), binary custom seed (1–99%), multi-outcome
(2–32 leg binary), commitment vault (crowd mendanai likuiditas dulu; committer
menjadi LP), multi-outcome vault (2–8 outcome). Primitif keenam di hackathon kit:
**bet vault** (taruhan antar-teman/1v1; stake menentukan odds, pemenang mengambil
pot, sebagian pot menjadi AMM yang bisa di-trade orang lain; allowlist maks 8 key).

**Keterbatasan yang diakui docs (§7 Limitations):**

- **Resolusi terpusat**: authority pembuat market memilih outcome menang. Belum ada
  oracle, timelock, atau dispute. Ini celah terbesar — dan secara eksplisit
  disebut sebagai ide proyek hackathon yang bagus ("an oracle adapter (Pyth /
  Switchboard price feeds for 'SOL > $X by date')").
- Upgrade authority satu kunci; belum multisig.
- Belum ada audit pihak ketiga (math diuji vs referensi Python paper + solvency
  check on-chain).
- Multi-outcome drift: probabilitas dipaksa berjumlah 1 hanya di seeding & resolusi.
- Model optimal untuk market yang berperilaku random-walk (skor pertandingan,
  margin suara, harga minus strike) — kurang optimal untuk kejutan satu kali.

## 3. Syarat bounty (persis dari halaman hackathon)

- **Eligibility**: pm-AMM harus menjadi **bagian inti produk**, bukan side feature
  atau mock. Kode bekerja dengan **repo publik + demo pendek**.
- **Judging criteria**:
  - **Traction (bobot terbesar)**: berapa user yang benar-benar dibawa — dinilai
    dari hasil on-chain nyata, bukan rencana/proyeksi: jumlah user, trades,
    volume, dan fees yang dihasilkan di pm-AMM. "Show us the numbers."
  - **Why the pm-AMM**: tunjukkan pemahaman tech; jelaskan kenapa pm-AMM lebih
    baik untuk produk ini dibanding order book, LMSR, constant-product AMM,
    **parimutuel**, dll., dan apa yang dimungkinkannya yang tidak bisa yang lain.
  - **Narrative**: kenapa produk ini penting, kenapa sekarang, kenapa orang peduli.
  - **Depth of pm-AMM integration**: seberapa sentral & rapi integrasinya.
  - **Product today**: apa yang bekerja sekarang, end-to-end.
  - **Standalone potential**: bisa menjadi proyek nyata setelah hackathon?
- **Prize**: bila diberikan, **$1.000 investment** di proyek pemenang (**bukan
  grant**), plus dukungan tim Spark untuk raise sampai $25.000 di Backable.
  Didanai treasury $PREDICT via futarchy proposal #002. Bila tidak ada submission
  yang memenuhi bar eligibilitas, tidak ada pemenang.

Catatan dari hackathon kit §8: yang diminta adalah **app yang bekerja dan bisa
dibuka siapa saja** (URL devnet ter-deploy, idealnya burner wallet agar juri trade
satu ketuk) + repo. Video demo adalah bonus, bukan pengganti.

## 4. Kesesuaian dengan TailCall saat ini

TailCall yang dirancang tim: prediction market token long-tail Solana — bet
**devnet SOL** pada pertanyaan biner terukur, settlement harga **Pyth**, claim
**proporsional** (parimutuel), Anchor program + web UI.

Titik temu & titik bentur:

| Aspek | TailCall (parimutuel) | pm-AMM | Dampak |
|---|---|---|---|
| Collateral | SOL | USDC (mUSDC di devnet) | UX & akuntansi berubah total bila pivot |
| Pricing | Implied odds dari rasio pool YES/NO; tidak ada LP, tidak ada harga kontinu yang bisa di-exit | Kurva pm-AMM: harga kontinu, LP menyediakan likuiditas, trader bisa masuk/keluar kapan saja | pm-AMM memberi exit & price discovery; parimutuel tidak |
| Resolusi | Pyth (trustless, terukur) | Manual oleh creator authority (belum ada oracle) | TailCall justru menambal kelemahan terbesar pm-AMM — ini nilai jual integrasi |
| Cold start | Pool kosong = odds tidak bermakna sampai ada lawan | Butuh LP seed (mis. 50–250 mUSDC) agar harga bermakna sejak t=0 | pm-AMM butuh modal seed per market; parimutuel tidak |
| Fee | (desain tim) | 2% leg USDC, separuh ke creator | Creator market long-tail dapat insentif ekonomi |
| Risiko LP | Tidak ada LP | LP ekspektasi kehilangan ±separuh (dynamic) | Harus dijelaskan jujur ke LP; bukan produk "LP pasti untung" |

Kesimpulan teknis: **integrasi nyata mungkin, tetapi bukan tempelan.** Menjadikan
pm-AMM "core" berarti mengganti mesin pricing & settlement TailCall: market
dibuat di program pm-AMM, trade lewat `swap`, claim lewat `claimWinnings`, dan
peran program Anchor TailCall menyusut menjadi (a) lapisan pembuatan pertanyaan
long-tail dari feed Pyth, dan (b) **resolver keeper** yang membaca harga Pyth di
deadline lalu memanggil `resolveMarket`. Itu produk yang koheren — dan persis
"oracle adapter" yang diminta docs pm-AMM. Sebaliknya, mempertahankan pool
parimutuel lalu menambahkan satu market pm-AMM di samping = side feature/mock →
**tidak eligibel**, dan kriteria "Why the pm-AMM" secara eksplisit meminta
argumen melawan parimutuel.

## 5. Bisakah diintegrasikan dalam <1 hari?

**Secara teknis: ya.** Bukti dari hackathon kit:

- Quickstart zero→market live dalam ±5 menit (satu perintah).
- SDK membungkus semua instruksi; helper resmi memberi quote eksak 6 arah
  (termasuk fee 2%) dan `marketState` untuk harga terkini.
- Burner wallet kit membuat demo juri friksi-nol.
- Gotcha sudah didokumentasikan (ESM/BN → pakai `.cjs` atau bundler; polyfill
  Buffer; satu salinan web3.js; satuan human vs raw; `ix.swap` butuh kedua ATA;
  RPC publik 429 → batch read & polling ≥15 detik; nama market 1–64 byte).

Estimasi jujur untuk pivot core (bukan mock), dengan kit di atas:

| Pekerjaan | Estimasi |
|---|---|
| Scaffold SDK + faucet + buat market contoh di devnet | 0,5–1 jam |
| UI: daftar market, quote, swap YES/NO, posisi, claim | 2–4 jam |
| Generator pertanyaan long-tail dari feed Pyth (template "TOKEN > $X pada <tanggal>?") | 1 jam |
| Resolver keeper: di `endTs`, ambil harga Pyth (Hermes), posting bukti, `resolveMarket` | 1–2 jam |
| Burner wallet + deploy + uji end-to-end 5 menit | 1 jam |
| **Total** | **±6–9 jam kerja fokus** |

Risiko waktu terbesar bukan SDK-nya, melainkan (1) membuang/menulis ulang jalur
parimutuel yang mungkin sudah jadi, dan (2) **traction**: kriteria berbobot
terbesar menilai user/trades/volume/fees on-chain nyata. Dalam sisa waktu
<1 hari di devnet dengan mUSDC gratis, angka traction yang bisa ditunjukkan
kemungkinan kecil (puluhan trade dari tester yang diundang), kecuali tim secara
sengaja menggerakkan tester nyata. Traction devnet memang yang tersedia untuk
semua peserta bounty ini, jadi bar-nya relatif — tetapi tetap harus ada angka
nyata, bukan nol.

## 6. Verdict

**LAYAK DIKEJAR HANYA SEBAGAI PIVOT CORE YANG DISENGAJA — bukan sebagai tambahan.**

- **Kejar bounty ini bila** tim build bersedia menjadikan pm-AMM mesin market
  TailCall (pricing, likuiditas, settlement token), dengan Pyth sebagai lapisan
  resolusi, dan masih ada ±6–9 jam untuk pivot + menggerakkan tester devnet.
  Nilai tambahnya nyata: hadiah $1.000 investment + jalur raise Backable sampai
  $25.000, dan narasi "oracle adapter Pyth untuk pm-AMM" adalah kontribusi yang
  secara eksplisit diminta sponsor.
- **Jangan kejar bila** program parimutuel TailCall sudah end-to-end dan waktu
  tersisa hanya cukup untuk menempelkan pm-AMM di samping. Itu gagal uji
  "core part, not a side feature or a mock", membuang waktu main track
  ($50.000, 6 pemenang), dan argumen "why pm-AMM vs parimutuel" akan terdengar
  dipaksakan.
- **Urutan aman**: kunci dulu submission main track yang end-to-end. Bila setelah
  itu masih ada waktu, pivot ke pm-AMM sebagai versi yang disubmit (satu
  submission per tim; sponsor track dipilih di form yang sama, maks 3 track).
  Jangan submit dua mesin market setengah jadi.

Rekomendasi penulis: **main track dulu; pm-AMM = stretch goal dengan gerbang
keputusan di §7.** Bila gerbang gagal, submission tidak memilih track pm-AMM dan
tidak mengklaim integrasi apa pun.

## 7. Sketsa integrasi minimal yang benar-benar nyata (bila gerbang lolos)

Arsitektur "TailCall = lapisan pertanyaan + resolusi di atas pm-AMM":

1. **Buat market**: UI memilih token long-tail ber-feed Pyth (SOL, BONK, WIF, JUP,
   POPCAT, MEW — lihat `RESEARCH-NOTES.md`), strike, dan deadline. Builder wallet
   memanggil `client.send.createMarket({ name, durationSecs, initialPriceBps,
   depositUsdc })` (seed awal mis. 50 mUSDC; `initialPriceBps` bisa dihitung dari
   jarak strike ke harga Pyth terkini agar harga awal informatif, bukan selalu 50%).
   Simpan pemetaan `marketPda ↔ {feedId, strike, endTs}` di registry on-chain
   kecil atau file JSON publik yang di-commit (on-chain lebih kuat untuk juri).
2. **Trade**: pengguna (burner wallet untuk juri; Phantom devnet untuk user
   nyata) memanggil `client.send.swap(marketPda, "usdcToYes" | "usdcToNo", raw,
   minOut)` dengan quote dari `quoteSwap` + `minOutput` (helper resmi, jangan
   hitung sendiri dari reserves basi). Tampilkan harga implisit YES dari
   `marketState`, posisi, dan potensi payout.
3. **Likuiditas**: siapa pun bisa `depositLiquidity`; jelaskan risiko LP dynamic
   pm-AMM apa adanya di UI (ekspektasi nilai pool menurun linear; likuiditas
   yang ditarik dirilis kontinu ke LP).
4. **Resolusi Pyth (kontribusi inti TailCall)**: keeper permissionless memantau
   `endTs`; setelah lewat, ambil update harga Pyth untuk `feedId` market
   (Hermes), posting ke chain (Pyth Solana Receiver) sebagai bukti, lalu
   resolver memanggil `send.resolveMarket(market, "yes" | "no")` berdasarkan
   perbandingan harga vs strike. Karena `resolveMarket` hanya bisa dipanggil
   authority pembuat market, builder wallet menjadi resolver — mitigasi
   kejujuran: (a) bukti harga Pyth terposting on-chain dalam tx yang sama/
   berdekatan, (b) aturan resolusi deterministik & terpublikasi sebelum market
   dibuat, (c) log keeper publik. Ini belum trustless penuh (authority tetap
   satu kunci — keterbatasan pm-AMM §7), dan submission harus menyatakannya
   persis begitu, dengan roadmap multisig/dispute window.
5. **Claim**: pemenang memanggil `claimWinnings` (1 mUSDC per token menang);
   LP mengambil residual via `claimLpResiduals`.
6. **Bukti traction untuk juri**: halaman stats membaca chain (jumlah market,
   wallet unik, trades, volume mUSDC, fees) — angka nyata dari devnet, ditautkan
   ke explorer. Undang tester nyata sebelum deadline; jangan memalsukan volume
   dengan wash-trading wallet sendiri (juri menilai "users you actually bring").

Argumen "Why the pm-AMM" untuk submission (jujur, spesifik long-tail):

- Market long-tail itu tipis & berumur pendek: order book tidak akan punya maker
  untuk "MEW > $0,001 minggu ini?", dan pool parimutuel tidak memberi harga
  kontinu maupun jalan keluar sebelum deadline. pm-AMM memberi harga sejak t=0
  (seed LP), exit kapan saja, dan likuiditas terkonsentrasi di sekitar 50% —
  tepat di wilayah strike at-the-money tempat pertanyaan long-tail paling
  informatif — sambil menarik likuiditas di ekstrem & menjelang expiry, tempat
  AMM generik paling banyak bocor ke arbitraseur.
- Pertanyaan harga-vs-strike adalah persis model Gaussian score dynamics
  pm-AMM (skor = harga − strike), jadi kurvanya cocok secara teori, bukan hanya
  praktis.
- Yang pm-AMM tidak punya — resolusi oracle — adalah yang TailCall bawa: Pyth.

## 8. Yang tidak boleh diklaim

- Jangan mengklaim integrasi pm-AMM bila yang berjalan hanya pool parimutuel.
- Jangan mengklaim traction mainnet; semua angka devnet mUSDC.
- Jangan menyebut resolusi "trustless" selama authority-nya satu kunci builder.
- Jangan menyebut $1.000 sebagai grant; itu investment + dukungan raise Backable.
