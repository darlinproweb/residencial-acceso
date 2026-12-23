require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const multer = require('multer');
const nodemailer = require('nodemailer');
const { createClient } = require('@supabase/supabase-js');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;

// ---------- Supabase ----------
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('⚠️  Faltan variables SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env');
}

const supabase = createClient(supabaseUrl, supabaseKey);

// ---------- Supabase Storage (en lugar de carpeta uploads local) ----------
const STORAGE_BUCKET = 'comprobantes';

// ---------- Email (Nodemailer) ----------
let transporter = null;

async function getTransporter() {
  if (transporter) return transporter;
  try {
    const testAccount = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST || 'smtp.ethereal.email',
      port: parseInt(process.env.EMAIL_PORT) || 587,
      secure: false,
      auth: {
        user: process.env.EMAIL_USER || testAccount.user,
        pass: process.env.EMAIL_PASS || testAccount.pass
      }
    });
    console.log('Email configurado (Ethereal prueba):', process.env.EMAIL_USER || testAccount.user);
  } catch (e) {
    console.warn('No se pudo configurar email:', e.message);
  }
  return transporter;
}

async function enviarEmail({ to, subject, text, html, attachments = [] }) {
  try {
    const transport = await getTransporter();
    if (!transport) return { ok: false };
    const info = await transport.sendMail({
      from: 'Residencial <noreply@residencial.com>',
      to, subject, text, html, attachments
    });
    console.log('Email enviado a:', to);
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    console.error('Error email:', err.message);
    return { ok: false };
  }
}

async function hashPassword(s) {
  return await bcrypt.hash(s, 12);
}

async function verifyPassword(s, hash) {
  return await bcrypt.compare(s, hash);
}

// ---------- JWT Auth (reemplaza a express-session) ----------
function generarToken(usuario) {
  return jwt.sign(
    {
      id: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      rol: usuario.rol,
      apartamento: usuario.apartamento
    },
    process.env.JWT_SECRET || 'residencial-jwt-secreto',
    { expiresIn: '24h' }
  );
}

function autenticado(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No autenticado' });

  jwt.verify(token, process.env.JWT_SECRET || 'residencial-jwt-secreto', (err, usuario) => {
    if (err) return res.status(403).json({ error: 'Token invalido o expirado' });
    req.usuario = usuario;
    next();
  });
}

function rol(rolName) {
  return (req, res, next) => {
    if (req.usuario.rol !== rolName) return res.status(403).json({ error: 'Acceso denegado' });
    next();
  };
}

// ---------- Middleware de seguridad global ----------
const isDev = process.env.NODE_ENV !== 'production';

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      fontSrc: ["'self'", "https:", "data:"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      imgSrc: ["'self'", "data:"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://unpkg.com"],
      scriptSrcAttr: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "https:", "'unsafe-inline'"],
      upgradeInsecureRequests: isDev ? null : [],
    },
  },
}));
app.use(helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }));

app.use(express.json());

// No-cache middleware
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

// ---------- Rate limiting para login ----------
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Demasiados intentos de inicio de sesion. Intenta de nuevo en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ---------- Auth ----------
app.post('/api/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body;
  const { data, error } = await supabase
    .from('usuarios')
    .select('*')
    .eq('email', email)
    .single();

  if (error || !data) return res.status(401).json({ error: 'Credenciales invalidas' });

  const passwordValida = await verifyPassword(password, data.password_hash);
  if (!passwordValida) return res.status(401).json({ error: 'Credenciales invalidas' });

  const token = generarToken(data);
  const redirect = data.rol === 'residente' ? '/residente' : data.rol === 'seguridad' ? '/seguridad' : '/oficina';
  res.json({ ok: true, token, redirect });
});

app.post('/api/logout', (req, res) => {
  res.json({ ok: true });
});

