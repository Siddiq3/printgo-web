// Local preview without AWS: serves the site and a small in-memory fake of
// printgo-backend's API. Run: node dev/mock-server.mjs  → http://localhost:4000
//   Landing:   /
//   Customer:  /s/demo-xerox
//   Owner:     /admin   (demo@printgo.in / password1)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = Number(process.env.PORT || 4000);
const BASE = `http://localhost:${PORT}`;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };

const PRICING = {
  A4: { bw: 2, color: 10, bwDuplex: 1.5, colorDuplex: 8 },
  A3: { bw: 5, color: 25, bwDuplex: 4, colorDuplex: 20 },
  Letter: { bw: 2, color: 10, bwDuplex: 1.5, colorDuplex: 8 },
  Legal: { bw: 3, color: 12, bwDuplex: 2.5, colorDuplex: 10 },
};
const PLANS = [
  { id: 'basic', name: 'Basic', pricePaise: 14900, days: 30, dailyPages: 100, printers: 1, paperSizes: ['A4'], dashboard: 'basic' },
  { id: 'pro', name: 'Pro', pricePaise: 29900, days: 30, dailyPages: 500, printers: 3, paperSizes: ['A4', 'A3'], dashboard: 'detailed' },
  { id: 'unlimited', name: 'Unlimited', pricePaise: 39900, days: 30, dailyPages: null, printers: 5, paperSizes: ['A4', 'A3', 'Letter', 'Legal'], dashboard: 'advanced' },
  { id: 'unlimited_yearly', name: 'Unlimited Yearly', pricePaise: 199900, days: 365, dailyPages: null, printers: 5, paperSizes: ['A4', 'A3', 'Letter', 'Legal'], dashboard: 'advanced' },
];

