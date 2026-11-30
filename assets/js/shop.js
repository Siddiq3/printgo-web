// Customer upload page: /s/<shop-slug>
// pick files → choose options (live price) → name + payment → upload → pay (UPI) → live status
import { api, uploadFile, ApiError } from './api.js';
import { $, esc, inr, toast, setBusy, fileSummary, renderQr, JOB_STATUS } from './ui.js';
import { countSelectedPages, priceFile } from './pricing.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
const MAX_BYTES = 30 * 1024 * 1024;
const MAX_FILES = 10;
const TYPES = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' };

const params = new URLSearchParams(location.search);
const slug = (location.pathname.match(/^\/s\/([^/]+)/)?.[1] || params.get('shop') || '').toLowerCase();
const ORDER_KEY = `printgo_order_${slug}`;

const state = {
  shop: null,
  files: [],
  view: 'loading',
  payMethod: null,
  job: null,
  upi: null,
  pollTimer: null,
};

const views = ['loading', 'error', 'files', 'details', 'uploading', 'pay', 'status'];
function show(view) {
  state.view = view;
  views.forEach((v) => ($(`#view-${v}`).hidden = v !== view));
  $('#paybar').hidden = !(view === 'files' || view === 'details');
  updateTotals();
  scrollTo({ top: 0, behavior: 'smooth' });
}

function fail(title, text) {
  $('#error-title').textContent = title;
  $('#error-text').textContent = text;
  show('error');
}

// ---------------------------------------------------------------- boot
async function boot() {
  if (!slug) return fail('No shop selected', 'Scan the QR code at the shop counter to start.');
  try {
    const { shop } = await api(`/public/shops/${encodeURIComponent(slug)}`);
    state.shop = shop;
  } catch (err) {
    return fail(err.status === 404 ? 'Shop not found' : "Couldn't load the shop", err.status === 404 ? 'Check the QR code or ask the shop for their PrintGo link.' : err.message);
  }
  const { shop } = state;
  document.title = `Print at ${shop.name} | PrintGo`;
  $('#shop-name').textContent = shop.name;
  $('#shop-avatar').textContent = shop.name.trim()[0]?.toUpperCase() || 'P';
  $('#shop-sub').textContent = shop.address || (shop.open ? 'Upload, pay and collect your prints' : '');

  const orderId = params.get('order') || safeGet(ORDER_KEY);
  if (orderId) {
    const resumed = await resumeOrder(orderId);
    if (resumed) return;
  }
  if (!shop.open) {
    return fail(
      shop.closedReason === 'closed' ? 'Not taking online orders right now' : 'Online printing is unavailable',
      'Please give your files at the counter, or try again later.',
    );
  }
  show('files');
}

const safeGet = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const safeSet = (k, v) => {
  try {
    v ? localStorage.setItem(k, v) : localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
};

// ---------------------------------------------------------------- files
let pdfjsPromise;
function loadPdfJs() {
  pdfjsPromise ||= import(PDFJS).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    return lib;
  });
  return pdfjsPromise;
}

async function readPageCount(entry) {
  if (entry.contentType !== 'application/pdf') return 1;
  const lib = await loadPdfJs();
  const task = lib.getDocument({ data: await entry.file.arrayBuffer() });
  const doc = await task.promise;
  const n = doc.numPages;
  task.destroy?.();
  return n;
}

function addFiles(list) {
  const incoming = [...list];
  for (const file of incoming) {
    if (state.files.length >= MAX_FILES) {
      toast(`You can add up to ${MAX_FILES} files per order`, 'error');
      break;
    }
    const contentType = file.type === 'image/jpg' ? 'image/jpeg' : file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
    if (!TYPES[contentType]) {
      toast(`${file.name} can't be printed here. Use PDF, JPG or PNG.`, 'error');
      continue;
    }
    if (file.size > MAX_BYTES) {
      toast(`${file.name} is larger than 30 MB`, 'error');
      continue;
    }
    const entry = {
      id: crypto.randomUUID(),
      file,
      name: file.name,
      size: file.size,
      contentType,
      pageCount: contentType === 'application/pdf' ? null : 1,
      status: contentType === 'application/pdf' ? 'reading' : 'ready',
      error: '',
      opts: { color: 'bw', duplex: false, copies: 1, paperSize: state.shop.paperSizes[0] || 'A4', pageRange: '' },
    };
    state.files.push(entry);
    $('#file-list').insertAdjacentHTML('beforeend', fileCard(entry));
    if (entry.status === 'reading') {
      readPageCount(entry)
        .then((n) => {
          entry.pageCount = n;
          entry.status = 'ready';
        })
        .catch((err) => {
          console.warn('Could not read PDF pages', err);
          entry.status = err?.name === 'PasswordException' ? 'error' : 'manual';
          entry.error = err?.name === 'PasswordException' ? 'This PDF has a password. Remove it and add the file again.' : '';
        })
        .finally(() => refreshCard(entry));
    }
  }
  $('#drop-title').textContent = state.files.length ? 'Add more files' : 'Add files to print';
  updateTotals();
}

