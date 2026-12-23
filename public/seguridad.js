const API = '/api';
const userEl = document.getElementById('user');
const estado = document.getElementById('estado');
const resultado = document.getElementById('resultado');
const fNotif = document.getElementById('fNotif');
const msgNotif = document.getElementById('msgNotif');
const btnEnviarAviso = document.getElementById('btnEnviarAviso');
const btnSalir = document.getElementById('salir');
const btnValidarManual = document.getElementById('btnValidarManual');
const btnToggleCamara = document.getElementById('btnToggleCamara');
const btnRefrescarHistorial = document.getElementById('btnRefrescarHistorial');
const btnExportarHistorial = document.getElementById('btnExportarHistorial');
const historialLista = document.getElementById('historialLista');
const btnRefrescarVisitasHoy = document.getElementById('btnRefrescarVisitasHoy');
const visitasHoyLista = document.getElementById('visitasHoyLista');
const buscarHistorial = document.getElementById('buscarHistorial');
const buscarVisitasHoy = document.getElementById('buscarVisitasHoy');

let datosHistorial = [];
let datosVisitasHoy = [];

const modalSalida = document.getElementById('modalSalida');
const modalSalidaNombre = document.getElementById('modalSalidaNombre');
const modalSalidaApartamento = document.getElementById('modalSalidaApartamento');
const btnSalidaConfirmar = document.getElementById('btnSalidaConfirmar');
const btnSalidaCancelar = document.getElementById('btnSalidaCancelar');

let tokenSalidaPendiente = null;

function getToken() {
  return localStorage.getItem('token');
}

function authHeaders() {
  return {
    'Authorization': 'Bearer ' + getToken()
  };
}

// Tabs
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

let scanner = null;
let scannerActive = true;
let camaraEncendida = false;

async function cargar() {
  const r = await fetch(`${API}/usuario`, { headers: authHeaders() });
  if (!r.ok) { window.location.href = '/'; return; }
  const { usuario } = await r.json();
  userEl.textContent = `${usuario.nombre} - Garita`;

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-tab');

      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      tabContents.forEach(c => c.classList.remove('active', 'oculto'));
      document.getElementById(`tab-${target}`).classList.add('active');

      if (target !== 'escaneo') {
        if (camaraEncendida) apagarCamara();
      }

      if (target === 'historial') {
        cargarHistorial();
      }

      if (target === 'visitas-hoy') {
        cargarVisitasHoy();
      }
    });
  });
}

btnSalir.addEventListener('click', async () => {
  setBtnLoading(btnSalir, true);
  await fetch(`${API}/logout`, { method: 'POST', headers: authHeaders() });
  setBtnLoading(btnSalir, false);
  window.location.href = '/';
});

function setBtnLoading(btn, isLoading) {
  if (isLoading) {
    btn.classList.add('btn-loading');
    btn.disabled = true;
  } else {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

function setEstado(tipo, mensaje) {
  estado.textContent = mensaje;
  estado.className = 'scanner-status';
  if (tipo === 'ready') estado.classList.add('ready');
  if (tipo === 'success') estado.classList.add('success');
  if (tipo === 'error') estado.classList.add('error');
}

function iniciarEscaneo() {
  if (!window.Html5Qrcode) {
    setEstado('error', 'Escáner no disponible en este navegador');
    return;
  }
  camaraEncendida = true;
  btnToggleCamara.textContent = '📷 Apagar cámara';
  setEstado('ready', 'Listo para escanear...');
  scanner = new Html5Qrcode('lector');
  scanner.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: 250 },
    (texto) => {
      scannerPause();
      validar(texto);
    },
    (err) => {}
  ).catch(() => {
    camaraEncendida = false;
    btnToggleCamara.textContent = '📷 Encender cámara';
    setEstado('error', 'No se pudo acceder a la cámara');
  });
}

function apagarCamara() {
  camaraEncendida = false;
  btnToggleCamara.textContent = '📷 Encender cámara';
  setEstado('ready', 'Cámara apagada');
  resultado.innerHTML = '<div class="empty-state"><p>Escanea un código QR para validar el acceso.</p></div>';
  scannerActive = false;
  if (scanner) {
    try { scanner.pause().catch(() => {}); } catch (_) {}
    scanner.stop().catch(() => {});
    scanner = null;
  }
}

btnToggleCamara.addEventListener('click', () => {
  if (camaraEncendida) {
    apagarCamara();
  } else {
    iniciarEscaneo();
  }
});

