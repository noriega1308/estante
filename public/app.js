// Frontend de Estante: vistas, panel lateral, paleta de búsqueda y formularios.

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
  layout: load('estante-layout') || 'table',
  loanTab: 'active',
  loanQuery: '',
  drawerItem: null,
  firstPaint: true,
};

function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function store(key, value) {
  try { localStorage.setItem(key, value); } catch { /* sin almacenamiento */ }
}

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

function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const shortDate = (key) => keyToDate(key).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
const longDate = (key) => keyToDate(key).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const dateTime = (iso) => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const daysUntil = (key) => Math.round((keyToDate(key) - keyToDate(localKey())) / 864e5);

function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- piezas visuales ----------
const AVATAR_COLORS = [
  ['#e8ecff', '#2440d8'], ['#e1f4eb', '#0f7553'], ['#fdeee2', '#b34d0e'],
  ['#f3e8ff', '#7a35c4'], ['#e3f3f9', '#0b6c8c'], ['#fbf0d3', '#8a5d00'],
];

function avatar(name, id, size = '') {
  const initials = name.split(/\s+/).filter((w) => w && !w.endsWith('.')).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  let h = 0;
  for (const c of id || name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [bg, ink] = AVATAR_COLORS[h % AVATAR_COLORS.length];
  return `<span class="avatar ${size}" style="--av-bg:${bg};--av-ink:${ink}" aria-hidden="true">${esc(initials)}</span>`;
}

const icon = (id) => `<svg><use href="#${id}"/></svg>`;
const catIco = (cat) => `<span class="cat-ico">${icon(`c-${cat}`)}</span>`;
const tag = (code) => `<span class="tag-code">${esc(code)}</span>`;

const barcodeCache = new Map();
function barcode(code) {
  if (barcodeCache.has(code)) return barcodeCache.get(code);
  let html = '';
  if (window.JsBarcode) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, code, { format: 'CODE128', displayValue: false, margin: 0, height: 60, width: 2, background: 'transparent', lineColor: 'currentColor' });
    const w = svg.getAttribute('width');
    const h = svg.getAttribute('height');
    svg.setAttribute('viewBox', `0 0 ${parseFloat(w)} ${parseFloat(h)}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.removeAttribute('style');
    svg.setAttribute('class', 'barcode');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Código de barras ${code}`);
    html = svg.outerHTML;
  }
  barcodeCache.set(code, html);
  return html;
}

// porcentaje del tiempo de préstamo que ya pasó
function loanProgress(loan) {
  const start = new Date(loan.loanedAt).getTime();
  const end = keyToDate(loan.dueDate).getTime() + 864e5 - 1; // fin del día de entrega
  const pct = Math.min(100, Math.max(3, ((Date.now() - start) / (end - start)) * 100));
  const cls = loan.overdue ? 'late' : pct > 80 ? 'warn' : '';
  return { pct: loan.overdue ? 100 : pct, cls };
}

function dueText(loan) {
  if (loan.overdue) return plural(loan.daysLate, 'día de atraso', 'días de atraso');
  const n = daysUntil(loan.dueDate);
  if (n === 0) return 'vence hoy';
  if (n === 1) return 'vence mañana';
  return `faltan ${n} días`;
}

function duePill(loan) {
  if (loan.overdue) return `<span class="pill late">${plural(loan.daysLate, 'día', 'días')} de atraso</span>`;
  const n = daysUntil(loan.dueDate);
  if (n === 0) return '<span class="pill fix">Vence hoy</span>';
  if (n === 1) return '<span class="pill out">Vence mañana</span>';
  return `<span class="pill out">Vence ${shortDate(loan.dueDate)}</span>`;
}

function statusPill(item) {
  if (item.loan?.overdue) return '<span class="pill late">Atrasado</span>';
  return {
    disponible: '<span class="pill ok">Disponible</span>',
    prestado: '<span class="pill out">Prestado</span>',
    mantenimiento: '<span class="pill fix">Mantenimiento</span>',
  }[item.status];
}

function emptyState(iconId, title, text) {
  return `<div class="empty-state">${icon(iconId)}<b>${title}</b><span>${text}</span></div>`;
}

// números que cuentan hacia arriba la primera vez
function setNum(el, value) {
  if (!state.firstPaint || matchMedia('(prefers-reduced-motion: reduce)').matches || value === 0) {
    el.textContent = value;
    return;
  }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 700);
    el.textContent = Math.round(value * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- toasts ----------
function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `${icon(kind === 'ok' ? 'i-check' : 'i-alert')}<span>${esc(msg)}</span>`;
  $('#toasts').appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    el.addEventListener('animationend', () => el.remove());
  }, 3200);
}