const now = () => new Date().toISOString();
function countPages(range, total) {
  if (!range || !String(range).trim()) return total;
  const set = new Set();
  for (const part of String(range).split(',')) {
    const m = part.trim().match(/^(\d+)\s*(?:-\s*(\d*))?$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : m[2] === '' ? total : Number(m[2]);
    for (let i = a; i <= Math.min(b, total); i++) set.add(i);
  }
  return set.size || total;
}
const shop = {
  id: 'shop1',
  name: 'Demo Xerox Centre',
  slug: 'demo-xerox',
  link: `${BASE}/s/demo-xerox`,
  ownerName: 'Ravi',
  email: 'demo@printgo.in',
  phone: '9876543210',
  address: 'Opp. Govt College, Main Road',
  upiId: 'demoxerox@okaxis',
  payeeName: 'Demo Xerox',
  shopKey: '482913',
  pricing: PRICING,
  settings: { acceptingOrders: true, acceptUpi: true, acceptCounter: true, autoPrint: false, requireUtr: false },
  printers: { enabled: ['HP LaserJet M1136'], bw: 'HP LaserJet M1136', color: 'HP LaserJet M1136' },
  plan: { id: 'pro', name: 'Pro', active: true, expiresAt: new Date(Date.now() + 19 * 864e5).toISOString(), daysLeft: 19, limits: { dailyPages: 500, printers: 3, paperSizes: ['A4', 'A3'], dashboard: 'detailed' } },
  createdAt: now(),
};
const agents = [
  {
    id: 'ag1',
    deviceName: 'COUNTER-PC',
    version: '1.0.0',
    online: true,
    lastSeenAt: now(),
    printers: [
      { name: 'HP LaserJet M1136', isDefault: true, color: false, duplex: false },
      { name: 'Epson L3250 Series', isDefault: false, color: true, duplex: false },
    ],
  },
];
const CODES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => Array.from({ length: 4 }, () => CODES[crypto.randomInt(CODES.length)]).join('');
const jobs = new Map();

function seedJob(name, files, status, payment, minsAgo) {
  const id = crypto.randomUUID();
  const items = files.map((f, i) => {
    const sides = f.pages * (f.copies || 1);
    const rate = Math.round(PRICING.A4[f.color === 'color' ? 'color' : 'bw'] * 100);
    return { index: i, name: f.name, contentType: 'application/pdf', size: 1e5, pageCount: f.pages, pageRange: '', selectedPages: f.pages, copies: f.copies || 1, color: f.color || 'bw', duplex: false, paperSize: 'A4', sides, sheets: sides, ratePaise: rate, amountPaise: rate * sides };
  });
  const created = new Date(Date.now() - minsAgo * 60000).toISOString();
  const job = {
    id,
    code: code(),
    status,
    customerName: name,
    customerPhone: '9123456780',
    files: items,
    totalPages: items.reduce((s, f) => s + f.sides, 0),
    totalSheets: items.reduce((s, f) => s + f.sheets, 0),
    totalPaise: items.reduce((s, f) => s + f.amountPaise, 0),
    payment,
    history: [{ status: 'uploading', by: 'customer', at: created }, { status, by: 'customer', at: created }],
    createdAt: created,
    updatedAt: created,
  };
  jobs.set(id, job);
}
seedJob('Anjali', [{ name: 'Lab record.pdf', pages: 24, copies: 2 }], 'awaiting_approval', { method: 'upi', status: 'claimed', utr: '4821' }, 2);
seedJob('Rahul', [{ name: 'Resume.pdf', pages: 2, color: 'color' }], 'awaiting_approval', { method: 'counter', status: 'pending' }, 5);
seedJob('Kiran', [{ name: 'Assignment 3.pdf', pages: 8 }, { name: 'Cover.pdf', pages: 1, color: 'color' }], 'printing', { method: 'upi', status: 'confirmed' }, 9);
seedJob('Fathima', [{ name: 'Aadhaar.pdf', pages: 1, color: 'color' }], 'done', { method: 'upi', status: 'confirmed' }, 40);
seedJob('Suresh', [{ name: 'Notes unit 2.pdf', pages: 40 }], 'done', { method: 'counter', status: 'confirmed' }, 90);

const publicShop = () => ({
  name: shop.name,
  slug: shop.slug,
  address: shop.address,
  open: shop.settings.acceptingOrders,
  closedReason: shop.settings.acceptingOrders ? null : 'closed',
  paperSizes: shop.plan.limits.paperSizes,
  pricing: shop.pricing,
  paymentMethods: [shop.settings.acceptUpi && shop.upiId && 'upi', shop.settings.acceptCounter && 'counter'].filter(Boolean),
  requireUtr: shop.settings.requireUtr,
});
const upiFor = (j) =>
  j.payment.method === 'upi'
    ? { link: `upi://pay?pa=${encodeURIComponent(shop.upiId)}&pn=Demo%20Xerox&am=${(j.totalPaise / 100).toFixed(2)}&cu=INR&tn=Print%20${j.code}`, upiId: shop.upiId, payeeName: shop.payeeName, amountPaise: j.totalPaise }
    : null;
const pub = (j) => ({ ...j, customerPhone: undefined, history: undefined });

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify(body));
}
const err = (res, status, code, message) => send(res, status, { error: code, message });

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function setStatus(j, status, by, extra = {}) {
  Object.assign(j, extra, { status, updatedAt: now() });
  j.history.push({ status, by, at: now() });
}

// simulate the agent printing approved jobs
setInterval(() => {
  for (const j of jobs.values()) {
    if (j.status === 'queued') setStatus(j, 'printing', 'agent', { printer: 'HP LaserJet M1136' });
    else if (j.status === 'printing' && Date.now() - new Date(j.updatedAt).getTime() > 5000) setStatus(j, 'done', 'agent');
  }
}, 2000);

