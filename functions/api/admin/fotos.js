/**
 * /api/admin/fotos — moderación de "Fotos del evento" (todo con la clave del panel).
 *
 *   GET                      lista pendientes y publicadas, con enlaces firmados
 *   POST   { id, estado }    'aprobada' publica · 'pendiente' quita de la galería
 *   DELETE ?id=123           borra el archivo de R2 y el registro
 */
import { json, checkAdmin, checkFotosConfig, urlArchivo } from '../../../lib/boda-api.js';

async function guard(request, env) {
  return (await checkAdmin(request, env)) || checkFotosConfig(env);
}

export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const { results } = await env.GENERICO_DB
    .prepare(`SELECT id, tipo, mime, tamano, nombre, mensaje, estado, fecha, aprobada_en, miniatura_r2
              FROM boda_dm_fotos WHERE estado IN ('pendiente', 'aprobada')
              ORDER BY fecha DESC, id DESC`)
    .all();

  const items = await Promise.all((results || []).map(async (r) => ({
    id: r.id,
    tipo: r.tipo,
    mime: r.mime,
    tamano: r.tamano,
    nombre: r.nombre,
    mensaje: r.mensaje,
    estado: r.estado,
    fecha: r.fecha,
    url: await urlArchivo(env, r.id, 'full', true),
    mini: r.miniatura_r2 ? await urlArchivo(env, r.id, 'mini', true) : null,
  })));

  return json({ ok: true, items });
}

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  let input;
  try {
    input = JSON.parse(await request.text());
  } catch {
    return json({ ok: false, error: 'json-invalido' }, 400);
  }
  const id = Number(input.id);
  const estado = input.estado === 'aprobada' ? 'aprobada' : input.estado === 'pendiente' ? 'pendiente' : '';
  if (!Number.isInteger(id) || id <= 0 || !estado) return json({ ok: false, error: 'datos-invalidos' }, 400);

  const res = await env.GENERICO_DB
    .prepare(`UPDATE boda_dm_fotos SET estado = ?1, aprobada_en = CASE WHEN ?1 = 'aprobada' THEN ?2 ELSE NULL END
              WHERE id = ?3 AND estado IN ('pendiente', 'aprobada')`)
    .bind(estado, new Date().toISOString(), id)
    .run();
  if (!res.meta?.changes) return json({ ok: false, error: 'no-existe' }, 404);
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  const denied = await guard(request, env);
  if (denied) return denied;

  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: 'id-invalido' }, 400);

  const row = await env.GENERICO_DB
    .prepare('SELECT clave_r2, miniatura_r2, upload_id FROM boda_dm_fotos WHERE id = ?1')
    .bind(id)
    .first();
  if (!row) return json({ ok: false, error: 'no-existe' }, 404);

  if (row.upload_id) {
    try { await env.FOTOS_R2.resumeMultipartUpload(row.clave_r2, row.upload_id).abort(); } catch {}
  }
  await env.FOTOS_R2.delete([row.clave_r2, row.miniatura_r2].filter(Boolean));
  await env.GENERICO_DB.prepare('DELETE FROM boda_dm_fotos WHERE id = ?1').bind(id).run();
  return json({ ok: true });
}

export async function onRequest() {
  return json({ ok: false, error: 'metodo-no-permitido' }, 405);
}