// ---------- api ----------
async function api(path, options = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Algo salió mal');
  return data;
}

async function refresh() {
  const [items, loans, stats] = await Promise.all([api('/api/items'), api('/api/loans'), api('/api/stats')]);
  state.items = items;
  state.loans = loans;
  state.stats = stats;
  render();
  state.firstPaint = false;
}

function render() {
  renderNav();
  renderPanel();
  renderInventory();
  renderLoans();
  if (state.drawerItem) renderDrawer(state.drawerItem);
}

function renderNav() {
  const s = state.stats;
  const badge = $('#nav-overdue');
  badge.hidden = !s.overdue;
  badge.textContent = s.overdue;
  $('#nav-items').textContent = s.total;
  $('#nav-loans').textContent = s.lent || '';
  $('#side-date').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' });
}

// ---------- panel ----------
function renderPanel() {
  const s = state.stats;
  const h = new Date().getHours();
  $('#greeting').textContent = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  $('#greet-date').textContent = longDate(s.today);
  $('#panel-sub').textContent = s.lent
    ? `${plural(s.lent, 'artículo está', 'artículos están')} fuera del laboratorio${s.dueToday ? ` y ${plural(s.dueToday, 'vence', 'vencen')} hoy` : ''}.`
    : 'Todo el equipo está en su lugar.';

  // dona
  const parts = [
    { label: 'Disponibles', value: s.available, color: 'var(--green)' },
    { label: 'Prestados', value: s.lent - s.overdue, color: 'var(--cobalt)' },
    { label: 'Atrasados', value: s.overdue, color: 'var(--orange)' },
    { label: 'Mantenimiento', value: s.maintenance, color: 'var(--amber)' },
  ];
  const C = 2 * Math.PI * 48;
  let offset = 0;
  const gap = s.total > 1 ? 2.5 : 0;
  $('#donut').innerHTML = `<circle class="track" cx="60" cy="60" r="48"/>` + parts.filter((p) => p.value > 0).map((p) => {
    const len = (p.value / (s.total || 1)) * C;
    const seg = `<circle cx="60" cy="60" r="48" stroke="${p.color}" stroke-dasharray="${Math.max(len - gap, 1)} ${C}" stroke-dashoffset="${-offset}"><title>${p.label}: ${p.value}</title></circle>`;
    offset += len;
    return seg;
  }).join('');
  setNum($('#d-total'), s.total);
  $('#donut-legend').innerHTML = parts.map((p) => `
    <li><i style="background:${p.color}"></i><span>${p.label}</span><span><b>${p.value}</b><small>${s.total ? Math.round((p.value / s.total) * 100) : 0}%</small></span></li>`).join('');

  // alerta de atrasos
  const late = state.loans.filter((l) => l.overdue).sort((a, b) => b.daysLate - a.daysLate);
  const alert = $('#alert-card');
  if (late.length) {
    alert.className = 'card alert-card bad';
    alert.innerHTML = `
      <div class="alert-top">${icon('i-alert')}<h2>Préstamos atrasados</h2></div>
      <p class="alert-big">${late.length}</p>
      <p class="alert-text">El más atrasado: <b>${esc(late[0].itemName)}</b>, con ${esc(late[0].borrower)} desde hace ${plural(late[0].daysLate, 'día', 'días')}.</p>
      <div class="alert-people">
        <div class="stack">${late.slice(0, 4).map((l) => avatar(l.borrower, l.studentId, 'sm')).join('')}</div>
        <a class="link" href="#prestamos" data-goto-late>Ver atrasados ${icon('i-arrow')}</a>
      </div>`;
  } else {
    alert.className = 'card alert-card good';
    alert.innerHTML = `
      <div class="alert-top">${icon('i-check')}<h2>Todo al día</h2></div>
      <p class="alert-big">0</p>
      <p class="alert-text">Nadie tiene préstamos atrasados. ${s.dueToday ? `Ojo: ${plural(s.dueToday, 'préstamo vence', 'préstamos vencen')} hoy.` : ''}</p>`;
  }

  // a tiempo
  const returned = state.loans.filter((l) => l.returnedAt);
  const onTime = returned.filter((l) => !l.returnedLate).length;
  const rate = returned.length ? Math.round((onTime / returned.length) * 100) : null;
  $('#rate').textContent = rate === null ? '—' : `${rate}%`;
  $('#rate-sub').textContent = returned.length ? `${onTime} de ${plural(returned.length, 'devolución', 'devoluciones')} llegaron antes de su fecha` : 'Aún no hay devoluciones';
  $('#rate-bar').style.width = `${rate ?? 0}%`;
  setNum($('#m-total'), s.totalLoans);
  setNum($('#m-active'), s.lent);
  setNum($('#m-today'), s.dueToday);

  // por entregar
  const active = state.loans.filter((l) => !l.returnedAt)
    .sort((a, b) => (b.daysLate - a.daysLate) || a.dueDate.localeCompare(b.dueDate))
    .slice(0, 6);
  $('#due-list').innerHTML = active.length
    ? active.map((l) => {
      const p = loanProgress(l);
      return `
        <li>
          ${avatar(l.borrower, l.studentId)}
          <div class="due-main">
            <b data-item="${l.itemId}">${esc(l.itemName)}</b>
            <small>${tag(l.itemCode)} ${esc(l.borrower)}</small>
          </div>
          <div class="due-when ${l.overdue ? 'late' : ''}">
            <span><b>${dueText(l)}</b>${shortDate(l.dueDate)}</span>
            <div class="progress ${p.cls}"><i style="width:${p.pct}%"></i></div>
          </div>
          <button class="btn sm" data-return="${l.id}">${icon('i-return')}Devolver</button>
        </li>`;
    }).join('')
    : `<li style="display:block">${emptyState('i-check', 'Nada pendiente', 'Todo el equipo está en el laboratorio.')}</li>`;

  // actividad
  const events = [];
  for (const l of state.loans) {
    events.push({ at: l.loanedAt, kind: 'out', l });
    if (l.returnedAt) events.push({ at: l.returnedAt, kind: l.damaged ? 'bad' : 'in', l });
  }
  events.sort((a, b) => b.at.localeCompare(a.at));
  $('#feed').innerHTML = events.slice(0, 6).map(({ at, kind, l }) => {
    const who = esc(l.borrower.startsWith('Prof.') ? l.borrower : l.borrower.split(' ')[0]);
    const text = kind === 'out'
      ? `<b>${who}</b> se llevó ${esc(l.itemName)}`
      : kind === 'bad'
        ? `<b>${who}</b> regresó ${esc(l.itemName)} con daño`
        : `<b>${who}</b> regresó ${esc(l.itemName)}${l.returnedLate ? ' tarde' : ''}`;
    return `<li><span class="feed-ico ${kind}">${icon(kind === 'out' ? 'i-out' : kind === 'bad' ? 'i-alert' : 'i-return')}</span>
      <div><p>${text}</p><small>${ago(at)}</small></div></li>`;
  }).join('') || `<li style="display:block">${emptyState('i-clock', 'Sin movimientos', 'Aquí aparecerán los préstamos y devoluciones.')}</li>`;

  // semana
  const max = Math.max(1, ...s.lastWeek.flatMap((d) => [d.loans, d.returns]));
  $('#week-chart').innerHTML = s.lastWeek.map((d, i) => {
    const label = keyToDate(d.date).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');
    return `
      <div class="day ${d.date === s.today ? 'today' : ''}" title="${shortDate(d.date)}: ${d.loans} préstamos, ${d.returns} devoluciones">
        <div class="bars">
          <i class="l" data-v="${d.loans}" style="height:${(d.loans / max) * 100}%;animation-delay:${i * 40}ms"></i>
          <i class="r" data-v="${d.returns}" style="height:${(d.returns / max) * 100}%;animation-delay:${i * 40 + 20}ms"></i>
        </div>
        <small>${d.date === s.today ? 'hoy' : label}</small>
      </div>`;
  }).join('');

  $('#cat-list').innerHTML = s.byCategory.map((c) => `
    <li>
      ${catIco(c.category)}
      <span>${esc(c.category)}</span>
      <div class="progress"><i style="width:${(c.lent / c.total) * 100}%"></i></div>
      <span class="n">${c.lent}/${c.total}</span>
    </li>`).join('');
}

