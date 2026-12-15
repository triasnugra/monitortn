// Corong penolakan: MENGAPA sebuah mesin tidak menghasilkan sinyal. Hanya membaca log mesin; TIDAK mengubah mesin
// dan TIDAK menghitung hasil trade per alasan (supaya tidak melanggar kunci evaluasi protokol tnv2).
// Tiga bentuk log:
//   funnel : tnv2c2 data/funnel.json (per hari: dipindai, ditolak{alasan:n}, kandidat, dicatat)
//   gate   : tnv2 data/gate-log.json (per kandidat v1: LOLOS/TOLAK + daftar alasan) + data/sesi.json
//   sesi   : tn data/sesi.json (kandidat, lolos, dan bila tersedia pra{...} dari patch jurnal.mjs)
// Satu kandidat bisa punya BEBERAPA alasan, jadi persentase antar-alasan tidak berjumlah 100%.
import fs from 'node:fs';

export const LABEL = {
  // tnv2c2 (label mengikuti peta alasan di kode mesin)
  'tanpa-pemicu': 'tidak ada pemicu', 'data-tidak-valid': 'data kline tidak valid', 'sl-lebar': 'SL melebihi batas',
  'usang-umur': 'pemicu sudah terlalu lama', 'usang-tp-tercapai': 'harga sudah mencapai TP sejak pemicu',
  'usang-sl-tertembus': 'SL sudah tertembus sejak pemicu', 'usang-sudah-berjalan': 'entry sudah tersentuh dan harga sudah berjalan 1R',
  'jauh-dari-entry': 'harga terlalu jauh dari entry', 'melawan-btc': 'melawan tren BTC (weekly dan daily)',
  'btc-momentum-lawan': 'BTC bergerak tajam melawan arah setup', 'likuiditas-rendah': 'likuiditas terlalu rendah',
  'ruang-target-sempit': 'ruang menuju target range sempit', 'skor-rendah': 'skor kualitas di bawah minimum',
  'duplikat-aktif': 'setup yang sama masih aktif', 'cooldown-sl': 'koin baru kena SL (jeda)',
  'klaster-pasar': 'klaster searah, hanya terbaik yang diambil', 'batas-portofolio': 'melewati batas sinyal per hari',
  // tnv2 (gerbang v2)
  VOLUME_TIPIS: 'volume dolar tipis', ENTRY_TERLALU_JAUH: 'entry terlalu jauh dari harga',
  SETUP_BASI_TP_SUDAH_TERSENTUH: 'setup basi: TP sudah tersentuh', TRIGGER_BASI: 'trigger sudah terlalu lama',
  MELAWAN_BTC: 'melawan tren BTC', MELAWAN_TREN_TANPA_KONFLUENSI: 'melawan tren harian tanpa konfluensi trigger',
  DI_LUAR_BATAS_HARIAN: 'melewati batas sinyal per hari/sisi',
  // tn dan pra-gerbang (patch jurnal.mjs)
  'tanpa-sinyal': 'tidak ada sinyal (belum ada pemicu)', 'data-gagal': 'data koin gagal dipindai',
};
// Alasan di tahap sesudah gerbang (mengurangi kandidat lolos menjadi dicatat), dipisah dari alasan penolakan setup
export const TAHAP_AKHIR = new Set(['klaster-pasar', 'batas-portofolio', 'duplikat-aktif', 'cooldown-sl']);
export const DEFC = { hariKosong: 3, hariKosongKuning: 7, jendelaPendek: 7, jendelaMenengah: 14, top: 8 };
const DAY = 864e5, num = x => Number.isFinite(+x) ? +x : 0, add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const sum = a => a.reduce((x, y) => x + y, 0), d10 = t => new Date(t).toISOString().slice(0, 10);