// ---------- Oficina: Crear usuario residente ----------
app.post('/api/usuarios', autenticado, rol('oficina'), async (req, res) => {
  const { nombre, email, password, apartamento } = req.body;
  if (!nombre || !email || !password || !apartamento) {
    return res.status(400).json({ error: 'Todos los campos son requeridos' });
  }

  const { data: existente } = await supabase
    .from('usuarios')
    .select('id')
    .eq('email', email)
    .single();
  if (existente) {
    return res.status(400).json({ error: 'Ya existe un usuario con ese correo' });
  }

  const passwordHash = await hashPassword(password);
  const { data, error } = await supabase
    .from('usuarios')
    .insert([{
      nombre,
      email,
      password_hash: passwordHash,
      rol: 'residente',
      apartamento
    }])
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  res.json({ ok: true, usuario: data });
});

app.get('/api/usuario', autenticado, (req, res) => {
  res.json({ usuario: req.usuario });
});

// Las vistas HTML se sirven directamente desde Netlify (public/), no desde Express.

// ---------- Residente: Visitas ----------
app.get('/api/visitas', autenticado, rol('residente'), async (req, res) => {
  const { data, error } = await supabase
    .from('visitas')
    .select('*')
    .eq('residente_id', req.usuario.id)
    .order('fecha_creacion', { ascending: false });
  res.json(data || []);
});

app.post('/api/visitas', autenticado, rol('residente'), async (req, res) => {
  const { nombreVisitante, motivo, fechaValida } = req.body;
  if (!nombreVisitante) return res.status(400).json({ error: 'Nombre del visitante requerido' });

  if (fechaValida) {
    const hoy = new Date().toISOString().split('T')[0];
    if (fechaValida < hoy) {
      return res.status(400).json({ error: 'La fecha valida no puede ser en el pasado' });
    }
  }

  const apartamentoDestino = req.usuario.apartamento;
  const token = uuidv4();
  const { data, error } = await supabase
    .from('visitas')
    .insert([{
      token,
      residente_id: req.usuario.id,
      residente_nombre: req.usuario.nombre,
      residente_apartamento: apartamentoDestino,
      nombre_visitante: nombreVisitante,
      apartamento: apartamentoDestino,
      motivo: motivo || '',
      fecha_valida: fechaValida || null,
      usado: false,
      fecha_creacion: new Date().toISOString()
    }])
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  const qrDataUrl = await QRCode.toDataURL(token, { width: 300, margin: 2 });
  res.json({ ok: true, visita: data, qrDataUrl, token });
});

// ---------- Seguridad: Validar QR ----------
app.get('/api/validar/:token', autenticado, rol('seguridad'), async (req, res) => {
  const { data: visita, error } = await supabase
    .from('visitas')
    .select('*')
    .eq('token', req.params.token)
    .single();

  if (error || !visita) return res.json({ valido: false, motivo: 'QR no valido' });
  if (visita.usado) return res.json({ valido: false, motivo: 'QR ya usado', visita: { nombreVisitante: visita.nombre_visitante, apartamento: visita.residente_apartamento } });

  if (visita.fecha_valida) {
    const hoy = new Date().toISOString().split('T')[0];
    if (visita.fecha_valida < hoy) {
      return res.json({ valido: false, motivo: 'QR expirado' });
    }
  }

  await supabase
    .from('visitas')
    .update({ usado: true, fecha_uso: new Date().toISOString() })
    .eq('id', visita.id);

  await supabase.from('historial').insert([{
    visita_id: visita.id,
    tipo: 'permitido',
    observacion: 'Acceso autorizado',
    usuario: req.usuario.nombre
  }]);

  res.json({
    valido: true,
    visita: {
      nombreVisitante: visita.nombre_visitante,
      residente: visita.residente_nombre,
      apartamento: visita.residente_apartamento
    }
  });
});

// ---------- Seguridad: Registrar salida ----------
app.post('/api/salida/:token', autenticado, rol('seguridad'), async (req, res) => {
  const { data: visita, error } = await supabase
    .from('visitas')
    .select('*')
    .eq('token', req.params.token)
    .single();

  if (error || !visita) return res.status(404).json({ error: 'Visita no encontrada' });

  await supabase
    .from('visitas')
    .update({ fecha_salida: new Date().toISOString() })
    .eq('id', visita.id);

  await supabase.from('historial').insert([{
    visita_id: visita.id,
    tipo: 'salida',
    observacion: 'Salida registrada por seguridad',
    usuario: req.usuario.nombre
  }]);

  res.json({ ok: true });
});

