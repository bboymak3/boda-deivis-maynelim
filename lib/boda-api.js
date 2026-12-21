/**
 * Utilidades compartidas por las Pages Functions de "Fotos del evento".
 * (Las de confirmaciones tienen su propio código y no dependen de este archivo.)
 */

export function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

export function clean(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

const enc = new TextEncoder();

async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

// Comparación en tiempo constante (no revela cuántos caracteres coinciden)
export async function sameSecret(a, b) {
  const [ha, hb] = await Promise.all([sha256(String(a)), sha256(String(b))]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

/** Firma HMAC-SHA256 (hex) con una clave derivada del secreto ADMIN_PASSWORD. */
export async function sign(env, purpose, message) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(`${env.ADMIN_PASSWORD}::boda-fotos::${purpose}`),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verify(env, purpose, message, signature) {
  if (!signature) return false;
  return sameSecret(await sign(env, purpose, message), signature);
}

/** null si la clave del panel es válida; si no, la respuesta de error. */
export async function checkAdmin(request, env) {
  if (!env.ADMIN_PASSWORD || !env.GENERICO_DB) return json({ ok: false, error: 'panel-no-configurado' }, 503);
  const auth = request.headers.get('Authorization') || '';
  const given = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!given || !(await sameSecret(given, env.ADMIN_PASSWORD))) {
    await new Promise((r) => setTimeout(r, 800)); // frena los intentos de adivinar la clave
    return json({ ok: false, error: 'clave-incorrecta' }, 401);
  }
  return null;
}

/** null si la subida de fotos está configurada; si no, la respuesta de error. */
export function checkFotosConfig(env) {
  if (!env.FOTOS_R2 || !env.GENERICO_DB || !env.ADMIN_PASSWORD) {
    return json({ ok: false, error: 'fotos-no-configurado' }, 503);
  }
  return null;
}

// Tipos aceptados → extensión del archivo en R2
export const TIPOS = {
  'image/jpeg': ['foto', 'jpg'],
  'image/png': ['foto', 'png'],
  'image/webp': ['foto', 'webp'],
  'image/gif': ['foto', 'gif'],
  'image/heic': ['foto', 'heic'],
  'image/heif': ['foto', 'heif'],
  'video/mp4': ['video', 'mp4'],
  'video/quicktime': ['video', 'mov'],
  'video/webm': ['video', 'webm'],
  'video/3gpp': ['video', '3gp'],
  'video/x-m4v': ['video', 'm4v'],
};

export const LIMITES = {
  foto: 25 * 1024 * 1024,     // 25 MB (las fotos se achican en el celular antes de subir)
  video: 300 * 1024 * 1024,   // 300 MB
  parte: 10 * 1024 * 1024,    // tamaño de cada trozo en subidas grandes (R2 exige ≥ 5 MB salvo el último)
  miniatura: 1024 * 1024,     // 1 MB
};

/** URL pública (aprobadas) o firmada por 2 horas (para el panel). */
export async function urlArchivo(env, id, variante, firmada) {
  let url = `/api/fotos/archivo?id=${id}${variante === 'mini' ? '&v=mini' : ''}`;
  if (firmada) {
    const e = Math.floor(Date.now() / 1000) + 2 * 3600;
    url += `&e=${e}&s=${await sign(env, 'ver', `${id}.${e}`)}`;
  }
  return url;
}
