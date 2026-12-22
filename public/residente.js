const API = '/api';
const userEl = document.getElementById('user');
const btnSalir = document.getElementById('salir');

function getToken() {
  return localStorage.getItem('token');
}

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + getToken()
  };
}

// Elementos visitas
const fVisita = document.getElementById('fVisita');
const btnCrearVisita = document.getElementById('btnCrearVisita');
const msgVisita = document.getElementById('msgVisita');
const qrCard = document.getElementById('qrCard');
const qrImg = document.getElementById('qrImg');
const qrInfo = document.getElementById('qrInfo');
const btnDesc = document.getElementById('descargar');
const btnCopiar = document.getElementById('copiarToken');

// Elementos recurrentes
const fRecurrente = document.getElementById('fRecurrente');
const btnCrearRecurrente = document.getElementById('btnCrearRecurrente');
const msgRecurrente = document.getElementById('msgRecurrente');
const listaRecurrentes = document.getElementById('listaRecurrentes');

// Elementos avisos
const notifEl = document.getElementById('notif');

// Elementos historial
const listaVisitasHistorial = document.getElementById('listaVisitasHistorial');

// Tabs
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

let notificacionesLeidas = new Set();

// ---------- Utilidades UI ----------
function showAlert(el, text, type = 'error') {
  el.textContent = text;
  el.className = `alert alert-${type}`;
  el.classList.remove('oculto');
}

function hideAlert(el) {
  el.classList.add('oculto');
}

function setBtnLoading(btn, isLoading) {
  if (isLoading) {
    btn.classList.add('btn-loading');
    btn.disabled = true;
  } else {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

function emptyState(msg) {
  return `<div class="empty-state"><p>${msg}</p></div>`;
}

// ---------- Carga inicial ----------
async function cargar() {
  const r = await fetch(`${API}/usuario`, { headers: authHeaders() });
  if (!r.ok) { window.location.href = '/'; return; }
  const { usuario } = await r.json();
  userEl.textContent = `${usuario.nombre} (${usuario.apartamento})`;
  document.getElementById('apartamento').value = usuario.apartamento;

  cargarNotificaciones();
  cargarVisitasHistorial();
  cargarRecurrentes();

  setInterval(cargarNotificaciones, 15000);
}

// ---------- Tabs ----------
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-tab');

    tabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    tabContents.forEach(c => c.classList.remove('active', 'oculto'));
    document.getElementById(`tab-${target}`).classList.add('active');

    if (target === 'avisos') cargarNotificaciones();
    if (target === 'historial') cargarVisitasHistorial();
    if (target === 'recurrentes') cargarRecurrentes();
  });
});

btnSalir.addEventListener('click', async () => {
  setBtnLoading(btnSalir, true);
  await fetch(`${API}/logout`, { method: 'POST', headers: authHeaders() });
  setBtnLoading(btnSalir, false);
  window.location.href = '/';
});

// ---------- Visitas ----------
fVisita.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert(msgVisita);
  setBtnLoading(btnCrearVisita, true);

  const r = await fetch(`${API}/visitas`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      nombreVisitante: fVisita.nombre.value.trim(),
      motivo: fVisita.motivo.value.trim(),
      fechaValida: fVisita.fecha.value
      // apartamento se omite: el backend lo toma del token JWT
    })
  });
  const d = await r.json();

  if (!r.ok) {
    showAlert(msgVisita, d.error || 'Error al crear la visita', 'error');
    setBtnLoading(btnCrearVisita, false);
    return;
  }

  qrImg.src = d.qrDataUrl;
  qrInfo.textContent = `Visitante: ${d.visita.nombreVisitante} | Token: ${d.token}`;
  qrCard.classList.remove('oculto');
  fVisita.reset();
  hideAlert(msgVisita);
  setBtnLoading(btnCrearVisita, false);
});

btnDesc.addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = qrImg.src;
  a.download = 'qr-visita.png';
  a.click();
});

