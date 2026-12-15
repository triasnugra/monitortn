import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFunnel, parseGate, parseSesiTn, ringkasAlasan, deretKosong, bangunCorong, corongMesin, DEFC } from '../scripts/corong.mjs';

const FUN = [
  { d: '2026-12-10', dipindai: 37, kandidat: 0, dicatat: 0, ditolak: { 'tanpa-pemicu': 20, 'data-tidak-valid': 2, 'jauh-dari-entry': 10, 'skor-rendah': 5 }, btc: { tr: -1, td: -1, ret3d: -2 } },
  { d: '2026-12-11', dipindai: 37, kandidat: 5, dicatat: 2, ditolak: { 'tanpa-pemicu': 10, 'data-tidak-valid': 2, 'jauh-dari-entry': 15, 'melawan-btc': 4, 'klaster-pasar': 2, 'duplikat-aktif': 1 }, btc: { tr: -1, td: 0, ret3d: 1 } },
];

test('funnel: tanpa pemicu dan data tidak valid dipisah dari alasan setup; alasan tahap akhir dipisah', () => {
  const [a, b] = parseFunnel(FUN);
  assert.equal(a.bertrigger, 15);            // 37 - 20 - 2
  assert.equal(a.ditolakSetup, 15);          // 15 - 0 kandidat
  assert.deepEqual(a.pre, { 'jauh-dari-entry': 10, 'skor-rendah': 5 });
  assert.equal(b.bertrigger, 25);
  assert.equal(b.ditolakSetup, 20);          // 25 - 5 kandidat
  assert.deepEqual(b.post, { 'klaster-pasar': 2, 'duplikat-aktif': 1 });
  assert.equal(b.pre['klaster-pasar'], undefined);
});

test('funnel: data rusak tidak membuat NaN atau angka negatif', () => {
  const [x] = parseFunnel([{ d: '2026-12-01', dipindai: 'x', ditolak: { 'tanpa-pemicu': 99 }, kandidat: 7 }]);
  assert.equal(x.dipindai, 0); assert.equal(x.bertrigger, 0); assert.equal(x.ditolakSetup, 0);
  assert.deepEqual(parseFunnel(null), []);
});

test('gate: baris gate-log dan sesi digabung per hari', () => {
  const gate = [
    { d: '2026-12-01', aset: 'A', arah: 'SHORT', v2: 'TOLAK', alasan: ['MELAWAN_BTC', 'VOLUME_TIPIS'] },
    { d: '2026-12-01', aset: 'B', arah: 'LONG', v2: 'LOLOS', alasan: [] },
  ];
  const sesi = [{ d: '2026-12-01', kandidat: 2, lolos: 1 }, { d: '2026-12-02', kandidat: 4, lolos: 0, pra: { dipindai: 10, tanpa_sinyal: 5, sl_lebar: 1, data_gagal: 0 } }];
  const d = parseGate(gate, sesi);
  assert.equal(d.length, 2);
  assert.equal(d[0].ditolak, 1); assert.equal(d[0].lolos, 1); assert.equal(d[0].alasan.MELAWAN_BTC, 1);
  assert.equal(d[0].arah.SHORT.VOLUME_TIPIS, 1);
  assert.equal(d[1].ditolak, 4);             // hari tanpa baris gate-log memakai angka sesi
  assert.equal(d[1].pra.tanpa_sinyal, 5);
});

test('tn: hari tanpa log alasan tidak ikut penyebut', () => {
  const d = parseSesiTn([{ d: '2026-12-01', kandidat: 10, lolos: 8 }, { d: '2026-12-02', kandidat: 9, lolos: 5, pra: { dipindai: 10, data_gagal: 1, tanpa_sinyal: 3, sl_lebar: 1 } }]);
  assert.equal(d[0].adaAlasan, false);
  assert.equal(d[1].ditolak, 5);             // dipindai 10 - lolos 5 (termasuk data gagal)
  const r = bangunCorong('sesi', { sesi: [{ d: '2026-12-01', kandidat: 10, lolos: 8 }, { d: '2026-12-02', kandidat: 9, lolos: 5, pra: { dipindai: 10, data_gagal: 1, tanpa_sinyal: 3, sl_lebar: 1 } }] }, '2026-12-02');
  assert.equal(r.adaAlasan, 1);
  const t = r.alasan.find(a => a.kode === 'tanpa-sinyal');
  assert.equal(t.all.n, 3); assert.equal(Math.round(t.all.pct * 100), 60);
});

