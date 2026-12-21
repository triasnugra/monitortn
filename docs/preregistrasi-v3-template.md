# Pra-pendaftaran eksperimen v3 — TEMPLATE

> Cara pakai: salin file ini menjadi `docs/preregistrasi-v3-<nama>.md`, isi SEMUA bagian bertanda `[ISI]`, lalu commit ke repo `monitortn`.
> Nilai bukti dokumen ini ada pada cap waktu commit: ia harus lebih dulu ada dari data v3 pertama. Setelah commit, isi bagian 3 sampai 9 tidak boleh diubah.
> Perubahan sesudahnya = dokumen baru bernomor baru, dan data dihitung ulang dari nol.
> Dokumen ini TIDAK mengubah `core.mjs`, `trade-sim.mjs`, atau `gate.mjs` di tn, tnv2, tnv2c2. Mesin v3 hidup di repo terpisah (mis. `tnv3`) dengan jurnal dan protokolnya sendiri.

| Bidang | Isi |
|---|---|
| ID eksperimen | `v3-[ISI]` |
| Tanggal commit dokumen | [ISI] (otomatis dari riwayat commit) |
| Repo mesin v3 | `[ISI]` (belum dibuat / sudah dibuat pada tanggal [ISI]) |
| Tanggal mulai data forward | [ISI] (harus SESUDAH tanggal commit dokumen) |
| Penulis | [ISI] |

## 1. Apa yang sudah dilihat (pengakuan data)

Tulis jujur data apa yang sudah Anda lihat sebelum menulis hipotesis ini. Semua yang tercantum di sini dianggap **in-sample** dan tidak boleh dipakai sebagai bukti.

- Laporan monitor yang sudah dibaca: [ISI, mis. 16 sampai 21 Des 2026]
- Potongan yang sudah dilihat (arah, akhir pekan, jendela event, batas harian, dll.): [ISI]
- Postingan @eliz883 yang menginspirasi: [ISI] (inspirasi bukan bukti)
- Apakah ide ini muncul setelah serangkaian SL? [ya / tidak]. Jika ya, tulis begitu. Jangan sembunyikan.

## 2. Motivasi dan hipotesis tunggal

**Hipotesis utama (H1), satu kalimat, dapat dibantah:**
[ISI]

**Thesis kausal** (mengapa H1 harusnya benar, bukan hanya "di data terlihat begitu"):
[ISI]

**Mengapa BUKAN reaksi emosional terhadap loss terakhir:** [ISI]

Hipotesis sekunder (maksimum 2, semuanya didaftarkan di sini; yang tidak tertulis tidak boleh dibaca sebagai bukti):
- H2: [ISI atau hapus]
- H3 (opsional, tujuan portofolio): korelasi R harian v3 dengan tn / tnv2 / tnv2c2 di bawah [ISI, mis. 0,5] pada hari bersama minimum [ISI], dan tumpang tindih sinyal (koin, arah, hari) di bawah [ISI]%.

## 3. Definisi operasional (dibekukan saat commit)

| Item | Nilai |
|---|---|
| Universe koin | [ISI] |
| Timeframe analisis / entry | [ISI] |
| Aturan sinyal | [ISI: tulis sebagai kondisi yang bisa diprogram, tanpa kata subjektif] |
| Entry, SL, TP | [ISI] |
| Masa order kedaluwarsa | [ISI] (tn/tnv2: 7 hari) |
| Biaya | 0,2% pulang-pergi (sama dengan monitor) |
| Batas sinyal harian | [ISI] |
| Penyaring tambahan | [ISI atau "tidak ada"]. Tiap penyaring baru wajib lolos checklist bagian 6 |
| Daftar parameter yang boleh disetel | **tidak ada**. Semua parameter di atas dibekukan |

Jumlah parameter bebas: [ISI]. Makin sedikit makin baik; tulis alasannya bila lebih dari 3.

## 4. Unit analisis dan ukuran sampel

- Unit independen: **klaster hari-arah** (baris terisi dengan tanggal UTC sinyal dan arah sama). Baris dan level unik hanya diagnostik.
- Sampel minimum per kelompok yang dibandingkan: **30 klaster** (di bawah itu tidak dibaca).
- Syarat per arah: LONG dan SHORT masing-masing minimal [ISI, mis. 30] klaster. Bila satu arah tidak pernah terisi karena rezim, hasil v3 **hanya berlaku untuk arah yang teruji**.
- N target tetap: [ISI] klaster atau [ISI] minggu, mana yang tercapai belakangan. Angka ini tidak boleh dinaikkan atau diturunkan setelah melihat hasil.
- Perkiraan waktu tercapai pada laju sinyal sekarang: [ISI]. Jika lebih dari [ISI] bulan, pertimbangkan apakah eksperimen ini layak dijalankan.

## 5. Metrik utama dan ambang keputusan

