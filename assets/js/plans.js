// Mirrors printgo-backend/src/lib/plans.mjs (the backend is the source of truth
// for limits; the admin billing page fetches GET /plans).
export const PLANS = [
  {
    id: 'basic',
    name: 'Basic',
    pricePaise: 14900,
    wasPaise: 39900,
    days: 30,
    period: 'month',
    for: 'A normal Xerox shop: one printer, up to 100 pages a day.',
    dailyPages: 100,
    printers: 1,
    paper: 'A4',
    dashboard: 'Basic',
  },
  {
    id: 'pro',
    name: 'Pro',
    pricePaise: 29900,
    wasPaise: 59900,
    days: 30,
    period: 'month',
    for: 'A busy shop: up to 3 printers and 500 pages a day.',
    dailyPages: 500,
    printers: 3,
    paper: 'A4 and A3',
    dashboard: 'Detailed',
    featured: true,
  },
  {
    id: 'unlimited',
    name: 'Unlimited',
    pricePaise: 39900,
    wasPaise: 99900,
    days: 30,
    period: 'month',
    for: 'High-volume print centres with several machines.',
    dailyPages: null,
    printers: 5,
    paper: 'All sizes',
    dashboard: 'Advanced',
  },
  {
    id: 'unlimited_yearly',
    name: 'Unlimited Yearly',
    pricePaise: 199900,
    wasPaise: 478800,
    days: 365,
    period: 'year',
    for: 'Everything in Unlimited for a full year. Works out to about ₹167 a month.',
    dailyPages: null,
    printers: 5,
    paper: 'All sizes',
    dashboard: 'Advanced',
    yearly: true,
  },
];

export const inr = (paise, { decimals = false } = {}) =>
  '₹' +
  (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  });

export function planRows(p) {
  return [
    ['Pages a day', p.dailyPages === null ? 'Unlimited' : p.dailyPages],
    ['Printers', p.printers],
    ['Paper', p.paper],
    ['Dashboard', p.dashboard],
  ];
}
