// Lapisan CATATAN & PENGAMAN monitor. TIDAK mengubah mesin dan TIDAK mengubah penilaian monitor.
// Isi: (1) rem darurat SL beruntun / drawdown, (2) fase BTC + ujian pasca-balik-naik,
//      (3) uji nilai-tambah gerbang tnv2 vs sekadar filter arah, (4) progres gerbang protokol,
//      (5) catatan manual (data/catatan.json) agar tidak lupa.
// Semua ambang = HIPOTESIS yang didaftarkan di muka (config.json -> "catatan"), bukan hasil melihat data.
import fs from 'node:fs';
const DAY = 864e5;
const H = ['https://data-api.binance.vision', 'https://api.binance.com'];

export const DEF = {
  // mesin: null = semua mesin di config.json. perMesin menimpa ambang umum (dikalibrasi dari riwayat; lihat catatan.json)
  rem: { mesin: null, slBeruntun: 3, jendela: 8, ddR: -4, jedaHari: 7, perMesin: {} },
  uji: { mesin: null, pembanding: 'tn', konfirmasiHari: 3, minLong: 30, minGrup: 30, sembunyiAngka: true },
  drift: { n: 30, minTotal: 60, z: -2 },
};

const ts = r => Date.parse(String(r.waktu).replace(' UTC', 'Z').replace(' ', 'T'));
const fin = r => ['TP', 'SL', 'kedaluwarsa'].includes(r.hasil);
const sum = a => a.reduce((x, y) => x + y, 0);
const f2 = x => (x == null || !Number.isFinite(x)) ? '-' : x.toFixed(2);
const d10 = t => new Date(t).toISOString().slice(0, 10);

export function merge(cfg, ids) {
  const c = cfg || {}, arr = x => x == null ? null : [].concat(x);
  const rem = { ...DEF.rem, ...(c.rem || {}) }, uji = { ...DEF.uji, ...(c.uji || {}) };
  rem.mesin = arr(rem.mesin) || ids; uji.mesin = arr(uji.mesin) || ids;
  return { rem, uji, drift: { ...DEF.drift, ...(c.drift || {}) } };
}
export const remCfg = (cfg, id) => ({ ...cfg.rem, ...((cfg.rem.perMesin || {})[id] || {}) });

// Satu level (koin, arah, entry, SL, TP sama) = satu trade independen; ambil baris paling awal.
export function unik(rows) {
  const m = new Map();
  for (const r of [...rows].sort((a, b) => ts(a) - ts(b))) {
    const k = [r.aset, r.arah, r.entry, r.sl, r.tp].join('|');
    if (!m.has(k)) m.set(k, r);
  }
  return [...m.values()];
}

// ---------- (1) Rem darurat ----------
export function remDarurat(rows, cfg, net, now) {
  const f = unik(rows.filter(fin)).map(r => ({ r, t: r.tx || ts(r) })).sort((a, b) => a.t - b.t);
  const n = f.length;
  if (!n) return { ok: false, n: 0, status: 'BELUM ADA DATA' };
  let streak = 0;
  for (let i = n - 1; i >= 0 && f[i].r.hasil === 'SL'; i--) streak++;
  const last = f.slice(-cfg.jendela), dd = sum(last.map(x => net(x.r)));
  const tLast = f[n - 1].t;
  const pemicu = [];
  if (streak >= cfg.slBeruntun) pemicu.push(`${streak} SL beruntun (batas ${cfg.slBeruntun})`);
  if (last.length >= Math.min(5, cfg.jendela) && dd <= cfg.ddR) pemicu.push(`R kumulatif ${last.length} trade terakhir ${f2(dd)} (batas ${cfg.ddR})`);
  const hariSejak = (now - tLast) / DAY;
  let status = 'NORMAL';
  if (pemicu.length) status = hariSejak < cfg.jedaHari ? 'JEDA' : 'TINJAU';
  else if (streak === cfg.slBeruntun - 1 || dd <= cfg.ddR / 2) status = 'WASPADA';
  return {
    ok: true, n, streak, dd, nJendela: last.length, pemicu, status,
    terakhir: { aset: f[n - 1].r.aset, arah: f[n - 1].r.arah, hasil: f[n - 1].r.hasil, tgl: d10(tLast) },
    jedaSampai: pemicu.length ? d10(tLast + cfg.jedaHari * DAY) : null,
  };
}

