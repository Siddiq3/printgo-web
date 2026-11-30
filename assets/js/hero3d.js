// Hero scene: pages leave a customer's phone, feed into the shop printer and
// stack up on the output tray. Built with three.js (loaded from the import map).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const INK = 0x18212f;
const CYAN = '#0a8fd1';
const MAGENTA = '#d7266f';
const YELLOW = '#f5c518';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** A4 page with a few typical layouts: notes, a photo page, a form. */
function pageTexture(variant) {
  return canvasTexture(256, 362, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#18212f';
    ctx.fillRect(24, 26, 120, 12);
    const lineColor = '#c9d0da';
    let y = 56;
    if (variant === 1) {
      ctx.fillStyle = [CYAN, MAGENTA, YELLOW][Math.floor(Math.random() * 3)];
      roundRect(ctx, 24, 54, w - 48, 110, 6);
      ctx.fill();
      y = 182;
    }
    if (variant === 2) {
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2;
      for (let r = 0; r < 6; r++) {
        ctx.strokeRect(24, 56 + r * 34, w - 48, 26);
      }
      return;
    }
    ctx.fillStyle = lineColor;
    while (y < h - 30) {
      const len = (w - 48) * (0.55 + Math.random() * 0.45);
      ctx.fillRect(24, y, len, 7);
      y += 16;
    }
  });
}

function phoneScreenTexture() {
  return canvasTexture(256, 520, (ctx, w, h) => {
    ctx.fillStyle = '#f4f6f9';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#18212f';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('Ravi Xerox', 22, 58);
    ctx.fillStyle = '#5d6879';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Upload and pay', 22, 82);
    // file cards
    const files = [
      ['notes.pdf', '24 pages'],
      ['resume.pdf', '2 pages'],
    ];
    files.forEach(([name, meta], i) => {
      const y = 112 + i * 86;
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, 18, y, w - 36, 72, 12);
      ctx.fill();
      ctx.fillStyle = i ? MAGENTA : CYAN;
      roundRect(ctx, 30, y + 14, 34, 44, 6);
      ctx.fill();
      ctx.fillStyle = '#18212f';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText(name, 76, y + 32);
      ctx.fillStyle = '#5d6879';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText(meta, 76, y + 54);
    });
    // options chips
    ['B&W', 'Colour', '2 copies'].forEach((t, i) => {
      const x = 18 + i * 76;
      ctx.fillStyle = i === 0 ? '#18212f' : '#e3e8ee';
      roundRect(ctx, x, 300, 68, 32, 16);
      ctx.fill();
      ctx.fillStyle = i === 0 ? '#fff' : '#3b4658';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText(t, x + 12, 321);
    });
    // pay button
    ctx.fillStyle = '#18212f';
    roundRect(ctx, 18, h - 96, w - 36, 56, 28);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText('Pay ₹116 by UPI', 52, h - 61);
  });
}

function shadowTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(24,33,47,0.32)');
    g.addColorStop(1, 'rgba(24,33,47,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function buildPrinter() {
  const printer = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.6 });
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x0d131c, roughness: 0.9 });

  const body = new THREE.Mesh(new RoundedBoxGeometry(3.1, 1.3, 2.2, 4, 0.16), bodyMat);
  body.position.y = 0.65;
  printer.add(body);

  // dark band around the middle (scanner lid line)
  const band = new THREE.Mesh(new RoundedBoxGeometry(3.14, 0.32, 2.24, 3, 0.1), darkMat);
  band.position.y = 1.08;
  printer.add(band);

  // lid
  const lid = new THREE.Mesh(new RoundedBoxGeometry(3.0, 0.16, 2.1, 3, 0.07), bodyMat);
  lid.position.y = 1.33;
  printer.add(lid);

  // paper input slot on top, toward the back
  const inSlot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.16), slotMat);
  inSlot.position.set(0, 1.42, -0.62);
  printer.add(inSlot);

  // output slot on the front
  const outSlot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.07, 0.04), slotMat);
  outSlot.position.set(0, 0.58, 1.1);
  printer.add(outSlot);

  // output tray, sloping down toward the viewer
  const tray = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.05, 1.25, 2, 0.02), darkMat);
  tray.position.set(0, 0.36, 1.62);
  tray.rotation.x = 0.1;
  printer.add(tray);

  // control panel with status light + CMY dots
  const panel = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.22, 0.06, 2, 0.03), darkMat);
  panel.position.set(1.05, 0.72, 1.12);
  printer.add(panel);
  const led = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 16, 16),
    new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 0.4 }),
  );
  led.position.set(0.86, 0.72, 1.16);
  printer.add(led);
  [CYAN, MAGENTA, YELLOW].forEach((c, i) => {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.04, 20), new THREE.MeshBasicMaterial({ color: c }));
    dot.position.set(1.02 + i * 0.12, 0.72, 1.152);
    printer.add(dot);
  });

  return { printer, led };
}

