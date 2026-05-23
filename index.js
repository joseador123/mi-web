require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const fs = require('fs');
const crypto = require('crypto');
const { verificarToken, verificarAdmin } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const yachts = require('./data/yachts');
const db = require('./database');
const { Resend } = require('resend');
const resendPwd = new Resend(process.env.RESEND_API_KEY);

const app = express();

// ── WEBSOCKET SERVER ──
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const clientes = new Set();

wss.on('connection', (ws) => {
  clientes.add(ws);
  console.log(`🔌 Cliente WebSocket conectado (${clientes.size} total)`);
  ws.on('close', () => {
    clientes.delete(ws);
    console.log(`🔌 Cliente WebSocket desconectado (${clientes.size} total)`);
  });
});

function notificar(tipo, mensaje, extra = {}) {
  const data = JSON.stringify({ tipo, mensaje, ...extra, fecha: new Date().toLocaleTimeString('es-ES') });
  clientes.forEach(ws => { if (ws.readyState === WebSocket.OPEN) ws.send(data); });
}
app.set('notificar', notificar);

// ── RATE LIMITING ──
const limitLogin = rateLimit({ windowMs: 15*60*1000, max: 5, message: { error: 'Demasiados intentos de login. Espera 15 minutos.' }, standardHeaders: true, legacyHeaders: false });
const limitRegister = rateLimit({ windowMs: 60*60*1000, max: 3, message: { error: 'Demasiados registros desde esta IP. Espera 1 hora.' }, standardHeaders: true, legacyHeaders: false });
const limitApi = rateLimit({ windowMs: 60*1000, max: 100, message: { error: 'Demasiadas peticiones. Espera un momento.' }, standardHeaders: true, legacyHeaders: false });
const limitStripe = rateLimit({ windowMs: 60*60*1000, max: 10, message: { error: 'Demasiados intentos de pago. Espera 1 hora.' }, standardHeaders: true, legacyHeaders: false });

app.use('/webhook/stripe', express.raw({ type: 'application/json' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth/login', limitLogin);
app.use('/api/auth/register', limitRegister);
app.use('/api/stripe/checkout', limitStripe);
app.use('/api/stripe/suscripcion', limitStripe);
app.use('/api', limitApi);

// ── RUTAS PÚBLICAS ──
app.get('/forgot-password', (req, res) => res.sendFile(path.join(__dirname, 'views/forgot-password.html')));
app.get('/reset-password', (req, res) => res.sendFile(path.join(__dirname, 'views/reset-password.html')));

app.use('/', authRoutes);
app.use('/', dashboardRoutes);
app.use('/dashboard', dashboardRoutes);
const stripeRoutes = require('./routes/stripe');
app.use('/', stripeRoutes);

// ── MULTER ──
if (!fs.existsSync('./public/uploads')) fs.mkdirSync('./public/uploads', { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, './public/uploads/'),
  filename: (req, file, cb) => { const ext = file.originalname.split('.').pop(); cb(null, `yacht_${req.params.id}_${Date.now()}.${ext}`); }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (req, file, cb) => { const tipos = ['image/jpeg', 'image/png', 'image/webp']; if (tipos.includes(file.mimetype)) cb(null, true); else cb(new Error('Solo JPG, PNG o WEBP')); } });

app.post('/api/admin/yachts/:id/imagen', verificarAdmin, upload.single('imagen'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No se subió ninguna imagen' });
  const url = '/uploads/' + req.file.filename;
  db.run(`INSERT INTO yacht_imagenes (yacht_id, url, fecha) VALUES (?, ?, datetime('now'))`, [req.params.id, url], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true, url, id: this.lastID });
  });
});

app.delete('/api/admin/imagenes/:id', verificarAdmin, (req, res) => {
  db.get(`SELECT url FROM yacht_imagenes WHERE id = ?`, [req.params.id], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'No encontrada' });
    const filePath = './public' + row.url;
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    db.run(`DELETE FROM yacht_imagenes WHERE id = ?`, [req.params.id], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ ok: true });
    });
  });
});

