import { PLANS, inr, planRows } from './plans.js';

const $ = (s, el = document) => el.querySelector(s);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

$('#year').textContent = new Date().getFullYear();

// nav border once the page scrolls
const nav = $('.nav');
const onScroll = () => nav.classList.toggle('is-scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ---------- hero 3D (falls back to the static sheets if WebGL / CDN fails) ----------
const stage = $('.hero-stage');
const pagesEl = $('#ticket-pages');
import('./hero3d.js')
  .then(({ startHero }) =>
    startHero($('#hero-canvas'), {
      reduceMotion,
      onReady: () => stage.classList.add('is-ready'),
      onSheetLanded: (n) => {
        pagesEl.textContent = n;
      },
    }),
  )
  .catch((err) => console.info('3D hero unavailable, showing static art', err?.message));

// ---------- pricing ----------
const plansEl = $('#plans');
function renderPlans(period) {
  const list = PLANS.filter((p) => (period === 'yearly' ? p.yearly : !p.yearly));
  plansEl.classList.toggle('is-yearly', period === 'yearly');
  plansEl.innerHTML = list
    .map(
      (p) => `
      <article class="plan${p.featured ? ' is-featured' : ''}">
        ${p.featured ? '<span class="plan-flag">Most shops pick this</span>' : ''}
        <h3>${p.name}</h3>
        <p class="plan-for">${p.for}</p>
        <div class="plan-price">
          <strong>${inr(p.pricePaise)}</strong>
          <span>/ ${p.period}</span>
          <span class="plan-was">${inr(p.wasPaise)}</span>
        </div>
        <ul>${planRows(p)
          .map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`)
          .join('')}</ul>
        <a class="btn ${p.featured ? '' : 'btn-ghost'}" href="/admin#signup">Start free, then ${inr(p.pricePaise)}</a>
      </article>`,
    )
    .join('');
}
document.querySelectorAll('.pricing [data-period]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.pricing [data-period]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    renderPlans(btn.dataset.period);
  });
});
renderPlans('monthly');

// ---------- interactive order board ----------
const STATES = {
  approval: { label: 'Check payment', tone: 'magenta' },
  printing: { label: 'Printing', tone: 'cyan' },
  done: { label: 'Printed', tone: 'green' },
};
const demoJobs = [
  { code: 'K7P2', name: 'Anjali', detail: 'Lab record.pdf, 24 pages, B&W, 2 copies', amount: 9600, pay: 'Paid by UPI', state: 'approval' },
  { code: 'M3XQ', name: 'Rahul', detail: 'Resume.pdf, 2 pages, colour', amount: 2000, pay: 'Pay at counter', state: 'approval' },
  { code: 'T9HD', name: 'Fathima', detail: 'Aadhaar.jpg, 1 page, colour', amount: 1000, pay: 'Paid by UPI', state: 'done' },
];
const extra = [
  { code: 'P4WA', name: 'Kiran', detail: 'Assignment.pdf, 8 pages, double-sided', amount: 1200, pay: 'Paid by UPI', state: 'approval' },
  { code: 'H2NC', name: 'Suresh', detail: 'Notes.pdf, 40 pages, B&W', amount: 8000, pay: 'Paid by UPI', state: 'approval' },
];
const list = $('#board-list');

function itemHtml(j) {
  const s = STATES[j.state];
  return `
    <li class="board-item" data-code="${j.code}" data-state="${j.state}">
      <span class="board-code">${j.code}</span>
      <div class="board-main"><b>${j.name}, ${inr(j.amount)}</b><span>${j.detail}</span></div>
      <div class="board-side">
        <span class="pill" data-tone="${s.tone}">${j.state === 'approval' ? j.pay : s.label}</span>
        ${j.state === 'approval' ? `<button class="btn btn-sm" type="button" data-approve="${j.code}">Approve</button>` : ''}
      </div>
      <div class="board-bar"><i></i></div>
    </li>`;
}

function renderBoard() {
  list.innerHTML = demoJobs.slice(0, 4).map(itemHtml).join('');
}
renderBoard();

list.addEventListener('click', (e) => {
  const code = e.target.closest('[data-approve]')?.dataset.approve;
  if (!code) return;
  const job = demoJobs.find((j) => j.code === code);
  job.state = 'printing';
  renderBoard();
  const bar = list.querySelector(`[data-code="${code}"] .board-bar i`);
  requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = '100%')));
  setTimeout(
    () => {
      job.state = 'done';
      renderBoard();
      // a new order arrives, so there's always something to approve
      const next = extra.shift();
      if (next) {
        demoJobs.unshift(next);
        if (demoJobs.length > 4) demoJobs.pop();
        renderBoard();
        list.firstElementChild?.classList.add('is-new');
      }
    },
    reduceMotion ? 300 : 2300,
  );
});