// ---------- inventario ----------
function renderInventory() {
  const counts = { '': state.items.length };
  for (const i of state.items) counts[i.category] = (counts[i.category] || 0) + 1;
  $('#inv-cats').innerHTML = ['', ...state.categories].filter((c) => counts[c]).map((c) => `
    <button type="button" data-cat="${esc(c)}" class="${state.invCat === c ? 'on' : ''}">
      ${c ? icon(`c-${c}`) : ''}${c || 'Todas'} <span class="c">${counts[c]}</span>
    </button>`).join('');

  const st = { '': 'Todos', disponible: 'Disponibles', prestado: 'Prestados', mantenimiento: 'Mantenimiento' };
  $('#inv-status').innerHTML = Object.entries(st).map(([k, v]) =>
    `<button type="button" data-status="${k}" class="${state.invStatus === k ? 'active' : ''}">${v}</button>`).join('');

  $$('[data-layout]').forEach((b) => b.classList.toggle('active', b.dataset.layout === state.layout));
  $('#inv-sub').textContent = `${plural(state.items.length, 'artículo registrado', 'artículos registrados')} · ${state.stats.available} disponibles ahora`;

  const q = state.invQuery.trim().toLowerCase();
  const rows = state.items
    .filter((i) => !state.invCat || i.category === state.invCat)
    .filter((i) => !state.invStatus || i.status === state.invStatus)
    .filter((i) => !q || [i.code, i.name, i.serial, i.loan?.borrower, i.loan?.studentId].some((f) => f && f.toLowerCase().includes(q)));

  const tableView = state.layout === 'table';
  $('#inv-table').hidden = !tableView;
  $('#inv-tags').hidden = tableView;

  const empty = emptyState('i-search', 'Sin resultados', 'Prueba con otra búsqueda o quita los filtros.');

  if (tableView) {
    $('#inv-body').innerHTML = rows.length ? rows.map((i) => {
      let loanCell = '<span style="color:var(--faint)">—</span>';
      if (i.loan) {
        const p = loanProgress(i.loan);
        loanCell = `
          <div class="loan-cell">
            <div class="person">${avatar(i.loan.borrower, i.loan.studentId, 'sm')}<div><b>${esc(i.loan.borrower)}</b></div></div>
            <div class="progress ${p.cls}"><i style="width:${p.pct}%"></i></div>
            <div class="meta ${i.loan.overdue ? 'late' : ''}"><span>${dueText(i.loan)}</span><span>${shortDate(i.loan.dueDate)}</span></div>
          </div>`;
      } else if (i.status === 'mantenimiento') {
        loanCell = '<span style="color:var(--muted);font-size:13px">Fuera de servicio</span>';
      }
      const main = i.status === 'disponible'
        ? `<button class="btn sm" data-lend="${i.id}">${icon('i-out')}Prestar</button>`
        : i.status === 'prestado'
          ? `<button class="btn sm" data-return="${i.loan.id}">${icon('i-return')}Devolver</button>`
          : `<button class="btn sm" data-maint="${i.id}" data-value="false">${icon('i-check')}Reactivar</button>`;
      return `
        <tr class="clickable" data-item="${i.id}">
          <td><div class="item-cell">${catIco(i.category)}<div><b>${esc(i.name)}</b><small>${esc(i.category)}${i.serial ? ` · <span class="mono">${esc(i.serial)}</span>` : ''}</small></div></div></td>
          <td class="hide-md">${tag(i.code)}</td>
          <td>${statusPill(i)}</td>
          <td class="hide-sm">${loanCell}</td>
          <td><div class="actions">${main}</div></td>
        </tr>`;
    }).join('') : `<tr><td colspan="5" class="empty-cell">${empty}</td></tr>`;
  } else {
    $('#inv-tags').innerHTML = rows.length ? rows.map((i) => `
      <button class="asset" type="button" data-item="${i.id}">
        <div class="asset-top">${catIco(i.category)}${statusPill(i)}</div>
        <div class="asset-name"><b>${esc(i.name)}</b><small>${esc(i.category)}${i.serial ? ` · S/N ${esc(i.serial)}` : ''}</small></div>
        <div class="asset-label">
          ${barcode(i.code)}
          <span class="code">${esc(i.code)}</span>
          <span class="owner">Lab. de cómputo</span>
        </div>
        <div class="asset-foot">${i.loan
          ? `${avatar(i.loan.borrower, i.loan.studentId, 'sm')}<span>${esc(i.loan.borrower)} · ${dueText(i.loan)}</span>`
          : `<span>${i.timesLent ? `Prestado ${plural(i.timesLent, 'vez', 'veces')}` : 'Nunca se ha prestado'}</span>`}</div>
      </button>`).join('') : empty;
  }
}

