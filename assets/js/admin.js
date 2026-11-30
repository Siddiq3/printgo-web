// Shop owner panel: /admin
import { api, auth, connectLive, ApiError, CONFIG } from './api.js';
import { $, $$, esc, inr, toast, timeAgo, clockTime, pill, fileSummary, setBusy, beep, renderQr, JOB_STATUS } from './ui.js';
import { PLANS as LOCAL_PLANS } from './plans.js';

// ------------------------------------------------------------------ icons + routes
const ICON = {
  orders: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
  overview: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  printers: '<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plan: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  standee: '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>',
};
const ROUTES = {
  orders: 'Orders',
  overview: 'Overview',
  printers: 'Printers',
  settings: 'Shop settings',
  plan: 'Plan',
  standee: 'QR standee',
};
const TAB_ROUTES = ['orders', 'overview', 'printers', 'settings', 'plan'];
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

const state = {
  shop: null,
  today: null,
  route: 'orders',
  filter: 'action',
  jobs: [],
  cursor: null,
  pending: 0,
  live: null,
  liveOn: false,
  knownJobs: new Map(), // id -> status, to detect new orders
};

// ------------------------------------------------------------------ auth screens
function showAuth(mode = location.hash === '#signup' ? 'signup' : 'login') {
  $('#app').hidden = true;
  $('#auth').hidden = false;
  $('#login-form').hidden = mode !== 'login';
  $('#signup-form').hidden = mode !== 'signup';
  document.title = mode === 'signup' ? 'Register your shop | PrintGo' : 'Sign in | PrintGo';
}

$$('[data-to]').forEach((b) =>
  b.addEventListener('click', () => {
    history.replaceState(null, '', b.dataset.to === 'signup' ? '/admin#signup' : '/admin');
    showAuth(b.dataset.to);
  }),
);

async function submitAuth(form, path, body) {
  const btn = form.querySelector('[type=submit]');
  const err = form.querySelector('[data-error]');
  err.textContent = '';
  setBusy(btn, true);
  try {
    const res = await api(path, { method: 'POST', body });
    auth.token = res.token;
    history.replaceState(null, '', '/admin#orders');
    await startApp(res.shop);
    if (path === '/auth/signup') {
      toast('Shop created. Add your UPI ID and install the PrintGo app to start.');
      go('printers');
    }
  } catch (e) {
    err.textContent = e.message;
  } finally {
    setBusy(btn, false);
  }
}

$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  submitAuth(e.target, '/auth/login', { email: f.get('email'), password: f.get('password') });
});
$('#signup-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  submitAuth(e.target, '/auth/signup', f);
});

$('#logout').addEventListener('click', () => logout());
addEventListener('printgo:logout', () => logout(true));
function logout(expired) {
  auth.token = null;
  state.live?.close();
  state.live = null;
  if (expired) toast('Please sign in again');
  history.replaceState(null, '', '/admin');
  showAuth('login');
}

// ------------------------------------------------------------------ app shell
async function startApp(shop) {
  if (shop) state.shop = shop;
  const res = await api('/owner/shop', { owner: true });
  state.shop = res.shop;
  state.today = res.today;
  $('#auth').hidden = true;
  $('#app').hidden = false;
  renderChrome();
  connect();
  refreshPending();
  route();
}

function renderChrome() {
  const { shop } = state;
  $('#side-shop').textContent = shop.name;
  const link = (r) => `<a href="#${r}" data-route="${r}">${icon(r)}<span>${ROUTES[r]}</span>${r === 'orders' ? '<span class="nav-count" data-count hidden></span>' : ''}</a>`;
  $('#side-nav').innerHTML = Object.keys(ROUTES).map(link).join('');
  $('#tabs').innerHTML = TAB_ROUTES.map(link).join('');
  $('#open-toggle').checked = shop.settings.acceptingOrders;
  $('#open-label').textContent = shop.settings.acceptingOrders ? 'Open' : 'Closed';
  renderPlanBanner();
  renderPendingCount();
}

function renderPlanBanner() {
  const p = state.shop.plan;
  const el = $('#plan-banner');
  if (!p.active) {
    el.innerHTML = `<div class="plan-banner is-expired"><b>Your plan has expired.</b><span>Customers can't place orders until you renew.</span><span class="spacer"></span><a class="btn btn-sm" href="#plan">Renew plan</a></div>`;
  } else if (p.id === 'trial') {
    el.innerHTML = `<div class="plan-banner"><b>Free trial: ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} left.</b><span>100 pages a day on 1 printer.</span><span class="spacer"></span><a class="btn btn-sm btn-ghost" href="#plan">Choose a plan</a></div>`;
  } else if (p.daysLeft <= 3) {
    el.innerHTML = `<div class="plan-banner"><b>${esc(p.name)} ends in ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'}.</b><span>Renew now to avoid a break in orders.</span><span class="spacer"></span><a class="btn btn-sm" href="#plan">Renew</a></div>`;
  } else el.innerHTML = '';
}