// ---------- parser ----------
export function parseFunnel(arr) {
  return (Array.isArray(arr) ? arr : []).filter(x => x && x.d).map(x => {
    const dt = x.ditolak || {}, pre = {}, post = {};
    for (const [k, v] of Object.entries(dt)) { if (k === 'tanpa-pemicu' || k === 'data-tidak-valid') continue; (TAHAP_AKHIR.has(k) ? post : pre)[k] = num(v); }
    const dip = num(x.dipindai), tp = num(dt['tanpa-pemicu']), dv = num(dt['data-tidak-valid']), kand = num(x.kandidat);
    const bertrigger = Math.max(0, dip - tp - dv);
    return { d: x.d, dipindai: dip, tanpaPemicu: tp, dataTidakValid: dv, bertrigger, ditolakSetup: Math.max(0, bertrigger - kand),
      lolosGerbang: kand, dicatat: num(x.dicatat), pre, post, btc: x.btc || null, proteksi: x.proteksi || null,
      sinyal: num(x.dicatat), alasanHari: { ...pre } };
  }).sort((a, b) => a.d < b.d ? -1 : 1);
}
export function parseGate(gate, sesi) {
  const by = {};
  for (const r of Array.isArray(gate) ? gate : []) {
    if (!r || !r.d) continue;
    const e = by[r.d] ??= { d: r.d, kandidat: 0, lolos: 0, ditolak: 0, alasan: {}, arah: { LONG: {}, SHORT: {} } };
    e.kandidat++;
    if (r.v2 === 'LOLOS') e.lolos++;
    else { e.ditolak++; for (const a of r.alasan || []) { add(e.alasan, a); if (e.arah[r.arah]) add(e.arah[r.arah], a); } }
  }
  const ses = parseSesi(sesi);
  for (const s of ses) if (!by[s.d]) by[s.d] = { d: s.d, kandidat: s.kandidat, lolos: s.lolos, ditolak: Math.max(0, s.kandidat - s.lolos), alasan: {}, arah: { LONG: {}, SHORT: {} } };
  const days = Object.values(by).sort((a, b) => a.d < b.d ? -1 : 1);
  const pra = Object.fromEntries(ses.filter(s => s.pra).map(s => [s.d, s.pra]));
  for (const e of days) { e.sinyal = e.lolos; e.alasanHari = e.alasan; e.pra = pra[e.d] || null; }
  return days;
}
export function parseSesi(arr) {
  return (Array.isArray(arr) ? arr : []).filter(x => x && x.d).map(x => ({ d: x.d, utc: x.utc || null, kandidat: num(x.kandidat), lolos: num(x.lolos),
    pra: x.pra && typeof x.pra === 'object' ? x.pra : null })).sort((a, b) => a.d < b.d ? -1 : 1);
}
export function parseSesiTn(arr) {
  return parseSesi(arr).map(s => {
    const p = s.pra, alasan = {};
    if (p) { for (const [k, v] of Object.entries({ 'tanpa-sinyal': p.tanpa_sinyal, 'sl-lebar': p.sl_lebar, 'data-gagal': p.data_gagal })) if (num(v) > 0) alasan[k] = num(v); }
    const dip = p ? num(p.dipindai) : s.kandidat;
    return { d: s.d, kandidat: s.kandidat, lolos: s.lolos, ditolak: Math.max(0, (p ? dip : s.kandidat) - s.lolos), alasan, adaAlasan: !!p, dipindai: dip, sinyal: s.lolos, alasanHari: alasan };
  });
}

// ---------- ringkasan ----------
const potong = (days, dari) => days.filter(x => x.d >= dari);
// pembilang = jumlah kemunculan alasan; penyebut = jumlah item yang bisa ditolak pada jendela itu
function prev(days, getAl, getDen) {
  const c = {}; let den = 0;
  for (const x of days) { for (const [k, v] of Object.entries(getAl(x))) add(c, k, v); den += getDen(x); }
  return { c, den };
}
export function ringkasAlasan(days, today, cfg, getAl, getDen) {
  const w = n => d10(Date.parse(today) - (n - 1) * DAY);
  const all = prev(days, getAl, getDen), m = prev(potong(days, w(cfg.jendelaMenengah)), getAl, getDen), s = prev(potong(days, w(cfg.jendelaPendek)), getAl, getDen);
  const kodes = [...new Set([...Object.keys(all.c), ...Object.keys(m.c), ...Object.keys(s.c)])];
  const p = (x, k) => ({ n: x.c[k] || 0, pct: x.den ? (x.c[k] || 0) / x.den : null });
  return kodes.map(k => { const a = p(all, k), b = p(m, k), c = p(s, k);
    return { kode: k, label: LABEL[k] || k, all: a, d14: b, d7: c, delta: (c.pct != null && a.pct != null) ? c.pct - a.pct : null }; })
    .sort((x, y) => (y.d14.n - x.d14.n) || (y.all.n - x.all.n)).slice(0, cfg.top * 2);
}
// Deretan hari TERAKHIR tanpa sinyal tercatat + alasan yang dominan pada hari-hari itu
export function deretKosong(days, getAl, getDen) {
  let i = days.length; while (i > 0 && days[i - 1].sinyal === 0) i--;
  const seg = days.slice(i); if (!seg.length) return { n: 0 };
  const p = prev(seg, getAl, getDen);
  return { n: seg.length, sejak: seg[0].d, sampai: seg.at(-1).d, den: p.den,
    alasan: Object.entries(p.c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => ({ kode: k, label: LABEL[k] || k, n, pct: p.den ? n / p.den : null })) };
}
const topHari = al => Object.entries(al || {}).sort((a, b) => b[1] - a[1])[0] || null;