function buildPhone() {
  const phone = new THREE.Group();
  const shell = new THREE.Mesh(
    new RoundedBoxGeometry(1.05, 2.1, 0.1, 4, 0.12),
    new THREE.MeshStandardMaterial({ color: INK, roughness: 0.35, metalness: 0.2 }),
  );
  phone.add(shell);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.93, 1.96),
    new THREE.MeshBasicMaterial({ map: phoneScreenTexture(), toneMapped: false }),
  );
  screen.position.z = 0.052;
  phone.add(screen);
  return phone;
}

export function startHero(canvas, { reduceMotion = false, onReady, onSheetLanded } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const cameraBase = new THREE.Vector3(0.4, 4.2, 11.5);
  camera.position.copy(cameraBase);
  const lookAt = new THREE.Vector3(0, 0.9, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d2de, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(4, 8, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfe6ff, 0.7);
  rim.position.set(-6, 3, -4);
  scene.add(rim);

  const world = new THREE.Group();
  scene.add(world);

  // printer on the right
  const { printer, led } = buildPrinter();
  printer.position.set(1.35, -0.6, 0);
  printer.rotation.y = -0.38;
  world.add(printer);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 4.6),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(1.35, -0.59, 0.4);
  world.add(shadow);

  // phone floating on the left
  const phone = buildPhone();
  phone.position.set(-2.7, 1.45, 0.6);
  phone.rotation.set(-0.12, 0.42, 0.08);
  world.add(phone);

  // useful world-space points
  printer.updateMatrixWorld(true);
  const toWorld = (x, y, z) => printer.localToWorld(new THREE.Vector3(x, y, z));
  const inputPoint = toWorld(0, 1.5, -0.62);
  const outStart = toWorld(0, 0.58, 1.0);
  const trayPoint = (n) => toWorld(0, 0.42 + n * 0.014, 1.66);

  // ---- sheets ----
  const sheetGeo = new THREE.PlaneGeometry(0.62, 0.88);
  const textures = [0, 1, 0, 2, 1, 0].map(pageTexture);
  const POOL = 22;
  const STACK_MAX = 12;
  const sheets = [];
  for (let i = 0; i < POOL; i++) {
    const mat = new THREE.MeshStandardMaterial({
      map: textures[i % textures.length],
      side: THREE.DoubleSide,
      roughness: 0.85,
      transparent: true,
    });
    const mesh = new THREE.Mesh(sheetGeo, mat);
    mesh.visible = false;
    world.add(mesh);
    sheets.push({ mesh, state: 'idle', t: 0, seed: Math.random() * 10, stackIndex: 0 });
  }

  const flightCurve = (from) =>
    new THREE.QuadraticBezierCurve3(from, new THREE.Vector3((from.x + inputPoint.x) / 2, 4.2, -0.2), inputPoint);

  const trayRotation = new THREE.Euler(-Math.PI / 2 + 0.1, 0, -0.38);
  let stackCount = 0;
  let printedTotal = 12;
  let clearing = 0; // >0 while the stack is being picked up
  let ledPulse = 0;

  function launch() {
    const s = sheets.find((x) => x.state === 'idle');
    if (!s || clearing) return;
    phone.updateMatrixWorld(true);
    const from = phone.localToWorld(new THREE.Vector3(0, 0.2, 0.1));
    s.curve = flightCurve(from);
    s.state = 'flying';
    s.t = 0;
    s.mesh.visible = true;
    s.mesh.material.opacity = 1;
    s.mesh.scale.setScalar(0.7);
  }

  function updateSheet(s, dt) {
    const m = s.mesh;
    if (s.state === 'flying') {
      s.t += dt / 1.5;
      const t = clamp01(s.t);
      const e = easeInOut(t);
      m.position.copy(s.curve.getPoint(e));
      m.scale.setScalar(0.7 + 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.2)) + 0.1 * t);
      // starts upright like the phone, lies flat as it drops into the slot
      m.rotation.set(-Math.PI / 2 * easeOut(t), 0.42 * (1 - t) - 0.38 * t, Math.sin(s.seed + t * 7) * 0.35 * (1 - t));
      if (t >= 1) {
        s.state = 'inside';
        s.t = 0;
        m.visible = false;
        ledPulse = 1;
      }
    } else if (s.state === 'inside') {
      s.t += dt;
      if (s.t > 0.55) {
        s.state = 'out';
        s.t = 0;
        s.stackIndex = stackCount++;
        m.visible = true;
        m.scale.setScalar(1);
      }
    } else if (s.state === 'out') {
      s.t += dt / 0.75;
      const t = clamp01(s.t);
      const e = easeOut(t);
      m.position.lerpVectors(outStart, trayPoint(s.stackIndex), e);
      m.position.y += Math.sin(Math.PI * t) * 0.06;
      m.rotation.copy(trayRotation);
      m.rotation.z = -0.38 + (Math.sin(s.seed) * 0.05) * e;
      if (t >= 1) {
        s.state = 'landed';
        printedTotal += 1;
        onSheetLanded?.(printedTotal);
        if (stackCount >= STACK_MAX) clearing = 0.0001;
      }
    }
  }

  function updateClearing(dt) {
    if (!clearing) return;
    clearing += dt / 0.8;
    const t = clamp01(clearing);
    for (const s of sheets) {
      if (s.state !== 'landed') continue;
      s.mesh.position.y += dt * 2.2;
      s.mesh.position.z += dt * 1.2;
      s.mesh.material.opacity = 1 - t;
    }
    if (t >= 1) {
      for (const s of sheets) {
        if (s.state === 'landed') {
          s.state = 'idle';
          s.mesh.visible = false;
        }
      }
      stackCount = 0;
      clearing = 0;
    }
  }

  // ---- sizing ----
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // pull back on narrow screens so the whole scene fits
    camera.position.copy(cameraBase).multiplyScalar(w / h < 1 ? 1.25 : 1);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // ---- pointer parallax ----
  const pointer = { x: 0, y: 0 };
  addEventListener(
    'pointermove',
    (e) => {
      pointer.x = (e.clientX / innerWidth) * 2 - 1;
      pointer.y = (e.clientY / innerHeight) * 2 - 1;
    },
    { passive: true },
  );

  if (reduceMotion) {
    // a still frame: a small finished stack on the tray
    for (let i = 0; i < 6; i++) {
      const s = sheets[i];
      s.state = 'landed';
      s.mesh.visible = true;
      s.mesh.position.copy(trayPoint(i));
      s.mesh.rotation.copy(trayRotation);
      s.mesh.rotation.z = -0.38;
    }
    camera.lookAt(lookAt);
    renderer.render(scene, camera);
    onReady?.();
    return () => renderer.dispose();
  }

  // ---- loop (paused when offscreen or tab hidden) ----
  let visible = true;
  const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
  io.observe(canvas);

  const clock = new THREE.Clock();
  let spawn = 0.2;
  let elapsed = 0;
  let readySent = false;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible || document.hidden) return;
    elapsed += dt;

    spawn -= dt;
    if (spawn <= 0) {
      launch();
      spawn = 0.85;
    }
    sheets.forEach((s) => updateSheet(s, dt));
    updateClearing(dt);

    phone.position.y = 1.45 + Math.sin(elapsed * 1.3) * 0.08;
    phone.rotation.z = 0.08 + Math.sin(elapsed * 0.9) * 0.025;

    ledPulse = Math.max(0, ledPulse - dt * 1.6);
    led.material.emissiveIntensity = 0.4 + ledPulse * 2.2;

    world.rotation.y += (pointer.x * 0.12 - world.rotation.y) * 0.04;
    world.rotation.x += (pointer.y * 0.04 - world.rotation.x) * 0.04;

    camera.lookAt(lookAt);
    renderer.render(scene, camera);
    if (!readySent) {
      readySent = true;
      onReady?.();
    }
  });

  return () => {
    renderer.setAnimationLoop(null);
    ro.disconnect();
    io.disconnect();
    renderer.dispose();
  };
}
