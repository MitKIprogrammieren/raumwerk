// Formen einer Skizze: Rechteck, Kreis, Langloch, Vieleck und Linienzug als Strecken, Bögen und Punkte.
export const zahl = (v, sonst = 0) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? n : sonst; };
export const dreh2 = (p, w, c = [0, 0]) => { const s = Math.sin(w), k = Math.cos(w), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * k - y * s, c[1] + x * s + y * k]; };

// Umriss einer Form als Folge von Strecken und Bögen: [{a, b, m?}] (m = Punkt auf dem Bogen)
export function umrissStuecke(f) {
  if (f.art === 'rechteck') {
    const w = zahl(f.w) * Math.PI / 180, c = [zahl(f.x), zahl(f.y)], b = Math.abs(zahl(f.b, 1)) / 2, h = Math.abs(zahl(f.h, 1)) / 2;
    const r = Math.min(Math.max(0, zahl(f.r)), b - 1e-4, h - 1e-4), P = (x, y) => dreh2([c[0] + x, c[1] + y], w, c);
    if (r < 1e-4) { const e = [P(-b, -h), P(b, -h), P(b, h), P(-b, h)]; return e.map((p, i) => ({ a: p, b: e[(i + 1) % 4] })); }
    const s = r * (1 - Math.SQRT1_2), aus = [];
    const st = (a, b2, m) => aus.push(m ? { a, b: b2, m } : { a, b: b2 });
    st(P(-b + r, -h), P(b - r, -h)); st(P(b - r, -h), P(b, -h + r), P(b - s, -h + s)); st(P(b, -h + r), P(b, h - r)); st(P(b, h - r), P(b - r, h), P(b - s, h - s));
    st(P(b - r, h), P(-b + r, h)); st(P(-b + r, h), P(-b, h - r), P(-b + s, h - s)); st(P(-b, h - r), P(-b, -h + r)); st(P(-b, -h + r), P(-b + r, -h), P(-b + s, -h + s));
    return aus.filter(q => Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1]) > 1e-6);
  }
  if (f.art === 'vieleck') {
    const n = Math.max(3, Math.round(zahl(f.n, 6))), r = f.mass === 'sw' ? zahl(f.d, 10) / 2 / Math.cos(Math.PI / n) : zahl(f.d, 10) / 2, w0 = zahl(f.w) * Math.PI / 180;
    const p = Array.from({ length: n }, (_, i) => [zahl(f.x) + r * Math.cos(w0 + i / n * 2 * Math.PI), zahl(f.y) + r * Math.sin(w0 + i / n * 2 * Math.PI)]);
    return p.map((q, i) => ({ a: q, b: p[(i + 1) % n] }));
  }
  if (f.art === 'langloch') {
    const a = [zahl(f.x1), zahl(f.y1)], b = [zahl(f.x2), zahl(f.y2)], r = zahl(f.d, 5) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [-u[1], u[0]], P = (c, s, t) => [c[0] + v[0] * s * r + u[0] * t * r, c[1] + v[1] * s * r + u[1] * t * r];
    return [{ a: P(a, -1, 0), b: P(b, -1, 0) }, { a: P(b, -1, 0), b: P(b, 1, 0), m: P(b, 0, 1) }, { a: P(b, 1, 0), b: P(a, 1, 0) }, { a: P(a, 1, 0), b: P(a, -1, 0), m: P(a, 0, -1) }];
  }
  if (f.art === 'zug') {
    const p = f.p, n = p.length, aus = [];
    for (let i = 0; i < (f.zu ? n : n - 1); i++) { const a = p[i], b = p[(i + 1) % n]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) continue; aus.push(a[2] !== undefined && a[2] !== null ? { a: [a[0], a[1]], b: [b[0], b[1]], m: [a[2], a[3]] } : { a: [a[0], a[1]], b: [b[0], b[1]] }); }
    return aus;
  }
  return [];
}
export function bogenPunkte(a, m, b, n = 16) {
  const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])); if (Math.abs(d) < 1e-9) return [a, b];
  const q = p => p[0] * p[0] + p[1] * p[1];
  const cx = (q(a) * (m[1] - b[1]) + q(m) * (b[1] - a[1]) + q(b) * (a[1] - m[1])) / d, cy = (q(a) * (b[0] - m[0]) + q(m) * (a[0] - b[0]) + q(b) * (m[0] - a[0])) / d;
  const w = p => Math.atan2(p[1] - cy, p[0] - cx), r = Math.hypot(a[0] - cx, a[1] - cy); let w0 = w(a), wm = w(m), w1 = w(b); const T = 2 * Math.PI;
  while (wm < w0) wm += T; while (w1 < w0) w1 += T; if (wm > w1) { w1 -= T; }
  return Array.from({ length: n + 1 }, (_, i) => { const t = w0 + (w1 - w0) * i / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; });
}
export function umrissPunkte(f) {
  if (f.art === 'kreis') { const r = zahl(f.d, 10) / 2; return Array.from({ length: 48 }, (_, i) => [zahl(f.x) + r * Math.cos(i / 48 * 2 * Math.PI), zahl(f.y) + r * Math.sin(i / 48 * 2 * Math.PI)]); }
  const p = []; for (const s of umrissStuecke(f)) { const q = s.m ? bogenPunkte(s.a, s.m, s.b) : [s.a, s.b]; q.pop(); p.push(...q); } return p;
}
export const innerhalb = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const umlauf = poly => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };


