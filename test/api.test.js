// Pruebas de la API: se levanta el servidor en un puerto libre y se le hacen peticiones reales.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

let server;
let base;

function inDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

before(async () => {
  const seed = [
    { name: 'Laptop Dell', category: 'Laptop', serial: 'DL-1' },
    { name: 'Proyector Epson', category: 'Proyector' },
  ];
  server = createApp({ seed }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const json = (method, path, body) => fetch(base + path, {
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined,
});

test('GET /api/items regresa el inventario inicial', async () => {
  const res = await fetch(`${base}/api/items`);
  assert.equal(res.status, 200);
  const items = await res.json();
  assert.equal(items.length, 2);
  assert.equal(items[0].code, 'EQ-001');
});

test('POST /api/items agrega un artículo', async () => {
  const res = await json('POST', '/api/items', { name: 'Tablet', category: 'Tablet' });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).code, 'EQ-003');
});

test('POST /api/items sin nombre responde 400', async () => {
  const res = await json('POST', '/api/items', { name: '', category: 'Laptop' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /nombre/);
});

test('flujo completo: prestar, ver estadísticas y devolver', async () => {
  let res = await json('POST', '/api/loans', { itemId: 1, borrower: 'Ana', studentId: 'L1', dueDate: inDays(3) });
  assert.equal(res.status, 201);
  const loan = await res.json();

  let stats = await (await fetch(`${base}/api/stats`)).json();
  assert.equal(stats.lent, 1);

  // prestarlo otra vez debe fallar
  res = await json('POST', '/api/loans', { itemId: 1, borrower: 'Luis', studentId: 'L2', dueDate: inDays(3) });
  assert.equal(res.status, 400);

  res = await json('POST', `/api/loans/${loan.id}/return`, {});
  assert.equal(res.status, 200);
  stats = await (await fetch(`${base}/api/stats`)).json();
  assert.equal(stats.lent, 0);
});

test('GET /api/loans.csv descarga el historial', async () => {
  const res = await fetch(`${base}/api/loans.csv`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const text = await res.text();
  assert.match(text, /Folio,Código,Artículo/);
  assert.match(text, /EQ-001,Laptop Dell,Ana,L1/);
});

test('rutas que no existen responden 404', async () => {
  const res = await fetch(`${base}/api/nada`);
  assert.equal(res.status, 404);
});
