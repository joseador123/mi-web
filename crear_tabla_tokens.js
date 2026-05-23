require('dotenv').config();
const db = require('./database');
db.run(`CREATE TABLE IF NOT EXISTS password_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expira TEXT NOT NULL,
  usado INTEGER DEFAULT 0
)`, (err) => {
  if (err) console.error('Error:', err.message);
  else console.log('✅ Tabla password_tokens creada');
  process.exit(0);
});