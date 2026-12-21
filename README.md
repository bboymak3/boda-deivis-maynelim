# Boda Deivis & Maynelim — 21 · 12 · 2026

Landing page de invitación al matrimonio de **Deivis Bonillo & Maynelim Fajardo**.

## Diseño

Estilo **romántico clásico-moderno** inspirado en una invitación de referencia.
**El azul domina y el amarillo pastel es el segundo color**, con acentos dorados:
- Azules: `#2A4060` (noche) · `#3F5A78` (profundo) · `#6E8DB0` (dusty blue) · `#C9D9EA` · `#EEF3F9`
- Amarillo pastel: `#F7E7A6` · `#FBEFC4` · `#FDF6D8`
- Dorado: `#C9A352` / `#E8C878` (bordes animados, sello, números)

Ritmo de secciones: azul claro (inicio) → azul profundo (cuenta regresiva) →
amarillo pastel (bienvenida) → azul claro (detalles) → amarillo (galería) →
azul profundo (RSVP) → azul (versículo, regalos) → azul noche (footer). Todo esto vive en `styles/tema.css`.

Tipografías:
- **Playfair Display** — serif para títulos y nombres
- **Great Vibes** — script para "and" y decorativos
- **Montserrat** — sans-serif para cuerpo de texto

## Capa de animación (v2)

Rediseño inspirado en una invitación de referencia (dusty blue + crema + dorado):

- **Sobre 3D de bienvenida** con sello de cera D|M: al tocar "Abrir invitación" la
  solapa se abre, sale la carta, estallan destellos dorados y empieza la música.
- **Tarjeta de invitación** con foto, sello de cera, nombres en 3D y 4 botones
  circulares animados (Ver lugar · Confirmar asistencia · Nuestra galería · Regalos).
- **Bordes dorados vivos** en todas las tarjetas: el brillo gira solo y además
  avanza y se intensifica al desplazar la página; destello diagonal cada vez que
  una tarjeta entra en pantalla.
- **Botones animados**: brillo recorriendo, onda dorada al tocar, efecto magnético.
- **Partículas doradas** con profundidad (parallax) y rastro de destellos con el mouse.
- **Inclinación 3D** de tarjetas con el mouse (y de la invitación con el giroscopio en Android).
- **Barra inferior tipo app** que resalta la sección visible.
- **Música de fondo** — "Hasta Ese Día" (Lasso) con reproductor: empezar de nuevo,
  reproducir/pausar y volumen. Ver `assets/musica/LEEME.md`.
- **Modal de confirmación RSVP**: valida cada campo (mensaje bajo el campo con error),
  muestra un resumen para revisar (Editar / Sí, confirmar) y luego una pantalla de
  agradecimiento con check animado y confeti.
- **Confirmaciones por WhatsApp**: al confirmar se abre WhatsApp con la respuesta
  lista para enviar al número `WHATSAPP_NUMBER` de `scripts/main.js` (+58 414-9851063).
- Respeta "reducir movimiento" del sistema.

Archivos: `styles/invitacion.css`, `styles/effects.css`, `styles/tema.css`, `scripts/effects.js`.

> Al cambiar CSS/JS sube el número `?v=` en los `<link>`/`<script>` de los HTML:
> `_headers` guarda esos archivos en caché por un año.

## Estructura

```
boda-deivis-maynelim/
├── index.html              # Página principal con todas las secciones
├── styles/
│   └── main.css            # Estilos (paleta dusty blue + tipografías)
├── scripts/
│   └── main.js             # Countdown, RSVP, scroll reveal
├── assets/
│   └── favicon.svg         # Favicon con monograma D|M
├── _headers                # Config Cloudflare Pages
└── README.md
```

## Secciones

1. **Hero** — Tarjeta de invitación: florecitas azules, sello D|M, nombres, fecha y 4 botones circulares
2. **Cuenta regresiva** — Días / Horas / Minutos / Segundos al 21-Dic-2026 5:00 PM
3. **Bienvenida** — "Hay momentos en la vida que se quedan grabados para siempre…"
4. **Detalles** — Ceremonia 5:00 PM en Restaurante La Finca con video "Cómo llegar" + dress code FORMAL (vestimenta ni roja ni blanca)
5. **Regalos** — USDT (Binance de Maynelim y de Deivis) como opción preferida, Pago Móvil y divisas en efectivo
6. **Galería** — 7 fotos de los novios: 1 horizontal destacada + 6 verticales (`assets/fotos/galeria-*`)
6b. **Fotos del evento** — los invitados suben fotos y videos; se publican al aprobarlos en `/admin`
7. **RSVP** — Nombre completo, teléfono y asistencia; se envía por WhatsApp
8. **Versículo** — Eclesiastés 4:12
9. **Footer** — Monograma, nombres, fecha y agradecimiento

## Personalización rápida

Edita `index.html` y busca los siguientes placeholders:

