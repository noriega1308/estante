const express = require('express');
const path = require('path');
const { createInventory, ValidationError, CATEGORIES, dateKey } = require('./inventory');

function toCsv(rows) {
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\n');
}

function createApp({ store = null, seed = [], now } = {}) {
  const saved = store?.load();
  const inv = createInventory({ state: saved ?? undefined, now });
  if (!saved) seed.forEach((item) => inv.addItem(item));

  const save = () => store?.save(inv.toJSON());
  save();

  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));
  // librería para dibujar los códigos de barras de las etiquetas
  app.use('/vendor', express.static(path.dirname(require.resolve('jsbarcode/dist/JsBarcode.all.min.js'))));

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.get('/api/categories', (req, res) => res.json(CATEGORIES));

  app.get('/api/stats', (req, res) => res.json(inv.stats()));

  // ---------- artículos ----------
  app.get('/api/items', (req, res) => {
    const { q, category, status } = req.query;
    res.json(inv.listItems({ q, category, status }));
  });

  app.post('/api/items', (req, res) => {
    const item = inv.addItem(req.body);
    save();
    res.status(201).json(item);
  });

  app.get('/api/items/:id/history', (req, res) => {
    res.json(inv.itemHistory(req.params.id));
  });

  app.patch('/api/items/:id', (req, res) => {
    if (typeof req.body.maintenance !== 'boolean') {
      throw new ValidationError('Solo se puede cambiar "maintenance" (true/false)');
    }
    const item = inv.setMaintenance(req.params.id, req.body.maintenance);
    save();
    res.json(item);
  });

  app.delete('/api/items/:id', (req, res) => {
    inv.removeItem(req.params.id);
    save();
    res.status(204).end();
  });

  // ---------- préstamos ----------
  app.get('/api/loans', (req, res) => {
    const { q, active } = req.query;
    const flag = active === 'true' ? true : active === 'false' ? false : undefined;
    res.json(inv.listLoans({ q, active: flag }));
  });

  app.post('/api/loans', (req, res) => {
    const loan = inv.lend(req.body);
    save();
    res.status(201).json(loan);
  });

  app.post('/api/loans/:id/return', (req, res) => {
    const loan = inv.giveBack(req.params.id, req.body ?? {});
    save();
    res.json(loan);
  });

  app.get('/api/loans.csv', (req, res) => {
    const rows = [['Folio', 'Código', 'Artículo', 'Solicitante', 'Matrícula', 'Prestado', 'Entrega', 'Devuelto', 'Días de atraso', 'Notas']];
    for (const l of inv.listLoans()) {
      rows.push([l.id, l.itemCode, l.itemName, l.borrower, l.studentId, dateKey(new Date(l.loanedAt)), l.dueDate,
        l.returnedAt ? dateKey(new Date(l.returnedAt)) : '', l.daysLate, [l.notes, l.returnNotes].filter(Boolean).join(' / ')]);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="prestamos.csv"');
    // BOM para que Excel respete los acentos
    res.send('\uFEFF' + toCsv(rows));
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  app.use((err, req, res, next) => {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}

module.exports = { createApp };