// ---------- (2) Fase BTC (aturan sama dengan overlay.regime: close>EMA20>EMA50 = naik) ----------
const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map(v => e = v * k + e * (1 - k)); };
export function faseBtc(k, konfirmasi = 3) {
  // k: [{t, c}] harian, candle terakhir yang BELUM tutup sudah dibuang
  if (!k || k.length < 55) return null;
  const c = k.map(x => x.c), e20 = ema(c, 20), e50 = ema(c, 50);
  const st = c.map((v, i) => v > e20[i] && e20[i] > e50[i] ? 1 : v < e20[i] && e20[i] < e50[i] ? -1 : 0);
  const n = st.length, cur = st[n - 1];
  let i = n - 1; while (i > 0 && st[i - 1] === cur) i--;
  const sejak = d10(k[i].t), hari = n - i;
  let sebelum = 0; for (let j = i - 1; j >= 0; j--) if (st[j] !== 0) { sebelum = st[j]; break; }
  const nama = cur === 1 ? 'NAIK' : cur === -1 ? 'TURUN' : 'TIDAK JELAS';
  return { fase: nama, nilai: cur, sejak, hari, sebelum, px: c[n - 1], e20: e20[n - 1], e50: e50[n - 1],
    terkonfirmasiNaik: cur === 1 && hari >= konfirmasi, mulaiUji: cur === 1 && hari >= konfirmasi ? sejak : null };
}
async function ambilBtc() {
  let err;
  for (const h of H) {
    try {
      const r = await fetch(`${h}/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=150`, { signal: AbortSignal.timeout(12000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).slice(0, -1).map(a => ({ t: a[0], c: +a[4] }));
    } catch (x) { err = x; }
  }
  throw err;
}

// ---------- (3) Uji nilai-tambah seleksi/gerbang: sinyal mesin pembanding (tn) yang DIPILIH vs TIDAK DIPILIH ----------
// Apel-ke-apel: kedua kelompok memakai hasil baris pembanding; hanya keputusan seleksi mesin yang membedakan.
// Kunci pencocokan = tanggal sinyal + koin + arah. cocok/total = berapa sinyal mesin yang ketemu di pembanding (kualitas pencocokan).
export function ujiSeleksi(baseRows, engRows, mulai, net) {
  const key = r => r.waktu.slice(0, 10) + '|' + r.aset + '|' + r.arah;
  const pilih = new Set(engRows.map(key)), semuaBase = new Set(baseRows.map(key));
  const base = unik(baseRows.filter(r => r.waktu.slice(0, 10) >= mulai && fin(r)));
  const out = {};
  for (const arah of ['SHORT', 'LONG']) {
    const g = { lolos: [], ditolak: [] };
    for (const r of base.filter(x => x.arah === arah)) (pilih.has(key(r)) ? g.lolos : g.ditolak).push(net(r));
    const st = a => ({ n: a.length, r: a.length ? sum(a) / a.length : null });
    out[arah] = { lolos: st(g.lolos), ditolak: st(g.ditolak) };
  }
  const own = [...pilih];
  out.total = own.length; out.cocok = own.filter(k => semuaBase.has(k)).length;
  return out;
}

// ---------- (3b) Tren terkini: rata-rata N trade terakhir vs seluruh riwayat ----------
export function drift(rows, cfg, net) {
  const f = unik(rows.filter(fin)).map(r => ({ r, t: r.tx || ts(r) })).sort((a, b) => a.t - b.t).map(x => net(x.r));
  if (f.length < cfg.minTotal) return { ok: false, n: f.length, perlu: cfg.minTotal };
  const m = sum(f) / f.length, sd = Math.sqrt(sum(f.map(x => (x - m) ** 2)) / (f.length - 1));
  const w = f.slice(-cfg.n), mw = sum(w) / w.length, z = sd > 0 ? (mw - m) / (sd / Math.sqrt(w.length)) : 0;
  return { ok: true, n: f.length, w: w.length, last: mw, all: m, z, melemah: z <= cfg.z };
}

// ---------- Rakit semuanya ----------
export async function catatanMesin({ C, ENG, JALL, out, now, btc, catatanFile = 'data/catatan.json' }) {
  const ids = Object.keys(ENG), cfg = merge(C.catatan, ids), W = [], net = r => {
    const e = +r.entry, s = +r.sl; return +r.R - (C.costPct / 100) / (Math.abs(e - s) / e);
  };
  const res = { cfg, ids, rem: {}, drift: {}, progres: {}, longSemua: {}, btc: null, pasca: null, seleksi: {}, manual: [] };

  // (1) rem darurat + (3b) tren terkini, per mesin
  for (const id of ids) {
    const rc = remCfg(cfg, id), r = res.rem[id] = { ...remDarurat(ENG[id], rc, net, now), batas: { slBeruntun: rc.slBeruntun, jendela: rc.jendela, ddR: rc.ddR, jedaHari: rc.jedaHari } };
    const d = res.drift[id] = drift(ENG[id], cfg.drift, net);
    if (d.ok && d.melemah && cfg.rem.mesin.includes(id)) W.push({ lvl: 'kuning', e: id, t: `Tren melemah: R/trade ${d.w} trade terakhir ${f2(d.last)} vs seluruh riwayat ${f2(d.all)} (z ${f2(d.z)})`, aksi: 'Diagnostik; belum tentu rezim berganti. Cek fase BTC dan arah (LONG/SHORT) sebelum menyimpulkan' });
    if (!r.ok || !cfg.rem.mesin.includes(id)) continue;
    if (r.status === 'JEDA') W.push({ lvl: 'merah', e: id, t: `REM DARURAT: ${r.pemicu.join('; ')}. Trade terakhir ${r.terakhir.aset} ${r.terakhir.arah} ${r.terakhir.hasil} (${r.terakhir.tgl})`, aksi: `Jangan buka posisi uang nyata dari ${id} sampai ${r.jedaSampai} (dapat lepas lebih awal bila tidak ada lagi pemicu yang terpenuhi). Forward test paper tetap jalan; mesin tidak diubah` });
    else if (r.status === 'TINJAU') W.push({ lvl: 'kuning', e: id, t: `Masa jeda rem darurat selesai (${r.pemicu.join('; ')})`, aksi: 'Tinjau manual; bila lanjut, mulai dengan risiko separuh' });
    else if (r.status === 'WASPADA') W.push({ lvl: 'kuning', e: id, t: `Waspada: ${r.streak} SL beruntun, R ${r.nJendela} trade terakhir ${f2(r.dd)}`, aksi: `Batas rem darurat ${id}: ${rc.slBeruntun} SL beruntun atau ${rc.ddR}R dalam ${rc.jendela} trade terakhir` });
  }

  // (2) fase BTC + ujian pasca-balik (LONG per mesin)
  let k = null;
  try { k = btc || await ambilBtc(); } catch (x) { W.push({ lvl: 'kuning', e: 'catatan', t: 'Fase BTC tidak terambil: ' + x.message, aksi: 'Cek akses Binance dari Actions' }); }
  const fb = res.btc = faseBtc(k, cfg.uji.konfirmasiHari);
  const longDari = (id, tgl) => {
    const rows = (ENG[id] || []).filter(r => r.arah === 'LONG' && (!tgl || r.waktu.slice(0, 10) >= tgl)), f = rows.filter(fin);
    return { sinyal: rows.length, terisi: f.length, r: f.length ? sum(f.map(net)) / f.length : null };
  };
  for (const id of ids) res.longSemua[id] = longDari(id);
  if (fb) {
    if (fb.terkonfirmasiNaik) {
      const per = {}; for (const id of cfg.uji.mesin) per[id] = { ...longDari(id, fb.mulaiUji), siap: false };
      for (const id of cfg.uji.mesin) per[id].siap = per[id].terisi >= cfg.uji.minLong;
      res.pasca = { mulai: fb.mulaiUji, minLong: cfg.uji.minLong, per };
      W.push({ lvl: 'kuning', e: 'pasar', t: `BTC tren NAIK sejak ${fb.sejak} (${fb.hari} hari): ujian rezim dimulai. LONG terisi sejak itu: ${cfg.uji.mesin.map(id => `${id} ${per[id].terisi}`).join(', ')} (angka R dibaca bila >= ${cfg.uji.minLong} per mesin)`, aksi: 'Catat di data/catatan.json; jangan ubah mesin. Bandingkan LONG antar mesin di bagian Catatan' });
    } else if (fb.fase === 'TIDAK JELAS' && fb.sebelum === -1) {
      W.push({ lvl: 'info', e: 'pasar', t: `Tren turun BTC mereda sejak ${fb.sejak} (tidak jelas ${fb.hari} hari): rezim bisa berganti`, aksi: 'Pantau; ujian pasca-balik dimulai bila BTC naik >= ' + cfg.uji.konfirmasiHari + ' hari berturut-turut' });
    }
  }

  // (3) nilai-tambah seleksi vs pembanding (tn) untuk mesin yang menyeleksi sinyal
  const base = ENG[cfg.uji.pembanding];
  if (base) for (const id of ids) {
    if (id === cfg.uji.pembanding) continue;
    const g = res.seleksi[id] = ujiSeleksi(base, ENG[id], C.commonStart, net);
    // Selaras dengan kunci protokol mesin: angka dipilih vs tidak dipilih disembunyikan sampai gerbang resmi (150 trade + 20 minggu) terpenuhi.
    const siap = !!(out.engines.find(e => e.id === id)?.resmi?.ready);
    if (cfg.uji.sembunyiAngka && !siap) {
      g.disembunyikan = true;
      for (const a of ['SHORT', 'LONG']) { g[a].lolos.r = null; g[a].ditolak.r = null; }
      continue;
    }
    for (const a of ['SHORT', 'LONG']) {
      const x = g[a];
      if (x.lolos.n >= cfg.uji.minGrup && x.ditolak.n >= cfg.uji.minGrup && x.lolos.r < x.ditolak.r - 0.2)
        W.push({ lvl: 'kuning', e: id, t: `Seleksi ${id} belum menambah nilai pada arah ${a}: dipilih ${f2(x.lolos.r)}R (n=${x.lolos.n}) vs tidak dipilih ${f2(x.ditolak.r)}R (n=${x.ditolak.n}), hasil ${cfg.uji.pembanding} sebagai tolok ukur`, aksi: 'Hanya diagnostik; catat untuk desain protokol berikutnya, mesin tidak diubah' });
    }
  }

  // (4) progres gerbang protokol per mesin
  for (const e of out.engines) if (e.resmi) {
    const r = e.resmi, p = e.proy;
    res.progres[e.id] = { terisi: r.terisi, minTrades: out.cfg.minTrades, minggu: r.minggu, minWeeks: out.cfg.minWeeks, tgl20: p ? p.tgl : null, tgl150: p ? p.tgl150 : null, ready: r.ready };
  }

  // (5) catatan manual
  try {
    const m = JSON.parse(fs.readFileSync(catatanFile, 'utf8'));
    res.manual = (Array.isArray(m) ? m : []).filter(x => x && x.tgl && x.teks).sort((a, b) => a.tgl < b.tgl ? 1 : -1).slice(0, 8);
  } catch { /* file opsional */ }

  // markdown untuk laporan Claude
  let md = '\n## Catatan & pengaman per mesin (tidak mengubah mesin)\n';
  for (const id of ids) {
    const r = res.rem[id], p = res.progres[id], d = res.drift[id], b = r.batas;
    md += `- ${id}: ` + (p ? `progres terisi ${p.terisi}/${p.minTrades}, minggu ${p.minggu}/${p.minWeeks}${p.terisi >= p.minTrades ? ', target trade sudah tercapai' : p.tgl150 ? ', 150 trade sekitar ' + p.tgl150 : ''}, evaluasi ${p.ready ? 'BOLEH' : 'BELUM boleh'}; ` : '')
      + (r.ok ? `rem darurat ${r.status} (${r.streak} SL beruntun; R ${r.nJendela} trade terakhir ${f2(r.dd)}; batas ${b.slBeruntun} SL beruntun atau ${b.ddR}R/${b.jendela} trade${r.pemicu.length ? '; pemicu: ' + r.pemicu.join(', ') + '; jeda sampai ' + r.jedaSampai : ''})` : 'rem darurat: belum ada trade selesai')
      + (d.ok ? `; tren ${d.w} trade terakhir ${f2(d.last)}R vs semua ${f2(d.all)}R (z ${f2(d.z)})` : `; tren: belum cukup (${d.n}/${d.perlu} trade)`)
      + `; LONG sepanjang waktu ${res.longSemua[id].sinyal} sinyal/${res.longSemua[id].terisi} terisi\n`;
  }
  md += fb ? `- Fase BTC (close>EMA20>EMA50 = naik): ${fb.fase} sejak ${fb.sejak} (${fb.hari} hari); harga ${fb.px.toFixed(0)}, EMA20 ${fb.e20.toFixed(0)}, EMA50 ${fb.e50.toFixed(0)}\n` : '- Fase BTC: tidak tersedia\n';
  if (res.pasca) md += `- Ujian pasca-balik sejak ${res.pasca.mulai}: ` + cfg.uji.mesin.map(id => { const x = res.pasca.per[id]; return `${id} LONG ${x.terisi}/${cfg.uji.minLong} terisi${x.siap ? ', R/trade ' + f2(x.r) : ' (angka belum ditampilkan)'}`; }).join(' | ') + '\n';
  for (const [id, g] of Object.entries(res.seleksi)) for (const a of ['SHORT', 'LONG']) { const x = g[a]; md += `- Seleksi ${id} arah ${a} (tolok ukur ${cfg.uji.pembanding}): dipilih n=${x.lolos.n}${g.disembunyikan ? ' | tidak dipilih n=' + x.ditolak.n + ' (angka R disembunyikan sampai gerbang protokol terpenuhi)' : ' R/trade ' + f2(x.lolos.r) + ' | tidak dipilih n=' + x.ditolak.n + ' R/trade ' + f2(x.ditolak.r)}${g.disembunyikan ? '' : (Math.min(x.lolos.n, x.ditolak.n) < cfg.uji.minGrup ? ' (n<' + cfg.uji.minGrup + ', belum bermakna)' : '')}; pencocokan ${g.cocok}/${g.total} baris ${id}\n`; }
  for (const m of res.manual) md += `- Catatan ${m.tgl}${m.mesin ? ' [' + m.mesin + ']' : ''}: ${m.teks}\n`;
  md += '- Catatan: ambang adalah hipotesis yang didaftarkan di muka; ambang tn/tnv2c2 dikalibrasi dari riwayat sendiri (in-sample), jadi baru bermakna untuk data BARU. Rem darurat adalah aturan untuk uang nyata, bukan perubahan mesin. Uji seleksi memakai hasil baris tn sebagai tolok ukur sehingga hanya keputusan seleksi yang berbeda; tetap dipengaruhi rezim pasar dan sampel kecil.\n';
  return { out: res, warnings: W, md };
}
export const catatanTnv2 = catatanMesin; // nama lama, agar build.mjs tidak perlu diubah