export function bangunCorong(jenis, data, today, cfgIn) {
  const cfg = { ...DEFC, ...(cfgIn || {}) };
  let days, getAl, getDen, extra = {};
  if (jenis === 'funnel') {
    days = parseFunnel(data.file); getAl = x => x.pre; getDen = x => x.ditolakSetup;
    const tahap = ds => ({ hari: ds.length, dipindai: sum(ds.map(x => x.dipindai)), tanpaPemicu: sum(ds.map(x => x.tanpaPemicu)), dataTidakValid: sum(ds.map(x => x.dataTidakValid)),
      bertrigger: sum(ds.map(x => x.bertrigger)), ditolakSetup: sum(ds.map(x => x.ditolakSetup)), lolosGerbang: sum(ds.map(x => x.lolosGerbang)), dicatat: sum(ds.map(x => x.dicatat)) });
    extra.tahap = { semua: tahap(days), d14: tahap(potong(days, d10(Date.parse(today) - (cfg.jendelaMenengah - 1) * DAY))), d7: tahap(potong(days, d10(Date.parse(today) - (cfg.jendelaPendek - 1) * DAY))) };
    extra.akhir = ringkasAlasan(days, today, cfg, x => x.post, x => x.lolosGerbang).slice(0, 4);
    const r14 = potong(days, d10(Date.parse(today) - (cfg.jendelaMenengah - 1) * DAY)).filter(x => x.btc);
    extra.btcLong = { hari: r14.length, terblokir: r14.filter(x => x.btc.tr === -1 && x.btc.td === -1).length };
  } else if (jenis === 'gate') {
    days = parseGate(data.file, data.sesi); getAl = x => x.alasan; getDen = x => x.ditolak;
    const tahap = ds => ({ hari: ds.length, kandidat: sum(ds.map(x => x.kandidat)), ditolak: sum(ds.map(x => x.ditolak)), lolos: sum(ds.map(x => x.lolos)) });
    extra.tahap = { semua: tahap(days), d14: tahap(potong(days, d10(Date.parse(today) - (cfg.jendelaMenengah - 1) * DAY))), d7: tahap(potong(days, d10(Date.parse(today) - (cfg.jendelaPendek - 1) * DAY))) };
    const d14 = potong(days, d10(Date.parse(today) - (cfg.jendelaMenengah - 1) * DAY)), ar = { LONG: {}, SHORT: {} };
    for (const x of d14) for (const a of ['LONG', 'SHORT']) for (const [k, v] of Object.entries(x.arah[a])) add(ar[a], k, v);
    extra.arah14 = ar;
    extra.pra = praRingkas(days.filter(x => x.pra).map(x => ({ d: x.d, ...x.pra })));
  } else {
    days = parseSesiTn(data.sesi); getAl = x => x.alasanHari; getDen = x => x.ditolak;
    const ada = days.filter(x => x.adaAlasan);
    extra.adaAlasan = ada.length; extra.tanpaAlasan = days.length - ada.length;
    const tahap = ds => ({ hari: ds.length, dipindai: sum(ds.map(x => x.dipindai)), lolos: sum(ds.map(x => x.lolos)), kandidat: sum(ds.map(x => x.kandidat)) });
    extra.tahap = { semua: tahap(days), d14: tahap(potong(days, d10(Date.parse(today) - (cfg.jendelaMenengah - 1) * DAY))), d7: tahap(potong(days, d10(Date.parse(today) - (cfg.jendelaPendek - 1) * DAY))) };
    // alasan hanya dihitung dari hari yang punya log alasan (hari lama hanya punya kandidat/lolos)
    getAl = x => x.adaAlasan ? x.alasanHari : {}; getDen = x => x.adaAlasan ? x.ditolak : 0;
  }
  const alasan = ringkasAlasan(days, today, cfg, getAl, getDen).slice(0, cfg.top);
  const harian = days.slice(-cfg.jendelaMenengah).map(x => { const t = topHari(getAl(x));
    return { d: x.d, sinyal: x.sinyal, kandidat: x.kandidat ?? x.lolosGerbang ?? null, dipindai: x.dipindai ?? null,
      top: t ? { kode: t[0], label: LABEL[t[0]] || t[0], n: t[1] } : null, btc: x.btc || null }; });
  return { jenis, hari: days.length, dari: days[0]?.d || null, sampai: days.at(-1)?.d || null, alasan, harian,
    kosong: deretKosong(days, getAl, getDen), ...extra };
}
function praRingkas(rows) {
  if (!rows.length) return null;
  const k = { dipindai: 0, data_gagal: 0, tanpa_sinyal: 0, sl_lebar: 0 };
  for (const r of rows) for (const x of Object.keys(k)) k[x] += num(r[x]);
  return { hari: rows.length, ...k };
}

