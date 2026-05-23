const express = require('express');
const path = require('path');
const { verificarToken, verificarAdmin } = require('../middleware/auth');
const db = require('../database');

const router = express.Router();

const PLANES = {
  free:     { descuento: 0,    nombre: 'Free' },
  marinero: { descuento: 0.05, nombre: 'Marinero' },
  capitan:  { descuento: 0.15, nombre: 'Capitán' },
  elite:    { descuento: 0.25, nombre: 'Élite' }
};

router.get('/dashboard', verificarToken, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/yachts.html'));
});

router.get('/admin', verificarAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, '../views/admin.html'));
});

router.get('/planes', verificarToken, (req, res) => {
  res.sendFile(path.join(__dirname, '../views/planes.html'));
});

router.get('/api/admin/usuarios', verificarAdmin, (req, res) => {
  db.all('SELECT * FROM usuarios', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

router.post('/api/admin/usuarios/:id/banear', verificarAdmin, (req, res) => {
  db.run('UPDATE usuarios SET baneado = ? WHERE id = ?', [req.body.baneado, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

router.post('/api/admin/usuarios/:id/rol', verificarAdmin, (req, res) => {
  db.run('UPDATE usuarios SET rol = ? WHERE id = ?', [req.body.rol, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

router.delete('/api/admin/usuarios/:id', verificarAdmin, (req, res) => {
  db.run('DELETE FROM usuarios WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

router.get('/api/me', (req, res) => {
  const token = req.cookies.token;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  const jwt = require('jsonwebtoken');
  try {
    const datos = jwt.verify(token, process.env.JWT_SECRET);
    db.get('SELECT id, nombre, email, rol, plan FROM usuarios WHERE id = ?', [datos.id], (err, user) => {
      if (err || !user) return res.status(401).json({ error: 'No encontrado' });
      res.json(user);
    });
  } catch(e) {
    res.status(401).json({ error: 'Token inválido' });
  }
});

router.get('/perfil', verificarToken, (req, res) => {
  res.sendFile(path.join(__dirname, '../views/perfil.html'));
});

router.get('/api/perfil', verificarToken, (req, res) => {
  db.get('SELECT id, nombre, email, rol, plan FROM usuarios WHERE id = ?', [req.usuario.id], (err, user) => {
    if (err || !user) return res.status(404).json({ error: 'No encontrado' });
    const planInfo = PLANES[user.plan || 'free'];
    res.json({ ...user, plan_nombre: planInfo.nombre, plan_descuento: planInfo.descuento });
  });
});

router.post('/api/perfil/nombre', verificarToken, (req, res) => {
  const { nombre } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Nombre vacío' });
  db.run('UPDATE usuarios SET nombre = ? WHERE id = ?', [nombre, req.usuario.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

router.post('/api/perfil/password', verificarToken, (req, res) => {
  const bcrypt = require('bcryptjs');
  const { actual, nueva } = req.body;
  db.get('SELECT * FROM usuarios WHERE id = ?', [req.usuario.id], (err, user) => {
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    const ok = bcrypt.compareSync(actual, user.password);
    if (!ok) return res.status(401).json({ error: 'Contraseña actual incorrecta' });
    const hash = bcrypt.hashSync(nueva, 10);
    db.run('UPDATE usuarios SET password = ? WHERE id = ?', [hash, req.usuario.id], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ ok: true });
    });
  });
});

router.get('/api/mi-plan', verificarToken, (req, res) => {
  db.get('SELECT plan FROM usuarios WHERE id = ?', [req.usuario.id], (err, user) => {
    if (err || !user) return res.status(404).json({ error: 'No encontrado' });
    const plan = user.plan || 'free';
    res.json({ plan, ...PLANES[plan] });
  });
});

module.exports = router;
