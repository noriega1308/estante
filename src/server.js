const path = require('path');
const { createApp } = require('./app');
const { createFileStore } = require('./store');
const seed = require('./seed');

const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'estante.json');

const app = createApp({
  store: createFileStore(DATA_FILE),
  seed: process.env.SEED === 'false' ? [] : seed,
});

app.listen(PORT, () => {
  console.log(`Estante corriendo en http://localhost:${PORT}`);
});
