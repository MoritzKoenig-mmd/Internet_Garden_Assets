// Grain Asset Maker: draw pictures for the garden with the garden's own brush.
// The drawing is a small sheet of "art pixels" (like the garden's 144 × 144
// flowers), sprayed hard-edged and shown blown up with pixelated scaling, so
// everything drawn here has the same chunky grain as the site.

(function () {
  const G = window.Grain;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const fmt = (v) => String(Math.round(v * 100) / 100);

  // ---------- what the garden uses ----------

  const GARDEN = ['#ff1744', '#ff1fb4', '#ff6a00', '#ffd000', '#00e65c', '#00b4ff', '#2d5bff', '#7c3aff'];
  // the fence green, the arrow blue, the ink, the old black, the label grey, paper white
  const EXTRA = ['#16e600', '#0072e6', '#2a2530', '#161418', '#8a868f', '#ffffff'];

  // How big the garden draws its pictures: screen px per art px, for a window
  // w × h css px (CC_Grain_Garden js/config.js artScale). The garden is exactly
  // one window, so a sheet of window ÷ artScale art px is the whole garden.
  const artScale = (w, h) => 1.9 * clamp(Math.min(h / 850, w / 900), 0.5, 1.3);
  const gardenSize = (w, h) => {
    const s = artScale(w, h);
    return [Math.round(w / s), Math.round(h / s)];
  };
  // The flowers' grain (CC_Grain_Garden js/config.js DEFAULT_DETAIL): each
  // garden px of a drawing is FINE × FINE art px, and the garden shows it at
  // artScale ÷ FINE per art px. Sheets here hold FINE art px per garden px,
  // so everything sprayed has a flower's grain.
  const FINE = 2;
  // a fresh sheet, and what "reset size" goes back to: the site's drawing paper
  const DEFAULT_SIZE = [288, 288];
  const siteZoom = () => Math.round((artScale(window.innerWidth, window.innerHeight) / FINE) * 100) / 100;

  // the whole garden on a few screens; 'this window' is filled in from the window
  const SCREENS = [
    ['this window', 0, 0],
    ['16:9 screen', 1920, 1080],
    ['16:10 laptop', 1440, 900],
    ['phone', 390, 844],
  ];

  // sizes of the garden's own pictures, in garden px
  const SIZES = [
    ['custom', 0, 0],
    ['flower · 144 × 144', 144, 144],
    ['tree · 376 × 400', 376, 400],
    ['small tree · 188 × 214', 188, 214],
    ['gate · 422 × 321', 422, 321],
    ['fence · 269 × 321', 269, 321],
    ['paper frame · 252 × 282', 252, 282],
    ['paper strip · 244 × 564', 244, 564],
    ['swing · 128 × 140', 128, 140],
    ['note · 70 × 66', 70, 66],
    ['bee · 147 × 133', 147, 133],
    ['shovel icon · 100 × 100', 100, 100],
    ['big icon · 80 × 80', 80, 80],
    ['small icon · 52 × 52', 52, 52],
    ['cursor · 32 × 32', 32, 32],
    ['banner · 480 × 160', 480, 160],
    ['screen · 960 × 540', 960, 540],
  ];

  const BGS = [
    ['transparent', null],
    ['garden white', '#ffffff'],
    ['cream', '#fbf8f1'],
    ['veil grey', '#dcdbdd'],
    ['ink', '#2a2530'],
  ];

  const ZOOMS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];
  const KEY = 'grain-asset-maker/';
  const DRAWING_TOOLS = ['spray', 'line', 'loop', 'blob', 'erase'];

  // The garden's defaults (CC_Grain_Garden js/settings.js): its middle brush
  // (brushes 2.6 / 4.2 / 6.2), its spray (sprayAmount 0.01) and that brush's
  // spray range (sprayRanges 0.5). The hand is make-assets.mjs' hand.
  const BRUSH_DEFAULTS = { size: 4.2, amount: 0.01, range: 0.5 };
  const HAND_DEFAULTS = { bow: 1.6, tremble: 0.45, over: 0.4, lump: 0.1 };
  // bumped when the defaults change, so sliders saved with older ones start from the new
  const PREFS_VERSION = 2;

  // ---------- state ----------

  const S = {
    tool: 'spray',
    color: '#00e65c',
    palette: [...GARDEN, ...EXTRA],
    randomColor: false,
    brush: { ...BRUSH_DEFAULTS },
    brushFollow: true, // the brush grows with the sheet, as on the site's drawing paper
    hand: { ...HAND_DEFAULTS, loopFill: false, blobOutline: false },
    mirror: false,
    bg: null,
    anchor: 4,
    stretch: false,
    exp: { name: 'asset', scale: 4, trim: false, pad: 8, bg: false },
    ref: { op: 0.35, scale: 1, x: 0, y: 0, under: false, show: true }, // x, y: offset as a share of the sheet
    prefsVersion: PREFS_VERSION,
  };

  const doc = { w: 144, h: 144, layers: [], active: 0 };
  let nextId = 1;
  let zoom = 4;

  const stage = $('#stage');
  const board = $('#board');
  const art = $('#art');
  const over = $('#over');
  const ring = $('#ring');
  const ctx = art.getContext('2d');
  const octx = over.getContext('2d');
  let img = ctx.createImageData(doc.w, doc.h);
  let view = new Uint32Array(img.data.buffer);
  const scratch = document.createElement('canvas');

  const layer = () => doc.layers[doc.active];
  const byId = (id) => doc.layers.find((L) => L.id === id);
  const newLayer = (name, data) => ({ id: nextId++, name, visible: true, data: data || new Uint32Array(doc.w * doc.h) });
  // the garden's brush: only the spray around the stroke can be changed
  const CORE = 0.42;
  // The site's drawing paper is 144 garden px across, whatever its fineness, and
  // its brushes are given on that paper (2.6 / 4.2 / 6.2). So the sheet here is
  // treated as that paper: the brush, and the hand's wobble with it, grow with
  // its short side, and the specks stay one art px — a bigger sheet just gets a
  // finer grain, the way a finer drawing on the site does.
  const PAPER_PX = 144;
  // (the sheet's art px already hold FINE per garden px, so a 144 garden px
  // sheet gives ×FINE: exactly the site's paper and brush)
  const brushScale = () => (S.brushFollow ? Math.min(doc.w, doc.h) / PAPER_PX : FINE);
  // the site's three brushes and their spray ranges (settings.js brushes, sprayRanges)
  const SITE_BRUSHES = [
    ['small', 2.6, 0.5],
    ['middle', 4.2, 0.5],
    ['big', 6.2, 0.3],
  ];
  const brushR = () => S.brush.size * brushScale();
  const brushParams = () => ({ density: 1, spread: CORE, amount: S.brush.amount, range: S.brush.range });

  // ---------- little helpers ----------

  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
  }

  function save(key, value) {
    try {
      localStorage.setItem(KEY + key, value);
      return true;
    } catch {
      return false;
    }
  }
  function read(key) {
    try {
      return localStorage.getItem(KEY + key);
    } catch {
      return null;
    }
  }

  let prefsTimer = 0;
  function savePrefs() {
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(() => save('prefs', JSON.stringify(S)), 300);
  }
  function loadPrefs() {
    try {
      const p = JSON.parse(read('prefs') || 'null');
      if (!p) return;
      for (const k of ['tool', 'color', 'randomColor', 'mirror', 'bg', 'anchor', 'stretch', 'brushFollow']) if (k in p) S[k] = p[k];
      if (Array.isArray(p.palette) && p.palette.length) S.palette = p.palette;
      if (p.prefsVersion === PREFS_VERSION) {
        for (const k of Object.keys(S.brush)) if (Number.isFinite(p.brush?.[k])) S.brush[k] = p.brush[k];
        Object.assign(S.hand, p.hand || {});
      }
      S.brush.size = clamp(S.brush.size, 1, 16);
      Object.assign(S.exp, p.exp || {});
      Object.assign(S.ref, p.ref || {});
      delete S.ref.top;
      S.ref.op = clamp(+S.ref.op || 0, 0, 1);
      S.ref.scale = clamp(+S.ref.scale || 1, 0.1, 4);
      S.ref.x = clamp(+S.ref.x || 0, -2, 2);
      S.ref.y = clamp(+S.ref.y || 0, -2, 2);
      if (S.tool === 'pick') S.tool = 'spray';
    } catch {}
  }

  // ---------- drawing the sheet ----------

  function composite(out, layers) {
    out.fill(0);
    for (const L of layers) {
      if (!L.visible) continue;
      const d = L.data;
      for (let i = 0; i < d.length; i++) if (d[i]) out[i] = d[i];
    }
    return out;
  }

  let queued = false;
  function render() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      composite(view, doc.layers);
      ctx.putImageData(img, 0, 0);
    });
  }

  function setSize(w, h) {
    doc.w = w;
    doc.h = h;
    art.width = over.width = w;
    art.height = over.height = h;
    img = ctx.createImageData(w, h);
    view = new Uint32Array(img.data.buffer);
    applyZoom();
    syncCanvasFields();
    syncBrushScale();
    drawPreview();
  }

  // ---------- zoom & pan ----------

  function applyZoom() {
    board.style.width = `${doc.w * zoom}px`;
    board.style.height = `${doc.h * zoom}px`;
    $('#zoom-v').textContent = `${Math.round(zoom * 100) / 100}×`;
    updateRing();
  }

  function zoomTo(z, cx, cy) {
    z = clamp(z, ZOOMS[0], ZOOMS[ZOOMS.length - 1]);
    if (z === zoom) return;
    const r = board.getBoundingClientRect();
    if (cx === undefined) {
      const s = stage.getBoundingClientRect();
      cx = s.left + s.width / 2;
      cy = s.top + s.height / 2;
    }
    const fx = (cx - r.left) / r.width;
    const fy = (cy - r.top) / r.height;
    zoom = z;
    applyZoom();
    const r2 = board.getBoundingClientRect();
    stage.scrollLeft += r2.left + fx * r2.width - cx;
    stage.scrollTop += r2.top + fy * r2.height - cy;
  }
  function zoomStep(dir, cx, cy) {
    const i = ZOOMS.findIndex((z) => z >= zoom);
    const at = i < 0 ? ZOOMS.length - 1 : ZOOMS[i] === zoom ? i : dir > 0 ? i - 1 : i;
    zoomTo(ZOOMS[clamp(at + dir, 0, ZOOMS.length - 1)], cx, cy);
  }
  function fit() {
    const pad = window.innerWidth < 860 ? 32 : 112;
    const aw = Math.max(50, stage.clientWidth - pad);
    const ah = Math.max(50, stage.clientHeight - pad);
    const want = Math.min(aw / doc.w, ah / doc.h);
    const z = [...ZOOMS].reverse().find((v) => v <= want) || ZOOMS[0];
    zoom = z;
    applyZoom();
    stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
    stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2;
  }

  let wheelAcc = 0;
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      wheelAcc += e.deltaY;
      const step = e.deltaMode === 1 ? 1 : 40;
      while (Math.abs(wheelAcc) >= step) {
        zoomStep(wheelAcc < 0 ? 1 : -1, e.clientX, e.clientY);
        wheelAcc -= Math.sign(wheelAcc) * step;
      }
    },
    { passive: false },
  );

  let spaceDown = false;
  let movingRef = false; // dragging moves the inspiration picture (see below)
  let pan = null;
  function startPan(e) {
    pan = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop, id: e.pointerId };
    stage.classList.add('dragging');
    try { stage.setPointerCapture(e.pointerId); } catch {}
  }

  // ---------- strokes ----------

  function toArt(e) {
    const r = art.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * doc.w - 0.5, ((e.clientY - r.top) / r.height) * doc.h - 0.5];
  }

  // as in the garden: the eraser is a bit bigger, and a pen presses harder or lighter
  function radiusFor(ev) {
    let r = brushR() * (S.tool === 'erase' ? 1.4 : 1);
    if (ev.pointerType === 'pen' && ev.pressure > 0) r *= 0.45 + ev.pressure * 1.1;
    return Math.max(0.5, r);
  }

  const mx = (x) => doc.w - 1 - x;
  const mirrorPts = (pts) => pts.map(([x, y]) => [mx(x), y]);

  // as the garden picks them (settings.js randomColor): one of its neon colours,
  // never the stem's green (a flower tells its stem by that colour), never the last one
  const STEM = '#00e65c';
  function randomColor(prev) {
    const list = GARDEN.filter((c) => c !== STEM && c !== prev);
    return list.length ? list[Math.floor(Math.random() * list.length)] : prev;
  }

  let act = null;

  stage.addEventListener('pointerdown', (e) => {
    if (spaceDown || e.button === 1) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (e.button !== 0) return;
    // touch scrolls the stage unless it starts on the sheet itself
    if (e.pointerType === 'touch' && e.target !== art) return;
    if (e.target.closest('.status, .toast')) return;
    e.preventDefault();
    const p = toArt(e);

    if (S.tool === 'pick' || (e.altKey && S.tool !== 'loop')) {
      pickAt(p);
      return;
    }
    const L = layer();
    if (!L.visible) {
      toast('this layer is hidden — show it to draw on it');
      return;
    }
    try { stage.setPointerCapture(e.pointerId); } catch {}
    if (S.randomColor && S.tool !== 'erase') setColor(randomColor(S.color), false);

    act = {
      tool: S.tool,
      L,
      before: L.data.slice(),
      value: S.tool === 'erase' ? 0 : G.pack(S.color),
      start: p,
      last: p,
      seed: G.randomSeed(),
      pts: [p],
      dist: 0,
      id: e.pointerId,
    };

    if (act.tool === 'spray' || act.tool === 'erase') {
      act.r = radiusFor(e);
      const b = brushParams();
      G.stamp(L.data, doc.w, doc.h, p[0], p[1], act.r, act.value, Math.random, b);
      if (S.mirror) G.stamp(L.data, doc.w, doc.h, mx(p[0]), p[1], act.r, act.value, Math.random, b);
    } else if (act.tool === 'line') {
      drawLine(p, e);
    } else if (act.tool === 'blob') {
      drawLasso();
    }
    render();
  });

  stage.addEventListener('pointermove', (e) => {
    if (pan) {
      stage.scrollLeft = pan.sl - (e.clientX - pan.x);
      stage.scrollTop = pan.st - (e.clientY - pan.y);
      return;
    }
    const p = toArt(e);
    trackPointer(p, e);
    if (!act || e.pointerId !== act.id) return;

    if (act.tool === 'spray' || act.tool === 'erase') {
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const b = brushParams();
      const { L } = act;
      for (const ev of events.length ? events : [e]) {
        const q = toArt(ev);
        const [x0, y0] = act.last;
        const d = Math.hypot(q[0] - x0, q[1] - y0);
        if (d < 0.05) continue;
        act.dist += d;
        const r1 = radiusFor(ev);
        G.line(L.data, doc.w, doc.h, x0, y0, q[0], q[1], act.r, act.value, Math.random, b, r1);
        if (S.mirror) G.line(L.data, doc.w, doc.h, mx(x0), y0, mx(q[0]), q[1], act.r, act.value, Math.random, b, r1);
        act.last = q;
        act.r = r1;
      }
    } else if (act.tool === 'line') {
      drawLine(p, e);
    } else if (act.tool === 'loop') {
      drawLoop(p, e);
    } else if (act.tool === 'blob') {
      const last = act.pts[act.pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.6) act.pts.push(p);
      drawLasso();
    }
    render();
  });

  function endStroke(e) {
    if (pan && (!e || e.pointerId === pan.id)) {
      pan = null;
      stage.classList.remove('dragging');
      return;
    }
    if (!act || (e && e.pointerId !== act.id)) return;
    if (act.tool === 'blob') finishBlob();
    pushPx(act.L.id, act.before);
    act = null;
    changed();
  }
  stage.addEventListener('pointerup', endStroke);
  stage.addEventListener('pointercancel', endStroke);
  stage.addEventListener('pointerleave', () => (ring.hidden = true));

  // a line as a hand draws it, from where the press started to here
  function drawLine(p, e) {
    const { L } = act;
    L.data.set(act.before);
    let end = p;
    if (e.shiftKey) {
      const dx = p[0] - act.start[0];
      const dy = p[1] - act.start[1];
      const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      end = [act.start[0] + Math.cos(a) * len, act.start[1] + Math.sin(a) * len];
    }
    const k = brushScale();
    const hand = { bow: S.hand.bow * k, tremble: S.hand.tremble * k, over: S.hand.over * 8 * k };
    const pts = G.hand([act.start, end], G.mulberry32(act.seed), hand);
    sprayPath(pts);
  }

  function drawLoop(p, e) {
    const { L } = act;
    L.data.set(act.before);
    let cx, cy, rx, ry;
    if (e.altKey) {
      [cx, cy] = act.start;
      rx = Math.abs(p[0] - cx);
      ry = Math.abs(p[1] - cy);
    } else {
      cx = (act.start[0] + p[0]) / 2;
      cy = (act.start[1] + p[1]) / 2;
      rx = Math.abs(p[0] - act.start[0]) / 2;
      ry = Math.abs(p[1] - act.start[1]) / 2;
    }
    if (e.shiftKey) rx = ry = Math.max(rx, ry);
    if (rx < 0.5 && ry < 0.5) return;
    const rand = G.mulberry32(act.seed);
    const pts = G.handLoop(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, rand, {
      lump: S.hand.lump,
      over: S.hand.over * 1.2, // radians: the same on any sheet
      tremble: S.hand.tremble * brushScale(),
    });
    if (S.hand.loopFill) fillPoly(pts, act.seed + 7);
    sprayPath(pts);
  }

  // spray along hand-drawn points (and their mirror image)
  function sprayPath(pts) {
    const { L, value, seed } = act;
    const b = brushParams();
    const opts = { press: 0, ends: 0 }; // one radius all along, like a flower's strokes
    const r = brushR();
    G.stroke(L.data, doc.w, doc.h, pts, r, value, G.mulberry32(seed + 1), b, opts);
    if (S.mirror) G.stroke(L.data, doc.w, doc.h, mirrorPts(pts), r, value, G.mulberry32(seed + 2), b, opts);
  }
  function fillPoly(pts, seed) {
    const { L, value } = act;
    const b = brushParams();
    const r = brushR();
    G.fill(L.data, doc.w, doc.h, pts, r, value, G.mulberry32(seed), b);
    if (S.mirror) G.fill(L.data, doc.w, doc.h, mirrorPts(pts), r, value, G.mulberry32(seed + 1), b);
  }

  // the blob's outline while it's being drawn
  function drawLasso() {
    octx.clearRect(0, 0, doc.w, doc.h);
    const pts = act.pts;
    if (pts.length < 2) return;
    const paths = S.mirror ? [pts, mirrorPts(pts)] : [pts];
    for (const ps of paths) {
      octx.beginPath();
      ps.forEach(([x, y], i) => (i ? octx.lineTo(x + 0.5, y + 0.5) : octx.moveTo(x + 0.5, y + 0.5)));
      octx.closePath();
      octx.globalAlpha = 0.3;
      octx.fillStyle = act.value ? S.color : '#2a2530';
      octx.fill();
      octx.globalAlpha = 1;
      octx.lineWidth = Math.max(0.6, 1.5 / zoom);
      octx.strokeStyle = '#2a2530';
      octx.stroke();
    }
  }
  function finishBlob() {
    octx.clearRect(0, 0, doc.w, doc.h);
    const pts = act.pts;
    if (pts.length < 3) return;
    fillPoly(pts, act.seed);
    if (S.hand.blobOutline) {
      const edge = G.hand([...pts, pts[0]], G.mulberry32(act.seed + 3), { bow: S.hand.bow * 0.3 * brushScale(), tremble: S.hand.tremble * brushScale(), over: 0 });
      sprayPath(edge);
    }
    render();
  }

  function pickAt(p) {
    const x = Math.round(p[0]);
    const y = Math.round(p[1]);
    if (x < 0 || y < 0 || x >= doc.w || y >= doc.h) return;
    const v = view[y * doc.w + x];
    if (!v) return toast('nothing there to pick');
    setColor(G.unpack(v));
    if (S.tool === 'pick') setTool(lastDrawingTool);
  }

  // the ring that shows the brush's core, and the coordinates
  let lastPointer = null;
  function trackPointer(p, e) {
    lastPointer = p;
    const x = Math.floor(p[0] + 0.5);
    const y = Math.floor(p[1] + 0.5);
    const inside = x >= 0 && y >= 0 && x < doc.w && y < doc.h;
    $('#status').lastElementChild.textContent = inside ? `x ${x} · y ${y}` : '';
    updateRing();
  }
  function updateRing() {
    if (!lastPointer || S.tool === 'pick' || spaceDown || movingRef) return void (ring.hidden = true);
    const r = brushR() * (S.tool === 'erase' ? 1.4 : 1);
    const d = 4 * r * CORE * zoom;
    if (d < 7) return void (ring.hidden = true);
    ring.hidden = false;
    ring.style.width = ring.style.height = `${d}px`;
    ring.style.left = `${(lastPointer[0] + 0.5) * zoom}px`;
    ring.style.top = `${(lastPointer[1] + 0.5) * zoom}px`;
  }

  // ---------- history ----------

  const undoS = [];
  const redoS = [];
  function cap() {
    const bytes = doc.w * doc.h * 4 * Math.max(1, doc.layers.length);
    return clamp(Math.floor(160e6 / bytes), 8, 80);
  }
  function trim() {
    while (undoS.length > cap()) undoS.shift();
  }
  function pushPx(id, data) {
    undoS.push({ k: 'px', id, data });
    redoS.length = 0;
    trim();
  }
  function snapDoc() {
    return { w: doc.w, h: doc.h, active: doc.active, layers: doc.layers.map((L) => ({ ...L, data: L.data.slice() })) };
  }
  function pushDoc() {
    undoS.push({ k: 'doc', s: snapDoc() });
    redoS.length = 0;
    trim();
  }
  function restoreDoc(s) {
    const resized = s.w !== doc.w || s.h !== doc.h;
    doc.layers = s.layers;
    doc.active = clamp(s.active, 0, s.layers.length - 1);
    if (resized) {
      setSize(s.w, s.h);
      fit();
    }
  }
  function travel(from, to) {
    const e = from.pop();
    if (!e) return;
    if (e.k === 'px') {
      const L = byId(e.id);
      if (!L) return;
      to.push({ k: 'px', id: e.id, data: L.data });
      L.data = e.data;
    } else {
      to.push({ k: 'doc', s: snapDoc() });
      restoreDoc(e.s);
    }
    changed(true);
  }
  const undo = () => !act && travel(undoS, redoS);
  const redo = () => !act && travel(redoS, undoS);

  function syncHistory() {
    $('#undo').disabled = !undoS.length;
    $('#redo').disabled = !redoS.length;
  }

  // after anything that changes the drawing
  function changed(structure = false) {
    render();
    syncHistory();
    if (structure) renderLayers();
    else scheduleThumbs();
    scheduleAutosave();
    scheduleExportReadout();
    syncStatus();
  }

  function syncStatus() {
    $('#status').firstElementChild.textContent = `${doc.w} × ${doc.h} art px · ${layer().name}`;
  }

  // ---------- tools ----------

  let lastDrawingTool = 'spray';
  function setTool(t) {
    if (movingRef) setMovingRef(false); // picking a tool means drawing again
    S.tool = t;
    if (DRAWING_TOOLS.includes(t)) lastDrawingTool = t;
    $$('.tools [data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
    updateRing();
    savePrefs();
  }
  $$('.tools [data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

  function setMirror(on) {
    S.mirror = on;
    $('#mirror').setAttribute('aria-pressed', String(on));
    $('#axis').hidden = !on;
    savePrefs();
  }
  $('#mirror').addEventListener('click', () => setMirror(!S.mirror));

  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);
  $('#clear').addEventListener('click', () => {
    const L = layer();
    if (!L.data.some((v) => v)) return;
    pushPx(L.id, L.data.slice());
    L.data.fill(0);
    changed();
    toast(`cleared ${L.name} — undo brings it back`);
  });
  $('#zoom-in').addEventListener('click', () => zoomStep(1));
  $('#zoom-out').addEventListener('click', () => zoomStep(-1));
  $('#zoom-fit').addEventListener('click', fit);
  // as big as the garden shows it in a window this size
  $('#zoom-site').addEventListener('click', () => zoomTo(siteZoom()));
  function syncSiteZoom() {
    $('#zoom-site').title = `the size it shows in the garden, in a window this size (${siteZoom()}×, 1)`;
  }

  // ---------- keys ----------

  const KEYS = { b: 'spray', l: 'line', o: 'loop', f: 'blob', e: 'erase', i: 'pick' };
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t.closest && t.closest('input[type="text"], input[type="number"], select, textarea');
    if (typing) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && k === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && k === 's') {
      e.preventDefault();
      exportPng();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') {
      if (!spaceDown) {
        spaceDown = true;
        stage.classList.add('panning');
        ring.hidden = true;
      }
      e.preventDefault();
      return;
    }
    if (KEYS[k]) setTool(KEYS[k]);
    else if (k === 'm') setMirror(!S.mirror);
    else if (k === 'r' && ref.getAttribute('src')) setRef({ show: !S.ref.show });
    else if (k === 'v') setMovingRef(!movingRef);
    else if (movingRef && k === 'escape') setMovingRef(false);
    else if (movingRef && k.startsWith('arrow')) {
      // nudge it one art px, or ten with shift
      e.preventDefault();
      const n = e.shiftKey ? 10 : 1;
      const dx = k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0;
      const dy = k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0;
      setRef({ x: S.ref.x + dx / doc.w, y: S.ref.y + dy / doc.h });
    }
    else if (k === '[' || k === ']') {
      const f = k === ']' ? 1.15 : 1 / 1.15;
      S.brush.size = clamp(Math.round(S.brush.size * f * 5) / 5, 1, 16);
      syncBrushUI();
    } else if (k === '0') fit();
    else if (k === '1') zoomTo(siteZoom());
    else if (k === '=' || k === '+') zoomStep(1);
    else if (k === '-') zoomStep(-1);
    else if (k === 'x' && S.palette.length) setColor(randomColor(S.color));
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceDown = false;
      stage.classList.remove('panning');
      updateRing();
    }
  });
  window.addEventListener('blur', () => {
    spaceDown = false;
    stage.classList.remove('panning');
  });

  // ---------- brush panel ----------

  const BRUSH_FIELDS = { 'b-size': 'size', 'b-amount': 'amount', 'b-range': 'range' };
  // shown the way the garden's dev panel shows them
  const SHOW = { amount: (v) => `${(v * 100).toFixed(1)}%`, range: (v) => `${v.toFixed(2)}×`, size: (v) => v.toFixed(1) };
  const show = (key, v) => (SHOW[key] ? SHOW[key](v) : fmt(v));
  const HAND_FIELDS = { 's-bow': 'bow', 's-tremble': 'tremble', 's-over': 'over', 's-lump': 'lump' };

  function bindSliders(map, target, onChange) {
    for (const [id, key] of Object.entries(map)) {
      const input = $('#' + id);
      input.addEventListener('input', () => {
        target()[key] = +input.value;
        input.nextElementSibling.textContent = show(key, +input.value);
        onChange();
      });
    }
  }
  function syncSliders(map, obj) {
    for (const [id, key] of Object.entries(map)) {
      const input = $('#' + id);
      input.value = obj[key];
      input.nextElementSibling.textContent = show(key, obj[key]);
    }
  }

  bindSliders(BRUSH_FIELDS, () => S.brush, () => {
    syncBrushScale();
    drawPreview();
    updateRing();
    savePrefs();
  });
  bindSliders(HAND_FIELDS, () => S.hand, savePrefs);

  $('#b-reset').addEventListener('click', () => {
    Object.assign(S.brush, BRUSH_DEFAULTS);
    Object.assign(S.hand, HAND_DEFAULTS);
    syncBrushUI();
    syncSliders(HAND_FIELDS, S.hand);
    savePrefs();
    toast('sliders back to the garden’s defaults');
  });

  function syncBrushScale() {
    const k = brushScale();
    $('#b-follow').checked = S.brushFollow;
    syncSiteBrushes();
    $('#b-scale').textContent = S.brushFollow
      ? `×${(k / FINE).toFixed(2)} on this sheet → ${(brushR() / FINE).toFixed(1)} garden px`
      : `${S.brush.size.toFixed(1)} garden px, whatever the sheet`;
  }
  $('#b-follow').addEventListener('change', (e) => {
    S.brushFollow = e.target.checked;
    syncBrushUI();
  });
  for (const [name, size, range] of SITE_BRUSHES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = name;
    b.title = `the site's ${name} brush: ${size}, spray range ${range}×`;
    b.addEventListener('click', () => {
      Object.assign(S.brush, { size, range, amount: BRUSH_DEFAULTS.amount });
      syncBrushUI();
    });
    $('#b-site').append(b);
  }
  function syncSiteBrushes() {
    $$('#b-site button').forEach((b, i) => {
      const [, size, range] = SITE_BRUSHES[i];
      const on = Math.abs(S.brush.size - size) < 0.01 && Math.abs(S.brush.range - range) < 0.001;
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function syncBrushUI() {
    syncSliders(BRUSH_FIELDS, S.brush);
    syncBrushScale();
    drawPreview();
    updateRing();
    savePrefs();
  }

  // a sample stroke with the brush as it's set, at the garden's scale
  const preview = $('#preview');
  function drawPreview() {
    const w = 120;
    const r = Math.min(brushR(), 28);
    const h = clamp(Math.round(r * 3.2 + 16), 40, 110);
    preview.width = w;
    preview.height = h;
    const buf = new Uint32Array(w * h);
    const amp = Math.max(2, h / 2 - r * 1.4 - 3);
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push([10 + t * (w - 20), h / 2 + Math.sin(t * Math.PI * 2) * amp]);
    }
    const rand = G.mulberry32(7);
    const color = S.tool === 'erase' ? '#8a868f' : S.color;
    G.stroke(buf, w, h, pts, r, G.pack(color), rand, brushParams(), { press: 0, ends: 0 });
    const pctx = preview.getContext('2d');
    const im = pctx.createImageData(w, h);
    new Uint32Array(im.data.buffer).set(buf);
    pctx.putImageData(im, 0, 0);
  }

  // ---------- colour panel ----------

  const swatchesEl = $('#swatches');
  function hashOf(s) {
    let h = 2166136261;
    for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }
  function renderSwatches() {
    swatchesEl.textContent = '';
    for (const hex of S.palette) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.title = hex;
      b.setAttribute('aria-label', `colour ${hex}`);
      b.setAttribute('aria-pressed', String(hex === S.color));
      const c = document.createElement('canvas');
      c.width = c.height = 18;
      const buf = new Uint32Array(18 * 18);
      const rand = G.mulberry32(hashOf(hex));
      const n = hexLight(hex) ? G.pack('#d9d6d0') : 0;
      if (n) G.stamp(buf, 18, 18, 8.5, 8.5, 7.4, n, rand, { density: 0.9, spread: 0.42, amount: 0.04, range: 0.8 });
      G.line(buf, 18, 18, 6.5, 9.5, 10.5, 7.5, 5.6, G.pack(hex), rand, { density: 1, spread: 0.42, amount: 0.04, range: 0.8 });
      const cx = c.getContext('2d');
      const im = cx.createImageData(18, 18);
      new Uint32Array(im.data.buffer).set(buf);
      cx.putImageData(im, 0, 0);
      b.append(c);
      b.addEventListener('click', (e) => {
        if (e.shiftKey) {
          if (S.palette.length <= 1) return;
          S.palette = S.palette.filter((x) => x !== hex);
          renderSwatches();
          savePrefs();
          return;
        }
        setColor(hex);
      });
      swatchesEl.append(b);
    }
  }
  function hexLight(hex) {
    const n = parseInt(hex.slice(1), 16);
    const l = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    return l > 235;
  }
  function setColor(hex, announce = true) {
    S.color = hex.toLowerCase();
    $('#c-pick').value = S.color;
    $('#c-hex').value = S.color;
    $$('.swatch', swatchesEl).forEach((b) => b.setAttribute('aria-pressed', String(b.title === S.color)));
    if (announce && !DRAWING_TOOLS.includes(S.tool)) setTool(lastDrawingTool);
    if (S.tool === 'erase' && announce) setTool('spray');
    drawPreview();
    savePrefs();
  }
  $('#c-pick').addEventListener('input', (e) => setColor(e.target.value, false));
  $('#c-hex').addEventListener('change', (e) => {
    let v = e.target.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map((c) => c + c).join('');
    if (/^#[0-9a-f]{6}$/i.test(v)) setColor(v, false);
    else e.target.value = S.color;
  });
  $('#c-add').addEventListener('click', () => {
    if (S.palette.includes(S.color)) return toast('already in the palette');
    S.palette.push(S.color);
    renderSwatches();
    savePrefs();
  });
  $('#c-random').addEventListener('change', (e) => {
    S.randomColor = e.target.checked;
    savePrefs();
  });

  // ---------- hand panel ----------

  $('#s-loopfill').addEventListener('change', (e) => {
    S.hand.loopFill = e.target.checked;
    savePrefs();
  });
  $('#s-bloboutline').addEventListener('change', (e) => {
    S.hand.blobOutline = e.target.checked;
    savePrefs();
  });

  // ---------- canvas panel ----------

  const presetSel = $('#k-preset');
  const option = (label, w, h, parent = presetSel) => {
    const o = document.createElement('option');
    o.value = w ? `${w}x${h}` : '';
    o.textContent = label;
    parent.append(o);
    return o;
  };
  // the whole garden first, then the garden's own pictures
  const screens = document.createElement('optgroup');
  screens.label = 'the whole garden';
  const pictures = document.createElement('optgroup');
  pictures.label = 'the garden’s pictures';
  option(SIZES[0][0], 0, 0);
  const screenOpts = SCREENS.map(([label]) => option(label, 0, 0, screens));
  // the presets are given in garden px; the menu and the fields are in art px
  for (const [label, w, h] of SIZES.slice(1)) option(`${label.split(' · ')[0]} · ${w * FINE} × ${h * FINE}`, w * FINE, h * FINE, pictures);
  presetSel.append(screens, pictures);
  // the window's own size changes as it's resized, so these are worked out again then
  function syncScreens() {
    SCREENS.forEach(([label, sw, sh], i) => {
      const ww = sw || window.innerWidth;
      const wh = sh || window.innerHeight;
      const [w, h] = gardenSize(ww, wh).map((v) => v * FINE);
      screenOpts[i].value = `${w}x${h}`;
      screenOpts[i].textContent = `garden · ${label} (${ww} × ${wh}) · ${w} × ${h}`;
    });
    syncSiteZoom();
  }
  syncScreens();
  presetSel.addEventListener('change', () => {
    if (!presetSel.value) return;
    const [w, h] = presetSel.value.split('x').map(Number);
    $('#k-w').value = w;
    $('#k-h').value = h;
  });
  for (const id of ['#k-w', '#k-h']) {
    $(id).addEventListener('input', () => {
      const v = `${$('#k-w').value}x${$('#k-h').value}`;
      presetSel.value = [...presetSel.options].some((o) => o.value === v) ? v : '';
    });
  }
  function syncCanvasFields() {
    $('#k-w').value = doc.w;
    $('#k-h').value = doc.h;
    const v = `${doc.w}x${doc.h}`;
    presetSel.value = [...presetSel.options].some((o) => o.value === v) ? v : '';
  }

  const anchorEl = $('#k-anchor');
  for (let i = 0; i < 9; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', ['top left', 'top', 'top right', 'left', 'middle', 'right', 'bottom left', 'bottom', 'bottom right'][i]);
    b.addEventListener('click', () => {
      S.anchor = i;
      syncAnchor();
      savePrefs();
    });
    anchorEl.append(b);
  }
  function syncAnchor() {
    $$('button', anchorEl).forEach((b, i) => b.setAttribute('aria-checked', String(i === S.anchor)));
    $$('button', anchorEl).forEach((b) => (b.disabled = S.stretch));
  }
  $('#k-scale').addEventListener('change', (e) => {
    S.stretch = e.target.checked;
    syncAnchor();
    savePrefs();
  });

  function readSize() {
    const w = clamp(Math.round(+$('#k-w').value || 0), 4, 2048);
    const h = clamp(Math.round(+$('#k-h').value || 0), 4, 2048);
    return [w, h];
  }

  // back to the size a fresh sheet has
  $('#k-reset').addEventListener('click', () => {
    const [w, h] = DEFAULT_SIZE;
    if (w === doc.w && h === doc.h) return toast('it’s already that size');
    $('#k-w').value = w;
    $('#k-h').value = h;
    $('#k-apply').click();
  });

  $('#k-apply').addEventListener('click', () => {
    const [nw, nh] = readSize();
    if (nw === doc.w && nh === doc.h) return syncCanvasFields();
    pushDoc();
    const { w, h } = doc;
    for (const L of doc.layers) {
      const d = L.data;
      const nd = new Uint32Array(nw * nh);
      if (S.stretch) {
        for (let y = 0; y < nh; y++) {
          const sy = Math.min(h - 1, Math.floor(((y + 0.5) * h) / nh));
          for (let x = 0; x < nw; x++) nd[y * nw + x] = d[sy * w + Math.min(w - 1, Math.floor(((x + 0.5) * w) / nw))];
        }
      } else {
        const ox = Math.round(((nw - w) * (S.anchor % 3)) / 2);
        const oy = Math.round(((nh - h) * Math.floor(S.anchor / 3)) / 2);
        for (let y = 0; y < h; y++) {
          const ty = y + oy;
          if (ty < 0 || ty >= nh) continue;
          for (let x = 0; x < w; x++) {
            const tx = x + ox;
            if (tx >= 0 && tx < nw) nd[ty * nw + tx] = d[y * w + x];
          }
        }
      }
      L.data = nd;
    }
    setSize(nw, nh);
    fit();
    changed(true);
    toast(`now ${nw} × ${nh} art px`);
  });

  $('#k-new').addEventListener('click', () => {
    const [nw, nh] = readSize();
    pushDoc();
    setSize(nw, nh);
    doc.layers = [newLayer('layer 1')];
    doc.active = 0;
    fit();
    changed(true);
    toast('a fresh sheet — undo brings the old one back');
  });

  const bgEl = $('#k-bg');
  for (const [name, hex] of BGS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bg' + (hex ? '' : ' checker');
    b.title = name;
    b.setAttribute('aria-label', `backdrop ${name}`);
    if (hex) b.style.background = hex;
    b.addEventListener('click', () => setBg(hex));
    b.dataset.hex = hex || '';
    bgEl.append(b);
  }
  function setBg(hex) {
    S.bg = hex;
    board.classList.toggle('checker', !hex);
    board.style.backgroundColor = hex || '';
    $$('.bg', bgEl).forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.hex || null) === hex)));
    savePrefs();
  }

  // ---------- inspiration ----------
  // a picture to look at or trace, under or over the drawing; it's never exported

  const ref = $('#ref');
  const refOp = $('#ref-op');
  const refScale = $('#ref-scale');

  function setRef(changes) {
    Object.assign(S.ref, changes);
    const has = !!ref.getAttribute('src');
    ref.style.opacity = S.ref.op;
    ref.style.transform = `translate(${S.ref.x * 100}%, ${S.ref.y * 100}%) scale(${S.ref.scale})`;
    ref.parentElement.classList.toggle('top', !S.ref.under);
    ref.hidden = !has || !S.ref.show;
    refOp.value = S.ref.op;
    refOp.nextElementSibling.textContent = `${Math.round(S.ref.op * 100)}%`;
    refScale.value = S.ref.scale;
    refScale.nextElementSibling.textContent = `${Math.round(S.ref.scale * 100)}%`;
    $('#ref-under').checked = S.ref.under;
    $('#ref-show').checked = S.ref.show;
    $('#ref-clear').disabled = !has;
    savePrefs();
  }

  // kept in the browser, shrunk so it fits, so it's still there after a reload
  async function loadRef(file) {
    if (!file || !file.type.startsWith('image/')) return toast('that isn’t a picture');
    let url;
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      url = c.toDataURL('image/webp', 0.85);
      if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
    } catch {
      return toast('couldn’t open that picture');
    }
    ref.src = url;
    setRef({ show: true });
    toast(save('ref', url) ? 'inspiration in place' : 'inspiration in place — too big to keep after a reload');
  }

  $('#ref-file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) loadRef(f);
  });
  refOp.addEventListener('input', () => setRef({ op: +refOp.value, show: true }));
  refScale.addEventListener('input', () => setRef({ scale: +refScale.value, show: true }));
  refScale.addEventListener('dblclick', () => setRef({ scale: 1 }));
  $('#ref-under').addEventListener('change', (e) => setRef({ under: e.target.checked }));
  $('#ref-show').addEventListener('change', (e) => setRef({ show: e.target.checked }));
  $('#ref-clear').addEventListener('click', () => {
    ref.removeAttribute('src');
    try {
      localStorage.removeItem(KEY + 'ref');
    } catch {}
    setMovingRef(false);
    setRef({});
  });

  // ---- moving it: while "move" is on, dragging on the sheet moves the picture
  // instead of drawing, the wheel scales it and the arrow keys nudge it

  let refDrag = null;
  function setMovingRef(on) {
    if (on && !ref.getAttribute('src')) return toast('add a picture first');
    movingRef = on;
    if (on && !S.ref.show) setRef({ show: true });
    $('#ref-move').setAttribute('aria-pressed', String(on));
    stage.classList.toggle('moving-ref', on);
    if (!on) refDrag = null;
    updateRing();
  }
  $('#ref-move').addEventListener('click', () => setMovingRef(!movingRef));
  $('#ref-centre').addEventListener('click', () => setRef({ x: 0, y: 0 }));

  // these listen before the drawing does, and keep it from seeing the press
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (!movingRef || spaceDown || e.button !== 0) return;
      if (e.target.closest('.status, .toast')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      try { stage.setPointerCapture(e.pointerId); } catch {}
      const r = board.getBoundingClientRect();
      refDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: S.ref.x, sy: S.ref.y, w: r.width, h: r.height };
      stage.classList.add('dragging');
    },
    true,
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (!refDrag || e.pointerId !== refDrag.id) return;
      e.stopImmediatePropagation();
      setRef({ x: refDrag.sx + (e.clientX - refDrag.x) / refDrag.w, y: refDrag.sy + (e.clientY - refDrag.y) / refDrag.h });
    },
    true,
  );
  const endRefDrag = (e) => {
    if (!refDrag || e.pointerId !== refDrag.id) return;
    e.stopImmediatePropagation();
    refDrag = null;
    stage.classList.remove('dragging');
  };
  stage.addEventListener('pointerup', endRefDrag, true);
  stage.addEventListener('pointercancel', endRefDrag, true);
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!movingRef || e.ctrlKey || e.metaKey) return; // ctrl/⌘ + wheel still zooms
      e.preventDefault();
      e.stopImmediatePropagation();
      setRef({ scale: clamp(S.ref.scale * Math.exp(-e.deltaY * 0.0015), 0.1, 4) });
    },
    { passive: false, capture: true },
  );

  // drop a picture on the sheet, or paste one, to use it as inspiration
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  stage.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    stage.classList.add('dropping');
  });
  stage.addEventListener('dragleave', (e) => {
    if (!stage.contains(e.relatedTarget)) stage.classList.remove('dropping');
  });
  stage.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    stage.classList.remove('dropping');
    loadRef(e.dataTransfer.files[0]);
  });
  window.addEventListener('paste', (e) => {
    if (e.target.closest && e.target.closest('input[type="text"], input[type="number"], textarea')) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (!item) return;
    e.preventDefault();
    loadRef(item.getAsFile());
  });

  // ---------- layers ----------

  const layersEl = $('#layers');
  function renderLayers() {
    layersEl.textContent = '';
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const L = doc.layers[i];
      const li = document.createElement('li');
      li.setAttribute('aria-selected', String(i === doc.active));
      li.dataset.id = L.id;
      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'eye';
      eye.textContent = L.visible ? '●' : '○';
      eye.setAttribute('aria-pressed', String(L.visible));
      eye.setAttribute('aria-label', L.visible ? `hide ${L.name}` : `show ${L.name}`);
      eye.addEventListener('click', (e) => {
        e.stopPropagation();
        L.visible = !L.visible;
        changed(true);
      });
      const thumb = document.createElement('canvas');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = L.name;
      name.title = 'double-click to rename';
      li.append(eye, thumb, name);
      li.addEventListener('click', () => {
        if (doc.active === i) return;
        doc.active = i;
        renderLayers();
        syncStatus();
      });
      li.addEventListener('dblclick', () => rename(L, name));
      layersEl.append(li);
    }
    drawThumbs();
    syncStatus();
    $('#l-del').disabled = doc.layers.length <= 1;
    $('#l-merge').disabled = doc.active === 0;
    $('#l-up').disabled = doc.active === doc.layers.length - 1;
    $('#l-down').disabled = doc.active === 0;
  }
  function rename(L, span) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'name mono';
    input.value = L.name;
    span.replaceWith(input);
    input.focus();
    input.select();
    const done = (keep) => {
      if (keep && input.value.trim()) L.name = input.value.trim();
      renderLayers();
      scheduleAutosave();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') done(true);
      if (e.key === 'Escape') done(false);
    });
    input.addEventListener('blur', () => done(true));
  }

  let thumbTimer = 0;
  function scheduleThumbs() {
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(drawThumbs, 250);
  }
  function drawThumbs() {
    scratch.width = doc.w;
    scratch.height = doc.h;
    const sctx = scratch.getContext('2d');
    const im = sctx.createImageData(doc.w, doc.h);
    const v = new Uint32Array(im.data.buffer);
    const k = Math.min(72 / doc.w, 72 / doc.h);
    const tw = Math.max(1, Math.round(doc.w * k));
    const th = Math.max(1, Math.round(doc.h * k));
    $$('li', layersEl).forEach((li) => {
      const L = byId(+li.dataset.id);
      if (!L) return;
      v.set(L.data);
      sctx.putImageData(im, 0, 0);
      const c = $('canvas', li);
      c.width = tw;
      c.height = th;
      const cx = c.getContext('2d');
      cx.imageSmoothingEnabled = doc.w > 144;
      cx.drawImage(scratch, 0, 0, tw, th);
    });
  }

  $('#l-add').addEventListener('click', () => {
    pushDoc();
    doc.layers.splice(doc.active + 1, 0, newLayer(`layer ${nextId}`));
    doc.active++;
    changed(true);
  });
  $('#l-dup').addEventListener('click', () => {
    pushDoc();
    const L = layer();
    const copy = newLayer(`${L.name} copy`, L.data.slice());
    copy.visible = L.visible;
    doc.layers.splice(doc.active + 1, 0, copy);
    doc.active++;
    changed(true);
  });
  $('#l-del').addEventListener('click', () => {
    if (doc.layers.length <= 1) return;
    pushDoc();
    const [gone] = doc.layers.splice(doc.active, 1);
    doc.active = Math.max(0, doc.active - 1);
    changed(true);
    toast(`deleted ${gone.name} — undo brings it back`);
  });
  function move(dir) {
    const j = doc.active + dir;
    if (j < 0 || j >= doc.layers.length) return;
    pushDoc();
    [doc.layers[doc.active], doc.layers[j]] = [doc.layers[j], doc.layers[doc.active]];
    doc.active = j;
    changed(true);
  }
  $('#l-up').addEventListener('click', () => move(1));
  $('#l-down').addEventListener('click', () => move(-1));
  $('#l-merge').addEventListener('click', () => {
    if (doc.active === 0) return;
    pushDoc();
    const top = layer();
    const below = doc.layers[doc.active - 1];
    const nd = below.data.slice();
    for (let i = 0; i < nd.length; i++) if (top.data[i]) nd[i] = top.data[i];
    below.data = nd;
    doc.layers.splice(doc.active, 1);
    doc.active--;
    changed(true);
  });

  // a picture brought in as a layer: hard alpha, like everything sprayed here
  $('#l-import').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, doc.w / bmp.width, doc.h / bmp.height);
      const iw = Math.max(1, Math.round(bmp.width * k));
      const ih = Math.max(1, Math.round(bmp.height * k));
      scratch.width = doc.w;
      scratch.height = doc.h;
      const sctx = scratch.getContext('2d', { willReadFrequently: true });
      sctx.clearRect(0, 0, doc.w, doc.h);
      sctx.imageSmoothingEnabled = k < 1;
      const ox = Math.floor((doc.w - iw) / 2);
      const oy = Math.floor((doc.h - ih) / 2);
      sctx.drawImage(bmp, ox, oy, iw, ih);
      const px = new Uint32Array(sctx.getImageData(0, 0, doc.w, doc.h).data.buffer);
      // pictures with no see-through pixels at all (like .bmp) lose their white paper
      let opaque = true;
      for (let y = oy; y < oy + ih && opaque; y++) for (let x = ox; x < ox + iw; x++) if (px[y * doc.w + x] >>> 24 < 250) { opaque = false; break; }
      const data = new Uint32Array(doc.w * doc.h);
      for (let i = 0; i < px.length; i++) {
        const v = px[i];
        if (v >>> 24 < 128) continue;
        if (opaque && (v & 255) > 238 && ((v >>> 8) & 255) > 238 && ((v >>> 16) & 255) > 238) continue;
        data[i] = (v | 0xff000000) >>> 0;
      }
      pushDoc();
      doc.layers.splice(doc.active + 1, 0, newLayer(f.name.replace(/\.[^.]+$/, ''), data));
      doc.active++;
      changed(true);
      toast(k < 1 ? 'shrunk to fit the sheet' : opaque ? 'its white was made see-through' : 'added as a layer');
    } catch {
      toast("couldn't read that picture");
    }
  });

  // ---------- export ----------

  function flatten(layers = doc.layers) {
    return composite(new Uint32Array(doc.w * doc.h), layers);
  }
  function bbox(buf) {
    const { w, h } = doc;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (!buf[row + x]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  }
  // the part of the sheet that gets exported, in art px (may reach past the sheet when trimming with padding)
  function exportRect() {
    if (!S.exp.trim) return { x: 0, y: 0, w: doc.w, h: doc.h };
    const b = bbox(flatten());
    if (!b) return { x: 0, y: 0, w: doc.w, h: doc.h };
    const p = S.exp.pad;
    return { x: b.x0 - p, y: b.y0 - p, w: b.x1 - b.x0 + 1 + 2 * p, h: b.y1 - b.y0 + 1 + 2 * p };
  }

  function makeCanvas(buf, rect, scale) {
    const bg = S.exp.bg && S.bg ? G.pack(S.bg) : 0;
    const small = document.createElement('canvas');
    small.width = rect.w;
    small.height = rect.h;
    const sctx = small.getContext('2d');
    const im = sctx.createImageData(rect.w, rect.h);
    const v = new Uint32Array(im.data.buffer);
    for (let y = 0; y < rect.h; y++) {
      const sy = y + rect.y;
      for (let x = 0; x < rect.w; x++) {
        const sx = x + rect.x;
        const p = sx >= 0 && sy >= 0 && sx < doc.w && sy < doc.h ? buf[sy * doc.w + sx] : 0;
        v[y * rect.w + x] = p || bg;
      }
    }
    sctx.putImageData(im, 0, 0);
    if (scale === 1) return small;
    const big = document.createElement('canvas');
    big.width = rect.w * scale;
    big.height = rect.h * scale;
    const bctx = big.getContext('2d');
    bctx.imageSmoothingEnabled = false;
    bctx.drawImage(small, 0, 0, big.width, big.height);
    return big;
  }

  const toBlob = (c) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no blob'))), 'image/png'));
  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const safe = (s) => (s || 'asset').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\.png$/i, '') || 'asset';

  function isEmpty() {
    return !doc.layers.some((L) => L.visible && L.data.some((v) => v));
  }

  async function exportPng() {
    if (isEmpty() && !(S.exp.bg && S.bg)) return toast('nothing drawn yet');
    const rect = exportRect();
    const blob = await toBlob(makeCanvas(flatten(), rect, S.exp.scale));
    download(blob, `${safe(S.exp.name)}.png`);
    toast(`saved ${rect.w * S.exp.scale} × ${rect.h * S.exp.scale} px`);
  }
  $('#x-png').addEventListener('click', exportPng);

  $('#x-pair').addEventListener('click', async () => {
    if (isEmpty()) return toast('nothing drawn yet');
    const rect = exportRect();
    const buf = flatten();
    const s = S.exp.scale;
    const name = safe(S.exp.name);
    download(await toBlob(makeCanvas(buf, rect, s)), `${name}.png`);
    await new Promise((r) => setTimeout(r, 300));
    download(await toBlob(makeCanvas(buf, rect, s * 2)), `${name}@2x.png`);
    toast(`saved ${name}.png and ${name}@2x.png`);
  });

  $('#x-layers').addEventListener('click', async () => {
    const list = doc.layers.filter((L) => L.visible && L.data.some((v) => v));
    if (!list.length) return toast('nothing drawn yet');
    // every layer is cut to the same rectangle, so they still line up when laid on each other
    const rect = exportRect();
    const name = safe(S.exp.name);
    for (const L of list) {
      download(await toBlob(makeCanvas(L.data, rect, S.exp.scale)), `${name}-${safe(L.name)}.png`);
      await new Promise((r) => setTimeout(r, 300));
    }
    toast(`saved ${list.length} layer${list.length > 1 ? 's' : ''}, all the same size`);
  });

  $('#x-copy').addEventListener('click', async () => {
    if (isEmpty()) return toast('nothing drawn yet');
    try {
      const blob = await toBlob(makeCanvas(flatten(), exportRect(), S.exp.scale));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('copied to the clipboard');
    } catch {
      toast("this browser wouldn't copy it — save the png instead");
    }
  });

  $('#x-name').addEventListener('input', (e) => {
    S.exp.name = e.target.value;
    savePrefs();
  });
  $('#x-scale').addEventListener('input', (e) => {
    S.exp.scale = +e.target.value;
    e.target.nextElementSibling.textContent = `${S.exp.scale}×`;
    exportReadout();
    savePrefs();
  });
  $('#x-trim').addEventListener('change', (e) => {
    S.exp.trim = e.target.checked;
    exportReadout();
    savePrefs();
  });
  $('#x-pad').addEventListener('input', (e) => {
    S.exp.pad = clamp(Math.round(+e.target.value || 0), 0, 200);
    exportReadout();
    savePrefs();
  });
  $('#x-bg').addEventListener('change', (e) => {
    S.exp.bg = e.target.checked;
    savePrefs();
  });

  let readoutTimer = 0;
  function scheduleExportReadout() {
    clearTimeout(readoutTimer);
    readoutTimer = setTimeout(exportReadout, 200);
  }
  function exportReadout() {
    const r = exportRect();
    const s = S.exp.scale;
    $('#x-size').textContent = `→ ${r.w * s} × ${r.h * s} px` + (s > 1 ? `  (${r.w} × ${r.h} art px)` : '');
  }

  // ---------- projects ----------

  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(str) {
    const s = atob(str);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  async function packData(u32) {
    const bytes = new Uint8Array(u32.buffer, u32.byteOffset, u32.byteLength);
    if ('CompressionStream' in window) {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
      return 'z:' + b64(new Uint8Array(await new Response(stream).arrayBuffer()));
    }
    return 'r:' + b64(bytes);
  }
  async function unpackData(str, n) {
    let bytes = unb64(str.slice(2));
    if (str.startsWith('z:')) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    const out = new Uint32Array(n);
    out.set(new Uint32Array(bytes.buffer, 0, Math.min(n, bytes.byteLength >> 2)));
    return out;
  }

  async function encodeDoc() {
    return {
      app: 'grain-asset-maker',
      version: 2,
      fine: FINE, // art px per garden px (version 1 sheets had 1)
      w: doc.w,
      h: doc.h,
      active: doc.active,
      bg: S.bg,
      name: S.exp.name,
      layers: await Promise.all(doc.layers.map(async (L) => ({ name: L.name, visible: L.visible, data: await packData(L.data) }))),
    };
  }
  async function decodeDoc(j) {
    if (!j || j.app !== 'grain-asset-maker' || !Array.isArray(j.layers) || !j.layers.length) throw new Error('not a project');
    let w = clamp(j.w | 0, 4, 2048);
    let h = clamp(j.h | 0, 4, 2048);
    const layers = [];
    for (const l of j.layers) layers.push({ id: nextId++, name: String(l.name || 'layer'), visible: l.visible !== false, data: await unpackData(l.data, w * h) });
    // a sheet from before the flowers' grain: every px becomes FINE × FINE, so it looks just the same
    const k = Math.round(FINE / (j.fine || 1));
    if (k > 1 && w * k <= 2048 && h * k <= 2048) {
      for (const L of layers) L.data = blowUp(L.data, w, h, k);
      w *= k;
      h *= k;
    }
    return { w, h, active: clamp(j.active | 0, 0, layers.length - 1), layers, bg: j.bg, name: j.name };
  }
  function blowUp(d, w, h, k) {
    const W = w * k;
    const out = new Uint32Array(W * h * k);
    for (let y = 0; y < h * k; y++) {
      const row = ((y / k) | 0) * w;
      for (let x = 0; x < W; x++) out[y * W + x] = d[row + ((x / k) | 0)];
    }
    return out;
  }
  function openDoc(d, { history = true } = {}) {
    if (history) pushDoc();
    setSize(d.w, d.h);
    doc.layers = d.layers;
    doc.active = d.active;
    if (d.bg !== undefined) setBg(d.bg);
    if (d.name) {
      S.exp.name = d.name;
      $('#x-name').value = d.name;
    }
    fit();
    changed(true);
  }

  $('#p-save').addEventListener('click', async () => {
    const j = await encodeDoc();
    download(new Blob([JSON.stringify(j)], { type: 'application/json' }), `${safe(S.exp.name)}.grain.json`);
    toast('project saved — open it again here to keep drawing');
  });
  $('#p-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      openDoc(await decodeDoc(JSON.parse(await f.text())));
      toast(`opened ${f.name}`);
    } catch {
      toast("that isn't a grain asset maker project");
    }
  });

  // the drawing is kept in this browser as you go, so a reload doesn't lose it
  let autosaveTimer = 0;
  let warnedFull = false;
  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(async () => {
      try {
        const ok = save('doc', JSON.stringify(await encodeDoc()));
        if (!ok && !warnedFull) {
          warnedFull = true;
          toast('too big to keep in this browser — use save project');
        }
      } catch {}
    }, 800);
  }

  // ---------- start ----------

  function syncAll() {
    setTool(S.tool);
    setMirror(S.mirror);
    syncBrushUI();
    syncSliders(HAND_FIELDS, S.hand);
    $('#s-loopfill').checked = S.hand.loopFill;
    $('#s-bloboutline').checked = S.hand.blobOutline;
    renderSwatches();
    setColor(S.color, false);
    $('#c-random').checked = S.randomColor;
    $('#k-scale').checked = S.stretch;
    syncAnchor();
    setBg(S.bg);
    $('#x-name').value = S.exp.name;
    $('#x-scale').value = S.exp.scale;
    $('#x-scale').nextElementSibling.textContent = `${S.exp.scale}×`;
    $('#x-trim').checked = S.exp.trim;
    $('#x-pad').value = S.exp.pad;
    $('#x-bg').checked = S.exp.bg;
    const keptRef = read('ref');
    if (keptRef) ref.src = keptRef;
    setRef({});
  }

  async function boot() {
    loadPrefs();
    syncAll();
    let restored = false;
    try {
      const saved = read('doc');
      if (saved) {
        openDoc(await decodeDoc(JSON.parse(saved)), { history: false });
        restored = true;
      }
    } catch {}
    if (!restored) {
      // a fresh sheet is the whole garden, as this window shows it
      setSize(...DEFAULT_SIZE);
      doc.layers = [newLayer('layer 1')];
      doc.active = 0;
      fit();
      changed(true);
    }
    syncHistory();
    exportReadout();
  }

  let resizeTimer = 0;
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      syncScreens();
      $('#k-w').dispatchEvent(new Event('input')); // re-match the size to a preset
      if (Math.abs(window.innerWidth - lastWidth) > 40) fit();
      lastWidth = window.innerWidth;
    }, 150);
  });

  boot();
})();
