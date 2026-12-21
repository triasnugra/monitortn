// Penghitung hipotesis (pengujian berganda) + kalkulator biaya peluang untuk usulan penyaring.
// Hanya MEMBACA ENG/out. Tidak mengubah mesin, jurnal, atau penilaian monitor.
// Tujuan: (1) mengingatkan bahwa makin banyak potongan diuji, makin besar peluang satu potongan tampak "berarti"
// hanya karena kebetulan; (2) mengukur harga sebuah usulan penyaring (trade dibuang, untung hilang, rugi dihindari)
// dengan memisahkan data in-sample (sebelum didaftarkan) dari data forward (sesudah didaftarkan).
import fs from 'node:fs';

const fin = r => ['TP', 'SL', 'kedaluwarsa'].includes(r.hasil);
const sum = a => a.reduce((x, y) => x + y, 0);
const f2 = x => (x == null || !Number.isFinite(x) ? '-' : x.toFixed(2));
const tgl = r => String(r.waktu).slice(0, 10);

export const DEF = { alpha: 0.05, minKlaster: 30, filter: { bukaAngka: [] } };

// Kuantil normal baku (Acklam). zInv(0.975) = 1.96.
export function zInv(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
    d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], pl = 0.02425;
  if (p <= 0 || p >= 1) return NaN;
  let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// Ambang Sidak: alpha per uji = 1-(1-alpha)^(1/m); ambang |z| dua sisi. Aproksimasi (uji saling berkorelasi, jadi konservatif).
export function ambang(m, alpha = 0.05) {
  const mm = Math.max(1, m | 0), aAdj = 1 - Math.pow(1 - alpha, 1 / mm);
  return { m: mm, alpha, alphaAdj: aAdj, zKrit: zInv(1 - aAdj / 2), harapanPalsu: mm * alpha };
}

// Hipotesis yang SUDAH ada di monitor (n = jumlah perbandingan terpisah). Tambahan manual: data/hipotesis.json.
export const BUILTIN = [
  { id: 'batas-harian', nama: 'Batas harian 5 sinyal/hari: dalam vs lewat batas', n: 1 },
  { id: 'akhir-pekan', nama: 'Akhir pekan vs hari kerja', n: 1 },
  { id: 'jendela-event', nama: 'Jendela event makro: dekat vs luar (gabungan)', n: 1 },
  { id: 'jendela-event-jenis', nama: 'Jendela event makro per jenis (FOMC, FOMC-MINUTES, OPEX-KUARTAL, NFP, CPI)', n: 5 },
  { id: 'volume-eliz', nama: 'Ambang volume altcoin 0,9 vs postingan @eliz883', n: 1 },
  { id: 'long-short', nama: 'LONG vs SHORT per mesin', n: 3 },
  { id: 'rebound', nama: 'Sebelum vs sesudah rebound per mesin', n: 3 },
  { id: 'audit-keputusan', nama: 'Audit keputusan: SIAP vs LAINNYA vs LEWAT BATAS (pasangan)', n: 3 },
  { id: 'seleksi', nama: 'Seleksi tnv2/tnv2c2 vs tolok ukur tn (per arah)', n: 4 }
];

const baca = (p, dflt) => { try { const x = JSON.parse(fs.readFileSync(p, 'utf8')); return x ?? dflt; } catch { return dflt; } };

// Selisih dua rata-rata dengan galat baku masing-masing.
function selisih(a, b, minU) {
  if (!a || !b || a.mean == null || b.mean == null || a.se == null || b.se == null) return null;
  const se = Math.sqrt(a.se ** 2 + b.se ** 2), d = a.mean - b.mean, ua = a.u ?? a.n, ub = b.u ?? b.n;
  return { d, se, z: se > 0 ? d / se : null, nA: ua, nB: ub, kecil: !(ua >= minU && ub >= minU) };
}

