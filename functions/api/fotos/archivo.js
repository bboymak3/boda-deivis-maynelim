/**
 * GET /api/fotos/archivo?id=123[&v=mini][&descargar=1][&e=…&s=…]
 *
 * Entrega una foto/video desde R2.
 *   - Aprobados: públicos.
 *   - Pendientes: solo con firma válida (e = vencimiento, s = firma) que genera el panel.
 * Soporta peticiones por rangos (Range), necesarias para adelantar videos en iPhone.
 */
import { json, checkFotosConfig, verify } from '../../../lib/boda-api.js';

// Interpreta "Range: bytes=a-b" / "bytes=a-" / "bytes=-n" (un solo rango).
// Devuelve { offset, length }, null si no hay rango, o 'invalido'.
function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalido';
  let start;
  let end;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (!suffix) return 'invalido';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || end < start) return 'invalido';
  return { offset: start, length: end - start + 1 };
}

export async function onRequestGet({ request, env }) {
  const notReady = checkFotosConfig(env);
  if (notReady) return notReady;

  const url = new URL(request.url);
  const id = Number(url.searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: 'id-invalido' }, 400);

  const row = await env.GENERICO_DB
    .prepare('SELECT id, clave_r2, miniatura_r2, mime, tipo, estado FROM boda_dm_fotos WHERE id = ?1')
    .bind(id)
    .first();
  if (!row || row.estado === 'subiendo') return json({ ok: false, error: 'no-existe' }, 404);

  const publico = row.estado === 'aprobada';
  if (!publico) {
    const e = Number(url.searchParams.get('e'));
    const ok = e > Date.now() / 1000 && (await verify(env, 'ver', `${id}.${e}`, url.searchParams.get('s')));
    if (!ok) return json({ ok: false, error: 'no-autorizado' }, 403);
  }

  const mini = url.searchParams.get('v') === 'mini';
  const key = mini ? row.miniatura_r2 : row.clave_r2;
  if (!key) return json({ ok: false, error: 'sin-miniatura' }, 404);

  const head = await env.FOTOS_R2.head(key);
  if (!head) return json({ ok: false, error: 'no-existe' }, 404);

  const headers = new Headers();
  head.writeHttpMetadata(headers);
  if (!headers.get('Content-Type')) headers.set('Content-Type', mini ? 'image/jpeg' : row.mime);
  headers.set('ETag', head.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', publico ? 'public, max-age=86400' : 'private, max-age=600');
  headers.set('X-Robots-Tag', 'noindex');
  if (url.searchParams.get('descargar') === '1') {
    const ext = key.split('.').pop();
    headers.set('Content-Disposition', `attachment; filename="boda-deivis-maynelim-${id}.${ext}"`);
  }

  // Ya lo tiene en caché
  const inm = request.headers.get('If-None-Match');
  if (inm && inm.split(',').map((t) => t.trim()).includes(head.httpEtag)) {
    return new Response(null, { status: 304, headers });
  }

  const range = parseRange(request.headers.get('Range'), head.size);
  if (range === 'invalido') {
    headers.set('Content-Range', `bytes */${head.size}`);
    return new Response(null, { status: 416, headers });
  }

  if (range) {
    const obj = await env.FOTOS_R2.get(key, { range });
    if (!obj) return json({ ok: false, error: 'no-existe' }, 404);
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
    headers.set('Content-Length', String(range.length));
    return new Response(obj.body, { status: 206, headers });
  }

  const obj = await env.FOTOS_R2.get(key);
  if (!obj) return json({ ok: false, error: 'no-existe' }, 404);
  headers.set('Content-Length', String(head.size));
  return new Response(obj.body, { status: 200, headers });
}

export async function onRequest() {
  return json({ ok: false, error: 'metodo-no-permitido' }, 405);
}
