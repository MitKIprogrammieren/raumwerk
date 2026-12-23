// Rechenkern: macht aus einer Liste von Schritten einen exakten Körper (OpenCascade über replicad).
import * as R from './lib/replicad.js';
import { zahl, umrissStuecke, umrissPunkte, innerhalb, umlauf } from './formen.js';

let oc = null;
export function kernSetzen(o) { oc = o; R.setOC(o); }
export { R };

// ---------- kleine Vektorhilfen ----------
const plus = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punktProdukt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const laenge = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = laenge(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const alsTupel = v => { const t = [v.x, v.y, v.z]; v.delete?.(); return t; };

// ---------- Ebenen ----------
// Eine Ebene ist {o: Ursprung, x: Richtung nach rechts, n: Normale}. Punkte der Skizze sind [x, y] darin.
export function ebeneAchsen(e) { const n = norm(e.n), x = norm(e.x); return { o: e.o, x, n, y: kreuz(n, x) }; }
const inRaum = (E, p, h = 0) => plus(plus(plus(E.o, E.x, p[0]), E.y, p[1]), E.n, h);

// Hängt eine Skizze an einer Fläche, wandert ihre Ebene mit, wenn sich die Fläche verschiebt.
function ebeneNachfuehren(e, form) {
  if (!e.an || !form) return ebeneAchsen(e);
  const f = flaecheFinden(form, e.an); const E = ebeneAchsen(e);
  if (!f) return E;
  const m = alsTupel(f.center), d = punktProdukt(minus(m, E.o), E.n);
  return { ...E, o: plus(E.o, E.n, d) };
}

// ---------- Flächen und Kanten wiederfinden ----------
// Eine Fläche oder Kante wird über Art, Lage und Richtung gemerkt, damit spätere Schritte sie nach einer Maßänderung wiederfinden.
function rahmen(form) { const b = form.boundingBox, r = b.bounds; b.delete?.(); return { min: r[0], gr: [0, 1, 2].map(i => Math.max(1e-6, r[1][i] - r[0][i])) }; }
const relativ = (p, k) => [0, 1, 2].map(i => (p[i] - k.min[i]) / k.gr[i]);
function guete(p, merk, k) {
  const g = Math.hypot(...k.gr), abs = laenge(minus(p, merk.m)) / g;
  if (!merk.rel) return abs;
  const rel = laenge(minus(relativ(p, k), merk.rel));
  return Math.min(abs, rel * 0.6 + 1e-4);
}
export function flaecheFinden(form, merk) {
  const k = rahmen(form); let beste = null, bw = Infinity;
  for (const f of form.faces) {
    if (merk.t && f.geomType !== merk.t) continue;
    const m = alsTupel(f.center); let w = guete(m, merk, k);
    if (merk.n && merk.t === 'PLANE') { const n = alsTupel(f.normalAt()); const c = punktProdukt(n, merk.n); if (c < 0.95) continue; w += (1 - c); }
    if (w < bw) { bw = w; beste = f; }
  }
  return beste;
}
export function kanteFinden(form, merk, kanten, k) {
  let beste = null, bw = Infinity;
  for (const e of kanten) {
    if (merk.t && e.typ !== merk.t) continue;
    let w = guete(e.mitte, merk, k);
    if (merk.d && e.richtung) { const c = Math.abs(punktProdukt(merk.d, e.richtung)); if (c < 0.9) continue; w += (1 - c); }
    if (merk.r && e.radius) w += Math.abs(e.radius - merk.r) / (merk.r + e.radius) * 0.3;
    if (w < bw) { bw = w; beste = e; }
  }
  return beste;
}
function kantenListe(form) {
  return form.edges.map(e => {
    const typ = e.geomType, mitte = alsTupel(e.pointAt(0.5)), k = { e, typ, mitte };
    if (typ === 'LINE') k.richtung = norm(minus(alsTupel(e.endPoint), alsTupel(e.startPoint)));
    if (typ === 'CIRCLE') { const c = e._geomAdaptor().Circle(); k.radius = c.Radius(); }
    return k;
  });
}
function kantenWaehlen(form, merker) {
  const k = rahmen(form), alle = kantenListe(form), set = new Set();
  for (const m of merker) { const t = kanteFinden(form, m, alle, k); if (t) set.add(t.e.hashCode); }
  if (!set.size) throw new Error('Die gewählten Kanten gibt es nicht mehr');
  return set;
}

// ---------- Skizze → Flächen ----------
const kante = (a, b) => R.makeLine(a, b);
const bogen3 = (a, m, b) => R.makeThreePointArc(a, m, b);
function drahtBauen(f, E) {
  if (f.art === 'kreis') return R.assembleWire([R.makeCircle(Math.max(1e-3, zahl(f.d, 10) / 2), inRaum(E, [zahl(f.x), zahl(f.y)]), E.n)]);
  const st = umrissStuecke(f); if (st.length < 2) throw new Error('Die Form ist nicht geschlossen');
  return R.assembleWire(st.map(s => s.m ? bogen3(inRaum(E, s.a), inRaum(E, s.m), inRaum(E, s.b)) : kante(inRaum(E, s.a), inRaum(E, s.b))));
}
// Formen in Formen werden zu Löchern, nebeneinander liegende bleiben eigene Flächen.
export function skizzenFlaechen(formen, E) {
  const g = formen.filter(f => !f.hilfe && f.art !== 'punkt' && f.art !== 'text' && !(f.art === 'zug' && !f.zu)).map(f => { const p = umrissPunkte(f); const u = umlauf(p); return { f, p, a: Math.abs(u), links: u > 0, kinder: [], tiefe: 0 }; }).filter(x => x.a > 1e-6).sort((x, y) => y.a - x.a);
  g.forEach((x, i) => { for (let j = i - 1; j >= 0; j--) if (x.p.every(q => innerhalb(q, g[j].p))) { x.tiefe = g[j].tiefe + 1; g[j].kinder.push(x); break; } });
  const aus = [];
  for (const x of g) if (x.tiefe % 2 === 0) { const w = drahtBauen(x.f, E); aus.push(R.makeFace(w, x.kinder.map(k => { const d = drahtBauen(k.f, E); return k.links === x.links ? d.flipOrientation() : d; }))); }
  // Text in einer Form wird ausgeschnitten, Text daneben wird ein eigener Körper
  const weg = []; for (const f of formen) if (f.art === 'text' && String(f.text).trim()) (g.some(x => innerhalb([zahl(f.x), zahl(f.y)], x.p)) ? weg : aus).push(...textFlaechen(f, E));
  return { dazu: aus, weg };
}
function textFlaechen(f, E) {
  const pl = new R.Plane(inRaum(E, [zahl(f.x), zahl(f.y)]), E.x, E.n);
  const bp = R.textBlueprints(String(f.text), { fontSize: zahl(f.h, 10) / 0.7 });
  let q = bp; const b = bp.boundingBox, [mi, ma] = b.bounds; const mx = f.links ? mi[0] : (mi[0] + ma[0]) / 2, my = f.links ? 0 : (mi[1] + ma[1]) / 2;
  q = q.translate([-mx, -my]); if (zahl(f.w)) q = q.rotate(zahl(f.w), [0, 0]);
  const c = q.sketchOnPlane(pl).faces ? q.sketchOnPlane(pl) : null; const fl = c.faces();
  return fl.faces ?? [fl];
}

// ---------- Körper verknüpfen ----------
function verbinden(form, neu, art) {
  if (!form) { if (art === 'weg' || art === 'schnitt') throw new Error('Es gibt noch keinen Körper zum Ausschneiden'); return neu; }
  if (art === 'weg') return form.cut(neu);
  if (art === 'schnitt') return form.intersect(neu);
  return form.fuse(neu);
}
const vereinen = liste => liste.reduce((a, b) => a ? a.fuse(b) : b, null);
function hatInhalt(f) { return f && f.solids.length > 0; }

function kegelBauen(r1, r2, h, o, n) {
  if (Math.abs(r1 - r2) < 1e-6) return R.makeCylinder(r1, h, o, n);
  const x = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], u = norm(kreuz(n, x));
  const p = [o, plus(o, u, r1), plus(plus(o, n, h), u, r2), plus(o, n, h)].filter((q, i, a) => i === 0 || laenge(minus(q, a[i - 1])) > 1e-6);
  const w = R.assembleWire(p.map((q, i) => kante(q, p[(i + 1) % p.length])));
  return R.revolution(R.makeFace(w), o, n, 360);
}
function koerperBauen(s) {
  const p = s.p || [0, 0, 0], g = (k, d) => Math.max(0.01, Math.abs(zahl(s[k], d)));
  switch (s.form) {
    case 'zylinder': return R.makeCylinder(g('d', 20) / 2, g('h', 20), p, [0, 0, 1]);
    case 'kugel': { const k = R.makeSphere(g('d', 20) / 2); return k.translate([p[0], p[1], p[2] + (s.mitte ? 0 : g('d', 20) / 2)]); }
    case 'kegel': return kegelBauen(g('d', 20) / 2, Math.max(0, zahl(s.d2, 0)) / 2, g('h', 20), p, [0, 0, 1]);
    case 'rohr': { const d = g('d', 20), w = Math.min(g('wand', 2), d / 2 - 0.01); return R.makeCylinder(d / 2, g('h', 20), p, [0, 0, 1]).cut(R.makeCylinder(d / 2 - w, g('h', 20) + 2, [p[0], p[1], p[2] - 1], [0, 0, 1])); }
    case 'ring': { const r = g('d', 30) / 2, q = Math.min(g('dicke', 6) / 2, r - 0.01); const w = R.assembleWire([R.makeCircle(q, [p[0] + r - q, p[1], p[2] + q], [0, 1, 0])]); return R.revolution(R.makeFace(w), p, [0, 0, 1], 360); }
    case 'keil': { const b = g('b', 30), t = g('t', 20), h = g('h', 20), x0 = p[0] - b / 2, y0 = p[1] - t / 2; const P = [[x0, y0, p[2]], [x0 + b, y0, p[2]], [x0, y0, p[2] + h]]; const w = R.assembleWire(P.map((q, i) => kante(q, P[(i + 1) % 3]))); return R.basicFaceExtrusion(R.makeFace(w), new R.Vector([0, t, 0])); }
    default: { const b = g('b', 40), t = g('t', 30), h = g('h', 10); return R.makeBox([p[0] - b / 2, p[1] - t / 2, p[2]], [p[0] + b / 2, p[1] + t / 2, p[2] + h]); }
  }
}

