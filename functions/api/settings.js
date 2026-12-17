// Pengaturan slider yang berlaku untuk SEMUA perangkat (TV lobi, HP, tablet):
//   - theme : tema tampilan
//   - range : rentang bulan artikel yang ditampilkan, mis. {from:'2026-09', to:'2026-11'},
//             atau null = artikel terbaru tanpa batas waktu
// Disimpan di KV yang sama dengan posisi foto (binding POSITIONS).

const KV_KEY = 'settings';
const THEMES = ['klasik', 'hijau', 'gelap', 'koran', 'minimal'];
const DEFAULTS = { theme: 'klasik', range: null };
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

function sanitize(raw) {
  const out = { ...DEFAULTS };
  if (raw && THEMES.includes(raw.theme)) out.theme = raw.theme;
  if (raw && raw.range && MONTH_RE.test(raw.range.from) && MONTH_RE.test(raw.range.to)) {
    // pastikan "dari" tidak lebih akhir dari "sampai"
    const [from, to] = [raw.range.from, raw.range.to].sort();
    out.range = { from, to };
  }
  return out;
}

async function readSettings(kv) {
  try { return sanitize(JSON.parse((await kv.get(KV_KEY)) || '{}')); }
  catch (e) { return { ...DEFAULTS }; }
}

export async function onRequestGet(context) {
  const kv = context.env.POSITIONS;
  if (!kv) return json({ kvActive: false, settings: DEFAULTS });
  return json({ kvActive: true, settings: await readSettings(kv) });
}

// Body: sebagian pengaturan yang mau diubah, mis. {theme:'gelap'},
// {range:{from:'2026-09',to:'2026-11'}}, atau {range:null}.
export async function onRequestPost(context) {
  const kv = context.env.POSITIONS;
  if (!kv) return json({ ok: false, error: 'KV belum diatur di project ini' }, 501);

  let body;
  try { body = await context.request.json(); }
  catch (e) { return json({ ok: false, error: 'Body bukan JSON valid' }, 400); }
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'Data tidak valid' }, 400);

  if ('theme' in body && !THEMES.includes(body.theme)) {
    return json({ ok: false, error: 'Tema tidak dikenal' }, 400);
  }
  if ('range' in body && body.range !== null &&
      !(body.range && MONTH_RE.test(body.range.from) && MONTH_RE.test(body.range.to))) {
    return json({ ok: false, error: 'Rentang bulan tidak valid (format YYYY-MM)' }, 400);
  }

  const current = await readSettings(kv);
  const next = sanitize({ ...current, ...body });
  await kv.put(KV_KEY, JSON.stringify(next));
  return json({ ok: true, settings: next });
}