- Metrik utama: R rata-rata per klaster setelah biaya (selisih v3 vs pembanding pada periode yang sama).
- Pembanding: [ISI: tn / tnv2 / tnv2c2, dipilih SEKARANG].
- Efek minimum yang bermakna praktis: selisih ≥ [ISI] R per klaster (tulis dulu, jangan sesudah melihat hasil).
- Jumlah hipotesis tercatat di monitor saat commit: m = [ISI, salin dari "Penghitung hipotesis"]. Ambang |z| yang disesuaikan = [ISI]. Hipotesis ini ikut menambah m.
- Kriteria "lolos": |z| ≥ ambang yang disesuaikan **dan** selisih ≥ efek minimum **dan** klaster per kelompok ≥ 30 **dan** syarat per arah terpenuhi.
- Kriteria "gagal": |z| < 1 dengan klaster ≥ 30 per kelompok, atau selisih berlawanan arah dengan hipotesis pada klaster ≥ 30.
- Selain itu: **tidak meyakinkan**. Jangan ditafsirkan sebagai lolos maupun gagal.

## 6. Checklist lima pertanyaan (wajib dijawab sebelum commit)

Jawaban ditulis dari data in-sample (diberi label demikian), dan dibaca ulang pada data forward.

| # | Pertanyaan | Jawaban in-sample (sudah dilihat) | Yang dihitung pada data forward |
|---|---|---|---|
| 1 | Berapa peningkatan expected value? | [ISI] | R/klaster v3 minus pembanding |
| 2 | Berapa biaya peluang (untung yang hilang)? | [ISI] | jumlah R positif yang dibuang, jumlah TP yang dibuang |
| 3 | Seberapa banyak loss berhasil dikurangi? | [ISI] | jumlah R negatif yang dihindari, % dari seluruh rugi |
| 4 | Apakah thesis konkret dan jelas? | [ISI] | tidak berubah |
| 5 | Apakah implementasi masuk akal dan sederhana? | [ISI] | jumlah kondisi tambahan, tidak menyentuh engine lama |

Aturan keputusan dari checklist: jika #4 atau #5 tidak bisa dijawab dengan jelas, eksperimen tidak dijalankan. Pakai kalkulator "Usulan penyaring" di monitor (data/usulan-filter.json) untuk #1 sampai #3.

## 7. Aturan berhenti dan perpanjangan

- Tidak ada berhenti lebih awal karena hasil tampak bagus (optional stopping dilarang).
- Berhenti paksa hanya bila: (a) bug data ditemukan (hitung ulang dari awal, catat di bagian 11), (b) rem darurat v3 menyala: [ISI, mis. 8 SL beruntun atau -12R per 20 trade; tulis di sini dulu, bukan setelah melihat data], (c) jadwal habis.
- Rem darurat hanya melindungi uang nyata; paper test tetap berjalan.
- Perpanjangan jendela dibolehkan hanya bila diputuskan **sebelum** melihat hasil, dengan N target tetap.
- Uang nyata hanya bila gerbang [ISI: samakan dengan 150 trade / 20 minggu atau tulis yang lain] terpenuhi. Sebelum itu risiko maks 0,25% per trade sesuai catatan monitor.

## 8. Rezim pasar

- Rezim saat commit: BTC [naik / turun / datar] sejak [ISI] (dari bagian "Fase BTC" di monitor).
- Hasil v3 dilaporkan per rezim BTC (naik / turun / datar), bukan hanya total.
- Potongan waktu (jika ada) ditetapkan SEKARANG: [ISI tanggal atau "tidak ada"].
- Jika seluruh data forward terjadi di satu rezim, kesimpulan dibatasi: "berlaku di rezim [ISI]; tidak teruji di rezim lain".

## 9. Larangan

- Dilarang menambah penyaring, mengubah ambang, atau memperluas universe setelah commit. Perubahan = dokumen baru.
- Dilarang membaca hasil forward sebelum klaster per kelompok ≥ 30 (angka disembunyikan oleh monitor; jangan buka tanpa keputusan tertulis di bagian 11).
- Dilarang mengganti pembanding atau metrik setelah melihat hasil.
- Dilarang mengubah `core.mjs`, `trade-sim.mjs`, `gate.mjs` mesin lama demi eksperimen ini.
- Dilarang memakai hasil ini sebagai kepastian untuk trading sungguhan.

## 10. Hasil yang mungkin dan tindakannya

| Hasil | Tindakan |
|---|---|
| Lolos (bagian 5) | Catat; ulang di data baru (periode terpisah) sebelum dipertimbangkan untuk uang nyata. Satu lolos bukan bukti |
| Gagal | Arsipkan; jangan modifikasi lalu uji ulang di data yang sama |
| Tidak meyakinkan | Perpanjang hanya sesuai bagian 7, atau hentikan |

## 11. Log perubahan (hanya tambahan, dengan tanggal)

| Tanggal | Perubahan | Alasan | Memengaruhi data? |
|---|---|---|---|
| | | | |

## 12. Lampiran: baseline in-sample (sudah dilihat; BUKAN bukti)

Isi dari laporan monitor terakhir sebelum commit: R/klaster tiap mesin, jumlah klaster, korelasi harian antar mesin (SHORT), rezim BTC, jumlah hipotesis m. Tujuannya hanya agar pembaca tahu titik awal.

- tn: [ISI]
- tnv2: [ISI]
- tnv2c2: [ISI]
- Korelasi R harian khusus SHORT (tn–tnv2, tn–tnv2c2, tnv2–tnv2c2): [ISI]
- Rezim BTC: [ISI]
