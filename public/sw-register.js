(() => {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then((registration) => {
        console.log('Service Worker registrado:', registration.scope);
      })
      .catch((err) => {
        console.error('Error al registrar Service Worker:', err);
      });
  });
})();