function computeFile(entry) {
  if (entry.status !== 'ready') return null;
  const isImage = entry.contentType !== 'application/pdf';
  let selectedPages;
  try {
    selectedPages = isImage ? 1 : countSelectedPages(entry.opts.pageRange, entry.pageCount);
    entry.rangeError = '';
  } catch (e) {
    entry.rangeError = e.message;
    return null;
  }
  const opts = { ...entry.opts, duplex: isImage ? false : entry.opts.duplex, selectedPages };
  return { ...opts, ...priceFile(opts, state.shop.pricing) };
}

function segButtons(name, value, choices, disabled) {
  return `<div class="seg" role="group" aria-label="${name}">${choices
    .map(([v, label]) => `<button type="button" data-opt="${name}" data-value="${v}" aria-pressed="${String(v) === String(value)}" ${disabled ? 'disabled' : ''}>${label}</button>`)
    .join('')}</div>`;
}

function fileCard(entry) {
  const isPdf = entry.contentType === 'application/pdf';
  const calc = computeFile(entry);
  const pagesText =
    entry.status === 'reading'
      ? 'Counting pages…'
      : entry.status === 'manual'
        ? 'Enter the number of pages'
        : entry.status === 'error'
          ? ''
          : `${entry.pageCount} page${entry.pageCount === 1 ? '' : 's'}`;
  const sizes = state.shop.paperSizes;
  return `
  <article class="file" data-id="${entry.id}">
    <div class="file-top">
      <span class="file-thumb ${isPdf ? 'pdf' : ''}">${TYPES[entry.contentType]}</span>
      <div class="file-name"><b>${esc(entry.name)}</b><span>${pagesText}</span></div>
      <button class="file-remove" type="button" data-remove aria-label="Remove ${esc(entry.name)}">×</button>
    </div>
    ${entry.status === 'error' ? `<p class="err" style="margin-top:10px">${esc(entry.error)}</p>` : ''}
    ${
      entry.status === 'manual'
        ? `<label class="file-range"><span>Pages in this file</span><input class="input" type="number" min="1" max="1000" data-manual placeholder="e.g. 12" /></label>`
        : ''
    }
    ${
      entry.status === 'ready'
        ? `
    <div class="file-opts">
      ${segButtons('color', entry.opts.color, [['bw', 'B&amp;W'], ['color', 'Colour']])}
      ${isPdf ? segButtons('duplex', entry.opts.duplex, [[false, 'Single side'], [true, 'Both sides']]) : ''}
      <div class="stepper" aria-label="Copies">
        <button type="button" data-copies="-1" aria-label="Fewer copies">−</button>
        <output>${entry.opts.copies}</output>
        <button type="button" data-copies="1" aria-label="More copies">+</button>
      </div>
      ${
        sizes.length > 1
          ? `<select class="select" data-opt-select="paperSize" aria-label="Paper size">${sizes
              .map((s) => `<option ${s === entry.opts.paperSize ? 'selected' : ''}>${s}</option>`)
              .join('')}</select>`
          : ''
      }
    </div>
    ${
      isPdf && entry.pageCount > 1
        ? `<label class="file-range"><span>Pages</span><input class="input" data-range value="${esc(entry.opts.pageRange)}" placeholder="All ${entry.pageCount}, or e.g. 1-3, 5" /></label>`
        : ''
    }
    <p class="err" data-range-error>${esc(entry.rangeError || '')}</p>
    <div class="file-price"><span data-price-detail>${calc ? priceDetail(calc) : ''}</span><b data-price>${calc ? inr(calc.amountPaise) : ''}</b></div>`
        : ''
    }
  </article>`;
}

function priceDetail(c) {
  return `${c.sides} page${c.sides === 1 ? '' : 's'} × ${inr(c.ratePaise)}`;
}

function refreshCard(entry) {
  const el = $(`.file[data-id="${entry.id}"]`);
  if (el) el.outerHTML = fileCard(entry);
  updateTotals();
}

