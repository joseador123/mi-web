const jwt = require('jsonwebtoken');
const db = require('../database');

const SECRETO = process.env.JWT_SECRET;
const SECRETO_REFRESH = process.env.JWT_REFRESH_SECRET;

function verificarToken(req, res, next) {
  const token = req.cookies.token;
  const refreshToken = req.cookies.refreshToken;

  if (!token && !refreshToken) return res.redirect('/login');

  try {
    const datos = jwt.verify(token, SECRETO);
    req.usuario = datos;
    return next();
  } catch (err) {
    if (!refreshToken) return res.redirect('/login');
    try {
      const datosRefresh = jwt.verify(refreshToken, SECRETO_REFRESH);
      db.get('SELECT * FROM refresh_tokens WHERE token = ? AND usuario_id = ?',
        [refreshToken, datosRefresh.id], (dbErr, row) => {
          if (dbErr || !row) return res.redirect('/login');
          db.get('SELECT * FROM usuarios WHERE id = ?', [datosRefresh.id], (err2, usuario) => {
            if (err2 || !usuario || usuario.baneado == 1) return res.redirect('/login');
            const nuevoToken = jwt.sign(
              { id: usuario.id, nombre: usuario.nombre, email: usuario.email },
              SECRETO, { expiresIn: '2h' }
            );
            const nuevoRefresh = jwt.sign({ id: usuario.id }, SECRETO_REFRESH, { expiresIn: '7d' });
            db.run('UPDATE refresh_tokens SET token = ? WHERE usuario_id = ?', [nuevoRefresh, usuario.id]);
            res.cookie('token', nuevoToken, { httpOnly: true });
            res.cookie('refreshToken', nuevoRefresh, { httpOnly: true, maxAge: 7*24*60*60*1000 });
            res.cookie('usuario_rol', usuario.rol || 'usuario', { httpOnly: false });
            res.cookie('usuario_nombre', usuario.nombre || '', { httpOnly: false });
            req.usuario = { id: usuario.id, nombre: usuario.nombre, email: usuario.email };
            next();
          });
        });
    } catch (refreshErr) {
      res.clearCookie('token');
      res.clearCookie('refreshToken');
      return res.redirect('/login');
    }
  }
}
function verificarAdmin(req, res, next) {
  const token = req.cookies.token;
  const refreshToken = req.cookies.refreshToken;

  if (!token && !refreshToken) return res.status(403).json({ error: 'Acceso denegado' });

  try {
    const datos = jwt.verify(token, SECRETO);
    if (datos.rol !== 'admin') return res.status(403).json({ error: 'No tienes permisos de administrador' });
    req.usuario = datos;
    return next();
  } catch(err) {
    return res.status(403).json({ error: 'Acceso denegado' });
  }
}

module.exports = { verificarToken, verificarAdmin };