function ujiTerbaca(out, minU) {
  const U = [], add = (id, nama, s, cat) => { if (s) U.push({ id, nama, ...s, cat: cat || null }); };
  const H = out.ujiHarian && out.ujiHarian.grup;
  if (H) {
    const A = H.find(g => /^dalam/.test(g.g)), B = H.find(g => /^lewat/.test(g.g));
    if (A && B) add('batas-harian', 'Batas harian: dalam vs lewat batas', selisih({ mean: A.r, se: A.se, u: A.k }, { mean: B.r, se: B.se, u: B.k }, minU));
  }
  const W = out.ujiAkhirPekan && out.ujiAkhirPekan.unit;
  if (W) add('akhir-pekan', 'Akhir pekan vs hari kerja (per unit)', selisih(W.akhirPekan, W.hariKerja, minU));
  const E = out.makro && out.makro.uji && out.makro.uji.grup;
  if (E) {
    const A = E.find(g => /dekat/.test(g.g)), B = E.find(g => /luar/.test(g.g));
    if (A && B) add('jendela-event', 'Jendela event: dekat vs luar', selisih({ mean: A.r, se: A.se, u: A.n }, { mean: B.r, se: B.se, u: B.n }, minU), 'galat baku per baris (bukan klaster): z cenderung terlalu optimis');
  }
  for (const e of out.engines || []) {
    const k = e.klaster;
    if (k && k.ok && k.arah) add('long-short:' + e.id, `LONG vs SHORT ${e.id} (per klaster)`, selisih(k.arah.LONG, k.arah.SHORT, minU), 'arah bercampur dengan rezim pasar (BTC turun): bukan bukti keunggulan mesin');
  }
  return U;
}

// ---------- kalkulator usulan penyaring ----------
// Kondisi = baris yang akan DIBUANG oleh penyaring (semua syarat berlaku sekaligus / AND).
export function cocok(r, k, cap = 5) {
  if (!k) return false;
  if (k.arah && r.arah !== k.arah) return false;
  if (k.aset && !k.aset.includes(r.aset)) return false;
  if (k.asetKecuali && k.asetKecuali.includes(r.aset)) return false;
  if (k.akhirPekan != null) { const w = new Date(tgl(r) + 'T00:00:00Z').getUTCDay(), ap = w === 0 || w === 6; if (ap !== !!k.akhirPekan) return false; }
  if (k.skorMin != null || k.skorMax != null) { const s = +r.score; if (!Number.isFinite(s)) return false; if (k.skorMin != null && s < k.skorMin) return false; if (k.skorMax != null && s > k.skorMax) return false; }
  if (k.risikoPctMin != null || k.risikoPctMax != null) { const e = +r.entry, sl = +r.sl, p = Math.abs(e - sl) / e * 100; if (!Number.isFinite(p)) return false; if (k.risikoPctMin != null && p < k.risikoPctMin) return false; if (k.risikoPctMax != null && p > k.risikoPctMax) return false; }
  if (k.lewatBatas != null && ((+r.rk > cap) !== !!k.lewatBatas)) return false;
  if (k.dari && tgl(r) < k.dari) return false;
  if (k.sampai && tgl(r) > k.sampai) return false;
  return true;
}

const klKey = r => tgl(r) + '|' + r.arah, lvKey = r => [r.aset, r.arah, r.entry, r.sl, r.tp].join('|');
function meanSe(a) {
  const u = a.length; if (!u) return { u: 0, mean: null, se: null };
  const m = sum(a) / u; if (u < 2) return { u, mean: m, se: null };
  return { u, mean: m, se: Math.sqrt(sum(a.map(x => (x - m) ** 2)) / (u - 1)) / Math.sqrt(u) };
}
function perKlaster(rows, net) { const g = {}; for (const r of rows) (g[klKey(r)] ??= []).push(net(r)); return Object.values(g).map(v => sum(v) / v.length); }

function segmen(rows, K, cap, net) {
  const fr = rows.filter(fin), drop = fr.filter(r => cocok(r, K, cap)), keep = fr.filter(r => !cocok(r, K, cap));
  const kl = a => new Set(a.map(klKey)).size, lv = a => new Set(a.map(lvKey)).size;
  const o = { n: fr.length, dibuang: drop.length, pct: fr.length ? drop.length / fr.length : null, klasterTotal: kl(fr), klasterDibuang: kl(drop), levelDibuang: lv(drop), r: null };
  const nd = drop.map(net), nk = keep.map(net), na = fr.map(net);
  const neg = sum(na.filter(x => x < 0));
  const D = meanSe(perKlaster(drop, net)), Kp = meanSe(perKlaster(keep, net));
  const s = D.se != null && Kp.se != null ? Math.sqrt(D.se ** 2 + Kp.se ** 2) : null;
  o.r = {
    semua: fr.length ? sum(na) / fr.length : null, sisa: keep.length ? sum(nk) / keep.length : null, dibuang: drop.length ? sum(nd) / drop.length : null,
    delta: fr.length && keep.length ? sum(nk) / keep.length - sum(na) / fr.length : null,
    untungHilang: sum(nd.filter(x => x > 0)), rugiDihindari: -sum(nd.filter(x => x < 0)), pctRugiTotal: neg < 0 ? -sum(nd.filter(x => x < 0)) / -neg : null,
    tpDibuang: drop.filter(r => r.hasil === 'TP').length, slDibuang: drop.filter(r => r.hasil === 'SL').length,
    z: s > 0 ? (D.mean - Kp.mean) / s : null, klasterSisa: Kp.u
  };
  return o;
}