$('#open-toggle').addEventListener('change', async (e) => {
  const open = e.target.checked;
  $('#open-label').textContent = open ? 'Open' : 'Closed';
  try {
    const { shop } = await api('/owner/shop', { method: 'PATCH', owner: true, body: { settings: { acceptingOrders: open } } });
    state.shop = shop;
    toast(open ? 'Shop is open for online orders' : 'Online orders are paused');
  } catch (err) {
    e.target.checked = !open;
    $('#open-label').textContent = !open ? 'Open' : 'Closed';
    toast(err.message, 'error');
  }
});

function setLive(on) {
  state.liveOn = on;
  const p = $('#live-pill');
  p.dataset.tone = on ? 'green' : 'yellow';
  p.textContent = on ? 'Live' : 'Reconnecting';
}

function connect() {
  state.live?.close();
  state.live = connectLive(auth.token, onLiveEvent, setLive);
  if (!CONFIG.wsUrl) {
    const p = $('#live-pill');
    p.dataset.tone = '';
    p.textContent = 'Auto-refresh';
  }
  clearInterval(state.pollTimer);
  // safety net in case the socket misses something
  // live socket does the real work; poll slowly as a safety net (faster if the socket is down)
  let tick = 0;
  state.pollTimer = setInterval(() => {
    tick++;
    if (document.hidden || (state.liveOn && tick % 4 !== 0)) return;
    refreshPending();
    if (state.route === 'orders') loadJobs({ silent: true });
  }, 20000);
}

function onLiveEvent({ type, data }) {
  if (type === 'job.updated') {
    const prev = state.knownJobs.get(data.id);
    state.knownJobs.set(data.id, data.status);
    if (data.status === 'awaiting_approval' && prev !== 'awaiting_approval') {
      beep();
      toast(`${data.customerName} sent order ${data.code}: ${inr(data.totalPaise)}`);
    }
    if (data.status === 'done' && prev !== 'done') toast(`Order ${data.code} printed`);
    if (data.status === 'failed' && prev !== 'failed') toast(`Order ${data.code} failed: ${data.error || 'printer problem'}`, 'error');
    upsertJob(data);
    refreshPending();
  } else if (type === 'plan.updated' || type === 'agent.printers' || type === 'agent.paired') {
    startApp().catch(() => {});
    if (type === 'agent.paired') toast(`PC "${data.deviceName}" connected`);
  }
}

async function refreshPending() {
  try {
    const { jobs } = await api('/owner/jobs', { owner: true, query: { status: 'awaiting_approval', limit: 50 } });
    const before = state.pending;
    state.pending = jobs.length;
    jobs.forEach((j) => {
      if (!state.knownJobs.has(j.id) && before !== null && state.knownJobs.size) {
        // arrived while socket was down
        beep();
      }
      state.knownJobs.set(j.id, j.status);
    });
    renderPendingCount();
  } catch {
    /* ignore */
  }
}

function renderPendingCount() {
  $$('[data-count]').forEach((el) => {
    el.hidden = !state.pending;
    el.textContent = state.pending;
  });
  document.title = `${state.pending ? `(${state.pending}) ` : ''}${ROUTES[state.route]} | PrintGo`;
}

// ------------------------------------------------------------------ router
function go(r) {
  location.hash = r;
}

