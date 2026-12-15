// Inventario de equipo y registro de préstamos.
// `now` se puede cambiar en las pruebas para simular otro día.

class ValidationError extends Error {}

const CATEGORIES = ['Laptop', 'Proyector', 'Cámara', 'Tablet', 'Audio', 'Cable', 'Libro', 'Otro'];
const MAX_ACTIVE_LOANS = 3;
const DAY = 24 * 60 * 60 * 1000;

const clean = (v) => String(v ?? '').trim();

// fecha local en formato YYYY-MM-DD
function dateKey(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysBetween(fromKey, toKey) {
  return Math.round((Date.parse(toKey) - Date.parse(fromKey)) / DAY);
}

function createInventory({ state, now = () => new Date() } = {}) {
  let items = [];
  let loans = [];
  let seq = { item: 1, loan: 1 };

  if (state) {
    items = state.items ?? [];
    loans = state.loans ?? [];
    seq = state.seq ?? seq;
  }

  const today = () => dateKey(now());
  const getItem = (id) => items.find((i) => i.id === id);
  const activeLoan = (itemId) => loans.find((l) => l.itemId === itemId && !l.returnedAt);

  function itemStatus(item) {
    if (item.maintenance) return 'mantenimiento';
    return activeLoan(item.id) ? 'prestado' : 'disponible';
  }

  function decorateLoan(loan) {
    const item = getItem(loan.itemId);
    const ref = loan.returnedAt ? dateKey(new Date(loan.returnedAt)) : today();
    const late = daysBetween(loan.dueDate, ref);
    return {
      ...loan,
      itemCode: item?.code,
      itemName: item?.name,
      overdue: !loan.returnedAt && late > 0,
      daysLate: late > 0 ? late : 0,
      returnedLate: Boolean(loan.returnedAt) && late > 0,
    };
  }

  // ---------- artículos ----------
  function addItem({ name, category, serial, notes } = {}) {
    name = clean(name);
    category = clean(category) || 'Otro';
    if (!name) throw new ValidationError('El artículo necesita un nombre');
    if (name.length > 60) throw new ValidationError('El nombre es demasiado largo (máx. 60)');
    if (!CATEGORIES.includes(category)) throw new ValidationError('Categoría no válida');
    serial = clean(serial);
    if (serial && items.some((i) => i.serial && i.serial.toLowerCase() === serial.toLowerCase())) {
      throw new ValidationError(`Ya hay un artículo con el número de serie ${serial}`);
    }

    const item = {
      id: seq.item,
      code: `EQ-${String(seq.item).padStart(3, '0')}`,
      name,
      category,
      serial,
      notes: clean(notes),
      maintenance: false,
      createdAt: now().toISOString(),
    };
    seq.item++;
    items.push(item);
    return item;
  }

  function findItem(id) {
    const item = getItem(Number(id));
    if (!item) throw new ValidationError('Ese artículo no existe');
    return item;
  }

  function setMaintenance(id, value) {
    const item = findItem(id);
    if (value && activeLoan(item.id)) {
      throw new ValidationError('No se puede mandar a mantenimiento mientras está prestado');
    }
    item.maintenance = Boolean(value);
    return item;
  }

  function removeItem(id) {
    const item = findItem(id);
    if (activeLoan(item.id)) throw new ValidationError('No se puede borrar un artículo prestado');
    items = items.filter((i) => i !== item);
    // el historial de préstamos se queda, solo se marca
    loans.forEach((l) => { if (l.itemId === item.id) l.itemDeleted = true; });
  }

  // ---------- préstamos ----------
  function lend({ itemId, borrower, studentId, dueDate, notes } = {}) {
    const item = findItem(itemId);
    borrower = clean(borrower);
    studentId = clean(studentId).toUpperCase();
    dueDate = clean(dueDate);

    if (!borrower) throw new ValidationError('Falta el nombre de quien pide el préstamo');
    if (!studentId) throw new ValidationError('Falta la matrícula o número de empleado');
    if (item.maintenance) throw new ValidationError(`${item.code} está en mantenimiento`);
    if (activeLoan(item.id)) throw new ValidationError(`${item.code} ya está prestado`);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(dueDate))) {
      throw new ValidationError('La fecha de devolución no es válida');
    }
    const days = daysBetween(today(), dueDate);
    if (days < 0) throw new ValidationError('La fecha de devolución no puede ser en el pasado');
    if (days > 30) throw new ValidationError('El préstamo máximo es de 30 días');

    const active = loans.filter((l) => !l.returnedAt && l.studentId === studentId).length;
    if (active >= MAX_ACTIVE_LOANS) {
      throw new ValidationError(`${studentId} ya tiene ${MAX_ACTIVE_LOANS} préstamos activos`);
    }

    const loan = {
      id: seq.loan++,
      itemId: item.id,
      borrower,
      studentId,
      dueDate,
      notes: clean(notes),
      loanedAt: now().toISOString(),
      returnedAt: null,
      returnNotes: '',
    };
    loans.push(loan);
    return decorateLoan(loan);
  }

  function giveBack(loanId, { notes, damaged } = {}) {
    const loan = loans.find((l) => l.id === Number(loanId));
    if (!loan) throw new ValidationError('Ese préstamo no existe');
    if (loan.returnedAt) throw new ValidationError('Ese préstamo ya se devolvió');
    loan.returnedAt = now().toISOString();
    loan.returnNotes = clean(notes);
    // si regresa dañado se manda directo a mantenimiento
    if (damaged) {
      const item = getItem(loan.itemId);
      if (item) item.maintenance = true;
      loan.damaged = true;
    }
    return decorateLoan(loan);
  }

  // ---------- consultas ----------
  function listItems({ q, category, status } = {}) {
    const query = clean(q).toLowerCase();
    return items
      .map((item) => {
        const loan = activeLoan(item.id);
        return {
          ...item,
          status: itemStatus(item),
          loan: loan ? decorateLoan(loan) : null,
          timesLent: loans.filter((l) => l.itemId === item.id).length,
        };
      })
      .filter((i) => !category || i.category === category)
      .filter((i) => !status || i.status === status)
      .filter((i) => !query || [i.code, i.name, i.serial, i.loan?.borrower, i.loan?.studentId]
        .some((f) => f && f.toLowerCase().includes(query)));
  }

  function listLoans({ active, q } = {}) {
    const query = clean(q).toLowerCase();
    return loans
      .filter((l) => (active === undefined ? true : active ? !l.returnedAt : Boolean(l.returnedAt)))
      .map(decorateLoan)
      .filter((l) => !query || [l.borrower, l.studentId, l.itemCode, l.itemName]
        .some((f) => f && f.toLowerCase().includes(query)))
      .sort((a, b) => b.loanedAt.localeCompare(a.loanedAt));
  }

  function itemHistory(id) {
    const item = findItem(id);
    return listLoans().filter((l) => l.itemId === item.id);
  }

  function stats() {
    const all = listItems();
    const active = listLoans({ active: true });
    const t = today();
    const lastWeek = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now().getTime() - i * DAY);
      const key = dateKey(d);
      lastWeek.push({
        date: key,
        loans: loans.filter((l) => dateKey(new Date(l.loanedAt)) === key).length,
        returns: loans.filter((l) => l.returnedAt && dateKey(new Date(l.returnedAt)) === key).length,
      });
    }
    const byCategory = CATEGORIES.map((c) => ({
      category: c,
      total: all.filter((i) => i.category === c).length,
      lent: all.filter((i) => i.category === c && i.status === 'prestado').length,
    })).filter((c) => c.total > 0);

    return {
      today: t,
      total: all.length,
      available: all.filter((i) => i.status === 'disponible').length,
      lent: all.filter((i) => i.status === 'prestado').length,
      maintenance: all.filter((i) => i.status === 'mantenimiento').length,
      overdue: active.filter((l) => l.overdue).length,
      dueToday: active.filter((l) => l.dueDate === t).length,
      totalLoans: loans.length,
      lastWeek,
      byCategory,
    };
  }

  function toJSON() {
    return { items, loans, seq };
  }

  return {
    addItem, setMaintenance, removeItem, findItem,
    lend, giveBack,
    listItems, listLoans, itemHistory, stats,
    toJSON,
  };
}

module.exports = { createInventory, ValidationError, CATEGORIES, MAX_ACTIVE_LOANS, dateKey };
