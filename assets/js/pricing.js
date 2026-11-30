// Same maths as printgo-backend/src/lib/pricing.mjs, used for the instant
// price preview. The backend recalculates the real total when the order is created.
export const DEFAULT_PRICING = {
  A4: { bw: 2, color: 10, bwDuplex: 1.5, colorDuplex: 8 },
  A3: { bw: 5, color: 25, bwDuplex: 4, colorDuplex: 20 },
  Letter: { bw: 2, color: 10, bwDuplex: 1.5, colorDuplex: 8 },
  Legal: { bw: 3, color: 12, bwDuplex: 2.5, colorDuplex: 10 },
};

/** Returns the number of pages selected, or throws Error with a readable message. */
export function countSelectedPages(range, totalPages) {
  const r = String(range ?? '').trim().toLowerCase();
  if (!r || r === 'all') return totalPages;
  const selected = new Set();
  for (const part of r.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(\d+)\s*(?:-\s*(\d*))?$/);
    if (!m) throw new Error(`"${p}" isn't a page range. Use something like 1-3, 5`);
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : m[2] === '' ? totalPages : Number(m[2]);
    if (from < 1 || to < from || to > totalPages) throw new Error(`Pages ${p} are outside 1-${totalPages}`);
    for (let i = from; i <= to; i++) selected.add(i);
  }
  if (!selected.size) throw new Error('Choose at least one page');
  return selected.size;
}

export function priceFile(opts, pricing) {
  const table = (pricing || DEFAULT_PRICING)[opts.paperSize] || DEFAULT_PRICING[opts.paperSize] || DEFAULT_PRICING.A4;
  const key = opts.color === 'color' ? (opts.duplex ? 'colorDuplex' : 'color') : opts.duplex ? 'bwDuplex' : 'bw';
  const ratePaise = Math.round(Number(table[key]) * 100);
  const sides = opts.selectedPages * opts.copies;
  return { ratePaise, sides, amountPaise: ratePaise * sides };
}
