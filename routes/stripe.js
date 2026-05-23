const express = require('express');
const router = express.Router();
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { verificarToken, verificarAdmin } = require('../middleware/auth');
const db = require('../database');
const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;
const { Resend } = require('resend');
const resend = new Resend(process.env.RESEND_API_KEY);
const { log } = require('./auth');

const PLANES = {
  marinero: { nombre: 'Plan Marinero', precio: 2900,  descuento: 0.05, emoji: '🔵' },
  capitan:  { nombre: 'Plan Capitán',  precio: 7900,  descuento: 0.15, emoji: '🟡' },
  elite:    { nombre: 'Plan Élite',    precio: 19900, descuento: 0.25, emoji: '⚫' }
};

// ── WEBHOOK ──
router.post('/webhook/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, endpointSecret);
  } catch (err) {
    return res.status(400).send('Webhook error: ' + err.message);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const meta = session.metadata;

    if (meta.tipo === 'suscripcion') {
      const plan = meta.plan;
      const planInfo = PLANES[plan];
      db.run(`UPDATE usuarios SET plan = ? WHERE id = ?`, [plan, meta.usuarioId]);
      db.run(`INSERT OR REPLACE INTO suscripciones (usuario_id, plan, stripe_subscription_id, stripe_customer_id, estado, fecha_inicio)
              VALUES (?, ?, ?, ?, 'activa', datetime('now'))`,
        [meta.usuarioId, plan, session.subscription, session.customer]);
      console.log(`✅ Suscripción ${plan} activada para usuario ${meta.usuarioId}`);
      log('warn', `Suscripción ${planInfo.nombre} activada — usuario #${meta.usuarioId}`);

      const notificar = req.app.get('notificar');
      if (notificar) notificar('suscripcion', `Nueva suscripción ${planInfo.nombre}`, { icono: '⭐', color: '#c9a84c' });

      db.get('SELECT email, nombre FROM usuarios WHERE id = ?', [meta.usuarioId], async (err, user) => {
        if (err || !user) return;
        try {
          const result = await resend.emails.send({
            from: 'Náutica Elite <onboarding@resend.dev>',
            to: 'joseamargo331@gmail.com',
            subject: `${planInfo.emoji} Bienvenido al ${planInfo.nombre} — Náutica Elite`,
            html: `
              <div style="font-family:Georgia,sans-serif;max-width:560px;margin:0 auto;background:#0a0f1e;color:#e8e0d0;border-radius:12px;overflow:hidden">
                <div style="background:linear-gradient(135deg,#0e1428,#1a2240);padding:40px;text-align:center;border-bottom:1px solid rgba(201,168,76,0.2)">
                  <div style="font-size:48px;margin-bottom:12px">${planInfo.emoji}</div>
                  <h1 style="font-family:Georgia,serif;color:#c9a84c;font-size:28px;margin:0 0 8px">¡Bienvenido al ${planInfo.nombre}!</h1>
                  <p style="color:#4a5880;font-size:13px;margin:0;letter-spacing:2px;text-transform:uppercase">Náutica Elite · Puerto Banús, Marbella</p>
                </div>
                <div style="padding:36px 40px">
                  <p style="color:#94a3b8;font-size:15px;line-height:1.7;margin:0 0 24px">
                    Hola <strong style="color:#e8e0d0">${user.nombre}</strong>,<br><br>
                    Gracias por confiar en <strong style="color:#c9a84c">Náutica Elite</strong>. Tu suscripción está activa.
                  </p>
                  <div style="background:#06090f;border:1px solid rgba(201,168,76,0.2);border-radius:10px;padding:24px;margin-bottom:24px;text-align:center">
                    <div style="font-size:32px;margin-bottom:8px">💰</div>
                    <div style="font-family:Georgia,serif;font-size:36px;color:#c9a84c;font-weight:bold">${planInfo.descuento * 100}%</div>
                    <div style="color:#4a5880;font-size:12px;letter-spacing:1px;text-transform:uppercase;margin-top:4px">de descuento en todas tus reservas</div>
                  </div>
                  <div style="text-align:center;margin-bottom:28px">
                    <a href="http://localhost:3000/dashboard" style="display:inline-block;background:#c9a84c;color:#0a0f1e;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:bold;font-size:14px;font-family:sans-serif">
                      Explorar la flota ahora →
                    </a>
                  </div>
                </div>
                <div style="background:#06090f;border-top:1px solid #1a2240;padding:20px 40px;text-align:center">
                  <p style="color:#2a3455;font-size:11px;margin:0;letter-spacing:1px">NÁUTICA ELITE · Puerto Banús, Marbella</p>
                </div>
              </div>`
          });
          console.log('✅ Email de suscripción enviado:', result.id);
        } catch (emailErr) {
          console.error('❌ Error email suscripción:', emailErr.message);
        }
      });

    } else {
      db.run(`UPDATE pagos SET estado = 'completado' WHERE stripe_session_id = ?`, [session.id]);
      console.log(`✅ Pago completado - Usuario: ${meta.usuarioId} - Total: ${session.amount_total / 100}€`);
      log('info', `Pago completado — ${meta.nombre_yacht} — ${session.amount_total / 100}€ — usuario #${meta.usuarioId}`);

      const notificarPago = req.app.get('notificar');
      if (notificarPago) notificarPago('pago', `Nuevo pago ${session.amount_total / 100}€ — ${meta.nombre_yacht}`, { icono: '💰', color: '#2a8a5a' });

      db.get('SELECT email, nombre FROM usuarios WHERE id = ?', [meta.usuarioId], async (err, user) => {
        if (err || !user) return;
        try {
          const result = await resend.emails.send({
            from: 'Náutica Elite <onboarding@resend.dev>',
            to: 'joseamargo331@gmail.com',
            subject: '⚓ Reserva confirmada — Náutica Elite',
            html: `
              <div style="font-family:Georgia,sans-serif;max-width:560px;margin:0 auto;background:#0a0f1e;color:#e8e0d0;border-radius:12px;overflow:hidden">
                <div style="background:linear-gradient(135deg,#0e1428,#1a2240);padding:40px;text-align:center;border-bottom:1px solid rgba(201,168,76,0.2)">
                  <div style="font-size:48px;margin-bottom:12px">⚓</div>
                  <h1 style="font-family:Georgia,serif;color:#c9a84c;font-size:28px;margin:0 0 8px">¡Reserva Confirmada!</h1>
                  <p style="color:#4a5880;font-size:13px;margin:0;letter-spacing:2px;text-transform:uppercase">Náutica Elite · Puerto Banús, Marbella</p>
                </div>
                <div style="padding:36px 40px">
                  <p style="color:#94a3b8;font-size:15px;line-height:1.7;margin:0 0 24px">
                    Hola <strong style="color:#e8e0d0">${user.nombre}</strong>,<br><br>
                    Tu reserva ha sido procesada correctamente.
                  </p>
                  <div style="background:#06090f;border:1px solid rgba(201,168,76,0.2);border-radius:10px;padding:24px;margin-bottom:24px">
                    <p style="color:#c9a84c;font-size:11px;letter-spacing:2px;text-transform:uppercase;margin:0 0 16px">Detalles de la reserva</p>
                    <p style="margin:10px 0;color:#94a3b8;font-size:13px">🛥️ &nbsp;<strong style="color:#e8e0d0">Embarcación:</strong> ${meta.nombre_yacht}</p>
                    <p style="margin:10px 0;color:#94a3b8;font-size:13px">📅 &nbsp;<strong style="color:#e8e0d0">Fecha:</strong> ${meta.date}</p>
                    <p style="margin:10px 0;color:#94a3b8;font-size:13px">⏱️ &nbsp;<strong style="color:#e8e0d0">Duración:</strong> ${meta.hours} horas</p>
                    <div style="border-top:1px solid #1a2240;margin-top:16px;padding-top:16px">
                      <p style="margin:0;color:#94a3b8;font-size:13px">💰 &nbsp;<strong style="color:#c9a84c;font-size:18px">Total pagado: ${session.amount_total / 100}€</strong></p>
                    </div>
                  </div>
                  <div style="text-align:center;margin-bottom:28px">
                    <a href="http://localhost:3000/perfil" style="display:inline-block;background:#c9a84c;color:#0a0f1e;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:bold;font-size:14px;font-family:sans-serif">
                      Ver mis reservas →
                    </a>
                  </div>
                  <p style="color:#3a4860;font-size:11px;text-align:center;margin:0">Ref: ${session.id}</p>
                </div>
                <div style="background:#06090f;border-top:1px solid #1a2240;padding:20px 40px;text-align:center">
                  <p style="color:#2a3455;font-size:11px;margin:0;letter-spacing:1px">NÁUTICA ELITE · Puerto Banús, Marbella</p>
                </div>
              </div>`
          });
          console.log('✅ Email de reserva enviado:', result.id);
        } catch (emailErr) {
          console.error('❌ Error email reserva:', emailErr.message);
        }
      });
    }
  }

  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object;
    db.run(`UPDATE suscripciones SET estado = 'cancelada' WHERE stripe_subscription_id = ?`, [sub.id]);
    db.run(`UPDATE usuarios SET plan = 'free' WHERE id = (SELECT usuario_id FROM suscripciones WHERE stripe_subscription_id = ?)`, [sub.id]);
    console.log(`❌ Suscripción cancelada: ${sub.id}`);
  }

  res.json({ received: true });
});