btnRefrescarHistorial.addEventListener('click', cargarHistorial);
btnRefrescarVisitasHoy.addEventListener('click', cargarVisitasHoy);

if (buscarHistorial) {
  buscarHistorial.addEventListener('input', () => {
    const q = buscarHistorial.value.toLowerCase();
    const filtrado = datosHistorial.filter(item => {
      const visitante = (item.visitas?.nombre_visitante || '').toLowerCase();
      const apartamento = (item.visitas?.residente_apartamento || '').toLowerCase();
      const usuario = (item.usuario || '').toLowerCase();
      return visitante.includes(q) || apartamento.includes(q) || usuario.includes(q);
    });
    renderHistorial(filtrado);
  });
}

if (buscarVisitasHoy) {
  buscarVisitasHoy.addEventListener('input', () => {
    const q = buscarVisitasHoy.value.toLowerCase();
    const filtrado = datosVisitasHoy.filter(item => {
      const visitante = (item.nombre_visitante || '').toLowerCase();
      const apartamento = (item.apartamento || '').toLowerCase();
      return visitante.includes(q) || apartamento.includes(q);
    });
    renderVisitasHoy(filtrado);
  });
}

if (btnExportarHistorial) {
  btnExportarHistorial.addEventListener('click', () => {
    if (!datosHistorial || datosHistorial.length === 0) {
      setEstado('error', 'No hay datos para exportar');
      return;
    }

    const filas = datosHistorial.map(item => {
      const visitante = item.visitas?.nombre_visitante || 'Visitante recurrente';
      const apartamento = item.visitas?.residente_apartamento || '—';
      const fecha = item.fecha_creacion || '—';
      const autorizadoPor = item.usuario || '—';
      const tipo = item.tipo === 'permitido' ? 'Permitido' : item.tipo;
      return `"${escapeHtml(visitante)}","${escapeHtml(apartamento)}","${escapeHtml(fecha)}","${escapeHtml(tipo)}","${escapeHtml(autorizadoPor)}"`;
    });

    const csv = 'Visitante,Apartamento,Fecha,Tipo,Autorizado por\n' + filas.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `historial-accesos-${new Date().toISOString().split('T')[0]}.csv`;
    enlace.click();
    URL.revokeObjectURL(url);
  });
}

function reproducirSonido(tipo) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (tipo === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else if (tipo === 'error') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    }
  } catch (_) {}
}

function scannerPause() {
  scannerActive = false;
  if (scanner) scanner.pause();
}

function scannerResume() {
  if (!scanner) return;
  scannerActive = true;
  scanner.resume().catch(() => {});
}

const modalAcceso = document.getElementById('modalAcceso');
const modalAccesoNombre = document.getElementById('modalAccesoNombre');
const modalAccesoApartamento = document.getElementById('modalAccesoApartamento');
const btnModalAccesoAceptar = document.getElementById('modalAccesoAceptar');

function abrirAlertaAcceso(nombre, apartamento) {
  modalAccesoNombre.textContent = escapeHtml(nombre) || '—';
  modalAccesoApartamento.textContent = escapeHtml(apartamento) || '—';
  modalAcceso.classList.remove('oculto');
}

function cerrarAlertaAcceso() {
  modalAcceso.classList.add('oculto');
  setEstado('ready', 'Listo para escanear...');
  resultado.innerHTML = '<div class="empty-state"><p>Escanea un código QR para validar el acceso.</p></div>';
  scannerResume();
}

if (btnModalAccesoAceptar) {
  btnModalAccesoAceptar.addEventListener('click', cerrarAlertaAcceso);
}

function abrirModalSalida(nombre, apartamento, token) {
  modalSalidaNombre.textContent = escapeHtml(nombre) || '—';
  modalSalidaApartamento.textContent = escapeHtml(apartamento) || '—';
  tokenSalidaPendiente = token;
  modalSalida.classList.remove('oculto');
}

function cerrarModalSalida() {
  modalSalida.classList.add('oculto');
  tokenSalidaPendiente = null;
  setEstado('ready', 'Listo para escanear...');
  scannerResume();
}

