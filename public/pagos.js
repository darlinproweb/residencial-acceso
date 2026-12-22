const API = '/api';
const userEl = document.getElementById('user');
const fPago = document.getElementById('fPago');
const msg = document.getElementById('msg');
const btnSubir = document.getElementById('btnSubirPago');
const lista = document.getElementById('lista');
const btnSalir = document.getElementById('salir');

// Tabs
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

async function cargar() {
  const r = await fetch(`${API}/usuario`);
  if (!r.ok) { window.location.href = '/'; return; }
  const { usuario } = await r.json();
  userEl.textContent = `${usuario.nombre} (${usuario.apartamento})`;
  cargarComprobantes();
}

function showAlert(text, type = 'error') {
  msg.textContent = text;
  msg.className = `alert alert-${type}`;
  msg.classList.remove('oculto');
}

function hideAlert() {
  msg.classList.add('oculto');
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

// Tabs
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-tab');

    tabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    tabContents.forEach(c => c.classList.remove('active', 'oculto'));
    document.getElementById(`tab-${target}`).classList.add('active');

    if (target === 'mis-comprobantes') cargarComprobantes();
  });
});

btnSalir.addEventListener('click', async () => {
  setBtnLoading(btnSalir, true);
  await fetch(`${API}/logout`, { method: 'POST', headers: authHeaders() });
  setBtnLoading(btnSalir, false);
  window.location.href = '/';
});

fPago.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  setBtnLoading(btnSubir, true);

  const archivo = fPago.archivo.files[0];
  if (!archivo) {
    showAlert('Selecciona un archivo antes de continuar.');
    setBtnLoading(btnSubir, false);
    return;
  }

  const fd = new FormData();
  fd.append('archivo', archivo);
  fd.append('mes', fPago.mes.value);
  fd.append('ano', fPago.ano.value);
  fd.append('monto', fPago.monto.value);
  fd.append('concepto', fPago.concepto.value.trim());

  const r = await fetch(`${API}/pagos/subir`, { method: 'POST', headers: authHeaders(), body: fd });
  const d = await r.json();

  if (!r.ok) {
    showAlert(d.error || 'Error al subir el comprobante');
    setBtnLoading(btnSubir, false);
    return;
  }

  showAlert('Comprobante subido correctamente', 'success');
  fPago.reset();
  setBtnLoading(btnSubir, false);
  cargarComprobantes();
});

async function cargarComprobantes() {
  const r = await fetch(`${API}/pagos/listar`, { headers: authHeaders() });
  const comps = await r.json();

  // Filtrar solo los del residente actual (el backend ya filtra, pero doble seguro)
  const mis = comps.filter(c => c.residente_apartamento === userEl.textContent.match(/\((.+)\)/)?.[1]);

  if (mis.length === 0) {
    lista.innerHTML = `
      <div class="empty-state">
        <p>Sin comprobantes registrados aún</p>
      </div>`;
    return;
  }

  lista.innerHTML = mis.map(c => `
    <div class="item-list">
      <div class="info">
        <strong>${escapeHtml(c.nombre_original || 'Comprobante')}</strong>
        <div class="meta">Mes ${c.mes}/${c.ano} - $${c.monto.toFixed(2)} <br>
        Estado: <strong>${c.estado}</strong> ${c.observacion ? '- ' + escapeHtml(c.observacion) : ''}</div>
      </div>
      <span class="badge ${c.estado}">${c.estado}</span>
    </div>
  `).join('');
}

function escapeHtml(texto) {
  if (!texto) return '';
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

cargar();