btnCopiar.addEventListener('click', async () => {
  const token = qrInfo.textContent.split('Token: ')[1];
  if (token) {
    await navigator.clipboard.writeText(token);
    btnCopiar.textContent = '✅ ¡Copiado!';
    setTimeout(() => btnCopiar.textContent = '📋 Copiar token', 2000);
  }
});

// ---------- Avisos (notificaciones) ----------
async function cargarNotificaciones() {
  const r = await fetch(`${API}/notificaciones`, { headers: authHeaders() });
  const lista = await r.json();

  if (lista.length === 0) {
    notifEl.innerHTML = emptyState('Sin avisos pendientes');
    return;
  }

  const nuevas = lista.filter(n => !n.leido && !notificacionesLeidas.has(n.id));
  nuevas.forEach(n => notificacionesLeidas.add(n.id));

  if (nuevas.length > 0) {
    mostrarAlertaNotificacion(nuevas[0]);
  }

  notifEl.innerHTML = lista.map(n => `
    <div class="item-list">
      <div class="info">
        <strong>${escapeHtml(n.nombreVisitante)}</strong>
        <div class="meta">${escapeHtml(n.mensaje || 'Visita sin aviso previo')} <br>
        Por: ${escapeHtml(n.notificadoPor)} · ${new Date(n.fecha).toLocaleString('es-ES')}</div>
      </div>
      <span class="badge ${n.leido ? 'pendiente' : 'aprobado'}">${n.leido ? 'Leído' : 'Nuevo'}</span>
    </div>
  `).join('');
}

function mostrarAlertaNotificacion(notif) {
  const alerta = document.createElement('div');
  alerta.className = 'alert alert-success';
  alerta.innerHTML = `
    <strong>🔔 Nueva visita sin aviso:</strong> ${escapeHtml(notif.nombreVisitante)} (${escapeHtml(notif.residente_apartamento)})<br>
    <small>${escapeHtml(notif.mensaje || 'Sin mensaje')}</small>
  `;
  notifEl.parentNode.insertBefore(alerta, notifEl);
  setTimeout(() => alerta.remove(), 8000);
}

