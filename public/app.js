// Frontend de Estante: vistas, filtros y formularios.

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  view: 'panel',
  items: [],
  loans: [],
  stats: null,
  categories: [],
  invQuery: '',
  invCat: '',
  invStatus: '',
  loanTab: 'active',
  loanQuery: '',
};

// ---------- utilidades ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function localKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localKey(d);
}

// '2026-12-20' -> '20 dic'
function shortDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

function dateTime(iso) {
  return new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function daysUntil(key) {
  return Math.round((Date.parse(key) - Date.parse(localKey())) / 864e5);
}

function dueLabel(loan) {
  if (loan.overdue) return `<span class="pill late">${loan.daysLate} ${loan.daysLate === 1 ? 'día' : 'días'} de atraso</span>`;
  const n = daysUntil(loan.dueDate);
  if (n === 0) return '<span class="pill fix">Vence hoy</span>';
  if (n === 1) return '<span class="pill out">Vence mañana</span>';
  return `<span class="pill out">Vence ${shortDate(loan.dueDate)}</span>`;
}

const STATUS = {
  disponible: '<span class="pill ok">Disponible</span>',
  prestado: '<span class="pill out">Prestado</span>',
  mantenimiento: '<span class="pill fix">Mantenimiento</span>',
};

const tag = (code) => `<span class="tag-code">${esc(code)}</span>`;

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

async function api(path, options = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Algo salió mal');
  return data;
}

// ---------- carga ----------
async function refresh() {
  const [items, loans, stats] = await Promise.all([api('/api/items'), api('/api/loans'), api('/api/stats')]);
  state.items = items;
  state.loans = loans;
  state.stats = stats;
  render();
}

function render() {
  renderNav();
  renderPanel();
  renderInventory();
  renderLoans();
}

function renderNav() {
  const n = state.stats?.overdue || 0;
  const badge = $('#nav-overdue');
  badge.hidden = n === 0;
  badge.textContent = n;
  $('#side-date').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
}

// ---------- panel ----------
function renderPanel() {
  const s = state.stats;
  if (!s) return;
  $('#k-available').textContent = s.available;
  $('#k-lent').textContent = s.lent;
  $('#k-overdue').textContent = s.overdue;
  $('#k-maint').textContent = s.maintenance;
  $('#k-available-bar').style.width = s.total ? `${(s.available / s.total) * 100}%` : '0';
  $('#k-lent-bar').style.width = s.total ? `${(s.lent / s.total) * 100}%` : '0';
  $('#k-overdue-box').classList.toggle('on', s.overdue > 0);
  $('#k-due-today').textContent = s.dueToday ? `${s.dueToday} vence${s.dueToday > 1 ? 'n' : ''} hoy` : 'Nada vence hoy';
  $('#k-total').textContent = `${s.total} artículos en total`;

  // por entregar: primero los atrasados, luego los que vencen antes
  const active = state.loans.filter((l) => !l.returnedAt)
    .sort((a, b) => (b.daysLate - a.daysLate) || a.dueDate.localeCompare(b.dueDate))
    .slice(0, 6);
  $('#due-list').innerHTML = active.length
    ? active.map((l) => `
      <li>
        ${tag(l.itemCode)}
        <div class="who"><b>${esc(l.itemName)}</b><small>${esc(l.borrower)} · <span class="mono">${esc(l.studentId)}</span></small></div>
        ${dueLabel(l)}
        <button class="btn sm" data-return="${l.id}">Devolver</button>
      </li>`).join('')
    : '<li class="empty" style="display:block">No hay nada prestado ahorita. Todo está en su lugar.</li>';

  // gráfica de la semana
  const max = Math.max(1, ...s.lastWeek.flatMap((d) => [d.loans, d.returns]));
  $('#week-chart').innerHTML = s.lastWeek.map((d) => {
    const [y, m, day] = d.date.split('-').map(Number);
    const label = new Date(y, m - 1, day).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');
    return `
      <div class="day ${d.date === s.today ? 'today' : ''}" title="${shortDate(d.date)}: ${d.loans} préstamos, ${d.returns} devoluciones">
        <div class="bars">
          <i class="l" style="height:${(d.loans / max) * 100}%"></i>
          <i class="r" style="height:${(d.returns / max) * 100}%"></i>
        </div>
        <small>${label}</small>
      </div>`;
  }).join('');

  $('#cat-list').innerHTML = s.byCategory.map((c) => `
    <li>
      <span>${esc(c.category)}</span>
      <span class="track"><i style="width:${(c.lent / c.total) * 100}%"></i></span>
      <span class="n">${c.lent}/${c.total}</span>
    </li>`).join('') || '<li class="empty" style="display:block">Sin artículos</li>';

  $('#panel-sub').textContent = s.overdue
    ? `Hay ${s.overdue} préstamo${s.overdue > 1 ? 's' : ''} con atraso.`
    : 'Resumen del equipo y de lo que está fuera.';
}

// ---------- inventario ----------
function renderInventory() {
  const cats = ['', ...state.categories];
  $('#inv-cats').innerHTML = cats.map((c) => `<button type="button" data-cat="${esc(c)}" class="${state.invCat === c ? 'on' : ''}">${c || 'Todas'}</button>`).join('');

  const q = state.invQuery.trim().toLowerCase();
  const rows = state.items
    .filter((i) => !state.invCat || i.category === state.invCat)
    .filter((i) => !state.invStatus || i.status === state.invStatus)
    .filter((i) => !q || [i.code, i.name, i.serial, i.loan?.borrower, i.loan?.studentId].some((f) => f && f.toLowerCase().includes(q)));

  $('#inv-sub').textContent = `${state.items.length} artículos registrados · ${state.stats?.available ?? 0} disponibles`;

  if (!rows.length) {
    $('#inv-body').innerHTML = '<tr><td colspan="5" class="empty">No hay artículos con esos filtros.</td></tr>';
    return;
  }

  $('#inv-body').innerHTML = rows.map((i) => {
    const holder = i.loan
      ? `<span class="holder">${esc(i.loan.borrower)} · ${i.loan.overdue ? `<span class="late-text">${i.loan.daysLate} d de atraso</span>` : `hasta ${shortDate(i.loan.dueDate)}`}</span>`
      : '';
    const statusPill = i.loan?.overdue ? '<span class="pill late">Atrasado</span>' : STATUS[i.status];
    const main = i.status === 'disponible'
      ? `<button class="btn sm" data-lend="${i.id}">Prestar</button>`
      : i.status === 'prestado'
        ? `<button class="btn sm" data-return="${i.loan.id}">Devolver</button>`
        : `<button class="btn sm" data-maint="${i.id}" data-value="false">Reactivar</button>`;
    return `
      <tr>
        <td>${tag(i.code)}</td>
        <td class="name"><b>${esc(i.name)}</b>${i.serial ? `<small>S/N ${esc(i.serial)}</small>` : ''}</td>
        <td class="hide-md">${esc(i.category)}</td>
        <td>${statusPill}${holder}</td>
        <td>
          <div class="actions">
            ${main}
            <div class="menu">
              <button class="menu-btn" type="button" aria-label="Más opciones" aria-haspopup="true">⋯</button>
              <div class="menu-list" role="menu">
                <button role="menuitem" data-history="${i.id}">Ver historial (${i.timesLent})</button>
                ${i.status === 'disponible' ? `<button role="menuitem" data-maint="${i.id}" data-value="true">Mandar a mantenimiento</button>` : ''}
                <button role="menuitem" class="danger" data-delete="${i.id}" ${i.status === 'prestado' ? 'disabled title="Está prestado"' : ''}>Eliminar artículo</button>
              </div>
            </div>
          </div>
        </td>
      </tr>`;
  }).join('');
}

// ---------- préstamos ----------
function renderLoans() {
  const active = state.loans.filter((l) => !l.returnedAt);
  const done = state.loans.filter((l) => l.returnedAt);
  $('#cnt-active').textContent = active.length;
  $('#cnt-done').textContent = done.length;

  const q = state.loanQuery.trim().toLowerCase();
  const list = (state.loanTab === 'active' ? active : done)
    .filter((l) => !q || [l.borrower, l.studentId, l.itemCode, l.itemName].some((f) => f && f.toLowerCase().includes(q)));

  if (state.loanTab === 'active') {
    $('#loans-head').innerHTML = `<tr><th>Artículo</th><th>Persona</th><th class="hide-md">Prestado</th><th>Entrega</th><th></th></tr>`;
    $('#loans-body').innerHTML = list.length ? list.map((l) => `
      <tr>
        <td class="name">${tag(l.itemCode)}<small style="display:block;margin-top:4px">${esc(l.itemName)}</small></td>
        <td class="name"><b>${esc(l.borrower)}</b><small>${esc(l.studentId)}</small></td>
        <td class="hide-md">${dateTime(l.loanedAt)}</td>
        <td>${dueLabel(l)}</td>
        <td class="r"><button class="btn sm" data-return="${l.id}">Devolver</button></td>
      </tr>`).join('')
      : `<tr><td colspan="5" class="empty">${q ? 'Sin resultados.' : 'No hay préstamos activos.'}</td></tr>`;
  } else {
    $('#loans-head').innerHTML = `<tr><th>Artículo</th><th>Persona</th><th class="hide-md">Prestado</th><th>Devuelto</th><th class="hide-md">Notas</th></tr>`;
    $('#loans-body').innerHTML = list.length ? list.map((l) => `
      <tr>
        <td class="name">${tag(l.itemCode)}<small style="display:block;margin-top:4px">${esc(l.itemName)}</small></td>
        <td class="name"><b>${esc(l.borrower)}</b><small>${esc(l.studentId)}</small></td>
        <td class="hide-md">${dateTime(l.loanedAt)}</td>
        <td>${dateTime(l.returnedAt)}${l.returnedLate ? `<span class="holder late-text">${l.daysLate} d tarde</span>` : ''}${l.damaged ? '<span class="holder late-text">Con daño</span>' : ''}</td>
        <td class="hide-md" style="color:var(--muted)">${esc([l.notes, l.returnNotes].filter(Boolean).join(' · ')) || '—'}</td>
      </tr>`).join('')
      : `<tr><td colspan="5" class="empty">${q ? 'Sin resultados.' : 'Aún no hay devoluciones.'}</td></tr>`;
  }
}

// ---------- navegación ----------
function showView() {
  const view = (location.hash || '#panel').slice(1);
  state.view = ['panel', 'inventario', 'prestamos'].includes(view) ? view : 'panel';
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${state.view}`; });
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === state.view));
  window.scrollTo(0, 0);
}

// ---------- modales ----------
function openDialog(id) {
  const dlg = $(id);
  const err = $('.form-error', dlg);
  if (err) err.textContent = '';
  dlg.showModal();
  return dlg;
}

function openLoan(itemId) {
  const available = state.items.filter((i) => i.status === 'disponible');
  if (!available.length) return toast('No hay artículos disponibles para prestar');
  const form = $('#form-loan');
  form.reset();
  $('#loan-item').innerHTML = available.map((i) => `<option value="${i.id}">${esc(i.code)} — ${esc(i.name)}</option>`).join('');
  if (itemId) $('#loan-item').value = itemId;
  $('#loan-due').min = localKey();
  $('#loan-due').max = addDays(30);
  $('#loan-due').value = addDays(3);
  openDialog('#dlg-loan');
  form.borrower.focus();
}

function openReturn(loanId) {
  const loan = state.loans.find((l) => l.id === Number(loanId));
  if (!loan) return;
  const form = $('#form-return');
  form.reset();
  form.dataset.loan = loan.id;
  $('#return-info').innerHTML = `
    <div class="line"><span>Artículo</span><span>${tag(loan.itemCode)}</span></div>
    <div class="line"><span></span><b>${esc(loan.itemName)}</b></div>
    <div class="line"><span>Persona</span><span>${esc(loan.borrower)} · <span class="mono">${esc(loan.studentId)}</span></span></div>
    <div class="line"><span>Prestado</span><span>${dateTime(loan.loanedAt)}</span></div>
    <div class="line"><span>Entrega</span><span>${dueLabel(loan)}</span></div>`;
  openDialog('#dlg-return');
}

async function openHistory(itemId) {
  const item = state.items.find((i) => i.id === Number(itemId));
  const list = await api(`/api/items/${itemId}/history`);
  $('#dlg-history-title').innerHTML = `Historial de ${tag(item.code)}`;
  $('#history-body').innerHTML = `<p class="sub" style="margin:-8px 0 12px">${esc(item.name)}</p>` + (list.length
    ? `<ul class="hist">${list.map((l) => `
        <li>
          <span><b>${esc(l.borrower)}</b> <span class="mono" style="color:var(--muted)">${esc(l.studentId)}</span><br>
          <small>${dateTime(l.loanedAt)} → ${l.returnedAt ? dateTime(l.returnedAt) : 'sin devolver'}</small></span>
          <span>${l.returnedAt ? (l.returnedLate ? `<span class="pill late">${l.daysLate} d tarde</span>` : '<span class="pill done">A tiempo</span>') : dueLabel(l)}</span>
        </li>`).join('')}</ul>`
    : '<p class="empty">Este artículo nunca se ha prestado.</p>');
  openDialog('#dlg-history');
}

async function submitForm(form, fn) {
  const err = $('.form-error', form);
  const btn = $('button[type=submit]', form);
  btn.disabled = true;
  try {
    await fn(Object.fromEntries(new FormData(form)));
    form.closest('dialog').close();
    await refresh();
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false;
  }
}

$('#form-loan').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  submitForm(e.target, async (data) => {
    const loan = await api('/api/loans', { method: 'POST', body: JSON.stringify({ ...data, itemId: Number(data.itemId) }) });
    toast(`${loan.itemCode} prestado a ${loan.borrower} hasta el ${shortDate(loan.dueDate)}`);
  });
});

$('#form-return').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  const id = e.target.dataset.loan;
  submitForm(e.target, async (data) => {
    const loan = await api(`/api/loans/${id}/return`, { method: 'POST', body: JSON.stringify({ notes: data.notes, damaged: data.damaged === 'on' }) });
    toast(loan.damaged ? `${loan.itemCode} devuelto y enviado a mantenimiento` : `${loan.itemCode} devuelto`);
  });
});

$('#form-item').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  submitForm(e.target, async (data) => {
    const item = await api('/api/items', { method: 'POST', body: JSON.stringify(data) });
    toast(`${item.name} registrado como ${item.code}`);
  });
});

$('#due-chips').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-days]');
  if (b) $('#loan-due').value = addDays(Number(b.dataset.days));
});

// cerrar modal al dar clic afuera
$$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

// ---------- acciones con delegación ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a');

  // menús de "más opciones"
  const menuBtn = e.target.closest('.menu-btn');
  $$('.menu.open').forEach((m) => { if (!menuBtn || m !== menuBtn.parentElement) m.classList.remove('open'); });
  if (menuBtn) {
    menuBtn.parentElement.classList.toggle('open');
    return;
  }
  if (!t) return;

  try {
    if (t.dataset.action === 'new-loan') openLoan();
    else if (t.dataset.action === 'new-item') {
      $('#form-item').reset();
      openDialog('#dlg-item');
      $('#form-item').elements.name.focus();
    } else if (t.dataset.lend) openLoan(t.dataset.lend);
    else if (t.dataset.return) openReturn(t.dataset.return);
    else if (t.dataset.history) await openHistory(t.dataset.history);
    else if (t.dataset.maint) {
      const on = t.dataset.value === 'true';
      await api(`/api/items/${t.dataset.maint}`, { method: 'PATCH', body: JSON.stringify({ maintenance: on }) });
      toast(on ? 'Enviado a mantenimiento' : 'El artículo vuelve a estar disponible');
      await refresh();
    } else if (t.dataset.delete) {
      const item = state.items.find((i) => i.id === Number(t.dataset.delete));
      if (!confirm(`¿Eliminar ${item.code} — ${item.name}? Su historial de préstamos se conserva.`)) return;
      await api(`/api/items/${item.id}`, { method: 'DELETE' });
      toast(`${item.code} eliminado`);
      await refresh();
    } else if (t.dataset.cat !== undefined) {
      state.invCat = t.dataset.cat;
      renderInventory();
    } else if (t.dataset.loans) {
      state.loanTab = t.dataset.loans;
      $$('[data-loans]').forEach((b) => {
        b.classList.toggle('active', b === t);
        b.setAttribute('aria-selected', b === t);
      });
      renderLoans();
    }
  } catch (err) {
    toast(err.message);
  }
});

$('#inv-search').addEventListener('input', (e) => { state.invQuery = e.target.value; renderInventory(); });
$('#inv-status').addEventListener('change', (e) => { state.invStatus = e.target.value; renderInventory(); });
$('#loan-search').addEventListener('input', (e) => { state.loanQuery = e.target.value; renderLoans(); });
window.addEventListener('hashchange', showView);

// ---------- inicio ----------
(async () => {
  showView();
  try {
    state.categories = await api('/api/categories');
    $('#item-cat').innerHTML = state.categories.map((c) => `<option>${esc(c)}</option>`).join('');
    await refresh();
  } catch {
    toast('No se pudo conectar con el servidor');
  }
  // por si alguien más registra algo desde otra computadora
  setInterval(() => { if (!document.hidden && !$('dialog[open]')) refresh().catch(() => {}); }, 20000);
})();
