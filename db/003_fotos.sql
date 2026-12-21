-- Fotos y videos que suben los invitados ("Fotos del evento").
-- Los archivos viven en R2 (bucket boda-deivis-maynelim-fotos, binding FOTOS_R2);
-- aquí solo se guarda quién lo subió y si está aprobado.
--
-- estado:  'subiendo'  → la subida empezó y no terminó (no se muestra)
--          'pendiente' → subido, esperando aprobación en /admin
--          'aprobada'  → publicado en la sección "Fotos del evento"
--
-- Aplicar:  wrangler d1 execute generico_db --remote --file=db/003_fotos.sql

CREATE TABLE IF NOT EXISTS boda_dm_fotos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  clave_r2     TEXT    NOT NULL UNIQUE,
  miniatura_r2 TEXT,
  tipo         TEXT    NOT NULL CHECK (tipo IN ('foto', 'video')),
  mime         TEXT    NOT NULL,
  tamano       INTEGER NOT NULL DEFAULT 0,
  upload_id    TEXT,
  nombre       TEXT    NOT NULL DEFAULT '',
  mensaje      TEXT    NOT NULL DEFAULT '',
  estado       TEXT    NOT NULL DEFAULT 'subiendo' CHECK (estado IN ('subiendo', 'pendiente', 'aprobada')),
  fecha        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  aprobada_en  TEXT
);

CREATE INDEX IF NOT EXISTS idx_boda_dm_fotos_estado ON boda_dm_fotos (estado, fecha);