app.get('/api/yachts/:id/imagenes', (req, res) => {
  db.all(`SELECT id, url FROM yacht_imagenes WHERE yacht_id = ? ORDER BY id DESC`, [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// ── DISPONIBILIDAD ──
app.get('/api/yachts/:id/disponibilidad', (req, res) => {
  db.all(`SELECT fecha, horas FROM pagos WHERE yacht_id = ? AND estado != 'cancelado' ORDER BY fecha ASC`, [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/yachts/:id/disponible', (req, res) => {
  const { fecha } = req.query;
  if (!fecha) return res.status(400).json({ error: 'Falta la fecha' });
  db.get(`SELECT COUNT(*) as reservas FROM pagos WHERE yacht_id = ? AND fecha = ? AND estado != 'cancelado'`, [req.params.id, fecha], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ disponible: row.reservas === 0, reservas: row.reservas });
  });
});

// ── YATES ──
app.get('/yate/:id', (req, res) => res.sendFile(path.join(__dirname, 'views/yate.html')));

app.get('/api/yachts', (req, res) => {
  const { type, maxPrice, sort, page = 1, limit = 6, search } = req.query;
  let result = [...yachts];
  if (type && type !== 'all') result = result.filter(y => y.type.toLowerCase().includes(type.toLowerCase()));
  if (maxPrice) result = result.filter(y => y.pricePerHour <= parseInt(maxPrice));
  if (search) result = result.filter(y => y.name.toLowerCase().includes(search.toLowerCase()) || y.location.toLowerCase().includes(search.toLowerCase()) || y.type.toLowerCase().includes(search.toLowerCase()));
  if (sort === 'price-asc') result.sort((a, b) => a.pricePerHour - b.pricePerHour);
  if (sort === 'price-desc') result.sort((a, b) => b.pricePerHour - a.pricePerHour);
  if (sort === 'rating') result.sort((a, b) => b.rating - a.rating);
  const total = result.length;
  const inicio = (parseInt(page) - 1) * parseInt(limit);
  const pagina = result.slice(inicio, inicio + parseInt(limit));
  res.json({ yachts: pagina, total, page: parseInt(page), limit: parseInt(limit), hasMore: inicio + pagina.length < total });
});

app.get('/api/yachts/:id', (req, res) => {
  const yacht = yachts.find(y => y.id === parseInt(req.params.id));
  if (!yacht) return res.status(404).json({ error: 'No encontrado' });
  res.json(yacht);
});

app.post('/api/book', (req, res) => {
  const { yachtId, hours, date, name } = req.body;
  const yacht = yachts.find(y => y.id === parseInt(yachtId));
  if (!yacht) return res.status(404).json({ error: 'No encontrado' });
  const total = yacht.pricePerHour * parseInt(hours);
  res.json({ success: true, booking: { id: 'BK' + Math.random().toString(36).substr(2, 8).toUpperCase(), yacht: yacht.name, hours, date, name, total } });
});

// ── CHAT ──
app.post('/api/chat/mensaje', (req, res) => {
  const { mensaje, usuario_nombre, usuario_id } = req.body;
  if (!mensaje) return res.status(400).json({ error: 'Mensaje vacío' });
  db.run('INSERT INTO mensajes_chat (usuario_id, usuario_nombre, mensaje) VALUES (?, ?, ?)',
    [usuario_id || null, usuario_nombre || 'Anónimo', mensaje], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const id = this.lastID;
      // Notificar al admin por WebSocket
      notificar('chat', `💬 Nuevo mensaje de ${usuario_nombre || 'Anónimo'}: ${mensaje.substring(0, 50)}`, { icono: '💬', color: '#3a6dd8' });
      res.json({ ok: true, id });
    });
});

app.get('/api/chat/mensajes', (req, res) => {
  const { usuario_id } = req.query;
  if (usuario_id) {
    db.all('SELECT * FROM mensajes_chat WHERE usuario_id = ? ORDER BY id ASC', [usuario_id], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  } else {
    res.json([]);
  }
});

app.get('/api/admin/chat', verificarAdmin, (req, res) => {
  db.all('SELECT * FROM mensajes_chat ORDER BY id DESC LIMIT 200', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/admin/chat/:id/responder', verificarAdmin, (req, res) => {
  const { respuesta } = req.body;
  if (!respuesta) return res.status(400).json({ error: 'Respuesta vacía' });
  db.run('UPDATE mensajes_chat SET respuesta = ?, leido = 1 WHERE id = ?', [respuesta, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    // Notificar al usuario por WebSocket
    notificar('chat_respuesta', respuesta, { icono: '⚓', color: '#c9a84c', msgId: req.params.id });
    res.json({ ok: true });
  });
});

app.post('/api/admin/chat/marcar-leido', verificarAdmin, (req, res) => {
  db.run('UPDATE mensajes_chat SET leido = 1 WHERE leido = 0', [], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

app.get('/api/chat/no-leidos', verificarAdmin, (req, res) => {
  db.get('SELECT COUNT(*) as total FROM mensajes_chat WHERE leido = 0', [], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ total: row.total });
  });
});

// ── RECUPERAR CONTRASEÑA ──
app.post('/api/forgot-password', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email requerido' });
  db.get('SELECT * FROM usuarios WHERE email = ?', [email], async (err, user) => {
    if (!user) return res.json({ ok: true });
    const token = crypto.randomBytes(32).toString('hex');
    const expira = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.run('INSERT OR REPLACE INTO password_tokens (usuario_id, token, expira) VALUES (?, ?, ?)', [user.id, token, expira], async (err2) => {
      if (err2) return res.status(500).json({ error: 'Error al generar token' });
      try {
        await resendPwd.emails.send({
          from: 'Náutica Elite <onboarding@resend.dev>',
          to: 'joseamargo331@gmail.com',
          subject: '🔑 Recuperar contraseña — Náutica Elite',
          html: `<div style="font-family:Georgia,sans-serif;max-width:520px;margin:0 auto;background:#0a0f1e;color:#e8e0d0;border-radius:12px;overflow:hidden">
            <div style="background:linear-gradient(135deg,#0e1428,#1a2240);padding:36px;text-align:center;border-bottom:1px solid rgba(201,168,76,0.2)">
              <div style="font-size:40px;margin-bottom:12px">🔑</div>
              <h1 style="font-family:Georgia,serif;color:#c9a84c;font-size:24px;margin:0">Recuperar contraseña</h1>
            </div>
            <div style="padding:32px 36px">
              <p style="color:#94a3b8;font-size:14px;line-height:1.7;margin:0 0 24px">Hola <strong style="color:#e8e0d0">${user.nombre}</strong>,<br><br>Hemos recibido una solicitud para restablecer tu contraseña.</p>
              <div style="text-align:center;margin-bottom:24px">
                <a href="http://localhost:3000/reset-password?token=${token}" style="display:inline-block;background:#c9a84c;color:#0a0f1e;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:bold;font-size:14px;font-family:sans-serif">Restablecer contraseña →</a>
              </div>
              <p style="color:#3a4860;font-size:12px;text-align:center;margin:0">Este enlace expira en 1 hora.</p>
            </div>
          </div>`
        });
        res.json({ ok: true });
      } catch(emailErr) { res.status(500).json({ error: 'Error al enviar email' }); }
    });
  });
});

app.post('/api/reset-password', (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) return res.status(400).json({ error: 'Datos incompletos' });
  if (password.length < 6) return res.status(400).json({ error: 'Mínimo 6 caracteres' });
  db.get('SELECT * FROM password_tokens WHERE token = ? AND usado = 0', [token], (err, row) => {
    if (err || !row) return res.status(400).json({ error: 'Token inválido o expirado' });
    if (new Date(row.expira) < new Date()) return res.status(400).json({ error: 'El enlace ha expirado' });
    const bcrypt = require('bcryptjs');
    const hash = bcrypt.hashSync(password, 10);
    db.run('UPDATE usuarios SET password = ? WHERE id = ?', [hash, row.usuario_id], (err2) => {
      if (err2) return res.status(500).json({ error: 'Error al actualizar' });
      db.run('UPDATE password_tokens SET usado = 1 WHERE token = ?', [token]);
      res.json({ ok: true });
    });
  });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'views/landing.html')));
app.get('/pago-ok', (req, res) => res.sendFile(path.join(__dirname, 'views/pago-ok.html')));

app.use((req, res) => { res.status(404).sendFile(path.join(__dirname, 'views/404.html')); });

server.listen(3000, () => console.log('\nServidor activo en http://localhost:3000\n'));
