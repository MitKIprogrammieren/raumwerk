// Zeichnen auf einer Ebene: Finger oder Maus, mit Einrasten und Maßen.
import { zahl, umrissPunkte, umrissStuecke, bogenPunkte, fangpunkte, innerhalb, verschieben, verketten } from './formen.js';
const rund = (x, n = 1e3) => Math.round(x * n) / n, hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const text = x => String(rund(x, 100)).replace('.', ',');
const PUNKTE = { linie: 0, bogen: 3, rechteck: 2, kreis: 2, langloch: 2, vieleck: 2, text: 1 };

export class Skizzierer {
  constructor(ansicht, beim) { this.a = ansicht; this.beim = beim; this.formen = []; this.werkzeug = 'rechteck'; }
  start(E, formen, unterlage) { Object.assign(this, { E, formen: structuredClone(formen || []), unterlage, wahl: null, entwurf: null, griff: null, an: true, verlauf: [], vor: [], werkzeug: formen?.length ? 'wahl' : 'rechteck' }); }
  ende() { this.an = false; this.entwurf = null; }
  get px() { return this.a.pxProMm; }
  zu2(x, y) { const p = this.a.aufFlaeche(x, y, this.E.o, this.E.n); if (!p) return null; const d = p.map((v, i) => v - this.E.o[i]), s = a => d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return [s(this.E.x), s(this.E.y)]; }
  S(p) { const E = this.E; return this.a.aufSchirm([0, 1, 2].map(i => E.o[i] + E.x[i] * p[0] + E.y[i] * p[1])); }
  setze(w) { this.werkzeug = w; this.entwurf = null; if (w !== 'wahl') this.wahl = null; this.a.zeichnen(); this.beim.gewaehlt(); }
  merken() { this.verlauf.push(JSON.stringify(this.formen)); this.vor.length = 0; if (this.verlauf.length > 200) this.verlauf.shift(); }
  schritt(von, nach) { if (this.entwurf) { this.entwurf = null; this.a.zeichnen(); return; } if (!von.length) return; nach.push(JSON.stringify(this.formen)); this.formen = JSON.parse(von.pop()); this.wahl = null; this.beim.geaendert(); this.beim.gewaehlt(); }
  undo() { this.schritt(this.verlauf, this.vor); } redo() { this.schritt(this.vor, this.verlauf); }
  geaendert() { this.beim.geaendert(); this.a.zeichnen(); }
  raster() { for (const s of [0.1, 0.5, 1, 2, 5, 10, 20, 50, 100]) if (s * this.px >= 6.5) return s; return 200; }
  // Einrasten: erst auf Punkte, dann in Flucht mit Punkten, sonst auf das Raster
  fangen(p, e, ohne, bezug) {
    const grob = e?.pointerType === 'touch', t = (grob ? 17 : 9) / this.px, K = [[0, 0], ...(this.unterlage?.punkte || []), ...this.formen.flatMap((f, i) => i === ohne ? [] : fangpunkte(f)), ...(this.entwurf?.p || [])]; let b = null, bd = t; this.fang = { linien: [] };
    if (e?.altKey) return p.map(v => rund(v)); for (const k of K) { const d = hyp(k, p); if (d < bd) { bd = d; b = k; } } if (b) { this.fang.punkt = b; return [rund(b[0]), rund(b[1])]; }
    const s = this.raster(), q = p.map(v => rund(Math.round(v / s) * s)), tl = (grob ? 9 : 6) / this.px; if (bezug) K.push(bezug);
    for (const a of [0, 1]) { let bk = null, d0 = tl; for (const k of K) { const d = Math.abs(k[a] - p[a]); if (d < d0) { d0 = d; bk = k; } } if (bk) { q[a] = rund(bk[a]); this.fang.linien.push([bk, a]); } } return q;
  }
  griffe(i = this.wahl) {
    const f = this.formen[i]; if (!f) return []; const r = zahl(f.d) / 2;
    if (f.art === 'kreis') return [{ p: [f.x + r, f.y], zieh: q => ({ ...f, d: rund(2 * hyp(q, [f.x, f.y])) }) }];
    if (f.art === 'rechteck') { const w = zahl(f.w) * Math.PI / 180, c = Math.cos(w), s = Math.sin(w); return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => { const P = (m, n) => [f.x + m * f.b / 2 * c - n * f.h / 2 * s, f.y + m * f.b / 2 * s + n * f.h / 2 * c], fest = P(-a, -b); return { p: P(a, b), zieh: q => { const d = [q[0] - fest[0], q[1] - fest[1]], u = d[0] * c + d[1] * s, v = -d[0] * s + d[1] * c; return { ...f, b: Math.max(0.1, rund(Math.abs(u))), h: Math.max(0.1, rund(Math.abs(v))), x: rund((q[0] + fest[0]) / 2), y: rund((q[1] + fest[1]) / 2) }; } }; }); }
    if (f.art === 'langloch') return [{ p: [f.x1, f.y1], zieh: q => ({ ...f, x1: q[0], y1: q[1] }) }, { p: [f.x2, f.y2], zieh: q => ({ ...f, x2: q[0], y2: q[1] }) }];
    if (f.art === 'vieleck') { const s = umrissStuecke(f)[0].a, k = f.mass === 'sw' ? Math.cos(Math.PI / f.n) : 1; return [{ p: s, zieh: q => ({ ...f, d: Math.max(0.1, rund(2 * hyp(q, [f.x, f.y]) * k)), w: rund(Math.atan2(q[1] - f.y, q[0] - f.x) * 180 / Math.PI) }) }]; }
    if (f.art === 'zug') return f.p.flatMap((p, k) => [{ p: [p[0], p[1]], zieh: q => { const g = structuredClone(f); g.p[k][0] = q[0]; g.p[k][1] = q[1]; return g; } }, ...(p.length > 2 && p[2] != null ? [{ p: [p[2], p[3]], bogen: true, zieh: q => { const g = structuredClone(f); g.p[k][2] = q[0]; g.p[k][3] = q[1]; return g; } }] : [])]); return [];
  }
  treffer(p, e) {
    const t = (e?.pointerType === 'touch' ? 18 : 9) / this.px; let b = null, bd = t; this.formen.forEach((f, i) => { if (f.art === 'text') { const w = String(f.text).length * f.h * 0.42, d = Math.max(Math.abs(p[0] - f.x) - w, Math.abs(p[1] - f.y) - f.h * 0.6, 0); if (d < bd) { bd = d; b = i; } return; } const u = umrissPunkte(f), n = u.length, zu = f.art !== 'zug' || f.zu; for (let k = 0; k < (zu ? n : n - 1); k++) { const a = u[k], c = u[(k + 1) % n], dx = c[0] - a[0], dy = c[1] - a[1], l = dx * dx + dy * dy || 1, s = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)), d = Math.hypot(a[0] + dx * s - p[0], a[1] + dy * s - p[1]); if (d < bd) { bd = d; b = i; } } });
    if (b === null) for (let i = this.formen.length - 1; i >= 0; i--) { const f = this.formen[i]; if (f.art !== 'text' && (f.art !== 'zug' || f.zu) && innerhalb(p, umrissPunkte(f))) { if (b === null || Math.abs(flaeche(f)) < Math.abs(flaeche(this.formen[b]))) b = i; } } return b;
  }
  // ---------- Eingaben: true heißt, die Ansicht bleibt stehen ----------
  runter(x, y, e) {
    const p = this.zu2(x, y); if (!p) return false;
    if (this.werkzeug === 'wahl') {
      if (this.wahl !== null) { const t = (e.pointerType === 'touch' ? 20 : 10) / this.px; const g = this.griffe().find(g => hyp(g.p, p) < t); if (g) { this.zieht = { g, alt: JSON.stringify(this.formen) }; return true; } }
      const i = this.treffer(p, e); if (i === null) return false; if (this.wahl !== i) { this.wahl = i; this.beim.gewaehlt(); } this.zieht = { i, von: this.fangen(p, e, i), roh: p, form: this.formen[i], alt: JSON.stringify(this.formen) }; this.a.zeichnen(); return true;
    }
    const q = this.fangen(p, e, null, this.entwurf?.p.at(-1)); if (!this.entwurf) this.entwurf = { art: this.werkzeug, p: [q], jetzt: q, frisch: true }; else { this.entwurf.jetzt = q; this.entwurf.frisch = false; } this.a.zeichnen(); return true;
  }
  bewegt(x, y, e) {
    const p = this.zu2(x, y); if (!p) return; const z = this.zieht;
    if (z) { z.weit = true; if (z.g) this.formen[this.wahl] = z.g.zieh(this.fangen(p, e, this.wahl)); else { const s = this.raster(), dx = Math.round((p[0] - z.roh[0]) / s) * s, dy = Math.round((p[1] - z.roh[1]) / s) * s; let g = verschieben(z.form, dx, dy); const m = fangpunkte(g), K = [[0, 0], ...(this.unterlage?.punkte || []), ...this.formen.flatMap((f, i) => i === z.i ? [] : fangpunkte(f))]; let b = null, bd = 9 / this.px; for (const a of m) for (const k of K) { const d = hyp(a, k); if (d < bd) { bd = d; b = [a, k]; } } if (b && bd > 1e-6) g = verschieben(g, b[1][0] - b[0][0], b[1][1] - b[0][1]); this.fang = b ? { punkt: b[1], linien: [] } : null; this.formen[z.i] = g; } this.geaendert(); this.beim.gewaehlt(true); return; }
    if (this.entwurf) { this.entwurf.jetzt = this.fangen(p, e, null, this.entwurf.p.at(-1)); this.a.zeichnen(); }
  }
  schweben(x, y, e) { const p = this.zu2(x, y); if (!p || this.werkzeug === 'wahl') return; const q = this.fangen(p, e, null, this.entwurf?.p.at(-1)); if (this.entwurf) this.entwurf.jetzt = q; this.zeiger = q; this.a.zeichnen(); }
  hoch(x, y, e, weit) {
    const z = this.zieht; if (z) { this.zieht = null; this.fang = null; if (z.weit && JSON.stringify(this.formen) !== z.alt) { this.verlauf.push(z.alt); this.vor.length = 0; this.formen = verketten(this.formen); } this.geaendert(); this.beim.gewaehlt(); return; }
    const w = this.entwurf; if (!w) return; const q = w.jetzt, n = PUNKTE[w.art], letzt = w.p.at(-1);
    if (n === 1) return this.fertig(w); if (w.frisch && !weit) { w.frisch = false; return; }
    if (hyp(q, letzt) < 1e-6) { if (w.art === 'linie' && w.p.length > 1 && !weit) this.linieEnde(); return; }
    if (w.art === 'linie') { if (w.p.length > 2 && hyp(q, w.p[0]) < 1e-6) { w.zu = true; return this.fertig(w); } w.p.push(q); w.frisch = false; this.a.zeichnen(); this.beim.gewaehlt(); return; }
    w.p.push(q); w.frisch = false; if (w.p.length >= n) this.fertig(w); else this.a.zeichnen();
  }
  tipp(x, y) { if (this.werkzeug === 'wahl') { this.wahl = null; this.beim.gewaehlt(); this.a.zeichnen(); } }
  abbruch() { this.entwurf?.frisch && (this.entwurf = null); if (this.zieht) { this.formen = JSON.parse(this.zieht.alt); this.zieht = null; } this.a.zeichnen(); }
  linieEnde() { const w = this.entwurf; if (w?.art === 'linie' && w.p.length > 1) this.fertig(w); else this.entwurf = null; this.a.zeichnen(); }
  fertig(w) {
    const [a, b, c] = w.p, d = b && [b[0] - a[0], b[1] - a[1]]; let f = null; this.entwurf = null; this.fang = null;
    if (w.art === 'rechteck' && Math.abs(d[0]) > 1e-3 && Math.abs(d[1]) > 1e-3) f = { art: 'rechteck', x: rund((a[0] + b[0]) / 2), y: rund((a[1] + b[1]) / 2), b: rund(Math.abs(d[0])), h: rund(Math.abs(d[1])), r: 0, w: 0 };
    if (w.art === 'kreis') f = { art: 'kreis', x: a[0], y: a[1], d: rund(2 * hyp(a, b)) }; if (w.art === 'langloch') f = { art: 'langloch', x1: a[0], y1: a[1], x2: b[0], y2: b[1], d: Math.max(1, rund(Math.round(hyp(a, b) / 4))) };
    if (w.art === 'vieleck') f = { art: 'vieleck', x: a[0], y: a[1], n: 6, mass: 'sw', d: rund(2 * hyp(a, b) * Math.cos(Math.PI / 6)), w: rund(Math.atan2(d[1], d[0]) * 180 / Math.PI) };
    if (w.art === 'text') f = { art: 'text', x: a[0], y: a[1], text: 'Text', h: 10, w: 0 };
    if (w.art === 'bogen' && Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-6) f = { art: 'zug', zu: false, p: [[...a, ...c], [...b]] }; if (w.art === 'linie') f = { art: 'zug', zu: !!w.zu, p: w.p.map(p => [...p]) };
    if (!f) { this.a.zeichnen(); return; } this.merken(); this.formen.push(f); const n = this.formen.length; this.formen = verketten(this.formen); this.wahl = Math.min(n, this.formen.length) - 1; if (f.art === 'text') { this.werkzeug = 'wahl'; } this.geaendert(); this.beim.gewaehlt();
  }
  loeschen() { if (this.wahl === null) return; this.merken(); this.formen.splice(this.wahl, 1); this.wahl = null; this.geaendert(); this.beim.gewaehlt(); }
  offen() { return this.formen.filter(f => f.art === 'zug' && !f.zu).length; }

  // ---------- Zeichnung ----------
  zeichnen(c, F) {
    const a = this.a, w = a.w, h = a.h, S = p => this.S(p), m0 = this.zu2(0, 0), m1 = this.zu2(w, h); if (!m0 || !m1) return; const s = this.raster(), x0 = Math.min(m0[0], m1[0]), x1 = Math.max(m0[0], m1[0]), y0 = Math.min(m0[1], m1[1]), y1 = Math.max(m0[1], m1[1]);
    const li = (p, q) => { const A = S(p), B = S(q); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); };
    for (const [k, al] of [[s * (s * this.px < 13 ? 5 : 1), 0.1], [s * 10, 0.2]]) { c.strokeStyle = F.tinte; c.globalAlpha = al; c.lineWidth = 1; c.beginPath(); for (let x = Math.ceil(x0 / k) * k; x <= x1; x += k) li([x, y0], [x, y1]); for (let y = Math.ceil(y0 / k) * k; y <= y1; y += k) li([x0, y], [x1, y]); c.stroke(); } c.globalAlpha = 0.6; c.setLineDash([14, 4, 2, 4]); c.beginPath(); li([x0, 0], [x1, 0]); li([0, y0], [0, y1]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    if (this.unterlage?.linien?.length) { c.strokeStyle = F.tinte; c.globalAlpha = 0.85; c.lineWidth = 1.6; c.beginPath(); for (const [p, q] of this.unterlage.linien) li(p, q); c.stroke(); c.globalAlpha = 1; }
    const pfad = (f, neu = true) => { neu && c.beginPath(); const u = umrissPunkte(f); u.forEach((p, i) => { const q = S(p); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }); if (f.art !== 'zug' || f.zu) c.closePath(); else { const e = S(umrissStuecke(f).at(-1)?.b || f.p[0]); c.lineTo(e[0], e[1]); } };
    c.beginPath(); for (const f of this.formen) if (f.art !== 'text' && (f.art !== 'zug' || f.zu)) pfad(f, false); c.fillStyle = F.akzent; c.globalAlpha = 0.13; c.fill('evenodd'); c.globalAlpha = 1;
    this.formen.forEach((f, i) => { const g = i === this.wahl; c.strokeStyle = c.fillStyle = g ? F.akzent : F.tinte; c.lineWidth = g ? 2.6 : 2; if (f.art === 'text') { const q = S([f.x, f.y]); c.save(); c.translate(q[0], q[1]); c.rotate(-zahl(f.w) * Math.PI / 180); c.font = `600 ${zahl(f.h, 10) / 0.7 * this.px}px "Raumwerk Text", sans-serif`; c.textAlign = 'center'; const m = c.measureText(f.text); c.fillText(f.text, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); c.restore(); } else { pfad(f); c.stroke(); } if (f.art === 'zug' && !f.zu) for (const p of [f.p[0], f.p.at(-1)]) { const q = S(p); c.fillStyle = F.rot; c.beginPath(); c.arc(q[0], q[1], 4, 0, 7); c.fill(); } });
    if (this.wahl !== null && this.formen[this.wahl]) { this.masse(c, F, this.formen[this.wahl]); if (this.werkzeug === 'wahl') for (const g of this.griffe()) { const q = S(g.p); c.fillStyle = F.papier; c.strokeStyle = F.akzent; c.lineWidth = 2; c.beginPath(); g.bogen ? c.arc(q[0], q[1], 6.5, 0, 7) : c.roundRect(q[0] - 6, q[1] - 6, 12, 12, 3.5); c.fill(); c.stroke(); } }
    const e = this.entwurf; if (e) { c.strokeStyle = F.akzent; c.lineWidth = 2.2; const p = [...e.p, e.jetzt], [A, B, C] = p; let f = null; if (e.art === 'rechteck' && B) f = { art: 'rechteck', x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2, b: Math.abs(B[0] - A[0]) || 1e-3, h: Math.abs(B[1] - A[1]) || 1e-3 }; if (e.art === 'kreis' && B) f = { art: 'kreis', x: A[0], y: A[1], d: 2 * hyp(A, B) || 1e-3 }; if (e.art === 'vieleck' && B) f = { art: 'vieleck', x: A[0], y: A[1], n: 6, d: 2 * hyp(A, B) || 1e-3, w: Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI }; if (e.art === 'langloch' && B) f = { art: 'langloch', x1: A[0], y1: A[1], x2: B[0], y2: B[1], d: Math.max(1, Math.round(hyp(A, B) / 4)) };
      if (f) { pfad(f); c.stroke(); this.masse(c, F, f); } else { c.beginPath(); if (e.art === 'bogen' && C) bogenPunkte(A, C, B, 40).forEach((q, i) => { const t = S(q); i ? c.lineTo(t[0], t[1]) : c.moveTo(t[0], t[1]); }); else p.forEach((q, i) => { const t = S(q); i ? c.lineTo(t[0], t[1]) : c.moveTo(t[0], t[1]); }); c.stroke(); if (e.art === 'linie') { const L = p.at(-2), M = p.at(-1), q = S([(L[0] + M[0]) / 2, (L[1] + M[1]) / 2]), l = hyp(L, M); if (l > 1e-3) schild(c, F, text(l), q[0], q[1] - 16); } }
      for (const q of e.p) { const t = S(q); c.fillStyle = F.akzent; c.beginPath(); c.arc(t[0], t[1], 4, 0, 7); c.fill(); } }
    if (this.werkzeug !== 'wahl' && (e || this.zeiger)) { const g = this.fang; for (const [k, ax] of g?.linien || []) { const q = e?.jetzt || this.zeiger; c.strokeStyle = F.akzent; c.globalAlpha = 0.6; c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath(); li(k, ax ? [q[0], k[1]] : [k[0], q[1]]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; } if (g?.punkt) { const t = S(g.punkt); c.strokeStyle = F.akzent; c.lineWidth = 2.5; c.beginPath(); c.arc(t[0], t[1], 8, 0, 7); c.stroke(); } else { const t = S(e?.jetzt || this.zeiger); c.strokeStyle = F.akzent; c.lineWidth = 1.5; c.beginPath(); c.moveTo(t[0] - 9, t[1]); c.lineTo(t[0] + 9, t[1]); c.moveTo(t[0], t[1] - 9); c.lineTo(t[0], t[1] + 9); c.stroke(); } }
  }
  masse(c, F, f) {
    const S = p => this.S(p); if (f.art === 'rechteck') { const w = zahl(f.w) * Math.PI / 180, P = (m, n) => [f.x + m * f.b / 2 * Math.cos(w) - n * f.h / 2 * Math.sin(w), f.y + m * f.b / 2 * Math.sin(w) + n * f.h / 2 * Math.cos(w)]; masslinie(c, F, S(P(-1, -1)), S(P(1, -1)), 26, text(f.b)); masslinie(c, F, S(P(1, -1)), S(P(1, 1)), 26, text(f.h)); }
    if (f.art === 'kreis') { const r = f.d / 2 * Math.SQRT1_2, a = S([f.x - r, f.y - r]), b = S([f.x + r, f.y + r]); masslinie(c, F, a, b, 0, 'Ø ' + text(f.d)); } if (f.art === 'langloch') masslinie(c, F, S([f.x1, f.y1]), S([f.x2, f.y2]), 0, text(Math.hypot(f.x2 - f.x1, f.y2 - f.y1)));
    if (f.art === 'vieleck') { const k = f.mass === 'sw' ? Math.PI / f.n : 0, w = zahl(f.w) * Math.PI / 180 + k, r = f.d / 2; masslinie(c, F, S([f.x - r * Math.cos(w), f.y - r * Math.sin(w)]), S([f.x + r * Math.cos(w), f.y + r * Math.sin(w)]), 0, text(f.d)); }
    if (f.art === 'zug') { const p = umrissStuecke(f); if (p.length <= 14) for (const s of p) if (!s.m) { const a = S(s.a), b = S(s.b), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 34) { const n = [(b[1] - a[1]) / l * 14, -(b[0] - a[0]) / l * 14]; schild(c, F, text(hyp(s.a, s.b)), (a[0] + b[0]) / 2 + n[0], (a[1] + b[1]) / 2 + n[1]); } } }
  }
}
const flaeche = f => { const p = umrissPunkte(f); let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
// ---------- Maße ----------
export const SCHRIFT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", Roboto, sans-serif';
export function schild(c, F, t, x, y) { c.font = `700 13px ${SCHRIFT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(t).width + 14; c.fillStyle = F.papier; c.globalAlpha = 0.95; c.beginPath(); c.roundRect(x - w / 2, y - 11, w, 22, 8); c.fill(); c.globalAlpha = 1; c.fillStyle = F.akzent; c.fillText(t, x, y + 0.5); c.textBaseline = 'alphabetic'; }
export function masslinie(c, F, a, b, ab, t) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 2) return; const u = [dx / l, dy / l], n = [-u[1] * ab, u[0] * ab], A = [a[0] + n[0], a[1] + n[1]], B = [b[0] + n[0], b[1] + n[1]]; c.strokeStyle = c.fillStyle = F.akzent; c.lineWidth = 1.2; c.beginPath(); if (ab) { const g = Math.sign(ab) * 5; for (const [p, q] of [[a, A], [b, B]]) { c.moveTo(p[0] - u[1] * g * 0.7, p[1] + u[0] * g * 0.7); c.lineTo(q[0] - u[1] * g, q[1] + u[0] * g); } } c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke();
  for (const [p, s] of [[A, 1], [B, -1]]) { if (l < 24) continue; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + s * u[0] * 10 - u[1] * 3, p[1] + s * u[1] * 10 + u[0] * 3); c.lineTo(p[0] + s * u[0] * 10 + u[1] * 3, p[1] + s * u[1] * 10 - u[0] * 3); c.closePath(); c.fill(); } schild(c, F, t, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2);
}
