import test from 'node:test';
import assert from 'node:assert/strict';
import { unik, remDarurat, faseBtc, ujiSeleksi, drift, catatanMesin, merge } from '../scripts/catatan.mjs';

const NOW = Date.parse('2026-12-15T12:00:00Z');
const net = r => +r.R;                       // tanpa biaya, agar angka uji mudah dibaca
let seq = 0;
const row = (hasil, R, extra = {}) => { seq++; return { aset: 'C' + seq, arah: 'SHORT', entry: 100 + seq, sl: 110 + seq, tp: 80 + seq, hasil, R,
  waktu: `2026-12-${String(1 + (seq % 9)).padStart(2, '0')} 06:00 UTC`, tx: Date.parse('2026-12-01T00:00:00Z') + seq * 36e5, ...extra }; };
const cfg = { slBeruntun: 3, jendela: 8, ddR: -4, jedaHari: 7 };

test('unik: baris dengan level sama dihitung satu trade', () => {
  const a = row('SL', -1), b = { ...a, waktu: '2026-12-09 06:00 UTC' };
  assert.equal(unik([a, b]).length, 1);
});

test('remDarurat: 3 SL beruntun memicu JEDA, TP memutus rantai, masa jeda berakhir menjadi TINJAU', () => {
  const t = [row('TP', 2), row('SL', -1), row('SL', -1), row('SL', -1)];
  const r = remDarurat(t, cfg, net, Date.parse('2026-12-02T06:00:00Z'));
  assert.equal(r.streak, 3); assert.equal(r.status, 'JEDA'); assert.ok(r.jedaSampai);
  const r2 = remDarurat([...t, row('TP', 2)], cfg, net, NOW);
  assert.equal(r2.streak, 0); assert.notEqual(r2.status, 'JEDA');
  assert.equal(remDarurat(t, cfg, net, NOW + 30 * 864e5).status, 'TINJAU');
});

test('remDarurat: dua SL beruntun = WASPADA; tanpa data = BELUM ADA DATA', () => {
  assert.equal(remDarurat([row('TP', 1), row('SL', -1), row('SL', -1)], cfg, net, NOW).status, 'WASPADA');
  assert.equal(remDarurat([], cfg, net, NOW).status, 'BELUM ADA DATA');
});

test('faseBtc: turun lalu naik dikenali, konfirmasi butuh beberapa hari', () => {
  const mk = (fn, n) => Array.from({ length: n }, (_, i) => ({ t: Date.parse('2026-06-01') + i * 864e5, c: fn(i) }));
  assert.equal(faseBtc(mk(i => 90000 - i * 200, 120)).fase, 'TURUN');
  const naik = faseBtc(mk(i => i < 100 ? 70000 - i * 200 : 50000 + (i - 100) * 900, 130), 3);
  assert.equal(naik.fase, 'NAIK'); assert.equal(naik.terkonfirmasiNaik, true); assert.equal(naik.sebelum, -1);
  assert.equal(faseBtc(mk(() => 1, 10)), null);
});

test('ujiSeleksi: pemisahan dipilih vs tidak dipilih per arah memakai hasil tolok ukur', () => {
  const b = (aset, arah, R) => ({ aset, arah, entry: 100, sl: 110, tp: 80, hasil: R > 0 ? 'TP' : 'SL', R, waktu: '2026-12-02 06:00 UTC' });
  const base = [b('A', 'SHORT', 2), b('B', 'SHORT', -1), b('C', 'LONG', -1)];
  const eng = [{ aset: 'A', arah: 'SHORT', waktu: '2026-12-02 06:00 UTC' }];
  const g = ujiSeleksi(base, eng, '2026-10-29', net);
  assert.equal(g.SHORT.lolos.n, 1); assert.equal(g.SHORT.lolos.r, 2);
  assert.equal(g.SHORT.ditolak.n, 1); assert.equal(g.SHORT.ditolak.r, -1);
  assert.equal(g.LONG.ditolak.n, 1); assert.equal(g.cocok, 1);
});

test('drift: butuh sampel minimum; melemah bila rata-rata terakhir jauh di bawah riwayat', () => {
  const baik = Array.from({ length: 60 }, () => row('TP', 1)), buruk = Array.from({ length: 30 }, () => row('SL', -1));
  const c = { n: 30, minTotal: 60, z: -2 };
  assert.equal(drift(baik.slice(0, 10), c, net).ok, false);
  const d = drift([...baik, ...buruk], c, net);
  assert.equal(d.ok, true); assert.equal(d.melemah, true);
});

test('catatanMesin: angka seleksi disembunyikan sampai gerbang siap, tampil bila sembunyiAngka=false', async () => {
  const mkB = (aset, arah, R) => ({ aset, arah, entry: 100, sl: 110, tp: 80, hasil: R > 0 ? 'TP' : 'SL', R, waktu: '2026-12-02 06:00 UTC', tx: 1 });
  const ENG = { tn: [mkB('A', 'SHORT', 2), mkB('B', 'SHORT', -1)], tnv2: [{ ...mkB('A', 'SHORT', 2), id: 'x' }] };
  const btc = Array.from({ length: 120 }, (_, i) => ({ t: Date.parse('2026-08-01') + i * 864e5, c: 90000 - i * 200 }));
  const baseC = { costPct: 0, commonStart: '2026-10-29', owner: 'x', engines: [{ id: 'tn', agen: 'A' }, { id: 'tnv2', agen: 'B' }], catatan: {} };
  const out = { cfg: { minTrades: 150, minWeeks: 20 }, engines: [{ id: 'tn' }, { id: 'tnv2', resmi: { ready: false, terisi: 1, minggu: 1 } }] };
  const r1 = await catatanMesin({ C: baseC, ENG, JALL: {}, out, now: NOW, btc, catatanFile: '/tidak/ada.json' });
  assert.equal(r1.out.seleksi.tnv2.disembunyikan, true);
  assert.equal(r1.out.seleksi.tnv2.SHORT.lolos.r, null); assert.equal(r1.out.seleksi.tnv2.SHORT.lolos.n, 1);
  assert.ok(!/R\/trade 2\.00/.test(r1.md));
  const C2 = { ...baseC, catatan: { uji: { sembunyiAngka: false } } };
  const r2 = await catatanMesin({ C: C2, ENG, JALL: {}, out, now: NOW, btc, catatanFile: '/tidak/ada.json' });
  assert.equal(r2.out.seleksi.tnv2.SHORT.lolos.r, 2);
  assert.equal(merge({ rem: { mesin: 'tn' } }, ['tn', 'tnv2']).rem.mesin[0], 'tn');
});