// ---------- Ein Schritt ----------
function schritt(s, form, k) {
  switch (s.typ) {
    case 'koerper': return verbinden(form, koerperBauen(s), s.op || 'dazu');
    case 'import': { const f = k.vorrat(s.quelle); if (!f) throw new Error('Die Geometrie wird noch geladen'); return verbinden(form, f.clone(), s.op || 'dazu'); }
    case 'skizze': { k.ebenen[s.id] = ebeneNachfuehren(s.ebene, form); return form; }
    case 'ziehen': {
      const sk = k.skizze(s.skizze), E = k.ebenen[s.skizze]; if (!sk || !E) throw new Error('Die Skizze fehlt');
      const { dazu: fl, weg: ab } = skizzenFlaechen(sk.formen, E); if (!fl.length) throw new Error('Die Skizze hat keine geschlossene Form');
      const t = zahl(s.tiefe, 10); let von = 0, bis = t; if (s.seite === 'beide') { von = -t / 2; bis = t / 2; } else if (s.seite === 'zurueck') { von = -t; bis = 0; }
      if (s.durch && form) { const b = rahmen(form), g = Math.hypot(...b.gr) + laenge(minus(plus(b.min, b.gr, 0.5), E.o)) + 10; von = s.durch === 'beide' ? -g : -g; bis = s.durch === 'beide' ? g : 0.01; }
      if (Math.abs(bis - von) < 1e-4) throw new Error('Die Höhe ist null');
      const hoch = l => vereinen(l.map(f => { const q = von ? f.clone().translate([E.n[0] * von, E.n[1] * von, E.n[2] * von]) : f; const v = new R.Vector([E.n[0] * (bis - von), E.n[1] * (bis - von), E.n[2] * (bis - von)]); return R.basicFaceExtrusion(q, v); }));
      let neu = hoch(fl); if (ab.length) neu = neu.cut(hoch(ab)); return verbinden(form, neu, s.op || 'dazu');
    }
    case 'drehen': {
      const sk = k.skizze(s.skizze), E = k.ebenen[s.skizze]; if (!sk || !E) throw new Error('Die Skizze fehlt');
      const { dazu: fl } = skizzenFlaechen(sk.formen.filter(f => f.art !== 'text'), E); if (!fl.length) throw new Error('Die Skizze hat keine geschlossene Form');
      const ac = s.achse === 'x' ? { p: E.o, d: E.x } : s.achse === 'y' || !s.achse ? { p: E.o, d: E.y } : { p: inRaum(E, s.achse.a), d: norm(minus(inRaum(E, s.achse.b), inRaum(E, s.achse.a))) };
      return verbinden(form, vereinen(fl.map(f => R.revolution(f, ac.p, ac.d, Math.min(360, Math.max(0.1, Math.abs(zahl(s.winkel, 360))))))), s.op || 'dazu');
    }
    case 'druecken': {
      const f = flaecheFinden(form, s.f); if (!f) throw new Error('Die Fläche gibt es nicht mehr'); if (f.geomType !== 'PLANE') throw new Error('Das geht nur mit ebenen Flächen');
      const n = alsTupel(f.normalAt()), w = zahl(s.weite, 5); if (Math.abs(w) < 1e-4) return form;
      const p = R.basicFaceExtrusion(f, new R.Vector([n[0] * w, n[1] * w, n[2] * w])); return w > 0 ? form.fuse(p) : form.cut(p);
    }
    case 'runden': case 'fase': {
      const set = kantenWaehlen(form, s.k), r = Math.max(0.01, zahl(s.r, 1)), wahl = e => set.has(e.hashCode) ? r : null;
      let neu; try { neu = s.typ === 'runden' ? form.fillet(wahl) : form.chamfer(wahl); } catch (e) { throw new Error(s.typ === 'runden' ? 'Der Radius ist hier zu groß' : 'Die Fase ist hier zu groß'); }
      if (!hatInhalt(neu)) throw new Error('Der Radius ist hier zu groß'); return neu;
    }
    case 'hohl': {
      const fl = s.f.map(m => flaecheFinden(form, m)).filter(Boolean), h = new Set(fl.map(f => f.hashCode)); if (!fl.length) throw new Error('Die offene Fläche gibt es nicht mehr');
      const ff = { find: q => q.faces.filter(f => h.has(f.hashCode)) };
      try { const neu = form.shell({ filter: ff, thickness: Math.max(0.05, zahl(s.wand, 2)) }); if (!hatInhalt(neu)) throw 0; return neu; } catch (e) { throw new Error('Mit dieser Wandstärke klappt das Aushöhlen nicht'); }
    }
    case 'loch': {
      const E = ebeneNachfuehren(s.ebene, form), r = Math.max(0.05, zahl(s.d, 3.4) / 2), n = E.n, runter = [-n[0], -n[1], -n[2]]; const b = rahmen(form), t = zahl(s.tiefe) > 0 ? zahl(s.tiefe) : Math.hypot(...b.gr) * 2 + 10;
      let werkzeug = null; const ue = 0.02;
      for (const p of s.p) {
        const o = inRaum(E, p); let w = R.makeCylinder(r, t + ue, plus(o, n, ue), runter);
        const kr = zahl(s.kd) / 2;
        if (s.kopf === 'kegel' && kr > r) w = w.fuse(kegelBauen(kr + ue, r, kr - r + ue, plus(o, n, ue), runter));
        if (s.kopf === 'zylinder' && kr > r) w = w.fuse(R.makeCylinder(kr, zahl(s.kt, 3) + ue, plus(o, n, ue), runter));
        werkzeug = werkzeug ? werkzeug.fuse(w) : w;
      }
      return werkzeug ? form.cut(werkzeug) : form;
    }
    case 'kombi': {
      const a = k.teil(s.mit); if (!a) throw new Error('Das andere Teil fehlt'); return verbinden(form, a, s.op || 'weg');
    }
    case 'spiegeln': { const b = rahmen(form), e = { x: 'YZ', y: 'XZ', z: 'XY' }[s.achse || 'x'], i = { x: 0, y: 1, z: 2 }[s.achse || 'x']; const o = [0, 0, 0]; o[i] = zahl(s.bei); const g = form.clone().mirror(e, o); return s.nur ? g : form.fuse(g); }
    case 'reihe': {
      const n = Math.min(200, Math.max(1, Math.round(zahl(s.anzahl, 3)))); let aus = form;
      for (let i = 1; i < n; i++) { const c = s.art === 'kreis' ? form.clone().rotate(zahl(s.winkel, 360) / (zahl(s.winkel, 360) >= 360 ? n : n - 1) * i, s.mitte || [0, 0, 0], { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[s.achse || 'z']) : form.clone().translate(['x', 'y', 'z'].map(a => a === (s.achse || 'x') ? zahl(s.abstand, 10) * i : 0)); aus = aus.fuse(c); }
      return aus;
    }
    case 'schnitt': { const g = form.cutPlane({ x: 'YZ', y: 'XZ', z: 'XY' }[s.achse || 'z'], (s.achse === 'y' ? -1 : 1) * zahl(s.bei), (s.oben ? 'positive' : 'negative')); if (!g) throw new Error('Auf dieser Seite bleibt nichts übrig'); return g; }
    default: throw new Error('Unbekannter Schritt');
  }
}

// ---------- Ganze Teile rechnen, mit Zwischenspeicher ----------
const speicher = new Map();            // Teil-ID → [{schluessel, form, fehler, ebenen}]
const vorraete = new Map();            // Quelle → Körper (importierte Geometrie)
export const vorratHat = q => vorraete.has(q);
export function vorratSetzen(q, brep) { vorraete.set(q, R.deserializeShape(brep)); }
export function vergessen(id) { speicher.delete(id); }

export function teilRechnen(teil, andere = () => null) {
  const alt = speicher.get(teil.id) || [], neu = [], infos = []; let form = null, gleich = true, ebenen = {};
  for (let i = 0; i < teil.schritte.length; i++) {
    const s = teil.schritte[i], schl = JSON.stringify(s) + (s.typ === 'kombi' ? '#' + (andere(s.mit)?.stand ?? '') : '');
    if (gleich && alt[i]?.schluessel === schl) { form = alt[i].form; ebenen = alt[i].ebenen; neu.push(alt[i]); infos.push({ fehler: alt[i].fehler }); continue; }
    gleich = false; let fehler = null; const eb = { ...ebenen };
    if (!s.aus) {
      try {
        const k = { ebenen: eb, skizze: id => teil.schritte.find(x => x.id === id && x.typ === 'skizze'), vorrat: q => vorraete.get(q), teil: id => andere(id)?.form };
        const r = schritt(s, form, k);
        if (r && s.typ !== 'skizze') { if (!hatInhalt(r)) throw new Error('Davon bleibt nichts übrig'); form = r; }
      } catch (e) { fehler = fehlerText(e); }
    }
    ebenen = eb; neu.push({ schluessel: schl, form, fehler, ebenen }); infos.push({ fehler });
  }
  speicher.set(teil.id, neu);
  return { form, infos, ebenen };
}
function fehlerText(e) {
  if (typeof e === 'number' || (e && e.constructor?.name === 'CppException')) return 'Das lässt sich so nicht berechnen';
  const t = String(e?.message || e); return /^[A-ZÄÖÜ][a-zäöüß]/.test(t) && !/^(Could|Failed|Cannot|Aborted|Error|Unable|Standard|BRep)/.test(t) ? t : 'Das lässt sich so nicht berechnen';
}

// ---------- Netz für die Anzeige ----------
export function netz(form, fein = 1) {
  const b = rahmen(form), g = Math.hypot(...b.gr), tol = Math.min(0.15, Math.max(0.008, g / 2500)) / fein, win = 0.28 / Math.sqrt(fein);
  const m = form.mesh({ tolerance: tol, angularTolerance: win }), e = form.meshEdges({ tolerance: tol, angularTolerance: win });
  const fl = form.faces, fk = new Map(fl.map(f => [f.hashCode, f])), ed = form.edges, ek = new Map(ed.map(x => [x.hashCode, x]));
  const flaechen = m.faceGroups.map(q => { const f = fk.get(q.faceId); return [q.start, q.count, f ? f.geomType : '']; });
  const kanten = e.edgeGroups.map(q => { const x = ek.get(q.edgeId); let r = 0; const t = x ? x.geomType : ''; if (t === 'CIRCLE') try { r = x._geomAdaptor().Circle().Radius(); } catch (_) { } return [q.start, q.count, t, r]; });
  return { pos: Float32Array.from(m.vertices), nor: Float32Array.from(m.normals), idx: Uint32Array.from(m.triangles), linien: Float32Array.from(e.lines), flaechen, kanten };
}
export function masse(form) { const b = rahmen(form); let v = 0; try { v = R.measureVolume(form); } catch (e) { } return { min: b.min, gr: b.gr, volumen: v }; }