// ── CREAR SUSCRIPCIÓN ──
router.post('/api/stripe/suscripcion', verificarToken, async (req, res) => {
  const { plan } = req.body;
  if (!PLANES[plan]) return res.status(400).json({ error: 'Plan inválido' });
  const planInfo = PLANES[plan];
  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [{
        price_data: {
          currency: 'eur',
          product_data: { name: planInfo.nombre, description: `Descuento del ${planInfo.descuento * 100}% en todas tus reservas` },
          unit_amount: planInfo.precio,
          recurring: { interval: 'month' }
        },
        quantity: 1
      }],
      mode: 'subscription',
      success_url: 'http://localhost:3000/perfil?plan=ok',
      cancel_url: 'http://localhost:3000/planes',
      metadata: { tipo: 'suscripcion', plan, usuarioId: String(req.usuario.id) }
    });
    res.json({ url: session.url });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── CREAR RESERVA ──
router.post('/api/stripe/checkout', verificarToken, async (req, res) => {
  const { yachtId, hours, date, nombre, cupon } = req.body;
  const yachts = require('../data/yachts');
  const yacht = yachts.find(y => y.id === parseInt(yachtId));
  if (!yacht) return res.status(404).json({ error: 'Yate no encontrado' });

  db.get('SELECT plan FROM usuarios WHERE id = ?', [req.usuario.id], async (err, user) => {
    const plan = (user && user.plan) || 'free';
    const descuentosPlan = { free: 0, marinero: 0.05, capitan: 0.15, elite: 0.25 };
    const descuentoPlan = descuentosPlan[plan] || 0;

    let descuentoCupon = 0;
    let cuponUsado = null;
    if (cupon) {
      const cupones = await new Promise(resolve => {
        db.get(`SELECT * FROM cupones WHERE codigo = ? AND activo = 1 AND usos_actual < usos_max`, [cupon.toUpperCase()], (e, row) => resolve(row));
      });
      if (cupones) {
        descuentoCupon = cupones.descuento / 100;
        cuponUsado = cupones.codigo;
        db.run(`UPDATE cupones SET usos_actual = usos_actual + 1 WHERE codigo = ?`, [cuponUsado]);
      }
    }

    const base = yacht.pricePerHour * parseInt(hours);
    const descuentoTotal = Math.min(descuentoPlan + descuentoCupon, 0.5);
    const baseConDescuento = Math.round(base * (1 - descuentoTotal));
    const fee = Math.round(baseConDescuento * 0.08);
    const iva = Math.round(baseConDescuento * 0.21);
    const totalFinal = baseConDescuento + fee + iva;

    const partes = [];
    if (descuentoPlan > 0) partes.push(`Plan ${plan}: -${descuentoPlan * 100}%`);
    if (descuentoCupon > 0) partes.push(`Cupón ${cuponUsado}: -${descuentoCupon * 100}%`);
    const descripcion = partes.length > 0 ? `${hours}h · ${date} · ${partes.join(' · ')}` : `${hours}h · ${date} · ${nombre}`;

    try {
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [{ price_data: { currency: 'eur', product_data: { name: `Reserva — ${yacht.name}`, description: descripcion }, unit_amount: totalFinal * 100 }, quantity: 1 }],
        mode: 'payment',
        success_url: 'http://localhost:3000/pago-ok?session_id={CHECKOUT_SESSION_ID}',
        cancel_url: 'http://localhost:3000/dashboard',
        metadata: { yachtId: String(yachtId), hours: String(hours), date, nombre, nombre_yacht: yacht.name, usuarioId: String(req.usuario.id), tipo: 'reserva', cupon: cuponUsado || '' }
      });
      db.run(`INSERT INTO pagos (usuario_id, yacht_id, yacht_nombre, horas, fecha, total, estado, stripe_session_id) VALUES (?, ?, ?, ?, ?, ?, 'pendiente', ?)`,
        [req.usuario.id, yachtId, yacht.name, hours, date, totalFinal, session.id]);
      res.json({ url: session.url, descuentoTotal, totalFinal, cuponAplicado: cuponUsado });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
});

// ── VERIFICAR PAGO ──
router.get('/api/stripe/verificar/:sessionId', verificarToken, async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.retrieve(req.params.sessionId);
    if (session.payment_status === 'paid') {
      db.run(`UPDATE pagos SET estado = 'completado' WHERE stripe_session_id = ?`, [req.params.sessionId]);
      res.json({ ok: true, session });
    } else { res.json({ ok: false }); }
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── MIS PAGOS ──
router.get('/api/mis-pagos', verificarToken, (req, res) => {
  db.all('SELECT * FROM pagos WHERE usuario_id = ? ORDER BY id DESC', [req.usuario.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// ── VALORACIONES ──
router.get('/api/valoraciones/yate/:id', (req, res) => {
  db.all(`SELECT v.*, u.nombre as usuario_nombre FROM valoraciones v 
          LEFT JOIN usuarios u ON v.usuario_id = u.id 
          WHERE v.yacht_id = ? ORDER BY v.id DESC`,
    [req.params.id], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
});

// ── CUPONES (público para validar) ──
router.post('/api/cupones/validar', (req, res) => {
  const { codigo } = req.body;
  db.get(`SELECT * FROM cupones WHERE codigo = ? AND activo = 1 AND usos_actual < usos_max`, [codigo.toUpperCase()], (err, row) => {
    if (err || !row) return res.json({ ok: false, error: 'Cupón no válido o expirado' });
    res.json({ ok: true, codigo: row.codigo, descuento: row.descuento });
  });
});

// ── ADMIN ──
router.get('/api/admin/pagos', verificarAdmin, (req, res) => {
  db.all(`SELECT p.*, u.nombre as usuario_nombre, u.email as usuario_email 
          FROM pagos p LEFT JOIN usuarios u ON p.usuario_id = u.id 
          ORDER BY p.id DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

router.get('/api/admin/suscripciones', verificarAdmin, (req, res) => {
  db.all(`SELECT s.*, u.nombre as usuario_nombre, u.email as usuario_email 
          FROM suscripciones s LEFT JOIN usuarios u ON s.usuario_id = u.id 
          ORDER BY s.id DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

router.get('/api/admin/valoraciones', verificarAdmin, (req, res) => {
  db.all(`SELECT v.*, u.nombre as usuario_nombre, u.email as usuario_email 
          FROM valoraciones v LEFT JOIN usuarios u ON v.usuario_id = u.id 
          ORDER BY v.id DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

router.get('/api/admin/cupones', verificarAdmin, (req, res) => {
  db.all('SELECT * FROM cupones ORDER BY id DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

router.post('/api/admin/cupones', verificarAdmin, (req, res) => {
  const { codigo, descuento, usos_max, fecha_expira } = req.body;
  db.run('INSERT INTO cupones (codigo, descuento, usos_max, fecha_expira) VALUES (?, ?, ?, ?)',
    [codigo.toUpperCase(), descuento, usos_max || 100, fecha_expira || null], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ok: true, id: this.lastID });
    });
});

router.post('/api/admin/cupones/:id/desactivar', verificarAdmin, (req, res) => {
  db.run('UPDATE cupones SET activo = 0 WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

module.exports = router;