test('ringkasAlasan: persentase 7 hari vs semua memakai penyebut jendela masing-masing', () => {
  const days = [];
  for (let i = 1; i <= 10; i++) days.push({ d: `2026-12-${String(i).padStart(2, '0')}`, ditolakSetup: 10, pre: i <= 3 ? { A: 10 } : { B: 10 } });
  const r = ringkasAlasan(days, '2026-12-10', DEFC, x => x.pre, x => x.ditolakSetup);
  const a = r.find(x => x.kode === 'A'), b = r.find(x => x.kode === 'B');
  assert.equal(a.all.pct, 0.3); assert.equal(a.d7.pct, 0);
  assert.equal(b.d7.pct, 1); assert.ok(Math.abs(b.delta - 0.3) < 1e-9);
});

test('deretKosong menghitung hari terakhir tanpa sinyal dan alasan dominan', () => {
  const days = [
    { d: '1', sinyal: 2, alasan: { X: 1 }, ditolak: 1 }, { d: '2', sinyal: 0, alasan: { A: 3, B: 1 }, ditolak: 3 },
    { d: '3', sinyal: 0, alasan: { A: 2 }, ditolak: 2 }, { d: '4', sinyal: 0, alasan: { B: 6 }, ditolak: 6 },
  ];
  const k = deretKosong(days, x => x.alasan, x => x.ditolak);
  assert.equal(k.n, 3); assert.equal(k.sejak, '2'); assert.equal(k.alasan[0].kode, 'B'); assert.equal(k.alasan[0].n, 7); assert.equal(k.alasan[1].kode, 'A');
  assert.equal(deretKosong([{ d: '1', sinyal: 1 }], () => ({}), () => 0).n, 0);
});

test('corongMesin: peringatan info pada 3 hari kosong, kuning pada 7 hari, file hilang tidak membuat build gagal', async () => {
  const C = { owner: 'x', engines: [
    { id: 'a', repo: 'a', corong: { jenis: 'funnel', file: 'funnel.json' } },
    { id: 'b', repo: 'b', corong: { jenis: 'funnel', file: 'funnel.json' } },
    { id: 'c', repo: 'c', corong: { jenis: 'funnel', file: 'hilang.json' } },
  ] };
  const hari = n => Array.from({ length: n }, (_, i) => ({ d: `2026-12-${String(15 - n + i + 1).padStart(2, '0')}`, dipindai: 30, kandidat: 0, dicatat: 0, ditolak: { 'tanpa-pemicu': 10, 'jauh-dari-entry': 20 }, btc: { tr: -1, td: -1, ret3d: 0 } }));
  const muat = async (e, f) => f === 'hilang.json' ? null : (e.id === 'a' ? hari(3) : hari(8));
  const r = await corongMesin({ C, now: Date.parse('2026-12-15T12:00:00Z'), muat });
  const wa = r.warnings.find(w => w.e === 'a' && /tanpa sinyal/.test(w.t)), wb = r.warnings.find(w => w.e === 'b' && /tanpa sinyal/.test(w.t));
  assert.equal(wa.lvl, 'info'); assert.equal(wb.lvl, 'kuning');
  assert.match(wb.t, /harga terlalu jauh dari entry/);
  assert.ok(r.warnings.some(w => w.e === 'c' && /tidak terbaca/.test(w.t)));
  assert.ok(r.md.includes('Corong penolakan'));
  assert.ok(!/R\/trade/.test(r.md.split('## Corong')[1]), 'corong tidak boleh memuat hasil trade per alasan');
});
