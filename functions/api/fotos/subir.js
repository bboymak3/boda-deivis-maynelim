/**
 * /api/fotos/subir — los invitados suben fotos y videos del evento a R2.
 *
 *   POST ?accion=iniciar     { mime, tamano, nombre?, mensaje? }
 *        → { id, t, modo: 'simple' | 'partes', parte }   (t = permiso firmado para esta subida)
 *   PUT  ?accion=parte&id=&t=&n=     cuerpo = el archivo (modo simple, n=1) o un trozo
 *        → { etag }
 *   PUT  ?accion=miniatura&id=&t=    cuerpo = JPEG pequeño (opcional)
 *   POST ?accion=completar   { id, t, partes: [{ n, etag }] }
 *        → queda 'pendiente' hasta que se apruebe en /admin
 *
 * Requiere: R2 bucket → FOTOS_R2, D1 → GENERICO_DB, secreto ADMIN_PASSWORD.
 */
import { json, clean, sign, verify, checkFotosConfig, TIPOS, LIMITES } from '../../../lib/boda-api.js';

async function readJson(request) {
  const raw = await request.text();
  if (raw.length > 4096) throw new Error('demasiado-grande');
  return JSON.parse(raw);
}

async function getUpload(env, id, t) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  const row = await env.GENERICO_DB.prepare('SELECT * FROM boda_dm_fotos WHERE id = ?1').bind(n).first();
  if (!row || !(await verify(env, 'subir', `${row.id}.${row.clave_r2}`, t))) return null;
  return row;
}

async function iniciar(request, env) {
  let input;
  try { input = await readJson(request); } catch { return json({ ok: false, error: 'json-invalido' }, 400); }

  const mime = String(input.mime || '').toLowerCase();
  const info = TIPOS[mime];
  if (!info) return json({ ok: false, error: 'tipo-no-permitido' }, 415);
  const [tipo, ext] = info;
  const tamano = Number(input.tamano);
  if (!Number.isFinite(tamano) || tamano <= 0) return json({ ok: false, error: 'tamano-invalido' }, 400);
  if (tamano > LIMITES[tipo]) return json({ ok: false, error: 'demasiado-grande', limite: LIMITES[tipo] }, 413);

  const clave = `eventos/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
  const modo = tamano > LIMITES.parte ? 'partes' : 'simple';
  let uploadId = null;
  if (modo === 'partes') {
    const mp = await env.FOTOS_R2.createMultipartUpload(clave, { httpMetadata: { contentType: mime } });
    uploadId = mp.uploadId;
  }

  const res = await env.GENERICO_DB
    .prepare(`INSERT INTO boda_dm_fotos (clave_r2, tipo, mime, tamano, upload_id, nombre, mensaje, estado, fecha)
              VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'subiendo', ?8)`)
    .bind(clave, tipo, mime, Math.round(tamano), uploadId, clean(input.nombre, 60), clean(input.mensaje, 200), new Date().toISOString())
    .run();
  const id = res.meta.last_row_id;
  const t = await sign(env, 'subir', `${id}.${clave}`);
  return json({ ok: true, id, t, modo, parte: LIMITES.parte }, 201);
}

async function parte(request, env, url) {
  const row = await getUpload(env, url.searchParams.get('id'), url.searchParams.get('t'));
  if (!row || row.estado !== 'subiendo') return json({ ok: false, error: 'subida-invalida' }, 403);
  const n = Number(url.searchParams.get('n'));
  if (!Number.isInteger(n) || n < 1 || n > 1000) return json({ ok: false, error: 'parte-invalida' }, 400);

  const body = await request.arrayBuffer();
  if (!body.byteLength) return json({ ok: false, error: 'parte-vacia' }, 400);

  if (!row.upload_id) {
    // Modo simple: el archivo completo en una sola petición
    if (n !== 1 || body.byteLength > LIMITES.parte + 1024) return json({ ok: false, error: 'parte-invalida' }, 400);
    await env.FOTOS_R2.put(row.clave_r2, body, { httpMetadata: { contentType: row.mime } });
    return json({ ok: true, etag: 'simple' });
  }

  if (body.byteLength > LIMITES.parte + 1024) return json({ ok: false, error: 'parte-demasiado-grande' }, 413);
  const mp = env.FOTOS_R2.resumeMultipartUpload(row.clave_r2, row.upload_id);
  const part = await mp.uploadPart(n, body);
  return json({ ok: true, etag: part.etag });
}

async function miniatura(request, env, url) {
  const row = await getUpload(env, url.searchParams.get('id'), url.searchParams.get('t'));
  if (!row || row.estado === 'aprobada') return json({ ok: false, error: 'subida-invalida' }, 403);
  const body = await request.arrayBuffer();
  if (!body.byteLength || body.byteLength > LIMITES.miniatura) return json({ ok: false, error: 'miniatura-invalida' }, 400);
  const clave = row.clave_r2.replace(/\.[a-z0-9]+$/, '') + '.mini.jpg';
  await env.FOTOS_R2.put(clave, body, { httpMetadata: { contentType: 'image/jpeg' } });
  await env.GENERICO_DB.prepare('UPDATE boda_dm_fotos SET miniatura_r2 = ?1 WHERE id = ?2').bind(clave, row.id).run();
  return json({ ok: true });
}

async function completar(request, env) {
  let input;
  try { input = await readJson(request); } catch { return json({ ok: false, error: 'json-invalido' }, 400); }
  const row = await getUpload(env, input.id, input.t);
  if (!row || row.estado !== 'subiendo') return json({ ok: false, error: 'subida-invalida' }, 403);

  let size;
  if (row.upload_id) {
    const partes = Array.isArray(input.partes) ? input.partes : [];
    if (!partes.length) return json({ ok: false, error: 'sin-partes' }, 400);
    const mp = env.FOTOS_R2.resumeMultipartUpload(row.clave_r2, row.upload_id);
    const obj = await mp.complete(
      partes
        .map((p) => ({ partNumber: Number(p.n), etag: String(p.etag) }))
        .sort((a, b) => a.partNumber - b.partNumber),
    );
    size = obj.size;
  } else {
    const head = await env.FOTOS_R2.head(row.clave_r2);
    if (!head) return json({ ok: false, error: 'archivo-no-recibido' }, 400);
    size = head.size;
  }

  await env.GENERICO_DB
    .prepare("UPDATE boda_dm_fotos SET estado = 'pendiente', tamano = ?1, upload_id = NULL WHERE id = ?2")
    .bind(size, row.id)
    .run();
  return json({ ok: true });
}

export async function onRequest({ request, env }) {
  const notReady = checkFotosConfig(env);
  if (notReady) return notReady;
  const url = new URL(request.url);
  const accion = url.searchParams.get('accion');
  try {
    if (request.method === 'POST' && accion === 'iniciar') return await iniciar(request, env);
    if (request.method === 'PUT' && accion === 'parte') return await parte(request, env, url);
    if (request.method === 'PUT' && accion === 'miniatura') return await miniatura(request, env, url);
    if (request.method === 'POST' && accion === 'completar') return await completar(request, env);
  } catch (err) {
    return json({ ok: false, error: 'error-servidor' }, 500);
  }
  return json({ ok: false, error: 'accion-no-valida' }, 400);
}
