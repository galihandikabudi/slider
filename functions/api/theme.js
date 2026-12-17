// Menyimpan tema tampilan slider yang dipilih admin. Berlaku untuk SEMUA
// perangkat (TV lobi, HP, tablet) — pakai KV yang sama dengan posisi foto
// (binding POSITIONS), jadi tidak perlu setup tambahan.

const KV_KEY = 'theme';
const THEMES = ['klasik', 'hijau', 'gelap', 'koran', 'minimal'];
const DEFAULT_THEME = 'klasik';

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

export async function onRequestGet(context) {
  const kv = context.env.POSITIONS;
  if (!kv) return json({ kvActive: false, theme: DEFAULT_THEME });
  const saved = await kv.get(KV_KEY);
  return json({ kvActive: true, theme: THEMES.includes(saved) ? saved : DEFAULT_THEME });
}

export async function onRequestPost(context) {
  const kv = context.env.POSITIONS;
  if (!kv) return json({ ok: false, error: 'KV belum diatur di project ini' }, 501);

  let body;
  try { body = await context.request.json(); }
  catch (e) { return json({ ok: false, error: 'Body bukan JSON valid' }, 400); }

  const theme = body && body.theme;
  if (!THEMES.includes(theme)) return json({ ok: false, error: 'Tema tidak dikenal' }, 400);

  await kv.put(KV_KEY, theme);
  return json({ ok: true, theme });
}