export function hipotesisLayer({ C, ENG, out, now, hipFile = 'data/hipotesis.json', filterFile = 'data/usulan-filter.json' }) {
  const cfg = { ...DEF, ...(C.hipotesis || {}), filter: { ...DEF.filter, ...((C.hipotesis || {}).filter || {}) } };
  const W = [], cap = C.dailyCap || 5;
  const net = r => { const e = +r.entry, s = +r.sl; return +r.R - (C.costPct / 100) / (Math.abs(e - s) / e); };
  const manual = baca(hipFile, []).filter(x => x && x.nama && x.aktif !== false).map(x => ({ id: x.id || 'manual', nama: x.nama, n: Math.max(1, +x.n || 1), tgl: x.tgl || null, status: x.status || 'hipotesis', manual: true }));
  const daftar = [...BUILTIN.map(x => ({ ...x, manual: false })), ...manual];
  const m = sum(daftar.map(x => x.n)), A = ambang(m, cfg.alpha), U = ujiTerbaca(out, cfg.minKlaster).map(u => ({
    ...u, status: u.kecil ? `sampel kecil (< ${cfg.minKlaster} unit)` : u.z != null && Math.abs(u.z) >= A.zKrit ? 'melewati ambang disesuaikan' : 'di bawah ambang disesuaikan', lolosNaif: u.z != null && Math.abs(u.z) >= 1.96
  }));

  // ---- usulan penyaring ----
  const usulan = baca(filterFile, []).filter(x => x && x.id && x.aktif !== false), filter = [];
  for (const F of usulan) {
    const rows = ENG[F.mesin] || [], eng = (out.engines || []).find(e => e.id === F.mesin), siap = !!(eng && eng.resmi && eng.resmi.ready);
    const sembunyi = !siap && !(cfg.filter.bukaAngka || []).includes(F.mesin);
    const reg = F.didaftarkan || null;
    const inS = reg ? rows.filter(r => tgl(r) < reg) : rows, fw = reg ? rows.filter(r => tgl(r) >= reg) : [];
    const o = { id: F.id, mesin: F.mesin, nama: F.nama || F.id, thesis: F.thesis || '', implementasi: F.implementasi || '', didaftarkan: reg, kondisi: F.kondisi || {}, disembunyikan: sembunyi, inSample: segmen(inS, F.kondisi, cap, net), forward: segmen(fw, F.kondisi, cap, net) };
    if (sembunyi) { o.inSample.r = null; o.forward.r = null; }
    const fr = o.forward;
    let v;
    if (!F.thesis) v = 'DITOLAK: thesis tertulis kosong';
    else if (!reg) v = 'DITOLAK: tanggal didaftarkan kosong (in-sample dan forward tidak bisa dipisah)';
    else if (fr.klasterDibuang < cfg.minKlaster) v = `MENUNGGU: klaster dibuang pada data forward ${fr.klasterDibuang}/${cfg.minKlaster}`;
    else if (sembunyi) v = 'MENUNGGU: angka R disembunyikan sampai gerbang protokol mesin terpenuhi (atau dibuka sadar lewat config)';
    else if (fr.r.z == null) v = 'TIDAK TERUKUR: galat baku klaster tidak tersedia';
    else if (Math.abs(fr.r.z) < A.zKrit) v = `TIDAK melewati ambang disesuaikan (z ${f2(fr.r.z)}, ambang ${f2(A.zKrit)}): jangan diimplementasikan`;
    else v = `Melewati ambang disesuaikan (z ${f2(fr.r.z)}, ambang ${f2(A.zKrit)}); tetap butuh protokol baru dan data BARU, bukan perintah mengubah mesin`;
    o.verdict = v;
    o.checklist = [
      ['1. Peningkatan expected value (forward)', fr.r ? `R/trade sisa ${f2(fr.r.sisa)} vs semua ${f2(fr.r.semua)} (selisih ${f2(fr.r.delta)})` : 'disembunyikan'],
      ['2. Biaya peluang (forward)', fr.r ? `untung hilang ${f2(fr.r.untungHilang)}R dari ${fr.r.tpDibuang} TP` : 'disembunyikan'],
      ['3. Rugi yang dihindari (forward)', fr.r ? `${f2(fr.r.rugiDihindari)}R dari ${fr.r.slDibuang} SL${fr.r.pctRugiTotal != null ? ' (' + (100 * fr.r.pctRugiTotal).toFixed(0) + '% dari seluruh rugi)' : ''}` : 'disembunyikan'],
      ['4. Thesis konkret', F.thesis || 'KOSONG'],
      ['5. Implementasi masuk akal', F.implementasi || 'KOSONG']
    ];
    filter.push(o);
    if (!F.thesis) W.push({ lvl: 'kuning', e: F.mesin, t: `Usulan penyaring "${F.id}" belum punya thesis tertulis`, aksi: 'Isi thesis dan tanggal didaftarkan di data/usulan-filter.json sebelum membaca hasilnya' });
  }
  if (m >= 15) W.push({ lvl: 'info', e: 'monitor', t: `Ada ${m} hipotesis tercatat. Pada alpha ${cfg.alpha}, sekitar ${f2(A.harapanPalsu)} di antaranya akan tampak "berarti" hanya karena kebetulan. Ambang |z| yang disesuaikan = ${f2(A.zKrit)} (bukan 1,96)`, aksi: 'Baca tabel "Penghitung hipotesis"; jangan bertindak dari satu potongan yang melewati 1,96' });

  const res = { alpha: cfg.alpha, minKlaster: cfg.minKlaster, m, alphaAdj: A.alphaAdj, zKrit: A.zKrit, zNaif: 1.96, harapanPalsu: A.harapanPalsu, daftar, uji: U, filter,
    catatan: 'Ambang Sidak = aproksimasi; uji saling berkorelasi sehingga konservatif. Daftar ini batas bawah: potongan yang dilihat tanpa dicatat tidak terhitung. Tabel ini bukan dasar mengubah mesin.' };

  let md = '\n## Penghitung hipotesis (pengujian berganda)\n';
  md += `- Hipotesis tercatat: ${m} (alpha ${cfg.alpha}); ambang |z| disesuaikan ${f2(A.zKrit)} vs 1,96; perkiraan "temuan" palsu bila semua hipotesis nol benar: ${f2(A.harapanPalsu)}\n`;
  for (const u of U) md += `- ${u.nama}: selisih ${f2(u.d)} ± ${f2(u.se)}, z ${f2(u.z)}, unit ${u.nA}/${u.nB}; ${u.status}${u.lolosNaif && u.status !== 'melewati ambang disesuaikan' ? ' (melewati 1,96 tetapi TIDAK melewati ambang disesuaikan)' : ''}${u.cat ? '; catatan: ' + u.cat : ''}\n`;
  md += `- Catatan: ${res.catatan}\n`;
  if (filter.length) {
    md += '\n## Usulan penyaring (kalkulator biaya peluang; in-sample, bukan dasar mengubah mesin)\n';
    for (const o of filter) {
      md += `- ${o.id} [${o.mesin}] ${o.nama}: didaftarkan ${o.didaftarkan || '-'}; ${o.verdict}\n`;
      md += `    forward: terisi ${o.forward.n}, dibuang ${o.forward.dibuang} (${o.forward.pct == null ? '-' : (100 * o.forward.pct).toFixed(0) + '%'}), klaster dibuang ${o.forward.klasterDibuang}, level unik dibuang ${o.forward.levelDibuang}; in-sample: terisi ${o.inSample.n}, dibuang ${o.inSample.dibuang}, klaster dibuang ${o.inSample.klasterDibuang}\n`;
      for (const [q, a] of o.checklist) md += `    ${q}: ${a}\n`;
    }
  }
  return { out: res, warnings: W, md };
}
