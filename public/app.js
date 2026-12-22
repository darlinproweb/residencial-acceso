const API = '/api';
const f = document.getElementById('f');
const msg = document.getElementById('msg');
const btnSubmit = f.querySelector('button[type="submit"]');

function showAlert(text, type = 'error') {
  msg.textContent = text;
  msg.className = `alert alert-${type}`;
  msg.classList.remove('oculto');
}

function hideAlert() {
  msg.classList.add('oculto');
}

function setLoading(isLoading) {
  if (isLoading) {
    btnSubmit.classList.add('btn-loading');
    btnSubmit.disabled = true;
  } else {
    btnSubmit.classList.remove('btn-loading');
    btnSubmit.disabled = false;
  }
}

f.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  setLoading(true);

  try {
    const r = await fetch(`${API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: f.email.value.trim(),
        password: f.password.value
      })
    });
    const d = await r.json();

    if (!r.ok) {
      showAlert(d.error || 'Credenciales inválidas', 'error');
      return;
    }

    // Guardar token JWT en localStorage
    if (d.token) {
      localStorage.setItem('token', d.token);
    }

    showAlert('¡Bienvenido! Redirigiendo...', 'success');
    setTimeout(() => {
      window.location.href = d.redirect || '/';
    }, 800);
  } catch (err) {
    showAlert('No se pudo conectar con el servidor. Intenta de nuevo.', 'error');
  } finally {
    setLoading(false);
  }
});