// ---------- préstamos ----------
function renderLoans() {
  const active = state.loans.filter((l) => !l.returnedAt);
  const late = active.filter((l) => l.overdue);
  const done = state.loans.filter((l) => l.returnedAt);
  $('#cnt-active').textContent = active.length;
  $('#cnt-late').textContent = late.length;
  $('#cnt-late').classList.toggle('late', late.length > 0);
  $('#cnt-done').textContent = done.length;
  $$('[data-loans]').forEach((b) => {
    const on = b.dataset.loans === state.loanTab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on);
  });

  const q = state.loanQuery.trim().toLowerCase();
  const source = { active, late, done }[state.loanTab];
  const list = source.filter((l) => !q || [l.borrower, l.studentId, l.itemCode, l.itemName].some((f) => f && f.toLowerCase().includes(q)));

  const itemCell = (l) => `<div class="item-cell"><div><b>${esc(l.itemName)}</b><small>${tag(l.itemCode)}</small></div></div>`;
  const personCell = (l) => `<div class="person">${avatar(l.borrower, l.studentId)}<div><b>${esc(l.borrower)}</b><small>${esc(l.studentId)}</small></div></div>`;

  if (state.loanTab !== 'done') {
    $('#loans-head').innerHTML = '<tr><th>Persona</th><th>Artículo</th><th class="hide-md">Salió</th><th>Entrega</th><th></th></tr>';
    $('#loans-body').innerHTML = list.length ? list.map((l) => {
      const p = loanProgress(l);
      return `
        <tr>
          <td>${personCell(l)}</td>
          <td>${itemCell(l)}</td>
          <td class="hide-md" style="color:var(--muted)">${dateTime(l.loanedAt)}</td>
          <td><div class="loan-cell" style="min-width:150px">${duePill(l)}<div class="progress ${p.cls}" style="margin-top:8px"><i style="width:${p.pct}%"></i></div></div></td>
          <td class="r"><button class="btn sm" data-return="${l.id}">${icon('i-return')}Devolver</button></td>
        </tr>`;
    }).join('')
      : `<tr><td colspan="5" class="empty-cell">${q ? emptyState('i-search', 'Sin resultados', 'No hay préstamos que coincidan.')
        : state.loanTab === 'late' ? emptyState('i-check', 'Nadie va atrasado', 'Todos los préstamos activos están dentro de su fecha.')
          : emptyState('i-doc', 'Sin préstamos activos', 'Registra uno con el botón “Nuevo préstamo”.')}</td></tr>`;
  } else {
    $('#loans-head').innerHTML = '<tr><th>Persona</th><th>Artículo</th><th class="hide-md">Salió</th><th>Regresó</th><th class="hide-md">Notas</th></tr>';
    $('#loans-body').innerHTML = list.length ? list.map((l) => `
      <tr>
        <td>${personCell(l)}</td>
        <td>${itemCell(l)}</td>
        <td class="hide-md" style="color:var(--muted)">${dateTime(l.loanedAt)}</td>
        <td><div style="display:grid;gap:5px;justify-items:start">${dateTime(l.returnedAt)}
          ${l.damaged ? '<span class="pill late">Con daño</span>' : l.returnedLate ? `<span class="pill fix">${plural(l.daysLate, 'día', 'días')} tarde</span>` : '<span class="pill ok">A tiempo</span>'}</div></td>
        <td class="hide-md" style="color:var(--muted);max-width:220px">${esc([l.notes, l.returnNotes].filter(Boolean).join(' · ')) || '—'}</td>
      </tr>`).join('')
      : `<tr><td colspan="5" class="empty-cell">${emptyState('i-return', q ? 'Sin resultados' : 'Aún no hay devoluciones', q ? 'No hay préstamos que coincidan.' : 'Cuando regresen equipo aparecerá aquí.')}</td></tr>`;
  }
}

