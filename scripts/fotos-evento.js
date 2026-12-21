/* ============================================================
   FOTOS DEL EVENTO — los invitados suben fotos y videos (R2);
   se publican aquí cuando los novios los aprueban en /admin.
   ============================================================ */
(function() {
  'use strict';

  var grid = document.getElementById('ev-grid');
  var dialog = document.getElementById('ev-dialog');
  if (!grid || !dialog) return;

  var vacio = document.getElementById('ev-vacio');
  var form = document.getElementById('ev-form');
  var input = document.getElementById('ev-archivos');
  var lista = document.getElementById('ev-lista');
  var btnSubir = document.getElementById('ev-subir');
  var msg = document.getElementById('ev-msg');
  var viewer = document.getElementById('ev-viewer');
  var viewerMedia = document.getElementById('ev-viewer-media');
  var viewerCaption = document.getElementById('ev-viewer-caption');

  var LIMITE_FOTO = 25 * 1024 * 1024;
  var LIMITE_VIDEO = 300 * 1024 * 1024;
  var MAX_ARCHIVOS = 20;
  var MAX_LADO = 2048;   // fotos: lado mayor tras achicarlas en el celular
  var MAX_MINI = 600;    // miniaturas para la cuadrícula

  var archivos = [];     // { file, li, barra, estado }
  var subiendo = false;

  // ---------------------------------------------------------
  // Utilidades
  // ---------------------------------------------------------
  function mb(bytes) { return (bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + ' MB'; }

  var EXT_MIME = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
    heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v',
    webm: 'video/webm', '3gp': 'video/3gpp'
  };
  function mimeDe(file) {
    var t = (file.type || '').toLowerCase();
    if (t) return t;
    var ext = (file.name.split('.').pop() || '').toLowerCase();
    return EXT_MIME[ext] || '';
  }
  function esVideo(file) { return mimeDe(file).indexOf('video/') === 0; }
  function esFoto(file) { return mimeDe(file).indexOf('image/') === 0; }

  function canvasABlob(canvas, calidad) {
    return new Promise(function(res) { canvas.toBlob(function(b) { res(b); }, 'image/jpeg', calidad); });
  }

  function dibujar(src, w, h, maxLado) {
    var escala = Math.min(1, maxLado / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.round(w * escala);
    c.height = Math.round(h * escala);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  // Achica la foto (sube más rápido) y, al volver a guardarla, elimina los
  // datos ocultos del celular, incluida la ubicación GPS. Si el navegador no
  // puede leerla (p. ej. HEIC en Android), se sube tal cual.
  async function prepararFoto(file) {
    if (mimeDe(file) === 'image/gif') return { blob: file, mime: 'image/gif', mini: null };
    try {
      var bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      var grande = await canvasABlob(dibujar(bmp, bmp.width, bmp.height, MAX_LADO), 0.86);
      var mini = await canvasABlob(dibujar(bmp, bmp.width, bmp.height, MAX_MINI), 0.8);
      if (bmp.close) bmp.close();
      if (grande) return { blob: grande, mime: 'image/jpeg', mini: mini };
    } catch (e) {}
    return { blob: file, mime: mimeDe(file), mini: null };
  }

  // Toma un cuadro del video para usarlo de portada en la galería
  function portadaVideo(file) {
    return new Promise(function(res) {
      var url = URL.createObjectURL(file);
      var v = document.createElement('video');
      var listo = false;
      function fin(blob) {
        if (listo) return;
        listo = true;
        URL.revokeObjectURL(url);
        v.removeAttribute('src');
        res(blob || null);
      }
      setTimeout(function() { fin(null); }, 8000);
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.addEventListener('loadeddata', function() {
        try { v.currentTime = Math.min(1, (v.duration || 2) / 3); } catch (e) { fin(null); }
      });
      v.addEventListener('seeked', async function() {
        try {
          if (!v.videoWidth) return fin(null);
          fin(await canvasABlob(dibujar(v, v.videoWidth, v.videoHeight, MAX_MINI), 0.8));
        } catch (e) { fin(null); }
      });
      v.addEventListener('error', function() { fin(null); });
      v.src = url;
    });
  }

  function enviar(metodo, url, cuerpo, onProgreso) {
    return new Promise(function(res, rej) {
      var xhr = new XMLHttpRequest();
      xhr.open(metodo, url);
      if (cuerpo && !(cuerpo instanceof Blob)) xhr.setRequestHeader('Content-Type', 'application/json');
      if (onProgreso && xhr.upload) xhr.upload.onprogress = function(e) { if (e.lengthComputable) onProgreso(e.loaded); };
      xhr.onload = function() {
        var data = {};
        try { data = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300) res(data);
        else rej(Object.assign(new Error(data.error || 'error'), { status: xhr.status, data: data }));
      };
      xhr.onerror = function() { rej(Object.assign(new Error('red'), { status: 0 })); };
      xhr.send(cuerpo instanceof Blob ? cuerpo : cuerpo ? JSON.stringify(cuerpo) : null);
    });
  }

  async function conReintentos(fn) {
    var espera = 1000;
    for (var i = 0; ; i++) {
      try { return await fn(); }
      catch (e) {
        var reintentable = !e.status || e.status >= 500;
        if (!reintentable || i >= 3) throw e;
        await new Promise(function(r) { setTimeout(r, espera); });
        espera *= 2;
      }
    }
  }

  // ---------------------------------------------------------
  // Galería pública
  // ---------------------------------------------------------
  async function cargarGaleria() {
    var data;
    try {
      var res = await fetch('/api/fotos', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      data = await res.json();
    } catch (e) {
      vacio.hidden = false;
      return;
    }
    grid.textContent = '';
    var items = data.items || [];
    vacio.hidden = items.length > 0;
    items.forEach(function(it) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ev-item' + (it.tipo === 'video' ? ' ev-item-video' : '');
      btn.setAttribute('aria-label', (it.tipo === 'video' ? 'Ver video' : 'Ver foto') + (it.nombre ? ' de ' + it.nombre : ''));
      var src = it.mini || (it.tipo === 'foto' ? it.url : null);
      if (src) {
        var img = document.createElement('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        btn.appendChild(img);
      }
      if (it.tipo === 'video') {
        var play = document.createElement('span');
        play.className = 'ev-play';
        play.setAttribute('aria-hidden', 'true');
        btn.appendChild(play);
      }
      if (it.nombre) {
        var quien = document.createElement('span');
        quien.className = 'ev-quien';
        quien.textContent = it.nombre;
        btn.appendChild(quien);
      }
      btn.addEventListener('click', function() { abrirVisor(it); });
      grid.appendChild(btn);
    });
  }

  function abrirVisor(it) {
    viewerMedia.textContent = '';
    var el;
    if (it.tipo === 'video') {
      el = document.createElement('video');
      el.controls = true;
      el.playsInline = true;
      el.preload = 'metadata';
      if (it.mini) el.poster = it.mini;
      el.src = it.url;
    } else {
      el = document.createElement('img');
      el.src = it.url;
      el.alt = 'Foto del evento' + (it.nombre ? ' compartida por ' + it.nombre : '');
    }
    viewerMedia.appendChild(el);
    var partes = [];
    if (it.nombre) partes.push('Compartida por ' + it.nombre);
    if (it.mensaje) partes.push('“' + it.mensaje + '”');
    viewerCaption.textContent = partes.join(' · ');
    viewerCaption.hidden = !partes.length;
    if (viewer.showModal) viewer.showModal(); else viewer.setAttribute('open', '');
  }

  // Vacía el visor. Si hay un video sonando, primero lo pausa y espera a que
  // avise (evento "pause"): así la canción de fondo sabe que debe volver.
  function limpiarVisor() {
    var v = viewerMedia.querySelector('video');
    if (v && v.getAttribute('data-saliendo')) return; // ya se está cerrando
    if (v && !v.paused) {
      v.setAttribute('data-saliendo', '1');
      var listo = false;
      var quitar = function() { if (!listo) { listo = true; if (v.parentNode) v.parentNode.removeChild(v); } };
      v.addEventListener('pause', function() { setTimeout(quitar, 0); }, { once: true });
      setTimeout(quitar, 500);
      v.pause();
    } else {
      viewerMedia.textContent = '';
    }
  }

  function cerrarVisor() {
    limpiarVisor();
    if (viewer.open && viewer.close) viewer.close(); else viewer.removeAttribute('open');
  }
  viewer.addEventListener('click', function(e) {
    if (e.target === viewer || e.target.closest('[data-ev-cerrar-visor]')) cerrarVisor();
  });
  viewer.addEventListener('close', limpiarVisor);

  // ---------------------------------------------------------
  // Subir
  // ---------------------------------------------------------
  function pintarLista() {
    lista.textContent = '';
    archivos.forEach(function(a, i) {
      var li = document.createElement('li');
      li.className = 'ev-file';
      var nombre = document.createElement('span');
      nombre.className = 'ev-file-name';
      nombre.textContent = (esVideo(a.file) ? '🎬 ' : '📷 ') + a.file.name;
      var info = document.createElement('span');
      info.className = 'ev-file-info';
      info.textContent = mb(a.file.size);
      var barra = document.createElement('span');
      barra.className = 'ev-bar';
      barra.innerHTML = '<i></i>';
      li.append(nombre, info, barra);
      if (!subiendo) {
        var quitar = document.createElement('button');
        quitar.type = 'button';
        quitar.className = 'ev-file-x';
        quitar.setAttribute('aria-label', 'Quitar ' + a.file.name);
        quitar.textContent = '×';
        quitar.addEventListener('click', function() { archivos.splice(i, 1); pintarLista(); });
        li.appendChild(quitar);
      }
      a.li = li;
      a.info = info;
      a.barra = barra.firstChild;
      lista.appendChild(li);
    });
    btnSubir.disabled = subiendo || !archivos.some(function(a) { return a.estado !== 'listo'; });
  }

  function estadoArchivo(a, texto, clase, pct) {
    a.info.textContent = texto;
    a.li.className = 'ev-file' + (clase ? ' ' + clase : '');
    if (pct != null) a.barra.style.width = Math.round(pct * 100) + '%';
  }

  input.addEventListener('change', function() {
    msg.textContent = '';
    msg.className = 'ev-msg';
    var rechazados = [];
    Array.prototype.forEach.call(input.files, function(file) {
      if (archivos.length >= MAX_ARCHIVOS) { rechazados.push(file.name + ' (máximo ' + MAX_ARCHIVOS + ' por vez)'); return; }
      if (!esFoto(file) && !esVideo(file)) { rechazados.push(file.name + ' (no es foto ni video)'); return; }
      if (esVideo(file) && file.size > LIMITE_VIDEO) { rechazados.push(file.name + ' (video de más de 300 MB)'); return; }
      archivos.push({ file: file, estado: 'nuevo' });
    });
    input.value = '';
    pintarLista();
    if (rechazados.length) {
      msg.textContent = 'No se agregaron: ' + rechazados.join(', ') + '.';
      msg.className = 'ev-msg error';
    }
  });

  async function subirUno(a, nombre, mensaje) {
    estadoArchivo(a, 'Preparando…', 'is-busy', 0);
    var blob = a.file, mime = mimeDe(a.file), mini = null;
    if (esFoto(a.file)) {
      var prep = await prepararFoto(a.file);
      blob = prep.blob; mime = prep.mime; mini = prep.mini;
      if (blob.size > LIMITE_FOTO) throw Object.assign(new Error('demasiado-grande'), { status: 413 });
    } else {
      mini = await portadaVideo(a.file);
    }

    var ini = await conReintentos(function() {
      return enviar('POST', '/api/fotos/subir?accion=iniciar', { mime: mime, tamano: blob.size, nombre: nombre, mensaje: mensaje });
    });
    var base = '&id=' + ini.id + '&t=' + ini.t;
    var partes = [];

    if (ini.modo === 'simple') {
      var r = await conReintentos(function() {
        return enviar('PUT', '/api/fotos/subir?accion=parte&n=1' + base, blob, function(enviado) {
          estadoArchivo(a, 'Subiendo… ' + Math.round(enviado / blob.size * 100) + '%', 'is-busy', enviado / blob.size * 0.97);
        });
      });
      partes.push({ n: 1, etag: r.etag });
    } else {
      var total = Math.ceil(blob.size / ini.parte);
      for (var n = 1; n <= total; n++) {
        var inicio = (n - 1) * ini.parte;
        var trozo = blob.slice(inicio, Math.min(inicio + ini.parte, blob.size));
        /* eslint-disable no-loop-func */
        var rp = await conReintentos(function() {
          return enviar('PUT', '/api/fotos/subir?accion=parte&n=' + n + base, trozo, function(enviado) {
            var pct = (inicio + enviado) / blob.size;
            estadoArchivo(a, 'Subiendo… ' + Math.round(pct * 100) + '%', 'is-busy', pct * 0.97);
          });
        });
        partes.push({ n: n, etag: rp.etag });
      }
    }

    if (mini) {
      try { await enviar('PUT', '/api/fotos/subir?accion=miniatura' + base, mini); } catch (e) {}
    }
    await conReintentos(function() {
      return enviar('POST', '/api/fotos/subir?accion=completar', { id: ini.id, t: ini.t, partes: partes });
    });
    estadoArchivo(a, '✓ Subido', 'is-ok', 1);
    a.estado = 'listo';
  }

  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    if (subiendo) return;
    var pendientes = archivos.filter(function(a) { return a.estado !== 'listo'; });
    if (!pendientes.length) return;
    subiendo = true;
    pintarLista();
    btnSubir.textContent = 'Subiendo…';
    msg.textContent = 'No cierres esta ventana hasta que termine.';
    msg.className = 'ev-msg';
    var nombre = document.getElementById('ev-nombre').value.trim();
    var mensaje = document.getElementById('ev-mensaje').value.trim();
    var fallos = 0;

    for (var i = 0; i < archivos.length; i++) {
      var a = archivos[i];
      if (a.estado === 'listo') continue;
      try {
        await subirUno(a, nombre, mensaje);
      } catch (err) {
        fallos++;
        a.estado = 'error';
        var texto = err.status === 413 ? 'Muy grande' : err.status === 415 ? 'Formato no permitido'
          : err.status === 503 ? 'Aún no disponible' : 'No se pudo subir';
        estadoArchivo(a, texto, 'is-error', null);
      }
    }

    subiendo = false;
    btnSubir.textContent = fallos ? 'Reintentar' : 'Subir';
    pintarLista();
    archivos.forEach(function(a) {
      if (a.estado === 'listo') estadoArchivo(a, '✓ Subido', 'is-ok', 1);
      if (a.estado === 'error') estadoArchivo(a, 'No se pudo subir', 'is-error', null);
    });
    if (fallos) {
      msg.textContent = fallos === archivos.length
        ? 'No se pudo subir. Revisa tu conexión e inténtalo de nuevo.'
        : 'Algunos archivos no se subieron. Toca "Reintentar".';
      msg.className = 'ev-msg error';
    } else {
      msg.textContent = '¡Gracias! Se publicarán en la galería cuando los novios las aprueben. ♥';
      msg.className = 'ev-msg ok';
    }
  });

  function abrirDialogo() {
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
  }

  function cerrarDialogo() {
    if (subiendo && !confirm('Todavía se están subiendo archivos. ¿Cerrar de todas formas?')) return;
    if (dialog.open && dialog.close) dialog.close(); else dialog.removeAttribute('open');
    if (!subiendo) {
      // Al cerrar después de subir, empezar de cero la próxima vez
      if (archivos.length && archivos.every(function(a) { return a.estado === 'listo'; })) {
        archivos = [];
        pintarLista();
        msg.textContent = '';
      }
    }
  }

  document.getElementById('ev-abrir').addEventListener('click', abrirDialogo);
  dialog.addEventListener('click', function(e) {
    if (e.target === dialog || e.target.closest('[data-ev-cerrar]')) cerrarDialogo();
  });
  dialog.addEventListener('cancel', function(e) {
    if (subiendo) { e.preventDefault(); cerrarDialogo(); }
  });

  // Cargar la galería cuando la sección se acerque a la pantalla
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(entries) {
      if (entries.some(function(en) { return en.isIntersecting; })) {
        io.disconnect();
        cargarGaleria();
      }
    }, { rootMargin: '600px 0px' });
    io.observe(document.getElementById('fotos-evento'));
  } else {
    cargarGaleria();
  }
})();
