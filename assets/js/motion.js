// Landing page object motion: intro splash, printer rail, pinned order journey, setup path.
const $ = (s, el = document) => el.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v) => Math.min(1, Math.max(0, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// ------------------------------------------------------------------ intro splash
(function intro() {
  const splash = $('#splash');
  const finish = () => document.body.classList.remove('is-splashing');
  if (!splash || document.documentElement.classList.contains('no-intro')) {
    splash?.remove();
    finish();
    return;
  }
  try {
    sessionStorage.setItem('pg_intro', '1');
  } catch {
    /* private mode */
  }
  let done = false;
  const leave = () => {
    if (done) return;
    done = true;
    splash.classList.add('is-out');
    finish();
    setTimeout(() => splash.remove(), 800);
  };
  setTimeout(leave, 2100);
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => addEventListener(t, leave, { once: true, passive: true }));
})();

// ------------------------------------------------------------------ printer rail (seamless loop)
(function rail() {
  const track = $('#rail-track');
  if (!track) return;
  [...track.children].forEach((li) => {
    const copy = li.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    track.append(copy);
  });
})();

// ------------------------------------------------------------------ QR pattern for the standee
(function qr() {
  const g = $('#qr');
  if (!g) return;
  const N = 21;
  const cell = 88 / N;
  // deterministic pseudo-random so it looks the same every time
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const finder = (x, y) => (x < 7 && y < 7) || (x >= N - 7 && y < 7) || (x < 7 && y >= N - 7);
  let d = '';
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (finder(x, y)) continue;
      if (rnd() > 0.52) d += `M${(x * cell).toFixed(2)} ${(y * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
    }
  }
  const eye = (x, y) => {
    const s = cell * 7;
    return `<rect x="${x + cell / 2}" y="${y + cell / 2}" width="${s - cell}" height="${s - cell}" fill="none" stroke="#18212f" stroke-width="${cell}"/>
            <rect x="${x + cell * 2}" y="${y + cell * 2}" width="${cell * 3}" height="${cell * 3}" fill="#18212f"/>`;
  };
  g.innerHTML = `<path d="${d}" fill="#18212f"/>${eye(0, 0)}${eye((N - 7) * cell, 0)}${eye(0, (N - 7) * cell)}`;
})();

// ------------------------------------------------------------------ pinned journey
(function journey() {
  const stage = $('#journey');
  if (!stage) return;
  const steps = [...stage.querySelectorAll('.journey-steps li')];
  const phone = $('#phone');
  const beam = $('#beam');
  const flight = $('#flight');
  const doc = $('#doc');
  const cursor = $('#cursor');
  const sheets = [0, 1, 2].map((i) => $(`#sheet${i}`));
  const flightLen = flight.getTotalLength();
  flight.style.strokeDasharray = `${flightLen}`;

  // chapter windows inside the 0..1 scroll progress
  const W = [
    [0.02, 0.16],
    [0.22, 0.36],
    [0.42, 0.56],
    [0.62, 0.76],
    [0.82, 0.96],
  ];

  function render(p) {
    const c = W.map(([a, b]) => seg(p, a, b));
    const step = Math.min(5, Math.floor(p * 5) + 1);
    stage.dataset.step = String(step);
    stage.style.setProperty('--p', p.toFixed(4));

    steps.forEach((li, i) => {
      li.classList.toggle('is-active', i === step - 1);
      li.classList.toggle('is-done', i < step - 1);
    });

    // 1: phone comes in and scans
    const k1 = easeOut(c[0]);
    phone.setAttribute('transform', `translate(${(-330 * (1 - k1)).toFixed(1)} ${(30 * (1 - k1)).toFixed(1)}) rotate(${(-8 * (1 - k1)).toFixed(2)} 285 308)`);
    beam.style.opacity = step === 1 ? seg(c[0], 0.55, 0.85).toFixed(2) : '0';

    // 2: file flies to the shop PC
    flight.style.strokeDashoffset = `${(flightLen * (1 - c[1])).toFixed(1)}`;
    flight.style.opacity = step >= 2 && step <= 3 ? '0.8' : step > 3 ? '0' : '0';
    const pt = flight.getPointAtLength(flightLen * ease(c[1]));
    doc.setAttribute('transform', `translate(${(pt.x - 14).toFixed(1)} ${(pt.y - 18).toFixed(1)}) rotate(${(Math.sin(c[1] * 6) * 12).toFixed(1)} 14 18)`);
    doc.style.opacity = c[1] > 0.02 && c[1] < 0.98 ? '1' : '0';
    const hasOrder = c[1] >= 0.98 || step > 2;
    stage.classList.toggle('has-order', hasOrder);

    // 3: UPI paid, soundbox announces
    const paid = step > 3 || (step === 3 && c[2] > 0.45);
    stage.classList.toggle('is-paid', paid);

    // 4: owner taps Approve
    const k4 = ease(seg(c[3], 0, 0.6));
    const cx = 700 + (662 - 700) * k4;
    const cy = 318 + (238 - 318) * k4;
    cursor.setAttribute('transform', `translate(${cx.toFixed(1)} ${cy.toFixed(1)})`);
    stage.classList.toggle('is-pressing', step === 4 && c[3] > 0.6 && c[3] < 0.8);

    let order = 'wait';
    if (step >= 3 && paid) order = 'check';
    if (step === 4 && c[3] >= 0.8) order = 'print';
    if (step === 5) order = c[4] >= 0.9 ? 'done' : 'print';
    if (!hasOrder) order = '';
    stage.dataset.order = order;

    // 5: pages slide out of the printer and stack
    sheets.forEach((el, i) => {
      const t = easeOut(seg(c[4], i * 0.22, i * 0.22 + 0.45));
      const y = -50 * (1 - t) - i * 3;
      el.setAttribute('transform', `translate(${(i * 2).toFixed(1)} ${y.toFixed(1)})`);
      el.style.opacity = step === 5 && t > 0 ? '1' : '0';
    });
    stage.classList.toggle('is-ready', step === 5 && c[4] > 0.85);
  }

  if (reduce) {
    render(0.999);
    return;
  }

  let frame = 0;
  const update = () => {
    frame = 0;
    const rect = stage.getBoundingClientRect();
    const travel = rect.height - innerHeight;
    render(travel > 0 ? clamp(-rect.top / travel) : 0);
  };
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  update();

  // click a step to jump to it
  steps.forEach((li, i) =>
    li.addEventListener('click', () => {
      const rect = stage.getBoundingClientRect();
      const travel = rect.height - innerHeight;
      const target = scrollY + rect.top + travel * ((W[i][0] + W[i][1]) / 2 + 0.02);
      scrollTo({ top: target, behavior: 'smooth' });
    }),
  );
})();

// ------------------------------------------------------------------ setup path: a sheet travels between the steps
(function setupPath() {
  const list = $('#steps');
  if (!list || reduce) return;
  const items = [...list.querySelectorAll('.step')];
  let frame = 0;
  const update = () => {
    frame = 0;
    const r = list.getBoundingClientRect();
    // 0 when the list enters the lower third of the screen, 1 when it reaches the top third
    const s = clamp((innerHeight * 0.85 - r.top) / (innerHeight * 0.55));
    list.style.setProperty('--s', s.toFixed(3));
    items.forEach((el, i) => el.classList.toggle('is-lit', s >= i / (items.length - 1) - 0.02));
  };
  addEventListener('scroll', () => frame || (frame = requestAnimationFrame(update)), { passive: true });
  update();
})();
