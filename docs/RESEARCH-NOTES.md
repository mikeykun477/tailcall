# Research Notes — Pyth Feeds & Positioning

> Sumber feed: katalog resmi Pyth Symbology & Reference Data API
> (https://pyth.dourolabs.app/v1/symbols, diakses 8 Des 2026) + docs Pyth
> (https://docs.pyth.network/pro/price-feed-ids). `hermes_id` di bawah adalah
> ID 32-byte hex yang sama untuk Pyth Core/Hermes di semua chain.

## 1. Feed Pyth untuk token long-tail Solana

Semua feed berikut berstatus **stable** di katalog (min 3 publisher):

| Feed | hermes_id (tanpa 0x) | Exponent | Catatan |
|---|---|---|---|
| Crypto.SOL/USD | `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` | −8 | Feed jangkar; channel real_time |
| Crypto.BONK/USD | `72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419` | −10 | Harga sangat kecil — exponent −10, hati-hati scaling strike |
| Crypto.WIF/USD | `4ca4beeca86f0d164160323817a4e42b10010a724c2217c6ee41b54cd4cc61fc` | −8 | dogwifhat |
| Crypto.JUP/USD | `0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996` | −8 | Jupiter |
| Crypto.POPCAT/USD | `b9312a7ee50e189ef045aa3c7842e099b061bd9bdc99ac645956c3b660dc8cce` | −8 | Popcat |
| Crypto.MEW/USD | `514aed52ca5294177f20187ae883cec4a018619772ddce41efcc36a6448f5d5d` | −8 | cat in a dogs world |

Feed Solana-ecosystem lain yang juga stable dan cocok jadi market tambahan:
PYTH/USD (`0bbf28e9a841a1cc788f6a361b17ca072d0ea3098a1e5df1c3922d06719579ff`),
JTO/USD (`b43660a5f790c69354b0729a5ef9d50d68f1df92107540210b9cccba1f947cc2`),
PENGU/USD (`bed3097008b9b5e3c93bec20be79cb43986b85a996475589351a21e67bae9b61`),
ME/USD (Magic Eden, `91519e3e48571e1232a85a938e714da19fe5ce05107f3eebb8a870b2e8020169`),
MELANIA/USD, TNSR/USD, W/USD, RAY/USD (verifikasi ID persis via katalog sebelum
dipakai — jangan hardcode dari ingatan).

### Catatan integrasi (untuk tim build)

- **Model pull adalah jalur kanonis**: ambil signed update dari Hermes
  (`https://hermes.pyth.network`), posting ke **Pyth Solana Receiver**
  (`rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`, sama di mainnet & devnet),
  lalu program membaca `PriceUpdateV2` di transaksi yang sama. Akun price-feed
  push lama beralamat tetap sudah deprecated untuk integrasi baru.
- Di Anchor: crate `pyth-solana-receiver-sdk`; baca dengan
  `get_price_no_older_than`, verifikasi `feed_id` cocok dengan market, dan
  tolak harga basi (staleness) serta confidence interval yang terlalu lebar
  relatif terhadap jarak harga-ke-strike.
- **Scaling**: harga Pyth = `price × 10^exponent`. BONK ber-exponent −10;
  simpan strike sebagai integer dengan exponent feed-nya agar perbandingan
  settlement eksak, bukan float.
- **Devnet**: alamat receiver sama dengan mainnet; feed account diturunkan dari
  feed ID + shard ID. Uji settlement dengan update Hermes sungguhan di devnet,
  bukan harga mock, agar klaim "settled by Pyth" benar-benar terbukti.
- Katalog bisa berubah (feed bisa jadi `inactive`); sebelum menambah token ke
  daftar market, cek ulang statusnya di API symbols di atas.

## 2. Positioning vs Polymarket & prediction market Solana yang ada

Polymarket adalah standar prediction market on-chain dengan likuiditas terdalam
untuk market flagship politik & makro di Polygon, dengan daftar market terkurasi
— kekuatan itu sekaligus batasnya: token long-tail Solana tidak akan pernah
masuk kurasinya, dan pengguna Solana harus menjembatani aset serta meninggalkan
wallet Phantom-nya. Di Solana, Drift BET pernah menawarkan event contract
sebagai lini produk di dalam DEX perps (cross-margin dengan buku perps), tetapi
marketnya diinisialisasi & diresolusi oleh security council — bukan
permissionless — dan likuiditasnya jauh lebih tipis daripada Polymarket.
TailCall mengambil celah yang keduanya tinggalkan: market harga long-tail yang
**permissionless dibuat siapa saja dalam semenit**, tanpa market maker (pool
proporsional menggantikan order book untuk market tipis), dan **diresolusi
secara trustless oleh Pyth** alih-alih oleh komite — dengan taruhan sekecil
beberapa sen yang hanya masuk akal karena fee Solana nyaris nol. Singkatnya:
Polymarket memenangkan pertanyaan besar dunia; TailCall memenangkan pertanyaan
kecil yang ditanyakan holder Solana setiap hari — "token ini tembus harga X
minggu ini, ya atau tidak?" — dan mengubahnya dari debat timeline menjadi sinyal
harga yang ter-settle on-chain.

## 3. Sumber

- Katalog feed Pyth: https://pyth.dourolabs.app/v1/symbols
- Docs feed ID Pyth: https://docs.pyth.network/pro/price-feed-ids
- Perbandingan Drift vs Polymarket: https://pmwisdom.com/mcp./compare/drift-protocol-vs-polymarket
- Perbandingan Polymarket vs Drift Bet: https://predictionmarketsworld.pages.dev/en-us/polymarket-vs-drift-bet/
- Catatan Drift BET (inisialisasi/resolusi oleh security council): https://predictionmarkets.tools/alternatives/drift-bet