// ---------- Seguridad: Visita sin aviso ----------
app.post('/api/notificar', autenticado, rol('seguridad'), async (req, res) => {
  const { apartamento, nombreVisitante, mensaje } = req.body;
  if (!apartamento || !nombreVisitante) return res.status(400).json({ error: 'Datos requeridos' });

  const { data: residente } = await supabase
    .from('usuarios')
    .select('*')
    .eq('rol', 'residente')
    .eq('apartamento', apartamento)
    .single();

  if (!residente) return res.status(404).json({ error: 'Residente no encontrado' });

  await supabase.from('notificaciones').insert([{
    residente_id: residente.id,
    residente_nombre: residente.nombre,
    residente_apartamento: residente.apartamento,
    nombre_visitante: nombreVisitante,
    mensaje: mensaje || '',
    leido: false,
    fecha_creacion: new Date().toISOString(),
    notificado_por: req.usuario.nombre
  }]);

  res.json({ ok: true });
});

app.get('/api/notificaciones', autenticado, rol('residente'), async (req, res) => {
  const { data } = await supabase
    .from('notificaciones')
    .select('*')
    .eq('residente_id', req.usuario.id)
    .order('fecha_creacion', { ascending: false });
  res.json(data || []);
});

// ---------- Pagos: Subir comprobante ----------
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.pdf'];

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return cb(new Error('Extension no permitida. Validas: ' + ALLOWED_EXTENSIONS.join(', ')), false);
  }
  cb(null, true);
};

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter
});

const storageFactura = multer.memoryStorage();
const fileFilterFactura = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return cb(new Error('Extension no permitida. Validas: ' + ALLOWED_EXTENSIONS.join(', ')), false);
  }
  cb(null, true);
};

const uploadFactura = multer({
  storage: storageFactura,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: fileFilterFactura
});

async function uploadToSupabaseStorage(buffer, originalName, prefix) {
  const ext = path.extname(originalName).toLowerCase();
  const safeName = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = prefix + Date.now() + '_' + safeName + ext;

  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(fileName, buffer, {
    contentType: 'application/octet-stream', upsert: false
  });

  if (error) throw error;

  const { data: urlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(fileName);

  return {
    fileName: fileName,
    ruta: urlData.publicUrl,
    nombreOriginal: originalName
  };
}


app.post('/api/pagos/subir', autenticado, rol('residente'), upload.single('archivo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Archivo requerido' });

  const { mes, ano, monto, concepto } = req.body;

  let archivoInfo;
  try {
    archivoInfo = await uploadToSupabaseStorage(req.file.buffer, req.file.originalname, 'comprobante_');
  } catch (err) {
    return res.status(500).json({ error: 'Error al subir archivo al almacenamiento: ' + err.message });
  }

  const { data, error } = await supabase
    .from('comprobantes')
    .insert([{
      residente_id: req.usuario.id,
      residente_nombre: req.usuario.nombre,
      residente_apartamento: req.usuario.apartamento,
      archivo: archivoInfo.fileName,
      nombre_original: archivoInfo.nombreOriginal,
      ruta: archivoInfo.ruta,
      mes: parseInt(mes),
      ano: parseInt(ano),
      monto: parseFloat(monto) || 0,
      concepto: concepto || '',
      estado: 'pendiente',
      fecha_subida: new Date().toISOString()
    }])
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  const { data: oficina } = await supabase
    .from('usuarios')
    .select('email')
    .eq('rol', 'oficina')
    .single();

  if (oficina && oficina.email) {
    await enviarEmail({
      to: oficina.email,
      subject: 'Nuevo comprobante - ' + req.usuario.apartamento,
      html: '<h2>Nuevo comprobante de mantenimiento</h2>' +
        '<p>' + req.usuario.nombre + ' (' + req.usuario.apartamento + ') - Mes ' + mes + '/' + ano + '</p>' +
        '<p>Monto: $' + monto + '</p>' +
        '<p>Concepto: ' + (concepto || '-') + '</p>' +
        '<p>Archivo: <a href="' + archivoInfo.ruta + '">' + archivoInfo.nombreOriginal + '</a></p>'
    }).catch((err) => console.error('Error enviando email a oficina:', err.message));
  }

  res.json({ ok: true, comprobante: data });
});