// ---------- Historial ----------
async function cargarVisitasHistorial() {
  const r = await fetch(`${API}/visitas`, { headers: authHeaders() });
  const lista = await r.json();

  if (lista.length === 0) {
    listaVisitasHistorial.innerHTML = emptyState('Sin visitas registradas aún');
    return;
  }

  listaVisitasHistorial.innerHTML = lista.map(v => {
    const usado = v.usado ? 'aprobado' : 'pendiente';
    const textoEstado = v.usado ? '✅ Entregado' : '⏳ Pendiente';
    const fechaUso = v.fecha_uso ? new Date(v.fecha_uso).toLocaleString('es-ES') : '-';
    return `
      <div class="item-list">
        <div class="info">
          <strong>${escapeHtml(v.nombre_visitante)}</strong>
          <div class="meta">${escapeHtml(v.apartamento)} · ${escapeHtml(v.motivo || '-')} <br>
          Creado: ${new Date(v.fecha_creacion).toLocaleString('es-ES')} <br>
          Estado: ${textoEstado} ${v.usado ? `· Usado: ${fechaUso}` : ''}</div>
        </div>
        <div class="actions">
          ${!v.usado ? `
            <button class="btn btn-outline btn-sm" onclick="app.reenviarQR('${v.id}')">📤 Reenviar QR</button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
}

window.app = window.app || {};
window.app.reenviarQR = async (id) => {
  const r = await fetch(`${API}/visitas/${id}/qr`, { headers: authHeaders() });
  const d = await r.json();
  if (!r.ok) { alert(d.error || 'Error obteniendo QR'); return; }

  const modal = document.createElement('div');
  modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.7);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:1000;padding:20px;';
  modal.innerHTML = `
    <div style="background:#fff;padding:24px;border-radius:var(--radius-lg);text-align:center;max-width:300px;width:100%;max-height:90vh;overflow-y:auto;">
      <h3 style="margin-top:0;">📱 QR de Visita</h3>
      <img src="${d.qrDataUrl}" style="max-width:180px;border:1px solid var(--color-border);border-radius:var(--radius-md);padding:12px;background:#fff;margin-bottom:var(--space-3);">
      <p style="margin:12px 0 0;font-size:14px;color:var(--color-text-secondary);"><strong>${escapeHtml(d.visita.nombre_visitante)}</strong><br>${escapeHtml(d.visita.apartamento)}</p>
      <button id="cerrarModal" class="btn btn-primary btn-block">Cerrar</button>
    </div>
  `;
  document.body.appendChild(modal);
  document.getElementById('cerrarModal').addEventListener('click', () => modal.remove());
};

// ---------- Visitas Recurrentes ----------
fRecurrente.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert(msgRecurrente);
  setBtnLoading(btnCrearRecurrente, true);

  const diasValidos = ['lunes','martes','miercoles','jueves','viernes','sabado','domingo'];
  const r = await fetch(`${API}/visitas-recurrentes`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      nombrePersona: fRecurrente.nombrePersona.value.trim(),
      tipo: fRecurrente.tipoPersona.value,
      diasValidos,
      horaInicio: fRecurrente.horaInicio.value,
      horaFin: fRecurrente.horaFin.value,
      fechaExpiracion: fRecurrente.fechaExpiracion.value || null
    })
  });
  const d = await r.json();

  if (!r.ok) {
    showAlert(msgRecurrente, d.error || 'Error al crear la visita recurrente', 'error');
    setBtnLoading(btnCrearRecurrente, false);
    return;
  }

  const qrImgEl = document.createElement('img');
  qrImgEl.src = d.qrDataUrl;
  qrImgEl.style.maxWidth = '180px';
  qrImgEl.style.border = '1px solid var(--color-border)';
  qrImgEl.style.borderRadius = 'var(--radius-md)';
  qrImgEl.style.padding = 'var(--space-3)';
  qrImgEl.style.background = '#fff';

  const item = document.createElement('div');
  item.className = 'item-list';
  const exp = d.visita.fecha_expiracion ? ` · Expira: ${new Date(d.visita.fecha_expiracion).toLocaleString('es-ES')}` : ' · Sin expiración';
  item.innerHTML = `
    <div class="info">
      <strong>${escapeHtml(d.visita.nombre_persona)}</strong>
      <div class="meta">${escapeHtml(d.visita.tipo)} · Token: ${d.token}${exp}</div>
    </div>
  `;
  item.insertBefore(qrImgEl, item.firstChild);
  listaRecurrentes.prepend(item);

  fRecurrente.reset();
  hideAlert(msgRecurrente);
  setBtnLoading(btnCrearRecurrente, false);
});

async function cargarRecurrentes() {
  const r = await fetch(`${API}/visitas-recurrentes`, { headers: authHeaders() });
  const lista = await r.json();

  if (lista.length === 0) {
    listaRecurrentes.innerHTML = emptyState('Sin visitas recurrentes creadas');
    return;
  }

  listaRecurrentes.innerHTML = lista.map(c => {
    const exp = c.fecha_expiracion ? ` · Expira: ${new Date(c.fecha_expiracion).toLocaleString('es-ES')}` : ' · Sin expiración';
    return `
    <div class="item-list">
      <div class="info">
        <strong>${escapeHtml(c.nombre_persona)}</strong>
        <div class="meta">${escapeHtml(c.tipo)} · ${c.activo ? 'Activo' : 'Inactivo'} · Token: ${c.token}${exp}</div>
      </div>
      <button class="btn btn-outline btn-sm" onclick="app.toggleRecurrente('${c.id}', ${c.activo})">
        ${c.activo ? 'Desactivar' : 'Activar'}
      </button>
    </div>
  `;
  }).join('');
}

window.app.toggleRecurrente = async (id, activo) => {
  await fetch(`${API}/visitas-recurrentes/${id}/estado`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ activo: !activo })
  });
  cargarRecurrentes();
};

function escapeHtml(texto) {
  if (!texto) return '';
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

cargar();