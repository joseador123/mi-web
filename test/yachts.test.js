const request = require('supertest');
const express = require('express');
const yachts = require('../data/yachts');

// Crear un servidor de prueba simplificado
const app = express();
app.use(express.json());

app.get('/api/yachts', (req, res) => {
  const { type, maxPrice, sort } = req.query;
  let result = [...yachts];
  if (type && type !== 'all') result = result.filter(y => y.type.toLowerCase().includes(type.toLowerCase()));
  if (maxPrice) result = result.filter(y => y.pricePerHour <= parseInt(maxPrice));
  if (sort === 'price-asc') result.sort((a, b) => a.pricePerHour - b.pricePerHour);
  if (sort === 'price-desc') result.sort((a, b) => b.pricePerHour - a.pricePerHour);
  if (sort === 'rating') result.sort((a, b) => b.rating - a.rating);
  res.json(result);
});

app.get('/api/yachts/:id', (req, res) => {
  const yacht = yachts.find(y => y.id === parseInt(req.params.id));
  if (!yacht) return res.status(404).json({ error: 'No encontrado' });
  res.json(yacht);
});

// ── TESTS ──
describe('API de Yates', () => {

  test('Devuelve todos los yates', async () => {
    const res = await request(app).get('/api/yachts');
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(16);
    console.log(`✓ Se devuelven ${res.body.length} yates`);
  });

  test('Cada yate tiene los campos obligatorios', async () => {
    const res = await request(app).get('/api/yachts');
    res.body.forEach(yacht => {
      expect(yacht).toHaveProperty('id');
      expect(yacht).toHaveProperty('name');
      expect(yacht).toHaveProperty('pricePerHour');
      expect(yacht).toHaveProperty('capacity');
      expect(yacht).toHaveProperty('rating');
    });
    console.log('✓ Todos los yates tienen los campos obligatorios');
  });

  test('Filtrar por tipo funciona', async () => {
    const res = await request(app).get('/api/yachts?type=superyate');
    expect(res.status).toBe(200);
    res.body.forEach(yacht => {
      expect(yacht.type.toLowerCase()).toContain('superyate');
    });
    console.log(`✓ Filtro por tipo devuelve ${res.body.length} superyates`);
  });

  test('Filtrar por precio máximo funciona', async () => {
    const res = await request(app).get('/api/yachts?maxPrice=500');
    expect(res.status).toBe(200);
    res.body.forEach(yacht => {
      expect(yacht.pricePerHour).toBeLessThanOrEqual(500);
    });
    console.log(`✓ Filtro por precio devuelve ${res.body.length} yates bajo 500€/h`);
  });

  test('Ordenar por precio ascendente funciona', async () => {
    const res = await request(app).get('/api/yachts?sort=price-asc');
    expect(res.status).toBe(200);
    for (let i = 0; i < res.body.length - 1; i++) {
      expect(res.body[i].pricePerHour).toBeLessThanOrEqual(res.body[i+1].pricePerHour);
    }
    console.log('✓ Ordenación por precio ascendente correcta');
  });

  test('Ordenar por rating funciona', async () => {
    const res = await request(app).get('/api/yachts?sort=rating');
    expect(res.status).toBe(200);
    expect(res.body[0].rating).toBeGreaterThanOrEqual(res.body[1].rating);
    console.log(`✓ Primer yate por rating: ${res.body[0].name} (${res.body[0].rating}★)`);
  });

  test('Obtener yate por ID correcto', async () => {
    const res = await request(app).get('/api/yachts/1');
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(1);
    expect(res.body.name).toBe('Azul Infinito');
    console.log(`✓ Yate #1 encontrado: ${res.body.name}`);
  });

  test('ID inexistente devuelve 404', async () => {
    const res = await request(app).get('/api/yachts/999');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error');
    console.log('✓ ID inexistente devuelve 404 correctamente');
  });

  test('Todos los ratings están entre 1 y 5', async () => {
    const res = await request(app).get('/api/yachts');
    res.body.forEach(yacht => {
      expect(yacht.rating).toBeGreaterThanOrEqual(1);
      expect(yacht.rating).toBeLessThanOrEqual(5);
    });
    console.log('✓ Todos los ratings son válidos (1-5)');
  });

  test('Todos los precios son positivos', async () => {
    const res = await request(app).get('/api/yachts');
    res.body.forEach(yacht => {
      expect(yacht.pricePerHour).toBeGreaterThan(0);
    });
    console.log('✓ Todos los precios son positivos');
  });

});
