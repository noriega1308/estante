const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createInventory, ValidationError } = require('../src/inventory');

// reloj falso para poder "adelantar" días
function setup(start = '2026-12-01T10:00:00') {
  let current = new Date(start);
  const inv = createInventory({ now: () => current });
  const goTo = (iso) => { current = new Date(iso); };
  return { inv, goTo };
}

const loanData = (itemId, extra = {}) => ({
  itemId, borrower: 'Ana Torres', studentId: 'l22050711', dueDate: '2026-12-05', ...extra,
});

describe('artículos', () => {
  test('se registra un artículo con código consecutivo', () => {
    const { inv } = setup();
    const a = inv.addItem({ name: 'Proyector Epson', category: 'Proyector' });
    const b = inv.addItem({ name: 'Laptop HP', category: 'Laptop' });
    assert.equal(a.code, 'EQ-001');
    assert.equal(b.code, 'EQ-002');
    assert.equal(inv.listItems()[0].status, 'disponible');
  });

  test('no acepta un artículo sin nombre', () => {
    const { inv } = setup();
    assert.throws(() => inv.addItem({ name: '   ', category: 'Laptop' }), ValidationError);
    assert.equal(inv.listItems().length, 0);
  });

  test('no acepta números de serie repetidos', () => {
    const { inv } = setup();
    inv.addItem({ name: 'Laptop 1', category: 'Laptop', serial: 'ABC123' });
    assert.throws(() => inv.addItem({ name: 'Laptop 2', category: 'Laptop', serial: 'abc123' }), /número de serie/);
  });

  test('no deja borrar un artículo prestado', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Cámara', category: 'Cámara' });
    inv.lend(loanData(item.id));
    assert.throws(() => inv.removeItem(item.id), /prestado/);
  });
});

describe('préstamos', () => {
  test('un préstamo válido cambia el artículo a prestado', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Laptop', category: 'Laptop' });
    const loan = inv.lend(loanData(item.id));

    assert.equal(loan.itemCode, 'EQ-001');
    assert.equal(loan.studentId, 'L22050711'); // se guarda en mayúsculas
    const [row] = inv.listItems();
    assert.equal(row.status, 'prestado');
    assert.equal(row.loan.borrower, 'Ana Torres');
  });

  test('no se puede prestar algo que ya está prestado', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Laptop', category: 'Laptop' });
    inv.lend(loanData(item.id));
    assert.throws(() => inv.lend(loanData(item.id, { borrower: 'Luis', studentId: 'X1' })), /ya está prestado/);
  });

  test('falta nombre o matrícula', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Laptop', category: 'Laptop' });
    assert.throws(() => inv.lend(loanData(item.id, { borrower: '' })), /nombre/);
    assert.throws(() => inv.lend(loanData(item.id, { studentId: '' })), /matrícula/);
  });

  test('la fecha de entrega no puede ser pasada ni de más de 30 días', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Laptop', category: 'Laptop' });
    assert.throws(() => inv.lend(loanData(item.id, { dueDate: '2026-11-30' })), /pasado/);
    assert.throws(() => inv.lend(loanData(item.id, { dueDate: '2027-01-15' })), /30 días/);
    assert.throws(() => inv.lend(loanData(item.id, { dueDate: 'mañana' })), /no es válida/);
  });

  test('máximo 3 préstamos activos por persona', () => {
    const { inv } = setup();
    for (let i = 0; i < 4; i++) inv.addItem({ name: `Libro ${i}`, category: 'Libro' });
    inv.lend(loanData(1));
    inv.lend(loanData(2));
    inv.lend(loanData(3));
    assert.throws(() => inv.lend(loanData(4)), /3 préstamos activos/);
  });

  test('no se presta un artículo en mantenimiento', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Proyector', category: 'Proyector' });
    inv.setMaintenance(item.id, true);
    assert.throws(() => inv.lend(loanData(item.id)), /mantenimiento/);
  });
});

describe('devoluciones y atrasos', () => {
  test('al devolver, el artículo vuelve a estar disponible', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Laptop', category: 'Laptop' });
    const loan = inv.lend(loanData(item.id));
    const back = inv.giveBack(loan.id, { notes: 'todo bien' });

    assert.ok(back.returnedAt);
    assert.equal(inv.listItems()[0].status, 'disponible');
    assert.throws(() => inv.giveBack(loan.id), /ya se devolvió/);
  });

  test('detecta préstamos atrasados y cuenta los días', () => {
    const { inv, goTo } = setup();
    const item = inv.addItem({ name: 'Laptop', category: 'Laptop' });
    inv.lend(loanData(item.id, { dueDate: '2026-12-05' }));

    goTo('2026-12-05T18:00:00');
    assert.equal(inv.listLoans({ active: true })[0].overdue, false); // el mismo día todavía no

    goTo('2026-12-08T09:00:00');
    const [late] = inv.listLoans({ active: true });
    assert.equal(late.overdue, true);
    assert.equal(late.daysLate, 3);
    assert.equal(inv.stats().overdue, 1);
  });

  test('si regresa dañado se manda a mantenimiento', () => {
    const { inv } = setup();
    const item = inv.addItem({ name: 'Cámara', category: 'Cámara' });
    const loan = inv.lend(loanData(item.id));
    inv.giveBack(loan.id, { damaged: true });
    assert.equal(inv.listItems()[0].status, 'mantenimiento');
  });

  test('el estado se puede guardar y volver a cargar', () => {
    const { inv } = setup();
    inv.addItem({ name: 'Laptop', category: 'Laptop' });
    inv.lend(loanData(1));
    const copy = createInventory({ state: JSON.parse(JSON.stringify(inv.toJSON())), now: () => new Date('2026-12-01T12:00:00') });
    assert.equal(copy.listItems()[0].status, 'prestado');
    assert.equal(copy.addItem({ name: 'Otro', category: 'Otro' }).code, 'EQ-002');
  });
});
