// Cloudflare Pages Function — jalan di edge Cloudflare, bukan di browser.
// Endpoint frontend: /api/articles
// Tugasnya: ambil data dari WordPress REST API di sisi server (tidak kena
// aturan CORS browser), lalu teruskan ke slider dengan cache singkat di edge.

const WP_BASE =
  'https://smkmuhammadiyahtodanan.sch.id/wp-json/wp/v2/posts';

const DEFAULT_COUNT = 20;
const MAX_COUNT = 50; // batas atas supaya permintaan ke WordPress tidak terlalu berat

export async function onRequestGet(context) {
  try {
    // Jumlah berita diatur dari panel pengaturan slider (?per_page=N).
    const requested = parseInt(new URL(context.request.url).searchParams.get('per_page'), 10);
    const count = Number.isFinite(requested)
      ? Math.min(MAX_COUNT, Math.max(1, requested))
      : DEFAULT_COUNT;
    // Rentang bulan opsional (?from=YYYY-MM&to=YYYY-MM): hanya artikel yang
    // terbit dari awal bulan "from" sampai akhir bulan "to".
    const params = new URL(context.request.url).searchParams;
    let WP_ENDPOINT = `${WP_BASE}?per_page=${count}&_embed`;
    const from = params.get('from'), to = params.get('to');
    const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
    if (from && to && MONTH_RE.test(from) && MONTH_RE.test(to)) {
      const [a, b] = [from, to].sort();
      const [by, bm] = b.split('-').map(Number);
      const endExclusive = bm === 12 ? `${by + 1}-01` : `${by}-${String(bm + 1).padStart(2, '0')}`;
      // "after"/"before" di WordPress bersifat eksklusif — pakai batas
      // satu detik sebelum awal bulan & tepat di awal bulan berikutnya.
      WP_ENDPOINT += `&after=${prevSecond(a)}&before=${endExclusive}-01T00:00:00`;
    }

    const upstream = await fetch(WP_ENDPOINT, {
      cf: {
        // Simpan hasil di cache edge Cloudflare selama 10 menit supaya
        // website sekolah tidak dibebani permintaan berulang dari tiap
        // layar/HP yang menampilkan slider.
        cacheTtl: 600,
        cacheEverything: true
      },
      headers: { 'User-Agent': 'MuhadaBerdaya-SliderProxy/1.0' }
    });

    if (!upstream.ok) {
      return jsonResponse(
        { error: 'upstream_error', status: upstream.status },
        502
      );
    }

    const data = await upstream.text();
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=120, s-maxage=600',
        'Access-Control-Allow-Origin': '*'
      }
    });
  } catch (err) {
    return jsonResponse(
      { error: 'fetch_failed', message: String(err) },
      502
    );
  }
}

// "2026-09" -> "2026-08-31T23:59:59" (detik terakhir sebelum bulan itu dimulai)
function prevSecond(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1) - 1000);
  return d.toISOString().slice(0, 19);
}

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}