function route() {
  if (!auth.token) return showAuth();
  let r = location.hash.slice(1);
  if (location.pathname.startsWith('/admin/billing')) r = 'plan';
  if (!ROUTES[r]) r = 'orders';
  state.route = r;
  $('#page-title').textContent = ROUTES[r];
  $$('[data-route]').forEach((a) => (a.dataset.route === r ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  renderPendingCount();
  const page = $('#page');
  page.innerHTML = '<div class="empty"><div class="spinner" style="margin:auto"></div></div>';
  ({ orders: pageOrders, overview: pageOverview, printers: pagePrinters, settings: pageSettings, plan: pagePlan, standee: pageStandee })[r]().catch((err) => {
    page.innerHTML = `<div class="card empty"><strong>Couldn't load this page</strong><p>${esc(err.message)}</p><button class="btn btn-sm" style="margin-top:14px" type="button" onclick="location.reload()">Reload</button></div>`;
  });
}
addEventListener('hashchange', () => {
  if (location.hash === '#signup' && !auth.token) return showAuth('signup');
  if (!$('#app').hidden) route();
});

// ------------------------------------------------------------------ orders
const FILTERS = {
  action: { label: 'Needs action', status: 'awaiting_approval,awaiting_payment' },
  progress: { label: 'Printing', status: 'queued,printing,failed' },
  done: { label: 'Printed', status: 'done' },
  all: { label: 'All', status: '' },
};

async function pageOrders() {
  $('#page').innerHTML = `
    <div class="chips" role="group" aria-label="Filter orders">
      ${Object.entries(FILTERS)
        .map(([k, f]) => `<button class="chip" type="button" data-filter="${k}" aria-pressed="${k === state.filter}">${f.label}</button>`)
        .join('')}
    </div>
    <div class="orders" id="orders"></div>
    <div class="row" style="justify-content:center;margin-top:16px"><button class="btn btn-ghost btn-sm" id="more" type="button" hidden>Load more</button></div>`;
  $$('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      state.filter = b.dataset.filter;
      $$('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      loadJobs();
    }),
  );
  $('#more').addEventListener('click', () => loadJobs({ more: true }));
  $('#orders').addEventListener('click', onOrderClick);
  await loadJobs();
}

async function loadJobs({ more = false, silent = false } = {}) {
  const list = $('#orders');
  if (!list) return;
  if (!more && !silent) list.innerHTML = '<div class="empty"><div class="spinner" style="margin:auto"></div></div>';
  const res = await api('/owner/jobs', {
    owner: true,
    query: { status: FILTERS[state.filter].status, limit: 30, cursor: more ? state.cursor : undefined },
  });
  state.jobs = more ? [...state.jobs, ...res.jobs] : res.jobs;
  state.cursor = res.cursor;
  res.jobs.forEach((j) => state.knownJobs.set(j.id, j.status));
  renderJobs();
}

function matchesFilter(job) {
  const s = FILTERS[state.filter].status;
  return !s || s.split(',').includes(job.status);
}

function upsertJob(job) {
  if (state.route !== 'orders') return;
  const i = state.jobs.findIndex((j) => j.id === job.id);
  if (matchesFilter(job)) {
    if (i >= 0) state.jobs[i] = job;
    else state.jobs.unshift(job);
  } else if (i >= 0) state.jobs.splice(i, 1);
  renderJobs(i < 0 ? job.id : null);
  const open = $('#drawer-root .drawer');
  if (open && open.dataset.id === job.id) openDrawer(job);
}

const emptyText = {
  action: ['No orders waiting', 'New orders that need a payment check show up here with a sound.'],
  progress: ['Nothing printing', 'Approved orders go to the printer and show here until they finish.'],
  done: ['No printed orders yet', 'Finished orders appear here.'],
  all: ['No orders yet', 'Put your QR standee on the counter and orders will start coming in.'],
};

function renderJobs(newId) {
  const list = $('#orders');
  if (!list) return;
  $('#more').hidden = !state.cursor;
  if (!state.jobs.length) {
    const [t, d] = emptyText[state.filter];
    list.innerHTML = `<div class="card empty"><strong>${t}</strong><p>${d}</p>${
      state.filter === 'all' || state.filter === 'action' ? '<a class="btn btn-sm btn-ghost" style="margin-top:14px" href="#standee">Get your QR standee</a>' : ''
    }</div>`;
    return;
  }
  list.innerHTML = state.jobs.map((j) => orderRow(j, j.id === newId)).join('');
}

function orderActions(j) {
  if (j.status === 'awaiting_approval' || j.status === 'awaiting_payment') {
    return `<button class="btn btn-sm" type="button" data-act="approve" data-id="${j.id}">${j.payment?.method === 'counter' ? 'Paid, print' : 'Approve'}</button>`;
  }
  if (j.status === 'failed') return `<button class="btn btn-sm" type="button" data-act="retry" data-id="${j.id}">Print again</button>`;
  return '';
}

function payLabel(j) {
  if (j.payment?.method === 'counter') return 'Pay at counter';
  if (j.payment?.status === 'claimed') return `UPI paid${j.payment.utr ? `, ref …${esc(j.payment.utr.slice(-4))}` : ''}`;
  if (j.payment?.status === 'confirmed') return 'UPI confirmed';
  return 'UPI not paid yet';
}

function orderRow(j, isNew) {
  const first = j.files[0];
  const more = j.files.length > 1 ? ` and ${j.files.length - 1} more` : '';
  return `
  <article class="order${isNew ? ' is-new' : ''}" data-id="${j.id}" tabindex="0">
    <span class="code-chip">${esc(j.code)}</span>
    <div class="order-main">
      <b>${esc(j.customerName)}</b> <span class="muted small">${timeAgo(j.createdAt)}</span>
      <p>${esc(first?.name || '')}${more}: ${j.totalPages} page${j.totalPages === 1 ? '' : 's'}, ${payLabel(j)}</p>
    </div>
    <div class="order-side">
      <span class="order-amount">${inr(j.totalPaise)}</span>
      ${pill(j.status)}
      ${orderActions(j)}
    </div>
  </article>`;
}

async function onOrderClick(e) {
  const actBtn = e.target.closest('[data-act]');
  if (actBtn) {
    e.stopPropagation();
    return jobAction(actBtn.dataset.act, actBtn.dataset.id, actBtn);
  }
  const row = e.target.closest('.order');
  if (row) openDrawer(state.jobs.find((j) => j.id === row.dataset.id));
}
$('#page').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.classList?.contains('order')) e.target.click();
});