// ---------- panel lateral ----------
async function openDrawer(itemId) {
  state.drawerItem = Number(itemId);
  await renderDrawer(state.drawerItem);
  $('#drawer-bg').hidden = false;
  const d = $('#drawer');
  d.classList.add('open');
  d.setAttribute('aria-hidden', 'false');
  d.focus();
}

function closeDrawer() {
  state.drawerItem = null;
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#drawer-bg').hidden = true;
}

async function renderDrawer(itemId) {
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return closeDrawer();
  const history = await api(`/api/items/${itemId}/history`);

  let now = '';
  if (item.loan) {
    const p = loanProgress(item.loan);
    now = `
      <div class="dr-now">
        <div class="person">${avatar(item.loan.borrower, item.loan.studentId)}<div><b>${esc(item.loan.borrower)}</b><small>${esc(item.loan.studentId)}</small></div></div>
        <div class="progress ${p.cls}"><i style="width:${p.pct}%"></i></div>
        <div class="meta"><span>Salió ${dateTime(item.loan.loanedAt)}</span><span style="${item.loan.overdue ? 'color:var(--orange)' : ''}">${dueText(item.loan)}</span></div>
      </div>`;
  }

  const main = item.status === 'disponible'
    ? `<button class="btn primary" data-lend="${item.id}">${icon('i-out')}Prestar</button>`
    : item.status === 'prestado'
      ? `<button class="btn primary" data-return="${item.loan.id}">${icon('i-return')}Registrar devolución</button>`
      : `<button class="btn primary" data-maint="${item.id}" data-value="false">${icon('i-check')}Reactivar</button>`;
  const second = item.status === 'disponible'
    ? `<button class="btn" data-maint="${item.id}" data-value="true">${icon('i-wrench')}Mantenimiento</button>`
    : `<button class="btn" data-action="print">${icon('i-print')}Imprimir etiqueta</button>`;

  $('#drawer-body').innerHTML = `
    <div class="dr-title">${catIco(item.category)}<div><h2 id="dr-title">${esc(item.name)}</h2><p>${esc(item.category)} · ${statusPill(item)}</p></div></div>

    <div class="print-label">
      <div class="pl-top"><b>Laboratorio de cómputo</b><span>Propiedad de la institución</span></div>
      ${barcode(item.code)}
      <div class="pl-code"><span>${esc(item.code)}</span><small>${esc(item.serial || item.category)}</small></div>
    </div>

    <div class="dr-actions">
      ${main}
      ${second}
      ${item.status === 'disponible' ? `<button class="btn" data-action="print">${icon('i-print')}Imprimir etiqueta</button>` : ''}
      <button class="btn danger ${item.status === 'disponible' ? '' : 'wide'}" data-delete="${item.id}" ${item.status === 'prestado' ? 'disabled title="No se puede borrar mientras está prestado"' : ''}>${icon('i-trash')}Eliminar</button>
    </div>

    ${now}

    <dl class="dl">
      <dt>Código</dt><dd>${tag(item.code)}</dd>
      <dt>No. de serie</dt><dd class="mono">${esc(item.serial) || '—'}</dd>
      <dt>Registrado</dt><dd>${dateTime(item.createdAt)}</dd>
      <dt>Préstamos</dt><dd>${plural(item.timesLent, 'vez', 'veces')}</dd>
      ${item.notes ? `<dt>Notas</dt><dd>${esc(item.notes)}</dd>` : ''}
    </dl>

    <p class="section-t">Historial <span>${history.length}</span></p>
    ${history.length ? `<ol class="timeline">${history.map((l) => `
      <li>
        ${avatar(l.borrower, l.studentId, 'sm')}
        <div class="tl-body">
          <b>${esc(l.borrower)}</b> <span class="mono" style="color:var(--muted);font-size:12px">${esc(l.studentId)}</span>
          <small>${dateTime(l.loanedAt)} → ${l.returnedAt ? dateTime(l.returnedAt) : 'todavía lo tiene'}</small>
          ${l.returnedAt
            ? (l.damaged ? '<span class="pill late">Regresó con daño</span>' : l.returnedLate ? `<span class="pill fix">${plural(l.daysLate, 'día', 'días')} tarde</span>` : '<span class="pill ok">A tiempo</span>')
            : duePill(l)}
          ${l.returnNotes ? `<small>“${esc(l.returnNotes)}”</small>` : ''}
        </div>
      </li>`).join('')}</ol>`
    : emptyState('i-clock', 'Sin historial', 'Este artículo nunca se ha prestado.')}`;
}

