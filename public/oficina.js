const API = '/api';
const userEl = document.getElementById('user');
const lista = document.getElementById('lista');
const btnSalir = document.getElementById('salir');

function getToken() {
  return localStorage.getItem('token');
}

function authHeaders() {
  return {
    'Authorization': 'Bearer ' + getToken()
  };
}

// Elementos usuarios
const fUsuario = document.getElementById('fUsuario');
const btnCrearUsuario = document.getElementById('btnCrearUsuario');
const msgUsuario = document.getElementById('msgUsuario');
const msgUsuarioExito = document.getElementById('msgUsuarioExito');

// Tabs
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

async function cargar() {
  const r = await fetch(`${API}/usuario`, { headers: authHeaders() });
  if (!r.ok) { window.location.href = '/'; return; }
  const { usuario } = await r.json();
  userEl.textContent = `${usuario.nombre} (${usuario.rol})`;
  cargarComprobantes();
}

btnSalir.addEventListener('click', async () => {
  setBtnLoading(btnSalir, true);
  await fetch(`${API}/logout`, { method: 'POST', headers: authHeaders() });
  setBtnLoading(btnSalir, false);
  window.location.href = '/';
});

// ---------- Utilidades UI ----------
function showAlert(el, text, type = 'error') {
  el.textContent = text;
  el.className = `alert alert-${type}`;
  el.classList.remove('oculto');
}

function hideAlert(el) {
  el.classList.add('oculto');
}

// ---------- Tabs ----------
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-tab');

    tabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    tabContents.forEach(c => c.classList.remove('active', 'oculto'));
    document.getElementById(`tab-${target}`).classList.add('active');

    hideAlert(msgUsuario);
    hideAlert(msgUsuarioExito);

    if (target === 'comprobantes') cargarComprobantes();
  });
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

async function cargarComprobantes() {
  const r = await fetch(`${API}/pagos/listar`, { headers: authHeaders() });
  const comps = await r.json();

  if (comps.length === 0) {
    lista.innerHTML = `
      <div class="empty-state">
        <p>Sin comprobantes registrados aún</p>
      </div>`;
    return;
  }

  lista.innerHTML = comps.map(c => `
    <div class="item-list">
      <div class="info">
        <strong>${escapeHtml(c.residente_nombre || '-')}</strong>
        <div class="meta">🏠 ${escapeHtml(c.residente_apartamento || '-')} <br>
        Mes ${c.mes}/${c.ano} - Monto: $${c.monto.toFixed(2)} <br>
        ${c.concepto ? 'Concepto: ' + escapeHtml(c.concepto) + '<br>' : ''}
        ${c.observacion ? 'Observación: ' + escapeHtml(c.observacion) + '<br>' : ''}
        Revisado: ${c.fecha_revision ? new Date(c.fecha_revision).toLocaleString() : 'Pendiente'}</div>
      </div>
      <div class="actions" style="flex-direction: column; align-items: flex-end; gap: var(--space-2);">
        <a href="/uploads/${escapeHtml(c.archivo)}" target="_blank" class="btn btn-outline btn-sm">📄 Ver archivo</a>
        <span class="badge ${c.estado}">${c.estado}</span><br>
        ${c.estado === 'pendiente' ? `
          <button class="btn btn-primary btn-sm" onclick="app.cambiarEstado('${c.id}', 'aprobado', this)">Aprobar</button>
          <button class="btn btn-outline btn-sm" onclick="app.cambiarEstado('${c.id}', 'rechazado', this)">Rechazar</button>
        ` : ''}
      </div>
    </div>
  `).join('');
}

window.app = window.app || {};
window.app.cambiarEstado = async (id, estado, btn) => {
  const obs = prompt('Observación (opcional):');
  if (btn) setBtnLoading(btn, true);

  // Seleccionar archivo de factura (opcional)
  const facturaFile = await new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.jpg,.jpeg,.png,.pdf';
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });

  try {
    const formData = new FormData();
    formData.append('estado', estado);
    formData.append('observacion', obs || '');
    if (facturaFile) {
      formData.append('factura', facturaFile);
    }

    const r = await fetch(`${API}/pagos/${id}/estado`, {
      method: 'PUT',
      headers: authHeaders(),
      body: formData
    });
    if (!r.ok) {
      const d = await r.json();
      alert(d.error || 'Error al actualizar estado');
      return;
    }
    alert(`Comprobante ${estado === 'aprobado' ? 'aprobado' : 'rechazado'} correctamente`);
    cargarComprobantes();
  } finally {
    if (btn) setBtnLoading(btn, false);
  }
};

function escapeHtml(texto) {
  if (!texto) return '';
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

// ---------- Crear usuario residente ----------
fUsuario.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert(msgUsuario);
  hideAlert(msgUsuarioExito);
  setBtnLoading(btnCrearUsuario, true);

  const r = await fetch(`${API}/usuarios`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      nombre: fUsuario.nombre.value.trim(),
      email: fUsuario.email.value.trim(),
      password: fUsuario.password.value,
      apartamento: fUsuario.apartamento.value.trim()
    })
  });
  const d = await r.json();

  if (!r.ok) {
    showAlert(msgUsuario, d.error || 'Error al crear el usuario', 'error');
    setBtnLoading(btnCrearUsuario, false);
    return;
  }

  showAlert(msgUsuarioExito, `Usuario ${d.usuario.nombre} creado correctamente con correo ${d.usuario.email}`, 'success');
  fUsuario.reset();
  setBtnLoading(btnCrearUsuario, false);
});

cargar();