// ---------- muat dari repo mesin ----------
async function ambil(e, file, { LOCAL, TOK, owner }) {
  try {
    if (LOCAL) { const p = `${LOCAL}/${e.repo}-main/data/${file}`; return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; }
    const r = await fetch(`https://raw.githubusercontent.com/${owner}/${e.repo}/main/data/${file}`, { headers: TOK ? { Authorization: 'token ' + TOK } : {}, signal: AbortSignal.timeout(10000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// ---------- rakit untuk halaman, laporan, dan peringatan ----------
export async function corongMesin({ C, now, LOCAL, TOK, muat = ambil }) {
  const cfg = { ...DEFC, ...(C.corong || {}) }, today = d10(now), W = [], out = { cfg, mesin: {} };
  for (const e of C.engines) {
    const cc = e.corong; if (!cc) continue;
    const file = cc.file ? await muat(e, cc.file, { LOCAL, TOK, owner: C.owner }) : null;
    const sesi = cc.sesi ? await muat(e, cc.sesi, { LOCAL, TOK, owner: C.owner }) : null;
    if (!(cc.jenis === 'sesi' ? sesi : file)) { W.push({ lvl: 'info', e: e.id, t: `Log penolakan ${cc.file || cc.sesi} tidak terbaca dari repo ${e.repo}`, aksi: 'Cek apakah file ada di folder data repo mesin' }); continue; }
    const r = out.mesin[e.id] = bangunCorong(cc.jenis, { file, sesi }, today, cfg);
    r.nama = e.nama || e.id;
    const k = r.kosong;
    if (k.n >= cfg.hariKosong) {
      const al = (k.alasan || []).map(a => `${a.label} (${a.pct == null ? '-' : Math.round(100 * a.pct) + '%'})`).join('; ');
      W.push({ lvl: k.n >= cfg.hariKosongKuning ? 'kuning' : 'info', e: e.id, t: `${k.n} hari berturut-turut tanpa sinyal tercatat (${k.sejak} s/d ${k.sampai}).${al ? ' Alasan dominan: ' + al : ' Log alasan belum tersedia untuk hari-hari ini'}`, aksi: 'Informasi: kondisi pasar/filter, bukan tanda mesin rusak. Pastikan sesi harian tidak terlewat' });
    }
    if (r.btcLong && r.btcLong.hari >= 7 && r.btcLong.terblokir / r.btcLong.hari >= .8)
      W.push({ lvl: 'info', e: e.id, t: `BTC turun di weekly dan daily pada ${r.btcLong.terblokir} dari ${r.btcLong.hari} hari terakhir: LONG altcoin ditolak keras oleh gerbang BTC`, aksi: 'Perilaku yang dirancang; LONG baru lolos setelah BTC tidak lagi turun di kedua timeframe' });
  }
  let md = '\n## Corong penolakan (mengapa tidak ada sinyal)\n';
  const pc = x => x == null ? '-' : Math.round(100 * x) + '%';
  for (const [id, r] of Object.entries(out.mesin)) {
    md += `- ${id} (${r.jenis}, ${r.hari} hari ${r.dari || '-'} s/d ${r.sampai || '-'}): `;
    const t = r.tahap?.d14;
    if (t) md += r.jenis === 'funnel' ? `14 hari: dipindai ${t.dipindai}, tanpa pemicu ${t.tanpaPemicu}, bertrigger ${t.bertrigger}, ditolak setup ${t.ditolakSetup}, lolos gerbang ${t.lolosGerbang}, dicatat ${t.dicatat}; ` : r.jenis === 'gate' ? `14 hari: kandidat ${t.kandidat}, ditolak ${t.ditolak}, lolos ${t.lolos}; ` : `14 hari: kandidat ${t.kandidat}, lolos ${t.lolos}; `;
    md += r.alasan.length ? 'alasan (14 hari / 7 hari / semua): ' + r.alasan.slice(0, 5).map(a => `${a.label} ${pc(a.d14.pct)}/${pc(a.d7.pct)}/${pc(a.all.pct)}`).join('; ') : (r.jenis === 'sesi' ? 'log alasan belum ada (butuh patch scripts/jurnal.mjs di repo mesin)' : 'tidak ada alasan tercatat');
    if (r.kosong.n) md += `; ${r.kosong.n} hari terakhir tanpa sinyal`;
    md += '\n';
  }
  md += '- Catatan: satu kandidat bisa punya beberapa alasan, jadi persentase tidak berjumlah 100%. Penyebut: setup bertrigger yang ditolak (tnv2c2), kandidat yang ditolak gerbang (tnv2), kandidat yang tidak lolos (tn). Tidak ada hasil trade per alasan di sini, sengaja, agar kunci evaluasi protokol tidak ditembus.\n';
  return { out, warnings: W, md };
}