async function jobAction(act, id, btn) {
  let body;
  if (act === 'reject') {
    const reason = prompt('Reason for rejecting (the customer will see this):', 'Payment not received');
    if (reason === null) return;
    body = { reason };
  }
  setBusy(btn, true);
  try {
    const { job } = await api(`/owner/jobs/${id}/${act}`, { method: 'POST', owner: true, body });
    state.knownJobs.set(job.id, job.status);
    upsertJob(job);
    refreshPending();
    toast({ approve: `Order ${job.code} sent to the printer`, retry: `Order ${job.code} sent to the printer again`, reject: `Order ${job.code} rejected` }[act]);
  } catch (err) {
    if (err instanceof ApiError && (err.code === 'daily_limit_reached' || err.code === 'plan_expired')) {
      toast(err.message, 'error');
    } else toast(err.message, 'error');
  } finally {
    setBusy(btn, false);
  }
}

function openDrawer(j) {
  if (!j) return;
  const root = $('#drawer-root');
  const canReject = ['awaiting_payment', 'awaiting_approval', 'queued', 'failed'].includes(j.status);
  root.innerHTML = `
  <div class="drawer" data-id="${j.id}">
    <div class="drawer-panel" role="dialog" aria-modal="true" aria-label="Order ${esc(j.code)}">
      <div class="row"><span class="code-chip" style="font-size:1.6rem">${esc(j.code)}</span>${pill(j.status)}<span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-close>Close</button></div>
      <div class="card">
        <dl class="kv">
          <dt>Customer</dt><dd>${esc(j.customerName)}</dd>
          ${j.customerPhone ? `<dt>Mobile</dt><dd><a href="tel:${esc(j.customerPhone)}">${esc(j.customerPhone)}</a></dd>` : ''}
          <dt>Payment</dt><dd>${payLabel(j)}</dd>
          ${j.payment?.utr ? `<dt>UPI reference</dt><dd>${esc(j.payment.utr)}</dd>` : ''}
          <dt>Amount</dt><dd>${inr(j.totalPaise)}</dd>
          <dt>Pages</dt><dd>${j.totalPages} (${j.totalSheets} sheets)</dd>
          <dt>Placed</dt><dd>${clockTime(j.createdAt)}, ${timeAgo(j.createdAt)}</dd>
          ${j.printer ? `<dt>Printer</dt><dd>${esc(j.printer)}</dd>` : ''}
          ${j.error ? `<dt>Error</dt><dd class="err">${esc(j.error)}</dd>` : ''}
          ${j.rejectReason ? `<dt>Rejected</dt><dd>${esc(j.rejectReason)}</dd>` : ''}
        </dl>
      </div>
      <div class="card stack">
        <h3>Files</h3>
        ${j.files
          .map(
            (f) => `<div><b>${esc(f.name)}</b><div class="row small muted"><span>${esc(fileSummary(f))}${f.pageRange ? `, pages ${esc(f.pageRange)}` : ''}</span><span class="spacer"></span><b style="color:var(--ink)">${inr(f.amountPaise)}</b></div></div>`,
          )
          .join('')}
      </div>
      <div class="row">${orderActions(j)}${canReject ? `<button class="btn btn-danger btn-sm" type="button" data-act="reject" data-id="${j.id}">Reject</button>` : ''}</div>
      <div class="card">
        <h3 style="margin-bottom:10px">History</h3>
        <ol class="track small">${(j.history || [])
          .map((h) => `<li class="is-done"><span class="dot"></span><div><b>${esc(JOB_STATUS[h.status]?.owner || h.status)}</b><span>${clockTime(h.at)} by ${esc(h.by)}${h.note ? `: ${esc(h.note)}` : ''}</span></div></li>`)
          .join('')}</ol>
      </div>
    </div>
  </div>`;
  const drawer = root.firstElementChild;
  const close = () => (root.innerHTML = '');
  drawer.addEventListener('click', (e) => {
    if (e.target === drawer || e.target.closest('[data-close]')) close();
    const act = e.target.closest('[data-act]');
    if (act) jobAction(act.dataset.act, act.dataset.id, act);
  });
  drawer.querySelector('[data-close]').focus();
}
addEventListener('keydown', (e) => e.key === 'Escape' && ($('#drawer-root').innerHTML = ''));