// ---------- paleta (Ctrl+K) ----------
let palSel = 0;
let palResults = [];

const ACTIONS = [
  { label: 'Nuevo préstamo', hint: 'N', icon: 'i-out', run: () => openLoan() },
  { label: 'Agregar artículo', icon: 'i-plus', run: () => openItem() },
  { label: 'Ir al panel', icon: 'i-grid', run: () => { location.hash = '#panel'; } },
  { label: 'Ir al inventario', icon: 'i-box', run: () => { location.hash = '#inventario'; } },
  { label: 'Ver préstamos atrasados', icon: 'i-alert', run: () => { state.loanTab = 'late'; location.hash = '#prestamos'; renderLoans(); } },
  { label: 'Exportar préstamos a CSV', icon: 'i-download', run: () => { location.href = '/api/loans.csv'; } },
  { label: 'Cambiar tema claro / oscuro', icon: 'i-moon', run: () => toggleTheme() },
];

function openPalette() {
  const dlg = $('#palette');
  if (dlg.open) return;
  $('#pal-q').value = '';
  renderPalette();
  dlg.showModal();
  $('#pal-q').focus();
}

function renderPalette() {
  const q = $('#pal-q').value.trim().toLowerCase();
  const items = state.items.filter((i) => !q || [i.code, i.name, i.serial, i.category].some((f) => f && f.toLowerCase().includes(q))).slice(0, q ? 8 : 4);
  const people = [];
  const seen = new Set();
  for (const l of state.loans) {
    if (seen.has(l.studentId)) continue;
    if (q && ![l.borrower, l.studentId].some((f) => f.toLowerCase().includes(q))) continue;
    seen.add(l.studentId);
    people.push(l);
  }
  const actions = ACTIONS.filter((a) => !q || a.label.toLowerCase().includes(q));

  palResults = [];
  let html = '';
  const group = (title, rows) => {
    if (!rows.length) return;
    html += `<li class="grp">${title}</li>`;
    for (const r of rows) {
      html += `<li class="opt" role="option" data-i="${palResults.length}">${r.html}</li>`;
      palResults.push(r.run);
    }
  };
  group('Acciones', actions.map((a) => ({ html: `<span class="cat-ico">${icon(a.icon)}</span><span class="grow">${a.label}</span>${a.hint ? `<kbd>${a.hint}</kbd>` : ''}`, run: a.run })));
  group('Artículos', items.map((i) => ({
    html: `${catIco(i.category)}<span class="grow"><b>${esc(i.name)}</b><small>${esc(i.code)}${i.serial ? ` · ${esc(i.serial)}` : ''}</small></span>${statusPill(i)}`,
    run: () => openDrawer(i.id),
  })));
  group('Personas', people.slice(0, 4).map((l) => ({
    html: `${avatar(l.borrower, l.studentId, 'sm')}<span class="grow"><b>${esc(l.borrower)}</b><small>${esc(l.studentId)}</small></span>`,
    run: () => { state.loanTab = 'active'; state.loanQuery = l.studentId; $('#loan-search').value = l.studentId; location.hash = '#prestamos'; renderLoans(); },
  })));

  $('#pal-list').innerHTML = html || `<li class="none">No encontramos “${esc(q)}”.</li>`;
  palSel = 0;
  markPal();
}

