require('dotenv').config();
const db = require('./database');

// Eliminar tabla antigua y crear nueva sin UNIQUE
db.run(`DROP TABLE IF EXISTS yacht_imagenes`, (err) => {
  if (err) { console.error('Error:', err.message); process.exit(1); }
  db.run(`CREATE TABLE IF NOT EXISTS yacht_imagenes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    yacht_id INTEGER NOT NULL,
    url TEXT NOT NULL,
    fecha TEXT
  )`, (err2) => {
    if (err2) console.error('Error:', err2.message);
    else console.log('✅ Tabla yacht_imagenes actualizada — múltiples fotos por yate');
    process.exit(0);
  });
});
