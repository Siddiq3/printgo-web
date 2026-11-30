// Small DOM + formatting helpers shared by the customer page and owner panel.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function inr(paise, decimals) {
  const showDecimals = decimals ?? paise % 100 !== 0;
  return (
    '₹' +
    (paise / 100).toLocaleString('en-IN', {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    })
  );
}

export function toast(message, tone) {
  let host = $('.toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  if (tone) el.dataset.tone = tone;
  el.textContent = message;
  host.append(el);
  setTimeout(() => el.remove(), 4200);
}

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function clockTime(iso) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

/** Status label + tone for owner and customer views. */
export const JOB_STATUS = {
  uploading: { owner: 'Uploading', customer: 'Uploading', tone: '' },
  awaiting_payment: { owner: 'Waiting for UPI', customer: 'Waiting for payment', tone: 'yellow' },
  awaiting_approval: { owner: 'Check payment', customer: 'Shop is checking payment', tone: 'magenta' },
  queued: { owner: 'In print queue', customer: 'In the print queue', tone: 'cyan' },
  printing: { owner: 'Printing', customer: 'Printing now', tone: 'cyan' },
  done: { owner: 'Printed', customer: 'Ready to collect', tone: 'green' },
  failed: { owner: 'Print failed', customer: 'Shop is fixing a printer issue', tone: 'red' },
  rejected: { owner: 'Rejected', customer: 'Order rejected', tone: 'red' },
  cancelled: { owner: 'Cancelled', customer: 'Cancelled', tone: '' },
};

export const pill = (status, who = 'owner') => {
  const s = JOB_STATUS[status] || { owner: status, customer: status, tone: '' };
  return `<span class="pill" data-tone="${s.tone}">${esc(s[who])}</span>`;
};

export function fileSummary(f) {
  const parts = [
    `${f.selectedPages ?? f.pageCount} page${(f.selectedPages ?? f.pageCount) === 1 ? '' : 's'}`,
    f.color === 'color' ? 'colour' : 'B&W',
  ];
  if (f.duplex) parts.push('double-sided');
  if (f.copies > 1) parts.push(`${f.copies} copies`);
  if (f.paperSize && f.paperSize !== 'A4') parts.push(f.paperSize);
  return parts.join(', ');
}

export function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) {
    btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (label) btn.textContent = label;
  } else {
    btn.disabled = false;
    btn.classList.remove('is-busy');
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

/** Short beep for new orders (Web Audio; no file needed). */
let audioCtx;
export function beep() {
  try {
    audioCtx ||= new AudioContext();
    const t = audioCtx.currentTime;
    [880, 1320].forEach((freq, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = freq;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.15);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + i * 0.16);
      o.stop(t + i * 0.16 + 0.16);
    });
  } catch {
    /* audio blocked until first click */
  }
}

/** Render a QR code into `el` using qrcode-generator from the CDN. */
let qrLib;
export async function renderQr(el, text, cellSize = 6) {
  try {
    if (!qrLib) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.append(s);
      });
      qrLib = window.qrcode;
    }
    const qr = qrLib(0, 'M');
    qr.addData(text);
    qr.make();
    el.innerHTML = qr.createImgTag(cellSize, cellSize * 2);
    const img = el.querySelector('img');
    if (img) img.alt = 'QR code';
    return true;
  } catch {
    el.innerHTML = `<p class="small muted" style="max-width:220px;overflow-wrap:anywhere">QR code could not load. Use this link instead:<br><b>${esc(text)}</b></p>`;
    return false;
  }
}
