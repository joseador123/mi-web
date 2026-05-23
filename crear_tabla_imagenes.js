// Ejecuta esto UNA VEZ en la terminal:
// node crear_tabla_imagenes.js

const db = require('./database');
db.run(`CREATE TABLE IF NOT EXISTS yacht_imagenes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  yacht_id INTEGER NOT NULL,
  url TEXT NOT NULL,
  fecha TEXT,
  UNIQUE(yacht_id)
)`, (err) => {
  if (err) console.error('Error:', err.message);
  else console.log('✅ Tabla yacht_imagenes creada');
  process.exit(0);
});
