const sqlite3 = require('sqlite3').verbose();

const db = new sqlite3.Database('./usuarios.db');

db.run(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL
  )
`);

db.run(`ALTER TABLE usuarios ADD COLUMN rol TEXT DEFAULT 'usuario'`, () => {});
db.run(`ALTER TABLE usuarios ADD COLUMN baneado INTEGER DEFAULT 0`, () => {});
db.run(`ALTER TABLE usuarios ADD COLUMN plan TEXT DEFAULT 'free'`, () => {});
db.run(`ALTER TABLE usuarios ADD COLUMN plan_stripe_id TEXT`, () => {});

db.run(`
  CREATE TABLE IF NOT EXISTS pagos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    yacht_id INTEGER,
    yacht_nombre TEXT,
    horas INTEGER,
    fecha TEXT,
    total REAL,
    estado TEXT DEFAULT 'pendiente',
    stripe_session_id TEXT
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS suscripciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER UNIQUE,
    plan TEXT,
    stripe_subscription_id TEXT,
    stripe_customer_id TEXT,
    estado TEXT DEFAULT 'activa',
    fecha_inicio TEXT,
    fecha_fin TEXT
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS cupones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo TEXT UNIQUE NOT NULL,
    descuento INTEGER NOT NULL,
    tipo TEXT DEFAULT 'porcentaje',
    usos_max INTEGER DEFAULT 100,
    usos_actual INTEGER DEFAULT 0,
    activo INTEGER DEFAULT 1,
    fecha_expira TEXT
  )
`);

// Cupones de ejemplo
db.run(`INSERT OR IGNORE INTO cupones (codigo, descuento, usos_max) VALUES ('VERANO10', 10, 100)`);
db.run(`INSERT OR IGNORE INTO cupones (codigo, descuento, usos_max) VALUES ('ELITE20', 20, 50)`);
db.run(`INSERT OR IGNORE INTO cupones (codigo, descuento, usos_max) VALUES ('BIENVENIDO5', 5, 200)`);

db.run(`
  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    fecha TEXT DEFAULT (datetime('now', 'localtime'))
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS refresh_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER UNIQUE,
    token TEXT NOT NULL,
    fecha TEXT DEFAULT (datetime('now', 'localtime'))
  )
`);

module.exports = db;

db.run(`
  CREATE TABLE IF NOT EXISTS valoraciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    yacht_id INTEGER,
    stripe_session_id TEXT UNIQUE,
    estrellas INTEGER NOT NULL,
    comentario TEXT,
    fecha TEXT DEFAULT (datetime('now'))
  )
`);