// Punkte, an denen der Stift einrastet
export function fangpunkte(f) {
  if (f.art === 'kreis') { const r = zahl(f.d) / 2; return [[f.x, f.y], [f.x + r, f.y], [f.x - r, f.y], [f.x, f.y + r], [f.x, f.y - r]]; }
  if (f.art === 'text' || f.art === 'punkt') return [[f.x, f.y]];
  if (f.art === 'langloch') return [[f.x1, f.y1], [f.x2, f.y2]];
  const p = umrissStuecke({ ...f, r: 0 }), aus = p.flatMap(s => [s.a, s.m || [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]]); if (f.art === 'zug' && !f.zu && p.length) aus.push(p.at(-1).b); if (f.art !== 'zug') aus.push([f.x, f.y]); return aus;
}
export function verschieben(f, dx, dy) { const g = structuredClone(f), r = x => Math.round(x * 1e4) / 1e4; if (g.art === 'zug') for (const p of g.p) { p[0] = r(p[0] + dx); p[1] = r(p[1] + dy); if (p.length > 2 && p[2] !== null) { p[2] = r(p[2] + dx); p[3] = r(p[3] + dy); } } else if (g.art === 'langloch') { g.x1 = r(g.x1 + dx); g.x2 = r(g.x2 + dx); g.y1 = r(g.y1 + dy); g.y2 = r(g.y2 + dy); } else { g.x = r(g.x + dx); g.y = r(g.y + dy); } return g; }
// Offene Linienzüge mit gleichen Enden zu einem zusammenhängen; schließt sich der Kreis, wird eine Fläche daraus
export function verketten(formen) {
  const gl = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4, st = f => umrissStuecke(f), um = l => l.slice().reverse().map(s => ({ a: s.b, b: s.a, ...(s.m ? { m: s.m } : {}) }));
  const zug = (l, f) => { const zu = l.length > 1 && gl(l[0].a, l.at(-1).b), p = l.map(s => s.m ? [...s.a, ...s.m] : [...s.a]); if (!zu) p.push([...l.at(-1).b]); return { ...f, p, zu }; };
  const aus = formen.slice(); let weiter = true;
  while (weiter) { weiter = false; const off = aus.filter(f => f.art === 'zug' && !f.zu && f.p.length > 1); aussen: for (let i = 0; i < off.length; i++) { const a = st(off[i]); if (a.length > 1 && gl(a[0].a, a.at(-1).b)) { aus[aus.indexOf(off[i])] = zug(a, off[i]); weiter = true; break; } for (let j = i + 1; j < off.length; j++) { const b = st(off[j]); let l = null; if (gl(a.at(-1).b, b[0].a)) l = [...a, ...b]; else if (gl(a.at(-1).b, b.at(-1).b)) l = [...a, ...um(b)]; else if (gl(a[0].a, b.at(-1).b)) l = [...b, ...a]; else if (gl(a[0].a, b[0].a)) l = [...um(b), ...a]; if (l) { aus[aus.indexOf(off[i])] = zug(l, off[i]); aus.splice(aus.indexOf(off[j]), 1); weiter = true; break aussen; } } } }
  return aus;
}