app.get('/api/pagos/listar', autenticado, async (req, res) => {
  let query = supabase.from('comprobantes').select('*').order('fecha_subida', { ascending: false });
  if (req.usuario.rol !== 'oficina') {
    query = query.eq('residente_id', req.usuario.id);
  }
  const { data } = await query;
  res.json(data || []);
});
app.put('/api/pagos/:id/estado', autenticado, rol('oficina'), uploadFactura.single('factura'), async (req, res) => {
  const { id } = req.params;
  const { estado, observacion } = req.body;
  if (!estado || !['aprobado', 'rechazado'].includes(estado)) {
    return res.status(400).json({ error: 'Estado invalido' });
  }

  const { data: comprobante, error } = await supabase
    .from('comprobantes')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !comprobante) return res.status(404).json({ error: 'No encontrado' });

  const updateData = {
    estado: estado,
    observacion: observacion || '',
    revisado_por: req.usuario.nombre,
    fecha_revision: new Date().toISOString()
  };

  let facturaInfo = null;
  if (req.file) {
    try {
      facturaInfo = await uploadToSupabaseStorage(req.file.buffer, req.file.originalname, 'factura_');
      updateData.factura_oficina = facturaInfo.fileName;
      updateData.nombre_factura = facturaInfo.nombreOriginal;
      updateData.ruta_factura = facturaInfo.ruta;
    } catch (err) {
      return res.status(500).json({ error: 'Error al subir factura: ' + err.message });
    }
  }

  await supabase
    .from('comprobantes')
    .update(updateData)
    .eq('id', id);

  const { data: residente } = await supabase
    .from('usuarios')
    .select('email')
    .eq('id', comprobante.residente_id)
    .single();

  if (residente && residente.email) {
    await enviarEmail({
      to: residente.email,
      subject: 'Comprobante ' + (estado === 'aprobado' ? 'Aprobado' : 'Rechazado') + ' - ' + comprobante.mes + '/' + comprobante.ano,
      html: '<h2>Estado de tu pago</h2>' +
        '<p>Estado: <strong>' + estado + '</strong></p>' +
        '<p>Observación: ' + (observacion || '-') + '</p>' +
        (facturaInfo ? '<p>Factura emitida: <a href="' + facturaInfo.ruta + '">' + facturaInfo.nombreOriginal + '</a></p>' : '') +
        '<p>Comprobante original: <a href="' + comprobante.ruta + '">' + comprobante.nombre_original + '</a></p>'
    }).catch((err) => console.error('Error enviando email al residente:', err.message));
  }

  res.json({ ok: true });
});
app.get('/api/visitas/:id/qr', autenticado, rol('residente'), async (req, res) => {
  const { id } = req.params;
  const { data: visita, error } = await supabase
    .from('visitas')
    .select('*')
    .eq('id', id)
    .eq('residente_id', req.usuario.id)
    .single();

  if (error || !visita) return res.status(404).json({ error: 'Visita no encontrada' });

  const qrDataUrl = await QRCode.toDataURL(visita.token, { width: 300, margin: 2 });
  res.json({ ok: true, qrDataUrl, visita });
});

app.get('/api/visitas-recurrentes', autenticado, async (req, res) => {
  let query = supabase.from('visitas_recurrentes').select('*').order('fecha_creacion', { ascending: false });
  if (req.usuario.rol === 'residente') {
    query = query.eq('residente_id', req.usuario.id);
  }
  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/visitas-recurrentes', autenticado, rol('residente'), async (req, res) => {
  const { nombrePersona, tipo, diasValidos, horaInicio, horaFin, fechaExpiracion } = req.body;
  if (!nombrePersona) return res.status(400).json({ error: 'Nombre requerido' });

  const token = uuidv4();
  const { data, error } = await supabase
    .from('visitas_recurrentes')
    .insert([{
      residente_id: req.usuario.id,
      nombre_persona: nombrePersona,
      tipo: tipo || 'empleado',
      token: token,
      dias_validos: diasValidos || ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'],
      hora_inicio: horaInicio || '06:00',
      hora_fin: horaFin || '22:00',
      fecha_expiracion: fechaExpiracion || null,
      activo: true
    }])
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  const qrDataUrl = await QRCode.toDataURL(token, { width: 300, margin: 2 });
  res.json({ ok: true, visita: data, qrDataUrl, token });
});

