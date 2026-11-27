// The garden's spray brush and its "hand", on RGBA pixel buffers of any size.
// Ported from CC_Grain_Garden (js/brush.js, js/noise.js, tools/make-assets.mjs):
// specks are scattered with a gaussian falloff, so a stroke gets a dense core
// and a speckled fringe, and every line is pushed about by a hand so it bows,
// trembles and runs on a little past where it meant to stop.
//
// A buffer is a Uint32Array of w*h packed colours (0 = empty). Paint is always
// fully opaque: that's what keeps the grain hard when it's scaled up.

(function (G) {
  const TAU = Math.PI * 2;

  G.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  G.randomSeed = () => (Math.random() * 2 ** 32) >>> 0;

  function gauss(rand) {
    let u = 0;
    let v = 0;
    while (u === 0) u = rand();
    while (v === 0) v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  // ---------- colours ----------

  // #rrggbb → the 32-bit value ImageData wants on a little-endian machine (ABGR)
  G.pack = function (hex) {
    const n = parseInt(hex.slice(1, 7), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  };
  G.unpack = function (v) {
    const r = v & 255;
    const g = (v >>> 8) & 255;
    const b = (v >>> 16) & 255;
    return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
  };

  // ---------- the spray ----------

  // brush: { density, spread, amount, range }
  //   spread  how wide the dense core is, as a multiple of the radius (garden: 0.42)
  //   amount  share of specks that stray out of the core (0..0.9)
  //   range   how far the strays travel, as a multiple of the radius
  //   density how many specks, relative to the garden's brush
  // More fringe adds specks rather than taking them from the core, so the core
  // stays as dense — as in the garden.
  G.stamp = function (buf, w, h, cx, cy, r, value, rand, b) {
    const amount = Math.min(0.9, Math.max(0, b.amount));
    const count = Math.ceil(((r * r * 1.7 * b.density + 2) * 0.95) / (1 - amount));
    const core = r * b.spread;
    const far = r * b.range;
    for (let i = 0; i < count; i++) {
      const spread = rand() < amount ? far : core;
      const x = Math.round(cx + gauss(rand) * spread);
      const y = Math.round(cy + gauss(rand) * spread);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      buf[y * w + x] = value;
    }
  };

  G.line = function (buf, w, h, x0, y0, x1, y1, r, value, rand, b, r1 = r) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(dist / Math.max(0.6, Math.min(r, r1) * 0.3)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      G.stamp(buf, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r + (r1 - r) * t, value, rand, b);
    }
  };

  // ---------- a hand ----------

  // Smooth random wandering between -1 and 1 over t = 0..1, turning about
  // `bends` times: a hand drifts slowly and trembles a little, it doesn't jitter.
  G.drift = function (rand, bends = 2) {
    const n = Math.max(1, Math.round(bends));
    const k = Array.from({ length: n + 3 }, () => rand() * 2 - 1);
    return (t) => {
      const x = 1 + Math.min(1, Math.max(0, t)) * n;
      const i = Math.min(n, Math.floor(x));
      const f = x - i;
      const [p0, p1, p2, p3] = [k[i - 1], k[i], k[i + 1], k[i + 2]];
      return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
    };
  };

  // Endless smooth wandering along a distance, for freehand strokes whose
  // length isn't known ahead: -1..1, turning about every `period` px.
  G.wander = function (rand, period = 22) {
    const lattice = [];
    const at = (i) => {
      while (lattice.length <= i) lattice.push(rand() * 2 - 1);
      return lattice[i];
    };
    return (s) => {
      const x = Math.max(0, s) / period;
      const i = Math.floor(x);
      let f = x - i;
      f = f * f * (3 - 2 * f);
      return at(i) + (at(i + 1) - at(i)) * f;
    };
  };

  // A soft curve through the points (Catmull-Rom), n + 1 samples.
  function spline(pts, n) {
    if (pts.length < 2) return pts.map((p) => [...p]);
    const out = [];
    for (let i = 0; i <= n; i++) {
      const k = (i / n) * (pts.length - 1);
      const a = Math.min(pts.length - 2, Math.floor(k));
      const f = k - a;
      const p0 = pts[Math.max(0, a - 1)];
      const p1 = pts[a];
      const p2 = pts[a + 1];
      const p3 = pts[Math.min(pts.length - 1, a + 2)];
      const cr = (q0, q1, q2, q3) =>
        0.5 * (2 * q1 + (q2 - q0) * f + (2 * q0 - 5 * q1 + 4 * q2 - q3) * f * f + (3 * q1 - q0 - 3 * q2 + q3) * f * f * f);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
    return out;
  }

  const lengthOf = (pts) => pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

  // A line drawn by hand through the given points: it bows to one side and
  // back, trembles, and sometimes runs on a bit past where it meant to stop.
  G.hand = function (pts, rand, { bow = 1.6, tremble = 0.45, over = 0 } = {}) {
    pts = pts.map((p) => [...p]);
    if (over && pts.length > 1) {
      const run = (a, b, k) => [a[0] + (a[0] - b[0]) * k, a[1] + (a[1] - b[1]) * k];
      const [a, b] = [pts[0], pts[1]];
      const [y, z] = [pts[pts.length - 1], pts[pts.length - 2]];
      pts[0] = run(a, b, (over * rand()) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1));
      pts[pts.length - 1] = run(y, z, (over * rand()) / (Math.hypot(y[0] - z[0], y[1] - z[1]) || 1));
    }
    const len = lengthOf(pts);
    const n = Math.max(10, Math.round(len / 1.3));
    const base = spline(pts, n);
    const swerve = G.drift(rand, 1 + rand() * 2.5);
    const shake = G.drift(rand, Math.max(3, len / 7));
    return base.map(([x, y], i) => {
      const a = base[Math.max(0, i - 1)];
      const b = base[Math.min(n, i + 1)];
      const tx = b[0] - a[0];
      const ty = b[1] - a[1];
      const l = Math.hypot(tx, ty) || 1;
      const t = i / n;
      const o = swerve(t) * bow * Math.sin(Math.PI * t) + shake(t) * tremble;
      return [x - (ty / l) * o, y + (tx / l) * o];
    });
  };

  // An ellipse as a hand draws one: it starts anywhere, goes lumpy where the
  // hand drifts and carries on past where it started (`over`, in radians).
  G.handLoop = function (cx, cy, rx, ry, rot, rand, { lump = 0.1, over = 0.5, tremble = 0.4, bends = 3 } = {}) {
    const radius = (th) => (rx * ry) / (Math.hypot(ry * Math.cos(th), rx * Math.sin(th)) || 1);
    const start = rand() * TAU;
    const sweep = TAU + over * (0.4 + 0.6 * rand());
    const swell = G.drift(rand, bends);
    const size = rx + ry;
    const n = Math.max(24, Math.round((size * sweep) / 2.4));
    const shake = G.drift(rand, Math.max(4, (size * sweep) / 14));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const th = start + t * sweep;
      const r = radius(th) * (1 + lump * swell(t)) + shake(t) * tremble;
      pts.push([cx + Math.cos(th + rot) * r, cy + Math.sin(th + rot) * r]);
    }
    return pts;
  };

  // Spray along a path. The hand presses harder and lighter as it goes and
  // lifts a little at the ends (make-assets' Sheet.draw).
  G.stroke = function (buf, w, h, pts, r, value, rand, b, { press = 0.2, ends = 0.18 } = {}) {
    if (!pts.length) return;
    if (pts.length === 1) return G.stamp(buf, w, h, pts[0][0], pts[0][1], r, value, rand, b);
    const p = G.drift(rand, 2 + rand() * 3);
    const n = pts.length - 1;
    const rad = (t) => Math.max(0.6, r * (1 + press * p(t)) * (1 - ends + ends * Math.min(1, t * 8, (1 - t) * 8)));
    let prev = rad(0);
    for (let i = 1; i <= n; i++) {
      const rr = rad(i / n);
      G.line(buf, w, h, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], prev, value, rand, b, rr);
      prev = rr;
    }
  };

  G.inside = function (poly, x, y) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };

  // Spray the inside of an outline solid (the outline closes itself).
  G.fill = function (buf, w, h, poly, r, value, rand, b) {
    if (poly.length < 3) return;
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const step = Math.max(0.8, r * 0.6);
    const y0 = Math.max(-r, Math.min(...ys));
    const y1 = Math.min(h + r, Math.max(...ys));
    const x0 = Math.max(-r, Math.min(...xs));
    const x1 = Math.min(w + r, Math.max(...xs));
    for (let y = y0; y <= y1; y += step) {
      for (let x = x0; x <= x1; x += step) {
        if (G.inside(poly, x, y)) G.stamp(buf, w, h, x, y, r * 0.75, value, rand, b);
      }
    }
  };
})((window.Grain = {}));
