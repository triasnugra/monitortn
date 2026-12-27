// Coba ulang pengambilan file dari repo mesin (raw.githubusercontent.com) bila jaringan gagal, HTTP 429, atau 5xx.
// HTTP 404 dan lainnya tidak diulang. Alamat lain tidak disentuh.
const tunda = ms => new Promise(r => setTimeout(r, ms));
export function bungkus(f, { coba = 3, jeda = 1500, batas = 30000 } = {}) {
  return async (url, opt = {}) => {
    if (!String(url).startsWith('https://raw.githubusercontent.com/')) return f(url, opt);
    for (let i = 1; ; i++) {
      try {
        // sinyal baru tiap percobaan; isi dibaca di sini agar unduhan terputus ikut diulang
        const r = await f(url, { ...opt, signal: AbortSignal.timeout(batas) });
        if ((r.status === 429 || r.status >= 500) && i < coba) { await tunda(jeda * i); continue; }
        return new Response(await r.arrayBuffer(), { status: r.status, headers: r.headers });
      } catch (x) {
        if (i >= coba) throw x;
        await tunda(jeda * i);
      }
    }
  };
}
globalThis.fetch = bungkus(globalThis.fetch);