function refreshPrice(entry) {
  const el = $(`.file[data-id="${entry.id}"]`);
  if (!el) return;
  const calc = computeFile(entry);
  el.querySelector('[data-range-error]').textContent = entry.rangeError || '';
  el.querySelector('[data-price-detail]').textContent = calc ? priceDetail(calc) : '';
  el.querySelector('[data-price]').textContent = calc ? inr(calc.amountPaise) : '';
  updateTotals();
}

function totals() {
  let paise = 0;
  let pages = 0;
  let ok = state.files.length > 0;
  for (const f of state.files) {
    const c = computeFile(f);
    if (!c) {
      ok = false;
      continue;
    }
    paise += c.amountPaise;
    pages += c.sides;
  }
  return { paise, pages, ok };
}

function updateTotals() {
  const t = totals();
  $('#total-amount').textContent = inr(t.paise);
  $('#total-pages').textContent = `${t.pages} page${t.pages === 1 ? '' : 's'}`;
  const btn = $('#primary-btn');
  if (state.view === 'files') {
    btn.textContent = 'Continue';
    btn.disabled = !t.ok;
  } else if (state.view === 'details') {
    btn.disabled = !state.payMethod;
    btn.textContent = state.payMethod === 'counter' ? 'Send order' : `Upload and pay ${inr(t.paise)}`;
  }
}

// file list events
const list = $('#file-list');
list.addEventListener('click', (e) => {
  const card = e.target.closest('.file');
  if (!card) return;
  const entry = state.files.find((f) => f.id === card.dataset.id);
  if (e.target.closest('[data-remove]')) {
    state.files = state.files.filter((f) => f !== entry);
    card.remove();
    $('#drop-title').textContent = state.files.length ? 'Add more files' : 'Add files to print';
    return updateTotals();
  }
  const opt = e.target.closest('[data-opt]');
  if (opt) {
    const v = opt.dataset.value;
    entry.opts[opt.dataset.opt] = v === 'true' ? true : v === 'false' ? false : v;
    return refreshCard(entry);
  }
  const step = e.target.closest('[data-copies]');
  if (step) {
    entry.opts.copies = Math.min(100, Math.max(1, entry.opts.copies + Number(step.dataset.copies)));
    return refreshCard(entry);
  }
});
list.addEventListener('change', (e) => {
  const card = e.target.closest('.file');
  const entry = card && state.files.find((f) => f.id === card.dataset.id);
  if (!entry) return;
  if (e.target.matches('[data-opt-select]')) {
    entry.opts[e.target.dataset.optSelect] = e.target.value;
    refreshCard(entry);
  }
  if (e.target.matches('[data-manual]')) {
    const n = Number(e.target.value);
    if (Number.isInteger(n) && n > 0 && n <= 1000) {
      entry.pageCount = n;
      entry.status = 'ready';
      refreshCard(entry);
    }
  }
});
list.addEventListener('input', (e) => {
  if (!e.target.matches('[data-range]')) return;
  const entry = state.files.find((f) => f.id === e.target.closest('.file').dataset.id);
  entry.opts.pageRange = e.target.value;
  refreshPrice(entry);
});

const fileInput = $('#file-input');
fileInput.addEventListener('change', () => {
  addFiles(fileInput.files);
  fileInput.value = '';
});
const drop = $('#drop');
['dragenter', 'dragover'].forEach((t) =>
  drop.addEventListener(t, (e) => {
    e.preventDefault();
    drop.classList.add('is-over');
  }),
);
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('is-over')));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  addFiles(e.dataTransfer.files);
});

// ---------------------------------------------------------------- details
function renderPayOptions() {
  const methods = state.shop.paymentMethods;
  const labels = {
    upi: ['Pay now by UPI', 'GPay, PhonePe, Paytm or any UPI app. Printing starts after the shop sees your payment.'],
    counter: ['Pay at the counter', 'Pay cash or UPI when you collect. The shop prints after you pay.'],
  };
  if (methods.length === 1) state.payMethod = methods[0];
  $('#pay-options').innerHTML = methods
    .map(
      (m) => `
      <label class="pay-option">
        <input type="radio" name="pay" value="${m}" ${state.payMethod === m ? 'checked' : ''} />
        <span><b>${labels[m][0]}</b><span>${labels[m][1]}</span></span>
      </label>`,
    )
    .join('');
}
$('#pay-options').addEventListener('change', (e) => {
  state.payMethod = e.target.value;
  updateTotals();
});
$('#back-to-files').addEventListener('click', () => show('files'));