app.put('/api/visitas-recurrentes/:id/estado', autenticado, async (req, res) => {
  const { id } = req.params;
  const { activo } = req.body;

  const { data: v, error } = await supabase
    .from('visitas_recurrentes')
    .select('residente_id')
    .eq('id', id)
    .single();

  if (error || !v) return res.status(404).json({ error: 'No encontrado' });

  if (req.usuario.rol !== 'oficina' && req.usuario.rol !== 'seguridad' && v.residente_id !== req.usuario.id) {
    return res.status(403).json({ error: 'No autorizado' });
  }

  await supabase
    .from('visitas_recurrentes')
    .update({ activo: activo })
    .eq('id', id);

  res.json({ ok: true });
});

app.get('/api/validar-recurrente/:token', autenticado, rol('seguridad'), async (req, res) => {
  const { data: v, error } = await supabase
    .from('visitas_recurrentes')
    .select('*')
    .eq('token', req.params.token)
    .single();

  if (error || !v) return res.json({ valido: false, motivo: 'QR recurrente no valido' });
  if (!v.activo) return res.json({ valido: false, motivo: 'Visita recurrente desactivada' });

  if (v.fecha_expiracion) {
    const ahoraUtc = new Date();
    if (ahoraUtc > new Date(v.fecha_expiracion)) {
      return res.json({ valido: false, motivo: 'El codigo recurrente ha expirado' });
    }
  }

  const ahoraRD = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Santo_Domingo' }));
  const dia = ahoraRD.toLocaleDateString('es-ES', { weekday: 'long' }).toLowerCase();
  const hora = ahoraRD.toTimeString().slice(0, 5);

  if (!v.dias_validos.includes(dia)) {
    return res.json({ valido: false, motivo: 'No es un día válido para esta visita' });
  }
  if (hora < v.hora_inicio || hora > v.hora_fin) {
    return res.json({ valido: false, motivo: 'Fuera de horario permitido' });
  }

  await supabase.from('historial').insert([{
    visita_id: null,
    tipo: 'permitido',
    observacion: 'Acceso recurrente autorizado',
    usuario: req.usuario.nombre
  }]);

  res.json({
    valido: true,
    visita: {
      nombreVisitante: v.nombre_persona,
      tipo: v.tipo || 'Recurrente'
    }
  });
});

// ---------- Seguridad: Visitas esperadas hoy ----------
app.get('/api/visitas-hoy', autenticado, rol('seguridad'), async (req, res) => {
  const hoy = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase
    .from('visitas')
    .select('*')
    .or(`fecha_valida.eq.${hoy},fecha_creacion.gte.${hoy}T00:00:00.000Z`)
    .eq('usado', false)
    .order('fecha_creacion', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// ---------- Seguridad: Historial de accesos ----------
app.get('/api/historial', autenticado, rol('seguridad'), async (req, res) => {
  const { data, error } = await supabase
    .from('historial')
    .select('*, visitas(nombre_visitante, residente_apartamento)')
    .order('fecha_creacion', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'El archivo excede el tamaño máximo permitido (5 MB)' });
    }
    return res.status(400).json({ error: err.message });
  }
  console.error('Error:', err.message);
  res.status(500).json({ error: err.message || 'Error interno' });
});

if (require.main === module) {
  app.listen(PORT, async () => {
    console.log('Servidor: http://localhost:' + PORT);
    console.log('Usuarios: seguridad@residencial.com / juan@email.com / oficina@residencial.com (clave: 1234)');

    try {
      const { error } = await supabase.from('visitas_recurrentes').select('*').limit(0);
      if (error && error.code === '42P01') {
        console.log('Tabla visitas_recurrentes no existe. Ejecuta el schema.sql en Supabase.');
      }
    } catch (e) {
      console.log('Verifica que la tabla visitas_recurrentes exista en Supabase.');
    }
  });
}

module.exports = app;