if (btnSalidaConfirmar) {
  btnSalidaConfirmar.addEventListener('click', async () => {
    if (!tokenSalidaPendiente) return;
    btnSalidaConfirmar.disabled = true;
    try {
      const r = await fetch(`${API}/salida/${tokenSalidaPendiente}`, {
        method: 'POST',
        headers: authHeaders()
      });
      const d = await r.json();
      if (d.ok) {
        cerrarModalSalida();
        setEstado('success', '✅ Salida registrada');
      } else {
        setEstado('error', '❌ ' + (d.error || 'Error al registrar salida'));
      }
    } catch (err) {
      setEstado('error', 'Sin conexión');
      try { await guardarPendiente('salida', tokenSalidaPendiente, {}); } catch (_) {}
    } finally {
      btnSalidaConfirmar.disabled = false;
    }
  });
}

if (btnSalidaCancelar) {
  btnSalidaCancelar.addEventListener('click', cerrarModalSalida);
}

async function validar(token) {
  setEstado('ready', 'Validando...');

  try {
    // Primero visita normal
    let r = await fetch(`${API}/validar/${token}`, { headers: authHeaders() });
    let d = await r.json();

    if (!d.valido) {
      // Luego visita recurrente
      r = await fetch(`${API}/validar-recurrente/${token}`, { headers: authHeaders() });
      d = await r.json();
    }

    if (d.valido) {
      setEstado('success', '✅ Acceso permitido');
      resultado.innerHTML = `
        <div class="item-list">
          <div class="info">
            <strong>${escapeHtml(d.visita.nombreVisitante)}</strong>
            <div class="meta">${escapeHtml(d.visita.tipo || 'Visita')} · ${d.visita.tipo ? 'Recurrente' : 'Visita única'}</div>
          </div>
          <span class="badge aprobado">PERMITIDO</span>
        </div>`;
      // Alerta nativa del navegador con nombre y apartamento/casa al escanear
      alert(
        '✅ Acceso permitido\n' +
        'Visitante: ' + escapeHtml(d.visita.nombreVisitante) + '\n' +
        'Apartamento/Casa: ' + escapeHtml(d.visita.apartamento)
      );

      // Notificación sonora y visual de éxito
      reproducirSonido('success');
      const lector = document.getElementById('lector');
      if (lector) {
        lector.classList.add('scanner-success');
        setTimeout(() => lector.classList.remove('scanner-success'), 800);
      }

      // Mostrar alerta modal con nombre y apartamento/casa, y esperar a que el
      // seguridad acepte antes de reanudar el escaneo (sin recargar la página).
      abrirAlertaAcceso(d.visita.nombreVisitante, d.visita.apartamento);
      return;
    }

    // Si el QR ya fue usado, ofrecer registrar salida en lugar de denegar
    if (d.motivo === 'QR ya usado') {
      reproducirSonido('error');
      abrirModalSalida(d.visita.nombreVisitante, d.visita.apartamento, token);
      return;
    }

    // Luego visita recurrente
    r = await fetch(`${API}/validar-recurrente/${token}`, { headers: authHeaders() });
    d = await r.json();

    if (d.valido) {
      setEstado('success', '✅ Acceso permitido (recurrente)');
      resultado.innerHTML = `
        <div class="item-list">
          <div class="info">
            <strong>${escapeHtml(d.visita.nombreVisitante)}</strong>
            <div class="meta">${escapeHtml(d.visita.tipo || 'Recurrente')} · Recurrente</div>
          </div>
          <span class="badge aprobado">PERMITIDO</span>
        </div>`;
      reproducirSonido('success');
      const lector2 = document.getElementById('lector');
      if (lector2) {
        lector2.classList.add('scanner-success');
        setTimeout(() => lector2.classList.remove('scanner-success'), 800);
      }
      abrirAlertaAcceso(d.visita.nombreVisitante, d.visita.apartamento || '—');
      return;
    }

    // Acceso denegado por cualquier otro motivo
    setEstado('error', '❌ Acceso denegado');
    resultado.innerHTML = `
      <div class="item-list">
        <div class="info">
          <strong>Acceso denegado</strong>
          <div class="meta">${escapeHtml(d.motivo)}</div>
        </div>
      </div>`;
    reproducirSonido('error');
    const lector3 = document.getElementById('lector');
    if (lector3) {
      lector3.classList.add('scanner-error');
      setTimeout(() => lector3.classList.remove('scanner-error'), 800);
    }
  } catch (err) {
    setEstado('error', 'Sin conexión');
    resultado.innerHTML = `<div class="empty-state"><p>Sin conexión. La operación se guardará para sincronizar al volver.</p></div>`;
    try { await guardarPendiente('validar', token, {}); } catch (_) {}
    reproducirSonido('error');
    const lectorErr = document.getElementById('lector');
    if (lectorErr) {
      lectorErr.classList.add('scanner-error');
      setTimeout(() => lectorErr.classList.remove('scanner-error'), 800);
    }
  }

  setTimeout(() => {
    setEstado('ready', 'Listo para escanear...');
    resultado.innerHTML = '<div class="empty-state"><p>Escanea un código QR para validar el acceso.</p></div>';
    scannerResume();
  }, 3000);
}

