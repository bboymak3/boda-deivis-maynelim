/**
 * GET /api/fotos — fotos y videos APROBADOS para la sección "Fotos del evento".
 * Solo devuelve lo que ya se publicó desde /admin; nada pendiente.
 */
import { json, checkFotosConfig, urlArchivo } from '../../../lib/boda-api.js';

export async function onRequestGet({ env }) {
  const notReady = checkFotosConfig(env);
  if (notReady) return notReady;

  const { results } = await env.GENERICO_DB
    .prepare(`SELECT id, tipo, nombre, mensaje, miniatura_r2, aprobada_en, fecha
              FROM boda_dm_fotos WHERE estado = 'aprobada'
              ORDER BY COALESCE(aprobada_en, fecha) DESC, id DESC`)
    .all();

  const items = await Promise.all((results || []).map(async (r) => ({
    id: r.id,
    tipo: r.tipo,
    nombre: r.nombre,
    mensaje: r.mensaje,
    url: await urlArchivo(env, r.id, 'full', false),
    mini: r.miniatura_r2 ? await urlArchivo(env, r.id, 'mini', false) : null,
  })));

  return json({ ok: true, items }, 200, { 'Cache-Control': 'public, max-age=30' });
}

export async function onRequest() {
  return json({ ok: false, error: 'metodo-no-permitido' }, 405);
}
