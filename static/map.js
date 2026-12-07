// The diagram: your box at the centre, the ways out as spokes on three distance rings.
// The box is drawn as photocopied grime; every route out is clean line work. Spoke length is the route's real
// distance from your core (1 - cosine in QM's artist space); "towards a flavour" spokes leave in that flavour's
// direction on QM's map; uncharted combinations sit outside the rings, dashed. Renders are ticks on the selected
// spoke. QM's own map of 36k artists stays as a small inset.
// Every colour, face and size comes from the CSS variables at the top of web/style.css.

const T = {};
function readTokens() {
  const s = getComputedStyle(document.documentElement), v = n => s.getPropertyValue(n).trim();
  Object.assign(T, {
    paper: v('--paper'), ink: v('--ink'), inkMute: v('--ink-mute'), ring: v('--ring'), acid: v('--acid'),
    k: { near: v('--k-near'), step: v('--k-step'), far: v('--k-far'), bridge: v('--k-flavour'), uncharted: v('--k-uncharted') },
    display: v('--font-display'), mono: v('--font-mono'),
    label: +v('--map-label') || 17, labelSel: +v('--map-label-sel') || 24, micro: +v('--map-micro') || 11, core: +v('--map-core') || 22,
  });
}
function alpha(col, a) {  // '#rrggbb' plus alpha -> rgba(); canvas can't add alpha to a CSS variable's colour
  let h = col.replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
// deterministic noise, so the grime is the same on every redraw
function hash(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, f = t => t * t * (3 - 2 * t);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * f(xf) + (c - a) * f(yf) + (a - b - c + d) * f(xf) * f(yf);
}
const easeOut = t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------ route vocabulary (shared with app.js)
const LETTER = { near: 'N', step: 'S', far: 'F', bridge: 'T', uncharted: 'U', place: 'P', corner: 'C', edge: 'E', cousin: 'K' };
export const KIND_NAME = { near: 'next door', step: 'a step out', far: 'far out', bridge: 'towards a flavour', uncharted: 'uncharted',
                           place: 'a place', corner: 'far corner', edge: 'the edge', cousin: 'chord cousin' };
// Short codes keyed between the bill and the diagram: N1, N2, S1, T1, U1...
export function routeCodes(routes) {
  const n = {}, out = new Map();
  for (const r of routes) { const l = LETTER[r.type] || 'R'; n[l] = (n[l] || 0) + 1; out.set(r.id, l + n[l]); }
  return out;
}
// The ink a route is drawn in: its own kind, or for the older kinds the band its distance falls in
function inkKind(r, bands) {
  if (T.k[r.type]) return r.type;
  if (r.distance == null) return 'uncharted';
  return r.distance <= (bands.near ?? 0) ? 'near' : r.distance <= (bands.step ?? 0) ? 'step' : 'far';
}
export function sceneName(r) { return r.title.includes(': ') ? r.title.split(': ').slice(1).join(': ') : r.title; }

export class MapView {
  constructor(canvas, tip) {
    readTokens();
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.tip = tip;
    this.layers = {}; this.pts = null; this.pick = () => {}; this.hits = []; this.grow = 1;
    this.dpr = window.devicePixelRatio || 1;
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.fonts?.ready.then(() => { this.grime = null; this.draw(); });
    this.bind();
  }
  onPick(cb) { this.pick = cb; }
  focus() {}  // the diagram is always centred on your box; kept so callers need not change

  resize() {
    const r = this.c.getBoundingClientRect();
    this.w = r.width; this.h = r.height;
    this.c.width = Math.round(r.width * this.dpr); this.c.height = Math.round(r.height * this.dpr);
    this.grime = null; this.inset = null; this.layout(); this.draw();
  }
  setPoints(p) { this.pts = p; this.inset = null; this.draw(); }
  // mode 'box' shows only your box and its flavours (moment 01); 'routes' adds the ways out
  set(layers) {
    const prev = this.layers;
    this.layers = { mode: 'routes', ...this.layers, ...layers };
    const L = this.layers;
    if ('routes' in layers || 'box' in layers) this.layout();
    const routesIn = L.mode === 'routes' && (prev.mode !== 'routes' || ('routes' in layers && layers.routes !== prev.routes));
    if (routesIn) this.animate('all');
    else if ('selected' in layers && layers.selected && layers.selected !== prev.selected) this.animate('sel');
    else this.draw();
  }
  // Spokes grow out of the box one after another; a newly selected spoke grows on its own.
  animate(what) {
    cancelAnimationFrame(this.raf);
    if (reduceMotion()) { this.grow = 1; this.stagger = null; this.draw(); return; }
    const t0 = performance.now(), dur = 600, gap = what === 'all' ? 55 : 0, n = this.geo ? this.geo.items.length : 0;
    const step = now => {
      const t = now - t0;
      this.grow = easeOut(t / dur);
      this.stagger = what === 'all' ? (i => easeOut((t - i * gap) / dur)) : null;
      this.draw();
      if (t < dur + gap * n) this.raf = requestAnimationFrame(step); else { this.stagger = null; this.grow = 1; this.draw(); }
    };
    this.raf = requestAnimationFrame(step);
  }
  // Areas the labels must stay out of (the headline, the column, the stamp), in canvas pixels
  setKeepOut(rects) { this.keepOut = rects; this.layout(); this.draw(); }

  // ---------------------------------------------------------- layout: angles and radii
  layout() {
    const L = this.layers, routes = L.routes || [], box = L.box;
    this.codes = routeCodes(routes);
    if (!this.w || !box) { this.geo = null; return; }
    const core = (box.centres || []).find(c => c.role === 'core') || { xy: box.xy, anchors: [] };
    const flav = (box.centres || []).filter(c => c.role === 'flavour');
    const ang = xy => Math.atan2(-(xy[1] - core.xy[1]), xy[0] - core.xy[0]) * 180 / Math.PI;  // screen degrees, y down
    // the three rings: the furthest route of each band
    const bands = {};
    for (const r of routes) if (['near', 'step', 'far'].includes(r.type) && r.distance != null) bands[r.type] = Math.max(bands[r.type] ?? 0, r.distance);
    const ds = routes.map(r => r.distance).filter(d => d != null);
    const dMin = Math.min(0.15, ...ds.map(d => d - 0.03)), dMax = Math.max(bands.far ?? 0, ...ds) || 0.6;
    // geometry: leave room for labels at the sides and for the inset
    // the zone the poster leaves free (#mapZone); the rings may bleed off its right edge
    const z = this.zone(), cx = z.x0 + z.w * 0.5, cy = z.y0 + z.h * 0.5;
    const R = Math.max(120, Math.min(z.h / 2 - 30, z.w / 2 + 30));
    const coreR = Math.max(38, Math.min(62, R * 0.16));
    const rIn = coreR + 34, rOut = R - 58;
    const rad = d => rIn + (Math.min(d, dMax) - dMin) / ((dMax - dMin) || 1) * (rOut - rIn);
    // flavours keep their real direction; "towards a flavour" spokes share it
    const flavAngle = {};
    for (const f of flav) flavAngle[f.anchors[0]] = ang(f.xy);
    const items = routes.map(r => ({ r, code: this.codes.get(r.id), kind: inkKind(r, bands),
      pinned: r.type === 'bridge' && flavAngle[r.flavour] != null, a: r.type === 'bridge' && flavAngle[r.flavour] != null ? flavAngle[r.flavour] : ang(r.to || core.xy) }));
    // everything else spreads evenly round the circle in its real order, as far as possible from the pinned spokes
    const pinned = items.filter(i => i.pinned), free = items.filter(i => !i.pinned).sort((a, b) => ((a.a + 360) % 360) - ((b.a + 360) % 360));
    if (free.length) {
      const step = 360 / free.length, gap = a => pinned.length ? Math.min(...pinned.map(p => { const d = Math.abs(((a - p.a) % 360 + 540) % 360 - 180); return d; })) : 180;
      let best = 0, bestScore = -1;
      for (let off = 0; off < step; off += 1) { const sc = Math.min(...free.map((_, i) => gap(off + i * step))); if (sc > bestScore) { bestScore = sc; best = off; } }
      free.forEach((it, i) => { it.a = best + i * step; });
    }
    for (const it of items) it.len = it.r.type === 'uncharted' || it.r.distance == null ? R : rad(it.r.distance);
    const flavours = flav.map(f => ({ name: f.anchors[0] || 'flavour', a: ang(f.xy), d: f.distance,
      len: f.distance == null ? rIn : f.distance > dMax ? R : rad(f.distance) }));  // past the rings: at the edge
    const rings = [['next door', bands.near], ['a step out', bands.step], ['far out', bands.far]].filter(x => x[1] != null).map(([n, d]) => ({ n, d, r: rad(d) }));
    // ring labels go in the widest empty sector
    const angs = [...items.map(i => i.a), ...flavours.map(f => f.a)].map(a => (a % 360 + 360) % 360).sort((a, b) => a - b);
    let ga = -90;
    if (angs.length) { let g = -1; angs.forEach((a, i) => { const nx = i + 1 < angs.length ? angs[i + 1] : angs[0] + 360; if (nx - a > g) { g = nx - a; ga = a + g / 2; } }); }
    this.geo = { cx, cy, R, coreR, rings, items, flavours, ringAngle: ga, core };
  }

  zone() {
    const el = document.getElementById('mapZone'), c = this.c.getBoundingClientRect();
    if (!el) return { x0: 0, y0: 0, w: this.w, h: this.h };
    const r = el.getBoundingClientRect();
    return { x0: r.left - c.left, y0: r.top - c.top, w: r.width, h: r.height };
  }

  // ---------------------------------------------------------- interaction
  bind() {
    this.c.addEventListener('pointermove', e => this.hover(e.offsetX, e.offsetY));
    this.c.addEventListener('pointerleave', () => { this.tip.style.display = 'none'; this.c.style.cursor = ''; this.hoverId = null; this.draw(); });
    this.c.addEventListener('click', e => { const h = this.hitAt(e.offsetX, e.offsetY); if (h) this.pick(h.id); });
  }
  hitAt(x, y) { return this.hits.find(h => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) || null; }
  hover(x, y) {
    const h = this.hitAt(x, y);
    this.c.style.cursor = h ? 'pointer' : '';
    if ((h && h.id) !== this.hoverId) { this.hoverId = h && h.id; this.draw(); }
    if (!h) { this.tip.style.display = 'none'; return; }
    const r = (this.layers.routes || []).find(q => q.id === h.id);
    this.tip.innerHTML = `<b>${esc(sceneName(r))}</b><span>${esc(this.codes.get(r.id))} · ${esc(KIND_NAME[r.type] || r.type)}${r.distance != null ? ` · distance ${r.distance}` : ''}</span>${esc(r.artists.slice(0, 3).map(a => a.name).join(', '))}`;
    this.tip.style.display = 'block';
    const tw = this.tip.offsetWidth;
    this.tip.style.left = Math.min(x + 14, this.w - tw - 8) + 'px'; this.tip.style.top = (y + 12) + 'px';
  }

  // ---------------------------------------------------------- drawing
  font(size, weight = 700, family = T.display, stretch = 'normal') { const g = this.ctx; g.font = `${weight} ${size}px ${family}`; g.fontStretch = stretch; }
  draw() {
    const g = this.ctx; if (!this.w) return;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = T.paper; g.fillRect(0, 0, this.w, this.h);
    this.hits = []; this.youBox = null;
    this.drawInset();
    const G = this.geo;
    if (!G) {
      this.font(T.micro, 500, T.mono); g.fillStyle = T.inkMute; g.textAlign = 'center';
      const z = this.zone(); g.fillText('PLACE YOURSELF TO SEE YOUR BOX AND THE WAYS OUT', z.x0 + z.w / 2, z.y0 + z.h / 2); g.textAlign = 'left';
      return;
    }
    const { cx, cy, coreR } = G, sel = this.layers.selected;
    const P = (r, a) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)];

    // rings, with a fine scale
    for (const ring of G.rings) {
      g.strokeStyle = T.ring; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, ring.r, 0, Math.PI * 2); g.stroke();
      for (let t = 0; t < 360; t += 10) {
        const [x1, y1] = P(ring.r, t), [x2, y2] = P(ring.r + (t % 30 ? 3 : 7), t);
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
    }

    // spokes: the selected one last, at full weight
    const order = [...G.items].sort((a, b) => (a.r.id === sel) - (b.r.id === sel));
    const showRoutes = this.layers.mode !== 'box';
    for (const it of showRoutes ? order : []) {
      const isSel = it.r.id === sel, hov = it.r.id === this.hoverId, col = T.k[it.kind], dim = sel && !isSel && !hov;
      const gi = this.stagger ? Math.max(0, this.stagger(G.items.indexOf(it))) : isSel ? this.grow : 1;
      if (gi <= 0.01) continue;
      const [x1, y1] = P(coreR + 6, it.a), [x2, y2] = P(coreR + (it.len - coreR) * gi, it.a);
      g.lineCap = 'butt';
      g.setLineDash(it.r.type === 'uncharted' ? [12, 8] : it.kind === 'bridge' ? [2, 6] : []);
      if (isSel) this.leaveGrime(x1, y1, x2, y2, col, 12);
      else { g.strokeStyle = dim ? alpha(col, 0.35) : col; g.lineWidth = hov ? 7 : 5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
      g.setLineDash([]);
      this.picto(it.kind, x2, y2, isSel ? 24 : 15, dim ? alpha(col, 0.5) : col);
      this.hits.push({ id: it.r.id, x0: x2 - 16, x1: x2 + 16, y0: y2 - 16, y1: y2 + 16 });
      if (isSel) this.drawRenders(it, P);
    }
    // flavours: small marks at their real distance and direction
    for (const f of G.flavours) {
      const [fx, fy] = P(f.len, f.a);
      if (!showRoutes) {  // your box: a dotted thread from the core to each flavour
        const [x1, y1] = P(coreR + 8, f.a); g.strokeStyle = T.k.bridge; g.lineWidth = 3; g.setLineDash([2, 6]);
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(fx, fy); g.stroke(); g.setLineDash([]);
      }
      this.picto('bridge', fx, fy, showRoutes ? 13 : 18, T.k.bridge);
    }
    this.drawCore(cx, cy, coreR);
    this.drawLabels(P);
  }

  // Labels are laid out together, the selected route first, so it always sits at the end of its own spoke.
  drawLabels(P) {
    const g = this.ctx, G = this.geo, sel = this.layers.selected, { cx, cy, coreR } = G;
    const placed = [{ x0: cx - coreR - 8, x1: cx + coreR + 8, y0: cy - coreR - 8, y1: cy + coreR + 8 }, ...(this.keepOut || [])];
    if (this.insetBox) placed.push(this.insetBox);
    if (this.youBox) placed.push(this.youBox);
    // the selected spoke (the path you walk) and every spoke's end mark stay clear of labels
    if (this.layers.mode !== 'box') for (const it of G.items) {
      const [ex, ey] = P(it.len, it.a); placed.push({ x0: ex - 9, x1: ex + 9, y0: ey - 9, y1: ey + 9 });
      if (it.r.id === sel) for (let r = coreR + 20; r < it.len; r += 12) { const [x, y] = P(r, it.a); placed.push({ x0: x - 7, x1: x + 7, y0: y - 7, y1: y + 7 }); }
    }
    // a label stays near the diagram: its nearest point within 1.3 outer radii of the centre
    const reach = G.R * 1.3;
    const near = b => Math.hypot(Math.max(b.x0 - cx, 0, cx - b.x1), Math.max(b.y0 - cy, 0, cy - b.y1)) <= reach;
    const free = b => near(b) && !placed.some(p => b.x0 < p.x1 + 6 && b.x1 > p.x0 - 6 && b.y0 < p.y1 + 3 && b.y1 > p.y0 - 3);
    const clash = b => placed.reduce((s, p) => s + Math.max(0, Math.min(b.x1, p.x1) - Math.max(b.x0, p.x0)) * Math.max(0, Math.min(b.y1, p.y1) - Math.max(b.y0, p.y0)), 0);
    const alignFor = a => { const c = Math.cos(a * Math.PI / 180); return c > 0.3 ? 'left' : c < -0.3 ? 'right' : 'center'; };
    // push a w x h box outward along its angle until it is clear (else take the spot that overlaps least;
    // with optional, give up instead and return null)
    const place = (a, r0, w, h, optional = false) => {
      const align = alignFor(a); let box;
      let first = null, firstC = Infinity;
      search: for (const dy of [0, -0.6, 0.6, -1.2, 1.2, -1.8, 1.8]) for (let k = 0, r = r0; k < 20; k++, r += 9) {
        const [lx, ly] = P(r, a), x0 = Math.max(6, Math.min(align === 'left' ? lx : align === 'right' ? lx - w : lx - w / 2, this.w - w - 6));
        const sn = Math.sin(a * Math.PI / 180), y0c = (align === 'center' ? (sn > 0 ? ly : ly - h) : ly - h / 2) + dy * h;
        box = { x0, x1: x0 + w, y0: Math.max(4, Math.min(y0c, this.h - h - 4)), align }; box.y1 = box.y0 + h;
        if (free(box)) break search;
        const c = clash(box) + k * 2 + (near(box) ? 0 : 1e6); if (c < firstC) { first = box; firstC = c; }
        box = null;
      }
      if (!box && optional) return null;
      box ??= first; placed.push(box); return box;
    };
    const halo = (text, x, y) => { g.lineJoin = 'round'; g.strokeStyle = T.paper; g.lineWidth = 5; g.strokeText(text, x, y); g.fillText(text, x, y); };
    const items = this.layers.mode === 'box' ? [] : [...G.items].sort((a, b) => (b.r.id === sel) - (a.r.id === sel) || a.len - b.len)
      .filter(it => !this.stagger || this.stagger(G.items.indexOf(it)) > 0.7);
    for (const it of items) {
      const isSel = it.r.id === sel, dim = sel && !isSel && it.r.id !== this.hoverId, size = isSel ? T.labelSel : T.label;
      const stretch = isSel ? 'expanded' : 'normal', weight = isSel ? 900 : 700;
      // the scene name, wrapped onto two lines when it would run too wide
      this.font(size, weight, T.display, stretch);
      let lines = [sceneName(it.r).toUpperCase()];
      const maxW = isSel ? 360 : 210;
      if (g.measureText(lines[0]).width > maxW) {
        const words = lines[0].split(' '); let best = null;
        for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), m = Math.max(g.measureText(a).width, g.measureText(b).width); if (!best || m < best.m) best = { m, l: [a, b] }; }
        if (best) lines = best.l;
      }
      const wScene = Math.max(...lines.map(l => g.measureText(l).width));
      this.font(T.micro, 500, T.mono);
      const meta = `${it.code} / d ${it.r.distance != null ? it.r.distance.toFixed(2) : '?'}`;
      const w = Math.max(wScene, g.measureText(meta).width), lh = size + 2, h = T.micro + 6 + lines.length * lh;
      const box = place(it.a, it.len + 20, w, h, !isSel);   // no clean spot: the list and the tooltip name it
      if (!box) continue;
      const tx = box.align === 'left' ? box.x0 : box.align === 'right' ? box.x1 : (box.x0 + box.x1) / 2;
      g.textAlign = box.align; g.globalAlpha = dim ? 0.6 : 1;
      if (isSel) { g.fillStyle = T.acid; g.fillRect(box.x0 - 7, box.y0 + T.micro + 3, w + 14, lines.length * lh + 6); }
      this.font(T.micro, 500, T.mono); g.fillStyle = T.inkMute; halo(meta, tx, box.y0 + T.micro);
      this.font(size, weight, T.display, stretch); g.fillStyle = T.ink;
      lines.forEach((l, i) => isSel ? g.fillText(l, tx, box.y0 + T.micro + 4 + (i + 1) * lh - 3) : halo(l, tx, box.y0 + T.micro + 4 + (i + 1) * lh - 3));
      g.globalAlpha = 1;
      this.hits.push({ id: it.r.id, x0: box.x0 - 4, x1: box.x1 + 4, y0: box.y0 - 4, y1: box.y1 + 4 });
    }
    // flavour names, beside their marks
    // (on your box's own moment they are set larger: they are half of what the box is)
    const big = this.layers.mode === 'box';
    if (big) this.font(T.label, 800, T.display, 'semi-expanded'); else this.font(T.micro + 1, 700, T.mono);
    for (const f of G.flavours) {
      const t = (big ? '+ ' : '+') + f.name.toUpperCase(), w = g.measureText(t).width, box = place(f.a, f.len + 14, w, (big ? T.label : T.micro) + 4, !big);
      if (!box) continue;   // on the routes' moments a flavour name with no clean spot is left off
      g.fillStyle = T.ink; g.textAlign = box.align;
      halo(t, box.align === 'left' ? box.x0 : box.align === 'right' ? box.x1 : (box.x0 + box.x1) / 2, box.y1 - 2);
    }
    // ring names sit on their ring, knocked out of it, wherever there is room
    this.font(T.micro, 600, T.mono); g.textAlign = 'center';
    for (const ring of G.rings) {
      const t = `${ring.n.toUpperCase()} ${ring.d.toFixed(2)}`, w = g.measureText(t).width + 10, h = T.micro + 6;
      for (let k = 0; k < 36; k++) {
        const a = G.ringAngle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 9, [x, y] = P(ring.r, a);
        const box = { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
        if (!free(box) && k < 35) continue;
        placed.push(box); g.fillStyle = T.paper; g.fillRect(box.x0, box.y0, w, h);
        g.fillStyle = T.inkMute; g.fillText(t, x, box.y1 - 4); break;
      }
    }
    g.textAlign = 'left';
  }

  // The selected route leaves the grime: its first stretch breaks up like toner, then runs clean.
  leaveGrime(x1, y1, x2, y2, col, w) {
    const g = this.ctx, len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len, dirty = Math.min(70, len * 0.4);
    for (let s = 0; s < dirty; s += 2.5) {
      for (let k = -w / 2; k < w / 2; k += 2.5) {
        if (hash(Math.round(s), Math.round(k + 20), 7) > Math.pow(s / dirty, 0.7)) continue;
        g.fillStyle = col; g.fillRect(x1 + ux * s - uy * k - 1.2, y1 + uy * s + ux * k - 1.2, 2.6, 2.6);
      }
    }
    g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x1 + ux * dirty, y1 + uy * dirty); g.lineTo(x2, y2); g.stroke();
  }

  // Renders along the selected spoke (the path to the other stage). Your untouched sample sits at the core; the blend steps are spaced evenly
  // outward in noise order, the way the blend slider moves through them. Dashed ticks are still rendering.
  drawRenders(it, P) {
    const g = this.ctx, G = this.geo, start = G.coreR + 6, end = it.len - 14;
    const rs = [...(this.layers.renders || [])].sort((p, q) => p.noise - q.noise);
    if (!rs.length) return;
    const at = i => start + (end - start) * (i + 1) / rs.length;   // step i of n, the last one at the spoke's end
    const nx = -Math.sin(it.a * Math.PI / 180), ny = Math.cos(it.a * Math.PI / 180);
    this.font(T.micro - 1, 600, T.mono); g.textAlign = 'center'; g.lineJoin = 'round';
    rs.forEach((r, i) => {
      const [x, y] = P(at(i), it.a), side = i % 2 ? -1 : 1;
      g.strokeStyle = T.ink; g.lineWidth = 3; g.setLineDash(r.done ? [] : [3, 3]);
      g.beginPath(); g.moveTo(x - nx * 14, y - ny * 14); g.lineTo(x + nx * 14, y + ny * 14); g.stroke(); g.setLineDash([]);
      if (!r.label) {   // stations carry names on the scrubber; the walker says where you are
        const lx = x + nx * 26 * side, ly = y + ny * 26 * side + 4;
        g.strokeStyle = T.paper; g.lineWidth = 4; g.strokeText(r.noise.toFixed(2), lx, ly); g.fillStyle = T.ink; g.fillText(r.noise.toFixed(2), lx, ly);
      }
    });
    g.textAlign = 'left';
    const b = this.layers.blend;
    if (b == null) return;
    const i = Math.min(Math.floor(b), rs.length), f = b - i;
    const from = i === 0 ? start : at(i - 1), to = i < rs.length ? at(i) : from;
    const [x, y] = P(from + (to - from) * f, it.a);
    g.save(); g.translate(x, y); g.rotate(it.a * Math.PI / 180);
    g.fillStyle = T.ink; g.fillRect(-10, -10, 20, 20); g.strokeStyle = T.acid; g.lineWidth = 3; g.strokeRect(-10, -10, 20, 20); g.restore();
    // you, walking the path between the stages
    this.font(T.micro, 800, T.mono); g.lineJoin = 'round';
    const at_ = Math.round(b), where = at_ === 0 ? 'HOME' : rs[at_ - 1]?.label, t = where ? `YOU: ${where}` : 'YOU';
    // the core is drawn after the spokes: near home, the label moves out past the grime so it is never covered
    const clear = G.coreR * 1.35 + T.micro + 10, near = Math.hypot(x - G.cx, y - G.cy) < clear;
    const [ax, ay] = near ? P(clear, it.a) : [x, y - 13], tw = g.measureText(t).width, ly = near ? ay + T.micro / 2 : ay;
    // right of the path unless another spoke's end mark is there: then the left
    const hits = x0 => G.items.some(o => { if (o === it) return false; const [ex, ey] = P(o.len, o.a); return ex > x0 - 14 && ex < x0 + tw + 14 && ey > ly - T.micro - 12 && ey < ly + 12; });
    const lx = hits(ax + 15) ? ax - 15 - tw : ax + 15;
    g.strokeStyle = T.ink; g.lineWidth = 6; g.strokeText(t, lx, ly); g.fillStyle = T.acid; g.fillText(t, lx, ly);
    this.youBox = { x0: Math.min(x - 12, lx - 3), x1: Math.max(x + 12, lx + 3 + tw), y0: Math.min(y - 12, ly - T.micro - 2), y1: Math.max(y + 12, ly + 4) };
  }

  // One small pictogram per kind of route, drawn as exact geometry
  picto(kind, x, y, s, col) {
    const g = this.ctx, h = s / 2;
    g.fillStyle = T.paper; g.fillRect(x - h - 2, y - h - 2, s + 4, s + 4);
    g.fillStyle = col; g.strokeStyle = col; g.lineWidth = Math.max(2, s / 9);
    if (kind === 'near') { g.fillRect(x - h, y - h / 2, h - 1, h - 1); g.strokeRect(x + 1.5, y - h / 2 + 0.5, h - 2.5, h - 2.5); }
    else if (kind === 'step') { g.strokeRect(x - h + 1, y - h + 1, h, h); g.beginPath(); g.moveTo(x - h / 3, y - h / 3); g.lineTo(x + h - 1, y + h - 1); g.moveTo(x + h - 1, y + 1); g.lineTo(x + h - 1, y + h - 1); g.lineTo(x + 1, y + h - 1); g.stroke(); }
    else if (kind === 'far') { g.fillRect(x - h, y - h, h * 0.65, h * 0.65); g.strokeRect(x + h * 0.25, y + h * 0.25, h * 0.75 - 1, h * 0.75 - 1); }
    else if (kind === 'bridge') { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-h * 0.62, -h * 0.62, h * 1.24, h * 1.24); g.restore(); }
    else { g.setLineDash([4, 3]); g.strokeRect(x - h + 1, y - h + 1, s - 2, s - 2); g.setLineDash([]); }
  }

  // The box: an ink disc reproduced badly, as if photocopied too many times
  drawCore(cx, cy, r) {
    const g = this.ctx;
    if (!this.grime || this.grime.r !== r) this.grime = { r, img: this.makeGrime(r) };
    const pad = Math.ceil(r * 0.35);
    g.drawImage(this.grime.img, cx - r - pad, cy - r - pad, (r + pad) * 2, (r + pad) * 2);
    this.font(T.core, 900, T.display, 'condensed'); g.fillStyle = T.paper; g.textAlign = 'center';
    g.fillText('YOUR', cx, cy - 2); g.fillText('BOX', cx, cy + T.core - 2);
    g.textAlign = 'left';
  }
  makeGrime(r) {
    const pad = Math.ceil(r * 0.35), S = (r + pad) * 2, d = this.dpr, cv = document.createElement('canvas');
    cv.width = Math.round(S * d); cv.height = Math.round(S * d);
    const g = cv.getContext('2d'); g.scale(d, d);
    const c = S / 2;
    // a ragged disc: the edge eaten and bled by the copier
    g.fillStyle = T.ink; g.beginPath();
    for (let i = 0; i <= 240; i++) {
      const a = i / 240 * Math.PI * 2, rr = r * (1 + 0.05 * (vnoise(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9, 1) - 0.5) + 0.03 * (hash(i, 3, 2) - 0.5));
      i ? g.lineTo(c + rr * Math.cos(a), c + rr * Math.sin(a)) : g.moveTo(c + rr * Math.cos(a), c + rr * Math.sin(a));
    }
    g.closePath(); g.fill();
    // halftone: paper showing through the toner in uneven dots
    g.save(); g.clip(); g.fillStyle = T.paper;
    const step = 4.2;
    for (let y = -step; y < S + step; y += step) for (let x = -step; x < S + step; x += step) {
      const n = vnoise(x / 15, y / 15, 5), dot = Math.max(0, (n - 0.42) * 3.4);
      if (dot > 0.15) { g.beginPath(); g.arc(x + (y / step % 2) * step / 2, y, Math.min(step * 0.55, dot), 0, 7); g.fill(); }
    }
    // copier streaks
    for (let k = 0; k < 3; k++) { const y = c - r * 0.6 + hash(k, 1, 9) * r * 1.2; g.fillRect(0, y, S, 0.9 + hash(k, 2, 9) * 1.2); }
    g.restore();
    // toner scatter outside the disc
    g.fillStyle = T.ink;
    for (let i = 0; i < 260; i++) {
      const a = hash(i, 1, 4) * Math.PI * 2, rr = r * (1.02 + Math.pow(hash(i, 2, 4), 2) * 0.32), s = 0.6 + hash(i, 3, 4) * 1.3;
      g.fillRect(c + rr * Math.cos(a), c + rr * Math.sin(a), s, s);
    }
    return cv;
  }

  // QM's real map, small and faint: where your box and the routes' scenes sit among 36k artists
  drawInset() {
    const g = this.ctx, P = this.pts; this.insetBox = null;
    if (!P) return;
    const s = Math.max(120, Math.min(176, Math.min(this.w, this.h) * 0.2)), x0 = this.w - s - 20, y0 = this.h - s - 86;
    if (!this.inset || this.inset.s !== s) {
      const cv = document.createElement('canvas'), d = this.dpr; cv.width = s * d; cv.height = s * d;
      const q = cv.getContext('2d'); q.scale(d, d); q.fillStyle = alpha(T.ink, 0.22);
      const pc = a => { const v = Float32Array.from(a).sort(); return [v[Math.floor(v.length * 0.04)], v[Math.floor(v.length * 0.96)]]; };
      const [xa, xb] = pc(P.x), [ya, yb] = pc(P.y), span = Math.max(xb - xa, yb - ya) * 1.04, mx = (xa + xb) / 2, my = (ya + yb) / 2;
      const fx = x => (x - mx) / span * s + s / 2, fy = y => s / 2 - (y - my) / span * s;
      for (let i = 0; i < P.x.length; i++) q.fillRect(fx(P.x[i]), fy(P.y[i]), 0.9, 0.9);
      this.inset = { s, img: cv, fx, fy };
    }
    g.drawImage(this.inset.img, x0, y0, s, s);
    const L = this.layers, X = xy => x0 + this.inset.fx(xy[0]), Y = xy => y0 + this.inset.fy(xy[1]);
    if (L.other?.member_xy) { g.fillStyle = T.k.step; for (const q of L.other.member_xy) if (q) g.fillRect(X(q) - 1, Y(q) - 1, 2.4, 2.4); }
    if (L.box?.member_xy) { g.fillStyle = T.ink; for (const q of L.box.member_xy) if (q) g.fillRect(X(q) - 1.2, Y(q) - 1.2, 2.6, 2.6); }
    for (const r of L.routes || []) {
      if (!r.to) continue;
      const sel = r.id === L.selected, it = this.geo?.items.find(i => i.r.id === r.id);
      g.fillStyle = T.k[it?.kind] || T.ink; const z = sel ? 6 : 3.4;
      g.fillRect(X(r.to) - z / 2, Y(r.to) - z / 2, z, z);
      if (sel) { g.strokeStyle = T.ink; g.lineWidth = 1.5; g.strokeRect(X(r.to) - 5, Y(r.to) - 5, 10, 10); }
    }
    if (L.meet) { g.strokeStyle = T.ink; g.lineWidth = 1.5; g.beginPath(); g.arc(X(L.meet), Y(L.meet), 5, 0, 7); g.stroke(); }
    this.font(T.micro - 2, 500, T.mono); g.fillStyle = T.inkMute; g.textAlign = 'right';
    // the credit sits above the inset, away from the bottom edge where labels get pushed
    g.fillText("QM'S ARTIST MAP, 36K ARTISTS", x0 + s, y0 - 18);
    g.fillText('DATA: C4DM, CC BY-NC-SA 4.0', x0 + s, y0 - 6); g.textAlign = 'left';
    const tw = Math.max(g.measureText("QM'S ARTIST MAP, 36K ARTISTS").width, g.measureText('DATA: C4DM, CC BY-NC-SA 4.0').width);
    this.insetBox = { x0: Math.min(x0, x0 + s - tw) - 4, x1: x0 + s, y0: y0 - 30, y1: y0 + s };
  }
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