btnValidarManual.addEventListener('click', () => {
  scannerPause();
  const token = prompt('Ingresa el token del código QR:');
  if (token && token.trim()) validar(token.trim());
});

// Notificar visita sin aviso
fNotif.addEventListener('submit', async (e) => {
  e.preventDefault();
  msgNotif.classList.add('oculto');
  setBtnLoading(btnEnviarAviso, true);

  const r = await fetch(`${API}/notificar`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      apartamento: fNotif.apt.value.trim(),
      nombreVisitante: fNotif.nombreV.value.trim(),
      mensaje: fNotif.mensaje.value.trim()
    })
  });

  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    msgNotif.textContent = d.error || 'Error al enviar el aviso';
    msgNotif.classList.remove('oculto');
    setBtnLoading(btnEnviarAviso, false);
    return;
  }

  msgNotif.textContent = 'Aviso enviado correctamente';
  msgNotif.className = 'alert alert-success';
  msgNotif.classList.remove('oculto');
  fNotif.reset();
  setBtnLoading(btnEnviarAviso, false);
});

// ---------- IndexedDB: cola de sincronización offline ----------
const DB_NAME = 'residencial-offline';
const DB_STORE = 'pendientes';

function abrirDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(DB_STORE, { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function guardarPendiente(tipo, token, datos) {
  return abrirDB().then((db) => {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      const store = tx.objectStore(DB_STORE);
      store.add({ tipo, token, datos, fecha: new Date().toISOString() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  });
}

function obtenerPendientes() {
  return abrirDB().then((db) => {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const store = tx.objectStore(DB_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(tx.error);
    });
  });
}

function eliminarPendiente(id) {
  return abrirDB().then((db) => {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      const store = tx.objectStore(DB_STORE);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  });
}

async function sincronizarPendientes() {
  const pendientes = await obtenerPendientes();
  if (pendientes.length === 0) return;

  setEstado('ready', `Sincronizando ${pendientes.length} operación(es) pendiente(s)...`);

  for (const p of pendientes) {
    try {
      if (p.tipo === 'validar') {
        const r = await fetch(`${API}/validar/${p.token}`, { headers: authHeaders() });
        const d = await r.json();
        if (d.ok || d.valido) {
          await eliminarPendiente(p.id);
        }
      } else if (p.tipo === 'salida') {
        const r = await fetch(`${API}/salida/${p.token}`, { method: 'POST', headers: authHeaders() });
        const d = await r.json();
        if (d.ok) {
          await eliminarPendiente(p.id);
        }
      }
    } catch (err) {
      // Se queda en la cola para el próximo intento
    }
  }

  const restantes = await obtenerPendientes();
  if (restantes.length === 0) {
    setEstado('ready', 'Listo para escanear...');
  } else {
    setEstado('ready', `${restantes.length} operación(es) aún pendiente(s)`);
  }
}

// ---------- Indicador de conexión ----------
const conexionIndicador = document.createElement('span');
conexionIndicador.id = 'conexionIndicador';
conexionIndicador.style.cssText = 'display:inline-flex;align-items:center;gap:var(--space-2);font-size:12px;padding:var(--space-2) var(--space-4);border-radius:var(--radius-md);background:var(--color-surface);border:1px solid var(--color-border);margin-left:var(--space-3);';
conexionIndicador.innerHTML = '<span id="conexionPunto" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--color-success);"></span><span id="conexionTexto">En línea</span>';

function actualizarIndicadorConexion() {
  const punto = document.getElementById('conexionPunto');
  const texto = document.getElementById('conexionTexto');
  if (!punto || !texto) return;
  if (navigator.onLine) {
    punto.style.background = 'var(--color-success)';
    texto.textContent = 'En línea';
  } else {
    punto.style.background = 'var(--color-danger)';
    texto.textContent = 'Sin conexión';
  }
}

function escapeHtml(texto) {
  if (!texto) return '';
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

function renderHistorial(lista) {
  if (!historialLista) return;
  if (!lista || lista.length === 0) {
    historialLista.innerHTML = '<div class="empty-state"><p>No se encontraron coincidencias.</p></div>';
    return;
  }

  historialLista.innerHTML = lista.map(item => {
    const visitante = item.visitas?.nombre_visitante || 'Visitante recurrente';
    const apartamento = item.visitas?.residente_apartamento || '—';
    const fecha = item.fecha_creacion
      ? new Date(item.fecha_creacion).toLocaleString('es-ES', {
          day: '2-digit', month: '2-digit', year: 'numeric',
          hour: '2-digit', minute: '2-digit'
        })
      : '—';
    const autorizadoPor = item.usuario || '—';
    const tipo = item.tipo === 'permitido' ? '✅ Permitido' : item.tipo;

    return `
      <div class="item-list historial-item">
        <div class="info">
          <strong>${escapeHtml(visitante)}</strong>
          <div class="meta">${escapeHtml(apartamento)} · ${escapeHtml(fecha)}</div>
        </div>
        <div style="text-align: right;">
          <div class="badge aprobado">${escapeHtml(tipo)}</div>
          <div class="meta" style="margin-top: var(--space-1);">Por: ${escapeHtml(autorizadoPor)}</div>
        </div>
      </div>
    `;
  }).join('');
}

async function cargarHistorial() {
  if (!historialLista) return;
  historialLista.innerHTML = '<div class="empty-state"><p>Cargando historial...</p></div>';

  try {
    const r = await fetch(`${API}/historial`, { headers: authHeaders() });
    const lista = await r.json();
    datosHistorial = lista || [];

    if (datosHistorial.length === 0) {
      historialLista.innerHTML = '<div class="empty-state"><p>No hay accesos registrados.</p></div>';
      return;
    }

    renderHistorial(datosHistorial);
  } catch (err) {
    historialLista.innerHTML = '<div class="empty-state"><p>Error al cargar el historial.</p></div>';
  }
}

function renderVisitasHoy(lista) {
  if (!visitasHoyLista) return;
  if (!lista || lista.length === 0) {
    visitasHoyLista.innerHTML = '<div class="empty-state"><p>No se encontraron coincidencias.</p></div>';
    return;
  }

  visitasHoyLista.innerHTML = lista.map(item => {
    const fechaValida = item.fecha_valida ? new Date(item.fecha_valida).toLocaleDateString('es-ES', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    }) : 'Hoy';
    const horaCreacion = item.fecha_creacion
      ? new Date(item.fecha_creacion).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
      : '—';

    return `
      <div class="item-list historial-item visitas-hoy-item">
        <div class="info">
          <strong>${escapeHtml(item.nombre_visitante)}</strong>
          <div class="meta">${escapeHtml(item.apartamento)} · ${escapeHtml(fechaValida)} · ${escapeHtml(horaCreacion)}</div>
          ${item.motivo ? `<div class="meta" style="margin-top: var(--space-1);">${escapeHtml(item.motivo)}</div>` : ''}
        </div>
        <div style="text-align: right;">
          <span class="badge pendiente">Pendiente</span>
        </div>
      </div>
    `;
  }).join('');
}

async function cargarVisitasHoy() {
  if (!visitasHoyLista) return;
  visitasHoyLista.innerHTML = '<div class="empty-state"><p>Cargando visitas esperadas...</p></div>';

  try {
    const r = await fetch(`${API}/visitas-hoy`, { headers: authHeaders() });
    const lista = await r.json();
    datosVisitasHoy = lista || [];

    if (datosVisitasHoy.length === 0) {
      visitasHoyLista.innerHTML = '<div class="empty-state"><p>No hay visitas esperadas para hoy.</p></div>';
      return;
    }

    renderVisitasHoy(datosVisitasHoy);
  } catch (err) {
    visitasHoyLista.innerHTML = '<div class="empty-state"><p>Error al cargar visitas de hoy.</p></div>';
  }
}

// Eventos de conexión
window.addEventListener('online', () => {
  actualizarIndicadorConexion();
  sincronizarPendientes();
});
window.addEventListener('offline', actualizarIndicadorConexion);

// Agregar indicador de conexión a la navbar
const navbarActions = document.querySelector('.navbar-actions');
if (navbarActions) {
  navbarActions.insertAdjacentElement('beforebegin', conexionIndicador);
}

actualizarIndicadorConexion();
cargar();