// ------------------------------------------------------------------ overview
async function pageOverview(days = 7) {
  const s = await api('/owner/stats', { owner: true, query: { days } });
  const t = s.totals;
  const max = Math.max(1, ...s.byDay.map((d) => d.revenuePaise));
  const limit = s.today.limit;
  const usedPct = limit ? Math.min(100, Math.round((s.today.pages / limit) * 100)) : 0;
  const ranges = [7, 30, 90].filter((d) => d <= s.maxDays);
  const label = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', s.days > 10 ? { day: 'numeric' } : { weekday: 'short' });
  $('#page').innerHTML = `
    <div class="row" style="margin-bottom:16px">
      <div class="seg" role="group" aria-label="Period">${ranges
        .map((d) => `<button type="button" data-days="${d}" aria-pressed="${d === s.days}">${d === 7 ? 'Last 7 days' : `Last ${d} days`}</button>`)
        .join('')}</div>
      ${s.maxDays < 30 ? '<span class="small muted">Pro and Unlimited plans show up to 30 and 90 days.</span>' : ''}
    </div>
    <div class="stat-grid">
      <div class="stat"><span>Earnings</span><strong>${inr(t.revenuePaise)}</strong></div>
      <div class="stat"><span>Orders printed</span><strong>${t.printed}</strong></div>
      <div class="stat"><span>Pages printed</span><strong>${t.pages.toLocaleString('en-IN')}</strong></div>
      <div class="stat"><span>Waiting for you</span><strong>${s.pendingApproval}</strong></div>
    </div>
    <div class="split" style="margin-top:16px">
      <div class="card">
        <h3>Earnings by day</h3>
        <div class="bars">${s.byDay
          .map((d) => `<div title="${d.date}: ${inr(d.revenuePaise)}, ${d.pages} pages"><i style="height:${Math.round((d.revenuePaise / max) * 100)}%"></i><span>${label(d.date)}</span></div>`)
          .join('')}</div>
      </div>
      <div class="stack">
        <div class="card">
          <h3>Today</h3>
          <p class="muted small" style="margin-top:4px">${s.today.pages} of ${limit === null ? 'unlimited' : limit} pages used</p>
          ${limit === null ? '' : `<div class="usage-bar"><i style="width:${usedPct}%;${usedPct > 85 ? 'background:var(--magenta)' : ''}"></i></div>`}
        </div>
        <div class="card">
          <dl class="kv">
            <dt>Paid by UPI</dt><dd>${inr(t.upiPaise)}</dd>
            <dt>Paid at counter</dt><dd>${inr(t.counterPaise)}</dd>
            <dt>B&amp;W pages</dt><dd>${t.bwPages.toLocaleString('en-IN')}</dd>
            <dt>Colour pages</dt><dd>${t.colorPages.toLocaleString('en-IN')}</dd>
            <dt>Rejected orders</dt><dd>${t.rejected}</dd>
          </dl>
        </div>
      </div>
    </div>`;
  $$('[data-days]').forEach((b) => b.addEventListener('click', () => pageOverview(Number(b.dataset.days))));
}

// ------------------------------------------------------------------ printers
async function pagePrinters() {
  const { agents } = await api('/owner/agents', { owner: true });
  const { shop } = state;
  const maxPrinters = shop.plan.limits?.printers || 1;
  const printers = [...new Map(agents.flatMap((a) => a.printers.map((p) => [p.name, { ...p, pc: a.deviceName }]))).values()];
  const cfg = shop.printers || { enabled: [] };
  $('#page').innerHTML = `
  <div class="split">
    <div class="card stack">
      <h3>Shop key</h3>
      <p class="muted small">Type this into the PrintGo app on your counter PC to connect it to your shop.</p>
      <div class="row"><span class="shop-key" id="shop-key">${esc(shop.shopKey)}</span><span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" type="button" id="copy-key">Copy</button>
        <button class="btn btn-ghost btn-sm" type="button" id="rotate-key">New key</button>
      </div>
      <p class="small muted">A new key stops new PCs using the old one. PCs already connected keep working.</p>
    </div>
    <div class="card stack">
      <h3>Install on your counter PC</h3>
      <ol class="track small">
        <li><span class="dot"></span><div><b>Download PrintGo for Windows</b><span>Windows 10 or 11, 64-bit</span></div></li>
        <li><span class="dot"></span><div><b>Open it and enter your shop key</b><span>It finds the printers installed on the PC</span></div></li>
        <li><span class="dot"></span><div><b>Choose printers below</b><span>The PC shows up here once it's connected</span></div></li>
      </ol>
      <a class="btn" href="${esc(CONFIG.agentDownloadUrl || '#')}" target="_blank" rel="noopener">Download for Windows</a>
    </div>
  </div>

  <div class="card" style="margin-top:16px">
    <h3>Connected PCs</h3>
    ${
      agents.length
        ? agents
            .map(
              (a) => `<div class="agent"><span class="online-dot ${a.online ? 'on' : ''}" title="${a.online ? 'Online' : 'Offline'}"></span>
              <div><b>${esc(a.deviceName)}</b><div class="small muted">${a.online ? 'Online' : `Last seen ${a.lastSeenAt ? timeAgo(a.lastSeenAt) : 'never'}`}, ${a.printers.length} printer${a.printers.length === 1 ? '' : 's'}${a.version ? `, app ${esc(a.version)}` : ''}</div></div>
              <span class="spacer"></span><button class="btn btn-danger btn-sm" type="button" data-remove-agent="${a.id}">Disconnect</button></div>`,
            )
            .join('')
        : '<p class="muted small" style="margin-top:8px">No PC connected yet. Install the app and enter your shop key.</p>'
    }
  </div>

  <form class="card" style="margin-top:16px" id="printers-form">
    <div class="row"><h3>Printers</h3><span class="spacer"></span><span class="small muted">Your plan allows ${maxPrinters} printer${maxPrinters === 1 ? '' : 's'}</span></div>
    ${
      printers.length
        ? `${printers
            .map(
              (p) => `<div class="printer-row">
              <input type="checkbox" name="enabled" value="${esc(p.name)}" ${cfg.enabled.includes(p.name) ? 'checked' : ''} aria-label="Use ${esc(p.name)}" />
              <div><b>${esc(p.name)}</b><div class="muted">${esc(p.pc)}${p.color === false ? ', B&W only' : ''}${p.isDefault ? ', Windows default' : ''}</div></div>
              <label><input type="radio" name="bw" value="${esc(p.name)}" ${cfg.bw === p.name ? 'checked' : ''} />B&amp;W</label>
              <label><input type="radio" name="color" value="${esc(p.name)}" ${cfg.color === p.name ? 'checked' : ''} />Colour</label>
            </div>`,
            )
            .join('')}
            <p class="err" id="printers-error"></p>
            <button class="btn" type="submit" style="margin-top:8px">Save printers</button>`
        : '<p class="muted small" style="margin-top:8px">Printers appear here after the app connects.</p>'
    }
  </form>`;

  $('#copy-key').addEventListener('click', () => navigator.clipboard?.writeText(shop.shopKey).then(() => toast('Shop key copied')));
  $('#rotate-key').addEventListener('click', async (e) => {
    if (!confirm('Create a new shop key? The old key will stop working for new PCs.')) return;
    setBusy(e.currentTarget, true);
    try {
      const { shopKey } = await api('/owner/shop/rotate-key', { method: 'POST', owner: true });
      state.shop.shopKey = shopKey;
      $('#shop-key').textContent = shopKey;
      toast('New shop key created');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(e.currentTarget, false);
    }
  });
  $$('[data-remove-agent]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('Disconnect this PC? It will stop printing orders until you enter the shop key again.')) return;
      await api(`/owner/agents/${b.dataset.removeAgent}`, { method: 'DELETE', owner: true });
      toast('PC disconnected');
      pagePrinters();
    }),
  );
  $('#printers-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const enabled = f.getAll('enabled');
    $('#printers-error').textContent = '';
    if (enabled.length > maxPrinters) {
      $('#printers-error').textContent = `Your plan allows ${maxPrinters} printer${maxPrinters === 1 ? '' : 's'}. Untick some or upgrade.`;
      return;
    }
    const btn = e.target.querySelector('[type=submit]');
    setBusy(btn, true);
    try {
      const { printers: saved } = await api('/owner/printers', { method: 'PUT', owner: true, body: { enabled, bw: f.get('bw'), color: f.get('color') } });
      state.shop.printers = saved;
      toast('Printers saved');
    } catch (err) {
      $('#printers-error').textContent = err.message;
    } finally {
      setBusy(btn, false);
    }
  });
}

