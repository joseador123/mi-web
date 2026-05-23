const Database = require('better-sqlite3');

const db = new Database('./usuarios.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    rol TEXT DEFAULT 'usuario',
    baneado INTEGER DEFAULT 0,
    plan TEXT DEFAULT 'free',
    plan_stripe_id TEXT
  )
`);

try { db.exec(`ALTER TABLE usuarios ADD COLUMN rol TEXT DEFAULT 'usuario'`); } catch(e) {}
try { db.exec(`ALTER TABLE usuarios ADD COLUMN baneado INTEGER DEFAULT 0`); } catch(e) {}
try { db.exec(`ALTER TABLE usuarios ADD COLUMN plan TEXT DEFAULT 'free'`); } catch(e) {}
try { db.exec(`ALTER TABLE usuarios ADD COLUMN plan_stripe_id TEXT`); } catch(e) {}

db.exec(`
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

db.exec(`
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

db.exec(`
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

db.exec(`INSERT OR IGNORE INTO cupones (codigo, descuento, usos_max) VALUES ('VERANO10', 10, 100)`);
db.exec(`INSERT OR IGNORE INTO cupones (codigo, descuento, usos_max) VALUES ('ELITE20', 20, 50)`);
db.exec(`INSERT OR IGNORE INTO cupones (codigo, descuento, usos_max) VALUES ('BIENVENIDO5', 5, 200)`);

db.exec(`
  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    fecha TEXT DEFAULT (datetime('now', 'localtime'))
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS refresh_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER UNIQUE,
    token TEXT NOT NULL,
    fecha TEXT DEFAULT (datetime('now', 'localtime'))
  )
`);

db.exec(`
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

db.exec(`
  CREATE TABLE IF NOT EXISTS yacht_imagenes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    yacht_id INTEGER,
    url TEXT,
    fecha TEXT DEFAULT (datetime('now'))
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS password_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    token TEXT UNIQUE,
    expira TEXT,
    usado INTEGER DEFAULT 0
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS mensajes_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    usuario_nombre TEXT,
    mensaje TEXT NOT NULL,
    respuesta TEXT,
    leido INTEGER DEFAULT 0,
    fecha TEXT DEFAULT (datetime('now'))
  )
`);

// Wrapper para compatibilidad con el código existente (callbacks → sync)
const dbWrapper = {
  run: (sql, params, callback) => {
    try {
      if (typeof params === 'function') { callback = params; params = []; }
      const stmt = db.prepare(sql);
      const result = params ? stmt.run(params) : stmt.run();
      if (callback) callback.call({ lastID: result.lastInsertRowid, changes: result.changes }, null);
    } catch(e) {
      if (callback) callback.call({}, e);
    }
  },
  get: (sql, params, callback) => {
    try {
      if (typeof params === 'function') { callback = params; params = []; }
      const stmt = db.prepare(sql);
      const row = params ? stmt.get(params) : stmt.get();
      if (callback) callback(null, row);
    } catch(e) {
      if (callback) callback(e, null);
    }
  },
  all: (sql, params, callback) => {
    try {
      if (typeof params === 'function') { callback = params; params = []; }
      const stmt = db.prepare(sql);
      const rows = params ? stmt.all(params) : stmt.all();
      if (callback) callback(null, rows);
    } catch(e) {
      if (callback) callback(e, []);
    }
  },
  exec: (sql) => {
    try { db.exec(sql); } catch(e) {}
  }
};

module.exports = dbWrapper;