function markPal() {
  $$('#pal-list .opt').forEach((o) => o.classList.toggle('sel', Number(o.dataset.i) === palSel));
  $(`#pal-list .opt[data-i="${palSel}"]`)?.scrollIntoView({ block: 'nearest' });
}

function runPal(i) {
  const fn = palResults[i];
  $('#palette').close();
  if (fn) fn();
}

$('#pal-q').addEventListener('input', renderPalette);
$('#pal-q').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palResults.length - 1, palSel + 1); markPal(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); markPal(); }
  if (e.key === 'Enter') { e.preventDefault(); runPal(palSel); }
});
$('#pal-list').addEventListener('click', (e) => {
  const o = e.target.closest('.opt');
  if (o) runPal(Number(o.dataset.i));
});

// ---------- modales ----------
function openDialog(id) {
  const dlg = $(id);
  const err = $('.form-error', dlg);
  if (err) err.textContent = '';
  dlg.showModal();
  return dlg;
}

function updateDueHint() {
  const v = $('#loan-due').value;
  $$('#due-chips button').forEach((b) => b.classList.toggle('on', addDays(Number(b.dataset.days)) === v));
  if (!v) { $('#due-hint').textContent = ''; return; }
  const n = daysUntil(v);
  $('#due-hint').textContent = `${longDate(v)} · ${n === 0 ? 'se regresa el mismo día' : `${plural(n, 'día', 'días')} de préstamo`}`;
}