// ------------------------------------------------------------------ settings
const PRICE_COLS = [
  ['bw', 'B&W, one side'],
  ['bwDuplex', 'B&W, both sides'],
  ['color', 'Colour, one side'],
  ['colorDuplex', 'Colour, both sides'],
];
const TOGGLES = [
  ['acceptUpi', 'Take UPI payments online', 'Customers pay your UPI ID before printing.'],
  ['acceptCounter', 'Allow pay at counter', 'Customers send files now and pay cash or UPI when they collect.'],
  ['autoPrint', 'Print UPI orders without approval', 'Prints as soon as the customer taps "I\'ve paid". Faster, but you check payments later.'],
  ['requireUtr', 'Ask for UPI reference digits', 'Customers must enter the last 4 digits of the payment reference.'],
];

async function pageSettings() {
  const { shop } = state;
  const sizes = shop.plan.limits?.paperSizes || ['A4'];
  $('#page').innerHTML = `
  <form id="settings-form" class="stack" novalidate>
    <div class="card stack">
      <div class="row"><h3>Your shop link</h3><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#standee">Print QR standee</a></div>
      <div class="upi-id"><span>${esc(shop.link)}</span><button class="btn btn-ghost btn-sm" type="button" id="copy-link">Copy</button></div>
    </div>
    <div class="split">
      <div class="card stack">
        <h3>Shop details</h3>
        <label class="field"><span>Shop name</span><input class="input" name="name" value="${esc(shop.name)}" maxlength="80" /></label>
        <label class="field"><span>Address or landmark</span><input class="input" name="address" value="${esc(shop.address)}" maxlength="200" placeholder="Shown to customers on the upload page" /></label>
        <label class="field"><span>Owner name</span><input class="input" name="ownerName" value="${esc(shop.ownerName)}" maxlength="80" /></label>
        <label class="field"><span>Mobile</span><input class="input" name="phone" value="${esc(shop.phone)}" inputmode="numeric" maxlength="14" /></label>
      </div>
      <div class="card stack">
        <h3>Payments</h3>
        <label class="field"><span>UPI ID</span><input class="input" name="upiId" value="${esc(shop.upiId)}" placeholder="yourshop@okaxis" autocapitalize="off" /><small>Customers pay this UPI ID directly. Use the ID linked to your soundbox so you hear each payment.</small></label>
        <label class="field"><span>Name shown in UPI apps</span><input class="input" name="payeeName" value="${esc(shop.payeeName)}" maxlength="50" /></label>
        ${TOGGLES.map(
          ([k, t, d]) => `<label class="switch"><input type="checkbox" name="${k}" ${shop.settings[k] ? 'checked' : ''} /><span><b>${t}</b><span>${d}</span></span></label>`,
        ).join('')}
      </div>
    </div>
    <div class="card stack">
      <h3>Prices per page</h3>
      <p class="muted small">In rupees, per printed side. Customers see the total before they pay.</p>
      <div style="overflow-x:auto">
        <table class="price-table">
          <thead><tr><th>Paper</th>${PRICE_COLS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead>
          <tbody>${Object.keys(shop.pricing)
            .map(
              (size) => `<tr${sizes.includes(size) ? '' : ' style="opacity:.5" title="Not on your plan"'}><td><b>${size}</b></td>${PRICE_COLS.map(
                ([k]) => `<td><input class="input" type="number" step="0.5" min="0" max="1000" name="price.${size}.${k}" value="${shop.pricing[size][k]}" aria-label="${size} ${k}" /></td>`,
              ).join('')}</tr>`,
            )
            .join('')}</tbody>
        </table>
      </div>
    </div>
    <p class="err" id="settings-error" role="alert"></p>
    <div><button class="btn" type="submit">Save changes</button></div>
  </form>

  <form class="card stack" id="password-form" style="margin-top:16px;max-width:520px">
    <h3>Change password</h3>
    <label class="field"><span>Current password</span><input class="input" type="password" name="currentPassword" autocomplete="current-password" /></label>
    <label class="field"><span>New password</span><input class="input" type="password" name="newPassword" autocomplete="new-password" minlength="8" /></label>
    <div><button class="btn btn-ghost" type="submit">Change password</button></div>
  </form>`;

  $('#copy-link').addEventListener('click', () => navigator.clipboard?.writeText(shop.link).then(() => toast('Link copied')));
  $('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const f = new FormData(form);
    const pricing = structuredClone(shop.pricing);
    for (const [k, v] of f.entries()) {
      if (k.startsWith('price.')) {
        const [, size, key] = k.split('.');
        pricing[size][key] = Number(v);
      }
    }
    const settings = { ...shop.settings };
    TOGGLES.forEach(([k]) => (settings[k] = f.has(k)));
    if (settings.acceptUpi && !f.get('upiId').trim()) {
      $('#settings-error').textContent = 'Add your UPI ID, or turn off "Take UPI payments online".';
      return;
    }
    if (!settings.acceptUpi && !settings.acceptCounter) {
      $('#settings-error').textContent = 'Turn on at least one way for customers to pay.';
      return;
    }
    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true, 'Saving…');
    $('#settings-error').textContent = '';
    try {
      const { shop: saved } = await api('/owner/shop', {
        method: 'PATCH',
        owner: true,
        body: {
          name: f.get('name'),
          address: f.get('address'),
          ownerName: f.get('ownerName'),
          phone: f.get('phone'),
          upiId: f.get('upiId').trim(),
          payeeName: f.get('payeeName'),
          pricing,
          settings,
        },
      });
      state.shop = saved;
      renderChrome();
      toast('Changes saved');
    } catch (err) {
      $('#settings-error').textContent = err.message;
    } finally {
      setBusy(btn, false);
    }
  });
  $('#password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('[type=submit]');
    setBusy(btn, true);
    try {
      await api('/owner/password', { method: 'POST', owner: true, body: f });
      e.target.reset();
      toast('Password changed');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(btn, false);
    }
  });
}

