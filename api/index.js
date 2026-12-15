// Entrada para Vercel: exporta la app de Express como función.
// En Vercel solo se puede escribir en /tmp, así que ahí van los datos (no son permanentes).
process.env.TZ = 'America/Monterrey';

const { createApp } = require('../src/app');
const { createFileStore } = require('../src/store');
const seed = require('../src/seed');

module.exports = createApp({
  store: createFileStore(process.env.DATA_FILE || '/tmp/estante.json'),
  seed: process.env.SEED === 'false' ? [] : seed,
});
