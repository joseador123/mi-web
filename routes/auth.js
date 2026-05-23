const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../database');
const path = require('path');

const router = express.Router();
const SECRETO = process.env.JWT_SECRET;
const SECRETO_REFRESH = process.env.JWT_REFRESH_SECRET;

function log(tipo, mensaje) {
  db.run('INSERT INTO logs (tipo, mensaje) VALUES (?, ?)', [tipo, mensaje]);
}

router.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, '../views/register.html'));
});

router.post('/register', (req, res) => {
  const { nombre, email, password } = req.body;
  const hash = bcrypt.hashSync(password, 10);
  db.run('INSERT INTO usuarios (nombre, email, password) VALUES (?, ?, ?)',
    [nombre, email, hash],
    function (err) {
      if (err) {
        log('danger', `Registro fallido — email ya existe: ${email}`);
        return res.send('Error: ese email ya existe.');
      }
      log('info', `Nuevo usuario registrado: ${nombre} (${email})`);
      res.redirect('/login');
    }
  );
});

router.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, '../views/login.html'));
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  db.get('SELECT * FROM usuarios WHERE email = ?', [email], (err, usuario) => {
    if (!usuario) {
      log('danger', `Intento de login fallido — usuario no encontrado: ${email}`);
      return res.send('Usuario no encontrado.');
    }
    const ok = bcrypt.compareSync(password, usuario.password);
    if (!ok) {
      log('danger', `Contraseña incorrecta para: ${email}`);
      return res.send('Contraseña incorrecta.');
    }
    if (usuario.baneado == 1) {
      log('danger', `Intento de login de usuario baneado: ${email}`);
      return res.send('Tu cuenta ha sido suspendida.');
    }

    const token = jwt.sign(
      { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol },
      SECRETO,
      { expiresIn: '2h' }
    );

    const refreshToken = jwt.sign(
      { id: usuario.id },
      SECRETO_REFRESH,
      { expiresIn: '7d' }
    );

    db.run('INSERT OR REPLACE INTO refresh_tokens (usuario_id, token) VALUES (?, ?)',
      [usuario.id, refreshToken]);

    res.cookie('token', token, { httpOnly: true });
    res.cookie('refreshToken', refreshToken, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });
    res.cookie('usuario_rol', usuario.rol || 'usuario', { httpOnly: false });
    res.cookie('usuario_nombre', usuario.nombre || '', { httpOnly: false });

    log('info', `Login exitoso: ${usuario.nombre} (${email})`);
    res.redirect('/dashboard');
  });
});

router.get('/logout', (req, res) => {
  const refreshToken = req.cookies.refreshToken;
  if (refreshToken) {
    db.run('DELETE FROM refresh_tokens WHERE token = ?', [refreshToken]);
  }
  res.clearCookie('token');
  res.clearCookie('refreshToken');
  res.clearCookie('usuario_rol');
  res.clearCookie('usuario_nombre');
  res.redirect('/login');
});

router.get('/api/admin/logs', (req, res) => {
  db.all('SELECT * FROM logs ORDER BY id DESC LIMIT 100', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

router.post('/api/admin/logs', (req, res) => {
  const { tipo, mensaje } = req.body;
  if (!tipo || !mensaje) return res.status(400).json({ error: 'Faltan datos' });
  db.run('INSERT INTO logs (tipo, mensaje) VALUES (?, ?)', [tipo, mensaje], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

router.delete('/api/admin/logs', (req, res) => {
  db.run('DELETE FROM logs', [], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

module.exports = router;
module.exports.log = log;