// ------------------------------------------------------------------ plan + billing
let cashfreeLoader;
function loadCashfree() {
  cashfreeLoader ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    s.onload = () => resolve(window.Cashfree);
    s.onerror = () => reject(new Error('Could not load the payment page. Check your connection.'));
    document.head.append(s);
  });
  return cashfreeLoader;
}

async function pagePlan() {
  // returning from Cashfree checkout
  const orderId = new URLSearchParams(location.search).get('order_id');
  if (orderId) {
    history.replaceState(null, '', '/admin#plan');
    try {
      const res = await api('/owner/subscription/verify', { method: 'POST', owner: true, body: { orderId } });
      if (res.status === 'paid') {
        toast(`Payment received. ${res.plan.name} is active.`);
        await startApp();
        return;
      }
      toast('Payment not completed. You can try again.', 'error');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const [{ plan, orders }, plansRes] = await Promise.all([
    api('/owner/subscription', { owner: true }),
    api('/plans').catch(() => ({ plans: [] })),
  ]);
  const serverPlans = plansRes.plans?.length ? plansRes.plans : LOCAL_PLANS;
  const local = Object.fromEntries(LOCAL_PLANS.map((p) => [p.id, p]));
  const expires = plan.expiresAt ? new Date(plan.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

  $('#page').innerHTML = `
  <div class="card row" style="margin-bottom:16px">
    <div>
      <p class="muted small">Current plan</p>
      <h2 style="font-size:var(--t-2xl)">${esc(plan.name || 'No plan')}</h2>
      <p class="small ${plan.active ? 'muted' : 'err'}">${plan.active ? `Active until ${expires}, ${plan.daysLeft} days left` : 'Expired. Choose a plan to take orders again.'}</p>
    </div>
    <span class="spacer"></span>
    ${
      plan.limits
        ? `<dl class="kv" style="min-width:240px"><dt>Pages a day</dt><dd>${plan.limits.dailyPages ?? 'Unlimited'}</dd><dt>Printers</dt><dd>${plan.limits.printers}</dd><dt>Paper</dt><dd>${plan.limits.paperSizes.join(', ')}</dd></dl>`
        : ''
    }
  </div>
  <div class="plan-cards">${serverPlans
    .map((p) => {
      const l = local[p.id] || {};
      const isCurrent = plan.id === p.id && plan.active;
      return `<article class="plan-card${isCurrent ? ' is-current' : ''}">
        <h3>${esc(p.name)}</h3>
        <strong>${inr(p.pricePaise)}<span class="small muted" style="font-family:var(--font-body);font-weight:500"> / ${p.days >= 365 ? 'year' : `${p.days} days`}</span></strong>
        <ul><li>${p.dailyPages === null ? 'Unlimited pages' : `${p.dailyPages} pages a day`}</li><li>${p.printers} printer${p.printers === 1 ? '' : 's'}</li><li>${(p.paperSizes || []).join(', ') || l.paper || ''}</li></ul>
        <button class="btn ${isCurrent ? '' : 'btn-ghost'}" type="button" data-buy="${p.id}">${isCurrent ? 'Renew' : plan.active && plan.id !== 'trial' ? 'Switch' : 'Choose'} for ${inr(p.pricePaise)}</button>
      </article>`;
    })
    .join('')}</div>
  <p class="small muted" style="margin-top:12px">Renewing adds days to your current plan. Switching plans starts the new one today and adds the value of your unused days.</p>
  ${
    orders.length
      ? `<div class="card" style="margin-top:16px"><h3>Payments</h3><dl class="kv" style="margin-top:10px">${orders
          .map((o) => `<dt>${new Date(o.createdAt).toLocaleDateString('en-IN')}, ${esc(local[o.planId]?.name || o.planId)}</dt><dd>${inr(o.amountPaise)}, ${o.status === 'paid' ? 'paid' : 'not completed'}</dd>`)
          .join('')}</dl></div>`
      : ''
  }`;

  $$('[data-buy]').forEach((b) =>
    b.addEventListener('click', async () => {
      setBusy(b, true, 'Opening payment…');
      try {
        const res = await api('/owner/subscription/checkout', { method: 'POST', owner: true, body: { planId: b.dataset.buy } });
        const Cashfree = await loadCashfree();
        const cf = Cashfree({ mode: res.mode === 'production' ? 'production' : 'sandbox' });
        await cf.checkout({ paymentSessionId: res.paymentSessionId, redirectTarget: '_self' });
      } catch (err) {
        toast(err.message, 'error');
        setBusy(b, false);
      }
    }),
  );
}

// ------------------------------------------------------------------ QR standee
async function pageStandee() {
  const { shop } = state;
  $('#page').innerHTML = `
  <div class="row" style="margin-bottom:16px">
    <p class="muted" style="max-width:52ch">Print this on A5 (or A4) and keep it on your counter. Laminate it so it lasts.</p>
    <span class="spacer"></span>
    <button class="btn" type="button" id="print-standee">Print standee</button>
  </div>
  <div class="standee" id="standee">
    <div class="shop">${esc(shop.name)}</div>
    <h2>Scan to print your files</h2>
    <div class="standee-qr" id="standee-qr"></div>
    <ol>
      <li><b style="background:var(--cyan)">1</b>Scan and upload PDF or photos</li>
      <li><b style="background:var(--magenta)">2</b>Choose pages, copies and colour</li>
      <li><b style="background:#c99b00">3</b>Pay and show your code here</li>
    </ol>
    <small>${esc(shop.link.replace(/^https?:\/\//, ''))}</small>
    <div class="cmy"><i style="background:var(--cyan)"></i><i style="background:var(--magenta)"></i><i style="background:var(--yellow)"></i><i style="background:var(--ink)"></i></div>
    <small>Powered by PrintGo</small>
  </div>`;
  await renderQr($('#standee-qr'), shop.link, 8);
  $('#print-standee').addEventListener('click', () => print());
}

// ------------------------------------------------------------------ boot
if (auth.token) {
  startApp().catch((err) => {
    if (err.status === 401) showAuth('login');
    else {
      showAuth('login');
      toast(err.message, 'error');
    }
  });
} else {
  showAuth();
}
