// Cloudflare Pages Function — jalan di edge Cloudflare, bukan di browser.
// Endpoint frontend: /api/articles
// Tugasnya: ambil data dari WordPress REST API di sisi server (tidak kena
// aturan CORS browser), lalu teruskan ke slider dengan cache singkat di edge.

const WP_BASE =
  'https://smkmuhammadiyahtodanan.sch.id/wp-json/wp/v2/posts';

const DEFAULT_COUNT = 20;
const MAX_COUNT = 50; // batas atas supaya permintaan ke WordPress tidak terlalu berat

// Opsi "per_page=all" = SEMUA artikel di rentang bulan (wajib ada from & to).
// Diambil per halaman dari WordPress; dibatasi supaya tidak terlalu berat.
const PAGE_SIZE_ALL = 50;
const MAX_ALL = 300;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function wpFetch(url) {
  return fetch(url, {
    cf: {
      // Simpan hasil di cache edge Cloudflare selama 10 menit supaya
      // website sekolah tidak dibebani permintaan berulang dari tiap
      // layar/HP yang menampilkan slider.
      cacheTtl: 600,
      cacheEverything: true
    },
    headers: { 'User-Agent': 'MuhadaBerdaya-SliderProxy/1.0' }
  });
}

export async function onRequestGet(context) {
  try {
    const params = new URL(context.request.url).searchParams;

    // Rentang bulan opsional (?from=YYYY-MM&to=YYYY-MM): hanya artikel yang
    // terbit dari awal bulan "from" sampai akhir bulan "to".
    let rangeQuery = '';
    const from = params.get('from'), to = params.get('to');
    if (from && to && MONTH_RE.test(from) && MONTH_RE.test(to)) {
      const [a, b] = [from, to].sort();
      const [by, bm] = b.split('-').map(Number);
      const endExclusive = bm === 12 ? `${by + 1}-01` : `${by}-${String(bm + 1).padStart(2, '0')}`;
      // "after"/"before" di WordPress bersifat eksklusif — pakai batas
      // satu detik sebelum awal bulan & tepat di awal bulan berikutnya.
      rangeQuery = `&after=${prevSecond(a)}&before=${endExclusive}-01T00:00:00`;
    }

    let data;
    if (params.get('per_page') === 'all') {
      if (!rangeQuery) return jsonResponse({ error: 'range_required' }, 400);
      const all = [];
      for (let page = 1; all.length < MAX_ALL; page++) {
        const res = await wpFetch(`${WP_BASE}?per_page=${PAGE_SIZE_ALL}&page=${page}&_embed${rangeQuery}`);
        if (!res.ok) {
          // WordPress membalas 400 kalau nomor halaman melewati halaman terakhir
          if (page > 1 && res.status === 400) break;
          return jsonResponse({ error: 'upstream_error', status: res.status }, 502);
        }
        const batch = await res.json();
        all.push(...batch);
        const totalPages = parseInt(res.headers.get('X-WP-TotalPages'), 10) || 1;
        if (batch.length < PAGE_SIZE_ALL || page >= totalPages) break;
      }
      data = JSON.stringify(all.slice(0, MAX_ALL));
    } else {
      // Jumlah berita diatur dari panel pengaturan slider (?per_page=N).
      const requested = parseInt(params.get('per_page'), 10);
      const count = Number.isFinite(requested)
        ? Math.min(MAX_COUNT, Math.max(1, requested))
        : DEFAULT_COUNT;
      const upstream = await wpFetch(`${WP_BASE}?per_page=${count}&_embed${rangeQuery}`);
      if (!upstream.ok) {
        return jsonResponse({ error: 'upstream_error', status: upstream.status }, 502);
      }
      data = await upstream.text();
    }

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
