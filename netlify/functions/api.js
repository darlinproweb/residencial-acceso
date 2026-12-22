/**
 * Netlify Function: API principal del proyecto Residencial
 * Envuelve la aplicación Express con serverless-http para ejecutarse en Netlify Functions.
 *
 * Todas las rutas /api/* se redirigen aquí desde netlify.toml.
 * El servidor Express vive en server.js y se exporta como `module.exports = app`.
 */

const serverless = require('serverless-http');
const app = require('../../server.js');

// Manejo de CORS para peticiones desde el frontend
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Requested-With'
  );
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

module.exports.handler = serverless(app);
