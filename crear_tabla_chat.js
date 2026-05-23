require('dotenv').config();
const db = require('./database');
db.run(`CREATE TABLE IF NOT EXISTS mensajes_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER,
  usuario_nombre TEXT,
  mensaje TEXT NOT NULL,
  respuesta TEXT,
  leido INTEGER DEFAULT 0,
  fecha TEXT DEFAULT (datetime('now'))
)`, (err) => {
  if (err) console.error('Error:', err.message);
  else console.log('✅ Tabla mensajes_chat creada');
  process.exit(0);
});