async function apiRoute(req, res, p, q) {
  const m = req.method;
  const body = m === 'GET' ? {} : await readBody(req);
  const owner = /Bearer demo-token/.test(req.headers.authorization || '');
  let mt;

  if (m === 'GET' && p === '/plans') return send(res, 200, { plans: PLANS });
  if (m === 'POST' && p === '/auth/login') {
    if (body.email?.toLowerCase() === shop.email && body.password === 'password1') return send(res, 200, { token: 'demo-token', shop });
    return err(res, 401, 'unauthorized', 'Wrong email or password');
  }
  if (m === 'POST' && p === '/auth/signup') return send(res, 201, { token: 'demo-token', shop });

  if ((mt = p.match(/^\/public\/shops\/([^/]+)$/)) && m === 'GET') {
    if (mt[1] !== shop.slug) return err(res, 404, 'not_found', 'Shop not found');
    return send(res, 200, { shop: publicShop() });
  }
  if ((mt = p.match(/^\/public\/shops\/([^/]+)\/jobs$/)) && m === 'POST') {
    const id = crypto.randomUUID();
    const files = body.files.map((f, index) => {
      const isImg = f.contentType !== 'application/pdf';
      const sel = isImg ? 1 : countPages(f.pageRange, f.pageCount);
      const key = f.color === 'color' ? (f.duplex ? 'colorDuplex' : 'color') : f.duplex ? 'bwDuplex' : 'bw';
      const rate = Math.round(PRICING[f.paperSize || 'A4'][key] * 100);
      const sides = sel * (f.copies || 1);
      return { ...f, index, selectedPages: sel, sides, sheets: sides, ratePaise: rate, amountPaise: rate * sides };
    });
    const job = {
      id,
      code: code(),
      status: 'uploading',
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      files,
      totalPages: files.reduce((s, f) => s + f.sides, 0),
      totalSheets: files.reduce((s, f) => s + f.sheets, 0),
      totalPaise: files.reduce((s, f) => s + f.amountPaise, 0),
      payment: { method: null, status: 'pending' },
      history: [{ status: 'uploading', by: 'customer', at: now() }],
      createdAt: now(),
      updatedAt: now(),
    };
    jobs.set(id, job);
    return send(res, 201, { job: pub(job), uploads: files.map((f) => ({ index: f.index, method: 'PUT', url: `${BASE}/fake-s3/${id}/${f.index}`, headers: { 'content-type': f.contentType } })) });
  }
  if ((mt = p.match(/^\/public\/jobs\/([^/]+)(?:\/(submit|paid|cancel))?$/))) {
    const j = jobs.get(mt[1]);
    if (!j) return err(res, 404, 'not_found', 'Order not found');
    if (!mt[2]) return send(res, 200, { job: pub(j), shop: { name: shop.name, slug: shop.slug }, upi: j.status === 'awaiting_payment' ? upiFor(j) : null });
    if (mt[2] === 'submit') {
      j.payment = { method: body.paymentMethod, status: 'pending' };
      setStatus(j, body.paymentMethod === 'upi' ? 'awaiting_payment' : 'awaiting_approval', 'customer');
      return send(res, 200, { job: pub(j), upi: upiFor(j) });
    }
    if (mt[2] === 'paid') {
      j.payment = { method: 'upi', status: 'claimed', utr: body.utr };
      setStatus(j, shop.settings.autoPrint ? 'queued' : 'awaiting_approval', 'customer');
      return send(res, 200, { job: pub(j) });
    }
    setStatus(j, 'cancelled', 'customer');
    return send(res, 200, { job: pub(j) });
  }

  if (!owner) return err(res, 401, 'unauthorized', 'Login required');
  if (p === '/owner/shop' && m === 'GET') return send(res, 200, { shop, today: { pages: 86, limit: 500 } });
  if (p === '/owner/shop' && m === 'PATCH') {
    for (const k of ['name', 'address', 'ownerName', 'phone', 'upiId', 'payeeName', 'pricing']) if (body[k] !== undefined) shop[k] = body[k];
    if (body.settings) shop.settings = { ...shop.settings, ...body.settings };
    return send(res, 200, { shop });
  }
  if (p === '/owner/shop/rotate-key') return send(res, 200, { shopKey: (shop.shopKey = String(crypto.randomInt(1e6)).padStart(6, '0')) });
  if (p === '/owner/password') return send(res, 200, { ok: true });
  if (p === '/owner/agents') return send(res, 200, { agents });
  if (p === '/owner/printers') return send(res, 200, { printers: (shop.printers = { enabled: body.enabled, bw: body.bw, color: body.color }) });
  if (p === '/owner/jobs') {
    const st = q.get('status');
    const list = [...jobs.values()].filter((j) => j.status !== 'uploading' && (!st || st.split(',').includes(j.status))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return send(res, 200, { jobs: list, cursor: null });
  }
  if ((mt = p.match(/^\/owner\/jobs\/([^/]+)\/(approve|reject|retry)$/))) {
    const j = jobs.get(mt[1]);
    if (mt[2] === 'reject') setStatus(j, 'rejected', 'owner', { rejectReason: body.reason });
    else {
      if (mt[2] === 'approve') j.payment = { ...j.payment, status: 'confirmed' };
      setStatus(j, 'queued', 'owner');
    }
    return send(res, 200, { job: j });
  }
  if (p === '/owner/stats') {
    const days = Number(q.get('days') || 7);
    const byDay = Array.from({ length: days }, (_, i) => {
      const d = new Date(Date.now() - (days - 1 - i) * 864e5).toISOString().slice(0, 10);
      const r = 30000 + Math.round(Math.sin(i * 1.7) * 12000 + i * 900);
      return { date: d, orders: 20 + i, printed: 18 + i, pages: Math.round(r / 200), revenuePaise: r };
    });
    const sum = (k) => byDay.reduce((s, d) => s + d[k], 0);
    return send(res, 200, {
      days,
      maxDays: 30,
      dashboard: 'detailed',
      totals: { orders: sum('orders'), printed: sum('printed'), pages: sum('pages'), revenuePaise: sum('revenuePaise'), upiPaise: Math.round(sum('revenuePaise') * 0.72), counterPaise: Math.round(sum('revenuePaise') * 0.28), colorPages: 212, bwPages: sum('pages') - 212, rejected: 2, failed: 0 },
      byDay,
      today: { pages: 86, limit: 500 },
      pendingApproval: [...jobs.values()].filter((j) => j.status === 'awaiting_approval').length,
    });
  }
  if (p === '/owner/subscription') return send(res, 200, { plan: shop.plan, orders: [{ orderId: 'PG_1', planId: 'pro', amountPaise: 29900, status: 'paid', createdAt: new Date(Date.now() - 11 * 864e5).toISOString() }] });
  if (p === '/owner/subscription/checkout') return err(res, 503, 'payments_unavailable', 'Cashfree is not connected in the local preview');
  return err(res, 404, 'not_found', `No route ${m} ${p}`);
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, BASE);
    let p = url.pathname;
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });
      return res.end();
    }
    if (p.startsWith('/api/')) return apiRoute(req, res, p.slice(4), url.searchParams);
    if (p.startsWith('/fake-s3/')) {
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'access-control-allow-origin': '*' });
        res.end();
      });
      return;
    }
    if (p === '/config.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      return res.end(`window.PRINTGO_CONFIG = { apiUrl: '${BASE}/api', wsUrl: '', agentDownloadUrl: 'https://github.com/Siddiq3/printgo-agent/releases/latest' };`);
    }
    // same rewrites as vercel.json
    if (/^\/s\/[^/]+$/.test(p)) p = '/shop.html';
    else if (p === '/admin' || p.startsWith('/admin/')) p = '/admin.html';
    else if (p === '/') p = '/index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end('Not found');
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, () => console.log(`PrintGo preview on ${BASE}  (owner login: demo@printgo.in / password1)`));