// ---------------------------------------------------------------- primary action
$('#primary-btn').addEventListener('click', async () => {
  if (state.view === 'files') {
    renderPayOptions();
    show('details');
    $('#cust-name').focus({ preventScroll: true });
    return;
  }
  if (state.view === 'details') await placeOrder();
});

async function placeOrder() {
  const name = $('#cust-name').value.trim();
  const phone = $('#cust-phone').value.trim();
  const errEl = $('#details-error');
  errEl.textContent = '';
  if (!name) {
    errEl.textContent = 'Enter your name so the shop knows whose order it is.';
    return $('#cust-name').focus();
  }
  if (phone && !/^(\+?91)?[6-9]\d{9}$/.test(phone.replace(/[\s-]/g, ''))) {
    errEl.textContent = 'Enter a 10-digit mobile number, or leave it empty.';
    return $('#cust-phone').focus();
  }
  const btn = $('#primary-btn');
  setBusy(btn, true, 'Creating order…');
  try {
    const { job, uploads } = await api(`/public/shops/${encodeURIComponent(slug)}/jobs`, {
      method: 'POST',
      body: {
        customerName: name,
        customerPhone: phone || undefined,
        files: state.files.map((f) => ({
          name: f.name,
          contentType: f.contentType,
          size: f.size,
          pageCount: f.pageCount,
          pageRange: f.opts.pageRange,
          copies: f.opts.copies,
          color: f.opts.color,
          duplex: f.contentType === 'application/pdf' && f.opts.duplex,
          paperSize: f.opts.paperSize,
        })),
      },
    });
    state.job = job;
    safeSet(ORDER_KEY, job.id);
    history.replaceState(null, '', `${location.pathname}?order=${job.id}`);

    show('uploading');
    $('#upload-list').innerHTML = state.files
      .map((f, i) => `<div><div class="row small"><b>${esc(f.name)}</b><span class="spacer"></span><span data-pct="${i}">0%</span></div><div class="progress"><i data-bar="${i}"></i></div></div>`)
      .join('');
    await Promise.all(
      uploads.map((u) =>
        uploadFile(u.url, state.files[u.index].file, u.headers['content-type'], (p) => {
          $(`[data-bar="${u.index}"]`).style.width = `${Math.round(p * 100)}%`;
          $(`[data-pct="${u.index}"]`).textContent = `${Math.round(p * 100)}%`;
        }),
      ),
    );

    const res = await api(`/public/jobs/${job.id}/submit`, { method: 'POST', body: { paymentMethod: state.payMethod } });
    state.job = res.job;
    state.upi = res.upi;
    if (res.job.status === 'awaiting_payment' && res.upi) showPay();
    else showStatus();
  } catch (err) {
    if (state.view === 'uploading') {
      show('details');
    }
    $('#details-error').textContent = err instanceof ApiError ? err.message : 'Something went wrong. Try again.';
  } finally {
    setBusy(btn, false);
    updateTotals();
  }
}

// ---------------------------------------------------------------- pay
const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

function showPay() {
  const { job, upi, shop } = state;
  $('#pay-code').textContent = job.code;
  $('#pay-amount').textContent = inr(upi.amountPaise);
  $('#upi-open').href = upi.link;
  $('#upi-open').hidden = !isMobile;
  $('#upi-id').textContent = upi.upiId;
  $('#utr-label').innerHTML = shop.requireUtr
    ? 'Last 4 digits of the UPI reference'
    : 'Last 4 digits of the UPI reference <small>(optional)</small>';
  renderQr($('#upi-qr'), upi.link, 5);
  show('pay');
}

$('#copy-upi').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#upi-id').textContent);
    toast('UPI ID copied');
  } catch {
    toast('Copy failed. Select the UPI ID and copy it.', 'error');
  }
});

$('#paid-btn').addEventListener('click', async (e) => {
  const utr = $('#utr').value.replace(/\D/g, '');
  $('#pay-error').textContent = '';
  if (state.shop.requireUtr && utr.length < 4) {
    $('#pay-error').textContent = 'Enter at least the last 4 digits of the UPI reference.';
    return $('#utr').focus();
  }
  setBusy(e.currentTarget, true, 'Telling the shop…');
  try {
    const { job } = await api(`/public/jobs/${state.job.id}/paid`, { method: 'POST', body: { utr: utr || undefined } });
    state.job = job;
    showStatus();
  } catch (err) {
    $('#pay-error').textContent = err.message;
  } finally {
    setBusy(e.currentTarget, false);
  }
});

