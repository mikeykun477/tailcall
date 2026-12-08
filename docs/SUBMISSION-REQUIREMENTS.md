# Syarat Submission — Perps and Prediction Markets (Solana Foundation)

> Diteliti 8 Des 2026 tanpa login/akun. Sumber utama di bawah; field persis form submit
> tidak terlihat publik karena form berada di balik Register (lihat §3).

## 1. Fakta inti

| Item | Isi |
|---|---|
| Deadline | **Selasa 8 Des 2026, 16:00 ET** = **Rabu 9 Des 2026, 04:00 WIB** (ET Desember = EST/UTC−5) |
| Penjurian | Sampai 15 Des 2026; pemenang diumumkan di halaman hackathon |
| Main track | Pool $50.000 dari Solana Foundation; 6 pemenang: $9.900 / $9.000 / $8.500 / $8.000 / $7.500 / $7.100 |
| Juri main track | World, Phoenix, Solflare, Phantom |
| Sponsor bounty | PREDICT Spark pm-AMM $1.000 (investment, bukan grant) + OrbitFlare & Helius RPC gratis (bukan hadiah kompetitif) |
| Satu submission per tim | Ya — individu & tim boleh; proyek baru maupun fitur baru di proyek lama diterima, asal kerja yang disubmit dibuat selama hackathon |
| Edit | Boleh sampai submission ditutup |
| Proyek lama | Wajib menjelaskan di deskripsi apa yang ditambahkan selama hackathon |
| Komponen open-source | Boleh, asal disebutkan |

Sumber: halaman resmi hackathon, bagian Main track / Timeline / Judging / Submitting / Eligibility.

## 2. Cara submit (resmi)

Dari bagian **Submitting** di halaman hackathon:

1. **Register**, lalu klik **Submit Project** sebelum deadline.
2. Sertakan **minimal satu link**: GitHub, live demo, atau video.
3. Undang teammate dari form submit.
4. Edit boleh sampai tutup.
5. Bila membangun di atas proyek lama, sebutkan apa yang baru.

Dari halaman **How it works** (platform yang sama):

- Builder mendaftar dengan **connect wallet atau sign-in Google**.
- Saat submit: tambahkan supporting links dan **pilih sampai 3 sponsor track** untuk diikuti.
- **Proyek bersifat privat sampai penjurian selesai**; setelah itu builder bisa membuatnya publik (pemenang selalu ditampilkan).
- Pemenang main track dihubungi Solana Foundation untuk payout; bounty sponsor dibayar dari escrow on-chain ke wallet pemenang. Halaman hackathon juga menyebut: "Winners are contacted through the site about payout."

### "What to submit" (semua ditandai Optional di How it works)

| Materi | Keterangan resmi | Status |
|---|---|---|
| GitHub repo | Open-source code | Optional (tapi minimal satu link wajib — lihat §2) |
| Live demo | Deployed to devnet or mainnet | Optional |
| Pitch video | **3 min max**, sell your project | Optional |
| Technical video | 5 min walkthrough of the code | Optional |
| Team members | Invite by username | Optional |
| Sponsor tracks | Pick up to 3 tracks to compete for | Optional |

## 3. Field form persis — apa yang bisa & tidak bisa dikonfirmasi publik

**Tidak ada halaman/form submission publik yang menampilkan field persisnya tanpa login.**
Form Submit Project hanya muncul setelah Register. Yang terkonfirmasi dari sumber publik:

- Ada form submit dengan kemampuan **mengundang teammate** (by username).
- Ada pilihan **sponsor track (maks 3)**.
- Ada tempat untuk **link** (GitHub / live demo / video) dan **deskripsi** (halaman hackathon meminta penjelasan "what you added" ditulis "in your description").
- Judul proyek diasumsikan ada (setiap submission adalah "project"), tetapi **label & batas karakter field tidak terkonfirmasi publik**.

Konsekuensi praktis: siapkan semua materi dalam format tempel-siap (lihat
`SUBMISSION-DRAFT.md`): judul, tagline/deskripsi pendek, deskripsi panjang, link repo,
link demo, link video, pilihan track. Saat Mikey membuka form, tinggal memetakan
field yang muncul ke draf tersebut. **Jangan berasumsi ada field terpisah untuk
"track main"** — main track menilai semua submission; sponsor track dipilih eksplisit.

## 4. Apakah wajib akun hackathons.solana.com?

**Ya, secara praktis wajib.** Alur resmi adalah "Register, then Submit Project";
registrasi builder memakai connect wallet atau Google sign-in; teammate diundang
by username; pemenang dihubungi "through the site". Tanpa akun/registrasi tidak ada
jalur submit publik alternatif yang disebutkan di halaman resmi. (Penelitian ini
tidak membuat akun dan tidak login sebagai siapa pun.)

## 5. Apakah video demo wajib untuk main track?

**Tidak eksplisit wajib.** Halaman hackathon hanya mewajibkan minimal satu link
(GitHub / live demo / video). How it works menandai pitch video (maks 3 menit) dan
technical video (5 menit) sebagai **Optional**.

Namun kriteria penjurian main track adalah: *"could this be a real product that
people will actually use?"* — juri mencari user & masalah nyata, **working
end-to-end demo**, alasan produk ini milik Solana, dan kualitas eksekusi. Artinya:
video + live demo bukan syarat administratif, tetapi secara kompetitif hampir wajib.
Rekomendasi TailCall: submit dengan **ketiganya** (repo publik + demo devnet live +
video ≤3 menit). Video 60–90 detik di `DEMO-SCRIPT.md` memenuhi batas pitch video.

Untuk **bounty pm-AMM** syaratnya lebih tegas: *"Working code with a public repo
and a short demo"* — repo publik + demo pendek wajib bila mengejar bounty itu.

## 6. Kriteria penjurian main track (untuk mengarahkan draf)

- Produk nyata yang benar-benar akan dipakai orang; user & masalah yang jelas.
- Demo end-to-end yang bekerja.
- Alasan kuat kenapa di Solana.
- Kualitas eksekusi.
- Bila ekstensi proyek lama: yang dinilai adalah yang dibangun selama hackathon.

Wedge yang diminta halaman resmi untuk prediction markets: *"new market designs,
AMMs and market makers, resolution and oracles, tools for creating markets"* —
TailCall masuk lewat **tools for creating markets + resolution/oracles (Pyth)**
untuk token long-tail. Tekankan itu di submission.

## 7. Sumber

- Halaman hackathon: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
- How it works (platform): https://hackathons.solana.com/how-it-works
- pm-AMM docs: https://predict-pm-amm.dev (detail bounty di `PM-AMM-ASSESSMENT.md`)

## 8. Checklist sebelum klik Submit (ringkas; detail di SUBMISSION-DRAFT.md)

- [ ] Repo GitHub publik, README final, lisensi MIT
- [ ] Demo devnet live dan bisa dibuka tanpa setup (wallet devnet + faucet SOL jelas)
- [ ] Video ≤3 menit terunggah (YouTube unlisted / Loom / Vimeo) dan link-nya bekerja
- [ ] Program address devnet tercantum (di deskripsi + README)
- [ ] Deskripsi menyebut apa yang dibangun selama hackathon (TailCall = proyek baru; TailScout adalah proyek lama terpisah — sebutkan hanya sebagai latar builder bila perlu, jangan campur klaim)
- [ ] Sponsor track: pilih pm-AMM **hanya** bila integrasinya nyata & core (lihat verdict di `PM-AMM-ASSESSMENT.md`)
- [ ] Submit jauh sebelum 04:00 WIB 9 Des; manfaatkan edit-until-close untuk perbaikan link