| Placeholder | Descripción |
|-------------|-------------|
| `Restaurante La Finca` | Lugar de la celebración (hero, detalles y modal RSVP) |
| `Km 77 Autopista Ciudad Bolívar - Puerto Ordaz` | Dirección y enlace "Ver ubicación" (Google Maps) |
| `Cuenta: 0102-XXXX-XX-XXXXXXXX` | Datos bancarios para regalos |
| `assets/musica/hasta-ese-dia.webm` / `.m4a` | Canción de fondo: Opus liviana + AAC de respaldo (ver `assets/musica/LEEME.md`) |
| `assets/video/como-llegar.mp4` (+ `-poster.jpg`) | Video "Cómo llegar" en la tarjeta de Ceremonia (H.264 368×654, ~10 MB, carga solo al tocar play; la canción se pausa mientras suena) |
| `assets/fotos/galeria-*.webp/.jpg` | Fotos de la galería (WebP + JPEG de respaldo, sin datos EXIF/GPS) |
| `WEDDING_DATE` en `scripts/main.js` | Fecha/hora del evento (actual: 2026-12-21T17:00) |

## Panel de confirmaciones (`/admin`)

Cada confirmación sigue llegando por **WhatsApp** como siempre y, además, se
guarda en **Cloudflare D1** para verla en **`/admin`** (protegido con clave). Si
el guardado no está configurado o falla, la invitación funciona igual.

- Base: `generico_db` (compartida), tabla **`boda_dm_confirmaciones`**. El prefijo
  `boda_dm_` la separa de las tablas de otros proyectos. Estructura en `db/schema.sql`
  (migración de la columna `origen`: `db/002_origen.sql`, ya aplicada).
- `functions/api/rsvp.js` — `POST /api/rsvp`: guarda nombre, teléfono y asistencia
  (consultas con parámetros, sin riesgo de inyección SQL).
- `functions/api/admin/confirmaciones.js` — exige `Authorization: Bearer <clave>`:
  `GET` lista todo, `POST` agrega a mano (`origen = 'manual'`), `DELETE ?id=` borra
  **solo las agregadas a mano**: las de los invitados (`origen = 'web'`) están protegidas (403).
- `admin.html` — panel: totales, búsqueda, filtro Sí/No, **agregar a mano** (para
  quienes confirmaron por otro medio), borrar las agregadas a mano, enlaces de llamada y WhatsApp,
  marcas "Manual" y "Repetido" y descarga para Excel (CSV, con columna Origen).
- `functions/api/estado.js` — `GET /api/estado`: diagnóstico (base conectada, tabla,
  clave configurada). No muestra datos de invitados.
- La invitación envía la copia con `navigator.sendBeacon` **antes** de abrir WhatsApp
  (al cambiar de app el celular congela la página y cortaba el envío).

**Configuración (una sola vez) en Cloudflare → Workers & Pages → el proyecto → Settings:**

1. **Bindings → Add → D1 database**: nombre de variable `GENERICO_DB`, base
   `generico_db` (en Production y Preview).
2. **Variables and Secrets → Add**: tipo **Secret**, nombre `ADMIN_PASSWORD`,
   valor = la clave del panel. La clave **no** está en el código.
3. Volver a desplegar (Deployments → ⋯ → Retry deployment) para que tome los cambios.

Solo se guardan las confirmaciones hechas **después** de esta configuración.
Consulta directa: `SELECT * FROM boda_dm_confirmaciones ORDER BY fecha DESC;`

## Fotos del evento (subidas de los invitados)

En la sección **"Fotos del evento"** (debajo de la galería) los invitados suben
fotos y videos con su nombre y un mensaje opcionales. **Nada se publica hasta
aprobarlo** en `/admin` → pestaña **Fotos del evento** (Publicar / Quitar de la
galería / Descargar / Borrar).

- Archivos en **R2**: bucket `boda-deivis-maynelim-fotos` (binding `FOTOS_R2`).
- Registro en D1 `generico_db`, tabla `boda_dm_fotos` (`db/003_fotos.sql`, ya aplicada).
- Fotos: el celular las achica a 2048 px antes de subir y, al hacerlo, **elimina los
  datos ocultos (incluida la ubicación GPS)**; máximo 25 MB. Videos: hasta 300 MB,
  subidos en trozos de 10 MB con reintentos; se genera una portada en el celular.
- `scripts/fotos-evento.js` — sección pública, ventana de subida y visor.
- `functions/api/fotos/subir.js` — iniciar / parte / miniatura / completar (cada
  subida lleva un permiso firmado).
- `functions/api/fotos/index.js` — lista pública (solo aprobadas).
- `functions/api/fotos/archivo.js` — entrega desde R2 con rangos (para videos en
  iPhone); las pendientes solo con enlace firmado del panel.
- `functions/api/admin/fotos.js` — moderación (con la clave del panel).
- `lib/boda-api.js` — utilidades compartidas (firmas, clave, límites).

## Deploy en Cloudflare Pages

```bash
npx wrangler@latest pages deploy . --project-name=boda-deivis-maynelim --branch=main --commit-dirty=true
```

O conecta el repositorio a GitHub y vincúlalo a Cloudflare Pages automáticamente.

---

Hecho con ♥ para Deivis & Maynelim · 21 · 12 · 2026