$('#cancel-btn').addEventListener('click', async (e) => {
  if (!confirm('Cancel this order? Your files will not be printed.')) return;
  setBusy(e.currentTarget, true);
  try {
    await api(`/public/jobs/${state.job.id}/cancel`, { method: 'POST' });
    resetOrder();
    toast('Order cancelled');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    setBusy(e.currentTarget, false);
  }
});

// ---------------------------------------------------------------- status
const TERMINAL = ['done', 'rejected', 'cancelled'];

function trackSteps(job) {
  const counter = job.payment?.method === 'counter';
  const order = ['sent', 'payment', 'printing', 'ready'];
  const at = {
    awaiting_payment: 1,
    awaiting_approval: 1,
    queued: 2,
    printing: 2,
    failed: 2,
    done: 4,
  }[job.status];
  const labels = {
    sent: ['Order sent', 'Files uploaded to the shop'],
    payment: counter
      ? ['Pay at the counter', `Tell them your code ${job.code} and pay ${inr(job.totalPaise)}`]
      : ['Payment check', 'The shop confirms your UPI payment'],
    printing: [job.status === 'queued' ? 'Waiting for the printer' : job.status === 'failed' ? 'Printer issue' : 'Printing', job.status === 'failed' ? 'The shop is fixing it. Your order is safe.' : 'Your pages are being printed in order'],
    ready: ['Ready to collect', `Show code ${job.code} at the counter`],
  };
  return order
    .map((key, i) => {
      const cls = i < at || at === 4 ? 'is-done' : i === at ? 'is-current' : '';
      return `<li class="${cls}"><span class="dot"></span><div><b>${labels[key][0]}</b><span>${labels[key][1]}</span></div></li>`;
    })
    .join('');
}

function renderStatus() {
  const { job } = state;
  $('#status-code').textContent = job.code;
  const headline = {
    rejected: `<b>The shop rejected this order</b><br><span class="small muted">${esc(job.rejectReason || 'Ask at the counter for details.')}</span>`,
    cancelled: '<b>This order was cancelled</b>',
    done: '<b>Your prints are ready</b>',
  }[job.status];
  $('#status-headline').innerHTML = headline || `<b>${esc(JOB_STATUS[job.status]?.customer || 'Order sent')}</b>`;
  const showTrack = !['rejected', 'cancelled'].includes(job.status);
  $('#track').parentElement.hidden = !showTrack;
  if (showTrack) $('#track').innerHTML = trackSteps(job);
  $('#status-total').textContent = inr(job.totalPaise);
  $('#status-files').innerHTML = job.files
    .map((f) => `<div class="row"><span>${esc(f.name)}</span><span class="spacer"></span><span class="muted">${esc(fileSummary(f))}</span></div>`)
    .join('');
}

function showStatus() {
  renderStatus();
  show('status');
  clearTimeout(state.pollTimer);
  const poll = async () => {
    if (TERMINAL.includes(state.job.status)) return;
    try {
      const res = await api(`/public/jobs/${state.job.id}`);
      const changed = res.job.status !== state.job.status;
      state.job = res.job;
      if (changed) {
        renderStatus();
        if (res.job.status === 'done' && navigator.vibrate) navigator.vibrate([120, 60, 120]);
      }
    } catch {
      /* keep polling */
    }
    state.pollTimer = setTimeout(poll, document.hidden ? 20000 : 6000);
  };
  state.pollTimer = setTimeout(poll, 3000);
}

async function resumeOrder(id) {
  try {
    const res = await api(`/public/jobs/${encodeURIComponent(id)}`);
    if (res.shop?.slug !== slug) return false;
    state.job = res.job;
    state.upi = res.upi;
    if (res.job.status === 'uploading') {
      safeSet(ORDER_KEY, null);
      return false;
    }
    if (res.job.status === 'awaiting_payment' && res.upi) showPay();
    else showStatus();
    return true;
  } catch {
    safeSet(ORDER_KEY, null);
    return false;
  }
}

function resetOrder() {
  clearTimeout(state.pollTimer);
  safeSet(ORDER_KEY, null);
  history.replaceState(null, '', location.pathname);
  state.job = null;
  state.upi = null;
  state.files = [];
  state.payMethod = null;
  $('#file-list').innerHTML = '';
  $('#drop-title').textContent = 'Add files to print';
  $('#utr').value = '';
  if (!state.shop.open) return fail('Not taking online orders right now', 'Please give your files at the counter.');
  show('files');
}
$('#new-order').addEventListener('click', resetOrder);

boot();