function openLoan(itemId) {
  const available = state.items.filter((i) => i.status === 'disponible');
  if (!available.length) return toast('No hay artículos disponibles para prestar', 'err');
  const form = $('#form-loan');
  form.reset();
  $('#loan-item').innerHTML = state.categories.map((c) => {
    const opts = available.filter((i) => i.category === c);
    return opts.length ? `<optgroup label="${esc(c)}">${opts.map((i) => `<option value="${i.id}">${esc(i.code)} · ${esc(i.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  if (itemId) $('#loan-item').value = itemId;

  // personas que ya han pedido algo, para autocompletar
  const seen = new Map();
  for (const l of state.loans) if (!seen.has(l.borrower)) seen.set(l.borrower, l.studentId);
  $('#borrowers').innerHTML = [...seen.keys()].map((n) => `<option value="${esc(n)}">`).join('');
  form.borrower.oninput = () => {
    const id = seen.get(form.borrower.value);
    if (id && !form.studentId.value) form.studentId.value = id;
  };

  $('#loan-due').min = localKey();
  $('#loan-due').max = addDays(30);
  $('#loan-due').value = addDays(3);
  updateDueHint();
  openDialog('#dlg-loan');
  form.borrower.focus();
}

function openReturn(loanId) {
  const loan = state.loans.find((l) => l.id === Number(loanId));
  if (!loan) return;
  const item = state.items.find((i) => i.id === loan.itemId);
  const form = $('#form-return');
  form.reset();
  form.dataset.loan = loan.id;
  $('#return-info').innerHTML = `
    ${catIco(item?.category || 'Otro')}
    <div class="ri-body"><b>${esc(loan.itemName)}</b><small>${tag(loan.itemCode)}</small></div>
    <div class="ri-meta">
      <div><span>Persona</span>${esc(loan.borrower)}</div>
      <div><span>Salió</span>${dateTime(loan.loanedAt)}</div>
      <div><span>Entrega</span>${duePill(loan)}</div>
    </div>`;
  openDialog('#dlg-return');
}

function openItem() {
  const form = $('#form-item');
  form.reset();
  $('#item-cat').innerHTML = state.categories.map((c, i) => `
    <label>${icon(`c-${c}`)}<input type="radio" name="category" value="${esc(c)}" ${i === 0 ? 'checked' : ''}>${esc(c)}</label>`).join('');
  openDialog('#dlg-item');
  form.elements.name.focus();
}

async function submitForm(form, fn) {
  const err = $('.form-error', form);
  const btn = $('button[type=submit]', form);
  btn.disabled = true;
  err.textContent = '';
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

$('#loan-due').addEventListener('input', updateDueHint);
$('#due-chips').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-days]');
  if (!b) return;
  $('#loan-due').value = addDays(Number(b.dataset.days));
  updateDueHint();
});

$$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

// ---------- tema ----------
function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme
    ? root.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  store('estante-theme', root.dataset.theme);
}

// ---------- navegación ----------
function showView() {
  const view = (location.hash || '#panel').slice(1);
  state.view = ['panel', 'inventario', 'prestamos'].includes(view) ? view : 'panel';
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${state.view}`; });
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === state.view));
  window.scrollTo(0, 0);
}

// ---------- clics ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, [data-item]');
  if (!t) return;
  try {
    if (t.dataset.action === 'new-loan') openLoan();
    else if (t.dataset.action === 'new-item') openItem();
    else if (t.dataset.action === 'palette') openPalette();
    else if (t.dataset.action === 'theme') toggleTheme();
    else if (t.dataset.action === 'close-drawer') closeDrawer();
    else if (t.dataset.action === 'print') window.print();
    else if (t.dataset.lend) openLoan(t.dataset.lend);
    else if (t.dataset.return) openReturn(t.dataset.return);
    else if (t.dataset.maint) {
      const on = t.dataset.value === 'true';
      await api(`/api/items/${t.dataset.maint}`, { method: 'PATCH', body: JSON.stringify({ maintenance: on }) });
      toast(on ? 'Enviado a mantenimiento' : 'El artículo vuelve a estar disponible');
      await refresh();
    } else if (t.dataset.delete) {
      const item = state.items.find((i) => i.id === Number(t.dataset.delete));
      if (!confirm(`¿Eliminar ${item.code} · ${item.name}? Su historial de préstamos se conserva.`)) return;
      await api(`/api/items/${item.id}`, { method: 'DELETE' });
      closeDrawer();
      toast(`${item.code} eliminado`);
      await refresh();
    } else if (t.dataset.cat !== undefined) {
      state.invCat = t.dataset.cat;
      renderInventory();
    } else if (t.dataset.status !== undefined) {
      state.invStatus = t.dataset.status;
      renderInventory();
    } else if (t.dataset.layout) {
      state.layout = t.dataset.layout;
      store('estante-layout', state.layout);
      renderInventory();
    } else if (t.dataset.loans) {
      state.loanTab = t.dataset.loans;
      renderLoans();
    } else if (t.hasAttribute('data-goto-late')) {
      state.loanTab = 'late';
      renderLoans();
    } else if (t.dataset.item) {
      await openDrawer(t.dataset.item);
    }
  } catch (err) {
    toast(err.message, 'err');
  }
});

$('#drawer-bg').addEventListener('click', closeDrawer);
$('#inv-search').addEventListener('input', (e) => { state.invQuery = e.target.value; renderInventory(); });
$('#loan-search').addEventListener('input', (e) => { state.loanQuery = e.target.value; renderLoans(); });
window.addEventListener('hashchange', showView);

// ---------- atajos de teclado ----------
document.addEventListener('keydown', (e) => {
  const typing = e.target.matches('input, select, textarea');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openPalette();
    return;
  }
  if (e.key === 'Escape' && state.drawerItem && !$('dialog[open]')) closeDrawer();
  if (typing || $('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openLoan(); }
  if (e.key === '/') {
    e.preventDefault();
    if (state.view === 'prestamos') $('#loan-search').focus();
    else { location.hash = '#inventario'; setTimeout(() => $('#inv-search').focus(), 50); }
  }
});

// ---------- inicio ----------
(async () => {
  showView();
  try {
    state.categories = await api('/api/categories');
    await refresh();
  } catch {
    toast('No se pudo conectar con el servidor', 'err');
  }
  // por si alguien más registra algo desde otra computadora
  setInterval(() => {
    if (!document.hidden && !$('dialog[open]')) refresh().catch(() => {});
  }, 20000);
})();
