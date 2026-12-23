// 3D-Ansicht: Teile zeigen, drehen, auseinanderziehen, aufschneiden, anfassen.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

export { THREE };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FOV = 26, TAN = Math.tan(FOV / 2 * Math.PI / 180), HALB = Math.PI / 2;
const ruhig = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Wie ein Werkstoff aussieht: rau, metallisch, durchsichtig
export const STOFFE = {
  petg: { name: 'PETG', rau: 0.36, klar: 0.35 }, pla: { name: 'PLA', rau: 0.62 }, tpu: { name: 'TPU, weich', rau: 0.86 }, resin: { name: 'Harz', rau: 0.2, klar: 0.6 },
  klar: { name: 'Klar durchsichtig', rau: 0.06, durch: 0.2, klar: 1 }, milchig: { name: 'Milchig', rau: 0.55, durch: 0.82 },
  stahl: { name: 'Stahl', rau: 0.34, metall: 1 }, alu: { name: 'Aluminium', rau: 0.42, metall: 1 }, messing: { name: 'Messing', rau: 0.28, metall: 1 }, holz: { name: 'Holz', rau: 0.8 }
};

export class Ansicht {
  constructor(bild) {
    this.bild = bild; this.teile = new Map(); this.stil = 'zeichnung'; this.zug = 0; this.schnitt = null; this.rand = this.frei = { l: 0, r: 0, o: 0, u: 0 }; this.eigen = false; // rand: fester Bildausschnitt, frei: was gerade nicht von einer Karte verdeckt ist, eigen: selbst verschoben oder vergrößert
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: bild, antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02; r.localClippingEnabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setClearColor(0, 0);
    this.szene = new THREE.Scene(); this.welt = new THREE.Group(); this.szene.add(this.welt);
    const umgebung = () => { const pm = new THREE.PMREMGenerator(r); this.szene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; pm.dispose(); }; umgebung();
    bild.addEventListener('webglcontextrestored', () => { umgebung(); this.schattenNeu = true; this.zeichnen(); }); // Handys räumen den Grafikspeicher manchmal ab
    this.kopflicht = new THREE.DirectionalLight(0xffffff, 1.4); this.sonne = new THREE.DirectionalLight(0xfff6e8, 2.4); this.szene.add(this.kopflicht, this.kopflicht.target, this.sonne, this.sonne.target);
    this.persp = new THREE.PerspectiveCamera(FOV, 1, 1, 5000); this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000); this.flach = false;
    this.ziel = V(0, 0, 10); this.dist = 400; this.gier = 0.62; this.nick = 0.55; this.q = new THREE.Quaternion(); this.fest = null;
    this.linieMat = new LineMaterial({ color: 0x15181c, linewidth: 1.15, transparent: true, opacity: 0.92 });
    this.zartMat = new LineMaterial({ color: 0x15181c, linewidth: 1, transparent: true, opacity: 0.16 });
    this.schnittMat = new LineMaterial({ color: 0x15181c, linewidth: 1.9 });
    this.wahlMat = new THREE.MeshBasicMaterial({ color: 0x00ae42, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    this.wahlLinie = new LineMaterial({ color: 0x00ae42, linewidth: 4, depthTest: false, transparent: true });
    this.wahlLinieDuenn = new LineMaterial({ color: 0x00ae42, linewidth: 2.4, transparent: true });
    this.ebene = new THREE.Plane(V(0, 0, -1), 0); this.uDpr = { value: 1 }; this.uTinte = { value: new THREE.Color(0x15181c) };
    this.marken = new THREE.Group(); this.szene.add(this.marken); this.extra = new THREE.Group(); this.szene.add(this.extra);
    this.bodenschattenBauen(); this.strahl = new THREE.Raycaster(); this.beim = {}; this.zeigerAn();
    new ResizeObserver(() => this.groesse()).observe(bild.parentElement); this.groesse(); this.drehlage();
  }
  // ---------- Kamera ----------
  get kamera() { return this.flach ? this.ortho : this.persp; }
  static lage(g, n) { const r = V(Math.cos(g), Math.sin(g), 0), b = V(Math.sin(g) * Math.cos(n), -Math.cos(g) * Math.cos(n), Math.sin(n)), u = b.clone().cross(r); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, b)); }
  drehlage() { if (!this.fest) this.q.copy(Ansicht.lage(this.gier, this.nick)); this.kameraStellen(); }
  kameraStellen() {
    const b = V(0, 0, 1).applyQuaternion(this.q), g = this.modellRadius || 100;
    for (const k of [this.persp, this.ortho]) { k.position.copy(this.ziel).addScaledVector(b, k === this.persp ? this.dist : this.dist + g * 4); k.quaternion.copy(this.q); }
    const w = this.w, h = this.h, dx = (this.rand.r - this.rand.l) / 2, dy = (this.rand.u - this.rand.o) / 2;
    this.persp.aspect = w / h; this.persp.near = Math.max(0.05, this.dist / 60); this.persp.far = this.dist * 3 + g * 8 + V(0, 0, 0).distanceTo(this.ziel) * 2;
    this.persp.setViewOffset(w, h, dx, dy, w, h);
    const hh = this.dist * TAN; Object.assign(this.ortho, { left: -hh * w / h, right: hh * w / h, top: hh, bottom: -hh, near: 0.1, far: this.dist * 2 + g * 12 }); this.ortho.setViewOffset(w, h, dx, dy, w, h);
    this.persp.updateMatrixWorld(); this.ortho.updateMatrixWorld(); this.linieMat.linewidth = Math.min(1.25, Math.max(0.5, 0.42 + this.pxProMm * 0.3)); this.beim.kamera?.(); this.zeichnen();
  }
  get pxProMm() { return this.h / (2 * this.dist * TAN); }
  groesse() {
    const e = this.bild.parentElement, w = Math.max(1, e.clientWidth), h = Math.max(1, e.clientHeight), dpr = Math.min(2.5, devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return; this.w = w; this.h = h; this.dpr = dpr; this.uDpr.value = dpr;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.kameraStellen(); this.beim.groesse?.();
  }
  // weich zu einer neuen Lage fahren
  fahren(nach, ms = 420) {
    cancelAnimationFrame(this.fahrt); const a = { ziel: this.ziel.clone(), q: this.q.clone(), dist: this.dist }, b = { ziel: nach.ziel || a.ziel, q: nach.q || a.q, dist: nach.dist || a.dist }, t0 = performance.now();
    this.laufend = nach; const ende = () => { this.laufend = null; if (nach.gier !== undefined) { this.gier = nach.gier; this.nick = nach.nick; } this.ziel.copy(b.ziel); this.q.copy(b.q); this.dist = b.dist; this.kameraStellen(); nach.dann?.(); };
    if (ruhig() || ms <= 0) return ende();
    const lauf = t => { const x = Math.min(1, (t - t0) / ms), e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; this.ziel.lerpVectors(a.ziel, b.ziel, e); this.q.slerpQuaternions(a.q, b.q, e); this.dist = a.dist * Math.pow(b.dist / a.dist, e); if (x < 1) { this.kameraStellen(); this.fahrt = requestAnimationFrame(lauf); } else ende(); };
    this.fahrt = requestAnimationFrame(lauf);
  }
  blick(g, n, ms) { this.eigen = false; const q = Ansicht.lage(g, n); this.fest = null; let d = g - this.gier; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; this.fahren({ q, gier: this.gier + d, nick: n, ...this.passend(q) }, ms); }
  passend(q = this.q, box) {
    const E = []; if (!box) { box = this.kasten(true); for (const e of this.teile.values()) if (e.geo && !e.aus && !e.geist && !e.blass) for (const u of e.gruppen) for (const p of huelle(e.netz)) E.push(V(...p).applyMatrix4(u.matrix)); }
    if (box.isEmpty()) box = new THREE.Box3(V(-50, -50, 0), V(50, 50, 40)); if (!E.length) for (let i = 0; i < 8; i++) E.push(V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    const m = box.getCenter(V(0, 0, 0)), qi = q.clone().invert(), f = this.frei, R = this.rand, a = Math.max(60, this.w - f.l - f.r - 48), b = Math.max(60, this.h - f.o - f.u - Math.min(64, this.h * 0.08)); let d = 1; const P = E.map(p => p.clone().sub(m).applyQuaternion(qi));
    // Mitte im Bild suchen, dann den kleinsten Abstand, bei dem alles hineinpasst
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; m.add(V(cx, cy, 0).applyQuaternion(q));
    for (const p of P) d = Math.max(d, p.z + Math.abs(p.x - cx) * this.h / (a * TAN), p.z + Math.abs(p.y - cy) * this.h / (b * TAN));
    d *= 1.02; const mm = 2 * d * TAN / this.h, vx = (f.l - f.r - R.l + R.r) / 2 * mm, vy = (f.o - f.u - R.o + R.u) / 2 * mm; m.add(V(-vx, vy, 0).applyQuaternion(q)); return { ziel: m, dist: d };
  }
  einpassen(ms) { this.eigen = false; const n = this.laufend; this.fahren({ ...(n ? { q: n.q, gier: n.gier, nick: n.nick, dann: n.dann } : {}), ...this.passend(n?.q || this.q) }, ms); }
  imBild() { const b = this.kasten(true); if (b.isEmpty()) return true; for (let i = 0; i < 8; i++) { const p = this.aufSchirm([i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z]); if (p[0] < this.frei.l - 10 || p[0] > this.w - this.frei.r + 10 || p[1] < this.frei.o - 10 || p[1] > this.h - this.frei.u + 10) return false; } return true; }
  aufEbene(E, box, dann) { // gerade auf eine Skizzenebene schauen
    const r = V(...E.x), b = V(...E.n), u = b.clone().cross(r), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, b));
    this.vorher = { ziel: this.ziel.clone(), dist: this.dist, gier: this.gier, nick: this.nick }; this.fest = q; const p = this.passend(q, box); p.ziel.addScaledVector(b, -p.ziel.clone().sub(V(...E.o)).dot(b));
    this.fahren({ q, ...p, dann: () => { this.flach = true; this.kameraStellen(); dann?.(); } });
  }
  hinschieben(p, x, y) { const q = this.aufSchirm(p), mm = 1 / this.pxProMm; this.fahren({ ziel: this.ziel.clone().add(V((q[0] - x) * mm, (y - q[1]) * mm, 0).applyQuaternion(this.q)) }, 300); } // Punkt p an die Bildstelle x, y holen
  zurueck() { this.eigen = false; this.flach = false; this.fest = null; const v = this.vorher; if (v) this.fahren({ q: Ansicht.lage(v.gier, v.nick), gier: v.gier, nick: v.nick, ...this.passend(Ansicht.lage(v.gier, v.nick)) }); else this.drehlage(); }
  aufSchirm(p) { const v = V(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z).project(this.kamera); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h, v.z]; }
  strahlVon(x, y) { this.strahl.setFromCamera(new THREE.Vector2(x / this.w * 2 - 1, 1 - y / this.h * 2), this.kamera); return this.strahl.ray; }
  aufFlaeche(x, y, o, n) { const p = V(0, 0, 0); return this.strahlVon(x, y).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(V(...n), V(...o)), p) ? [p.x, p.y, p.z] : null; }

  // ---------- Finger und Maus ----------
  zeigerAn() {
    const el = this.fang = this.bild.parentElement, z = new Map(); let start = null, frei = null, dreh = null, schwung = null;
    const ort = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const greifen = (x, y) => { const E = this.fest ? V(0, 0, 1).applyQuaternion(this.q) : V(0, 0, 1).applyQuaternion(this.q); return this.aufFlaeche(x, y, this.ziel.toArray(), E.toArray()); };
    const schieben = (a, b) => { this.eigen = true; const p = greifen(...a), q = greifen(...b); if (p && q) { this.ziel.add(V(p[0] - q[0], p[1] - q[1], p[2] - q[2])); } };
    const zoom = (f, x, y) => { this.eigen = true; const p = greifen(x, y); this.dist = Math.min(1e5, Math.max(1, this.dist * f)); this.kameraStellen(); const q = greifen(x, y); if (p && q) this.ziel.add(V(p[0] - q[0], p[1] - q[1], p[2] - q[2])); this.kameraStellen(); };
    el.addEventListener('pointerdown', e => {
      const feld = document.activeElement; if (feld?.matches?.('input,select,textarea')) feld.blur();
      if (e.target.closest('[data-kein-dreh]')) return; if (e.pointerType === 'mouse' && e.button > 2) return; if (this.laufend && !this.fest) { const n = this.laufend; cancelAnimationFrame(this.fahrt); this.laufend = null; if (n.gier !== undefined) { this.gier = n.gier; this.nick = n.nick; this.drehlage(); } } cancelAnimationFrame(schwung); const p = ort(e); z.set(e.pointerId, p); try { el.setPointerCapture(e.pointerId); } catch (_) { }
      if (z.size === 1) { start = { p, t: e.timeStamp, knopf: e.button, weit: false }; frei = e.button === 0 && this.beim.runter?.(p[0], p[1], e) || null; dreh = { v: [0, 0], t: e.timeStamp }; }
      else { if (frei) { this.beim.abbruch?.(); frei = null; } start && (start.weit = true); }
    });
    el.addEventListener('pointermove', e => {
      const p = ort(e); if (!z.has(e.pointerId)) { if (e.pointerType === 'mouse' && !e.buttons) this.beim.schweben?.(p[0], p[1], e); return; }
      const a = z.get(e.pointerId); z.set(e.pointerId, p);
      if (z.size === 1) {
        if (start && !start.weit && Math.hypot(p[0] - start.p[0], p[1] - start.p[1]) > (e.pointerType === 'mouse' ? 4 : 9)) start.weit = true;
        if (frei) { this.beim.bewegt?.(p[0], p[1], e); return; } if (!start?.weit) return;
        const dx = p[0] - a[0], dy = p[1] - a[1];
        if (this.fest || start.knopf > 0 || e.shiftKey) { schieben(a, p); this.kameraStellen(); }
        else { const dt = Math.max(1, e.timeStamp - dreh.t); dreh = { v: [dx / dt, dy / dt], t: e.timeStamp }; this.gier -= dx * 0.0085; this.nick = Math.max(-HALB, Math.min(HALB, this.nick + dy * 0.0085)); this.drehlage(); }
      } else if (z.size === 2) {
        const o = [...z.entries()].find(([k]) => k !== e.pointerId)[1], ma = [(a[0] + o[0]) / 2, (a[1] + o[1]) / 2], mb = [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2], la = Math.hypot(a[0] - o[0], a[1] - o[1]), lb = Math.hypot(p[0] - o[0], p[1] - o[1]);
        schieben(ma, mb); this.kameraStellen(); if (la > 8 && lb > 8) zoom(la / lb, ...mb);
      }
    });
    const los = e => {
      if (!z.has(e.pointerId)) return; const p = ort(e); z.delete(e.pointerId);
      if (z.size === 0) {
        if (frei) this.beim.hoch?.(p[0], p[1], e, start?.weit); else if (start && !start.weit && e.type === 'pointerup' && start.knopf === 0) this.beim.tipp?.(p[0], p[1], e);
        else if (start?.weit && start.knopf === 0 && !this.fest && dreh && e.timeStamp - dreh.t < 60 && !ruhig() && !e.shiftKey) { let [vx, vy] = dreh.v, t = performance.now(); const lauf = n => { const dt = Math.min(40, n - t); t = n; const k = Math.exp(-dt / 110); this.gier -= vx * dt * 0.0085; this.nick = Math.max(-HALB, Math.min(HALB, this.nick + vy * dt * 0.0085)); vx *= k; vy *= k; this.drehlage(); if (Math.hypot(vx, vy) > 0.02) schwung = requestAnimationFrame(lauf); }; if (Math.hypot(vx, vy) > 0.15) schwung = requestAnimationFrame(lauf); }
        start = frei = null;
      } else if (z.size === 1) start = { p: [...z.values()][0], t: 0, knopf: this.fest ? 1 : 0, weit: true };
    };
    el.addEventListener('pointerup', los); el.addEventListener('pointercancel', los);
    // Nach einem Fingertipp schickt der Browser noch einen Klick hinterher; der träfe sonst einen Knopf der Karte, die gerade darunter aufgeht
    el.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    el.addEventListener('wheel', e => { if (e.target.closest('[data-kein-dreh]')) return; e.preventDefault(); const p = ort(e); if (e.shiftKey) { schieben([0, 0], [-(e.deltaX || e.deltaY), -(e.deltaX ? e.deltaY : 0)]); this.kameraStellen(); } else zoom(Math.exp(Math.max(-80, Math.min(80, e.deltaY * (e.deltaMode ? 18 : 1))) * (e.ctrlKey ? 0.011 : 0.0017)), ...p); }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  // ---------- Teile ----------
  werkstoff(t) {
    const s = STOFFE[t.stoff] || STOFFE.pla, zeich = this.stil === 'zeichnung', roe = this.stil === 'roentgen', durch = roe ? 0.13 : s.durch ?? 1;
    const m = t.mat || (t.mat = this.matBauen()); m.color.set(t.farbe || '#c9ced4');
    m.roughness = zeich ? Math.max(0.58, s.rau) : s.rau; m.metalness = zeich ? (s.metall || 0) * 0.25 : s.metall || 0; m.clearcoat = zeich ? 0 : s.klar || 0; m.clearcoatRoughness = 0.18; m.envMapIntensity = zeich ? 0.62 : 0.9;
    m.opacity = zeich && s.durch !== undefined ? Math.max(0.3, durch) : durch; m.transparent = m.opacity < 1; m.depthWrite = m.opacity > 0.6; if (t.blass) { m.opacity = Math.min(m.opacity, 0.1); m.transparent = true; m.depthWrite = false; }
    m.stencilWrite = !!this.schnitt; m.clippingPlanes = this.schnitt ? [this.ebene] : null; m.needsUpdate = true; for (const u of t.gruppen || []) { const h = u.userData; if (this.schnitt && !t.blass && !t.geist && !m.transparent) { if (!h.r) { h.r = new THREE.Mesh(t.geo, this.schraffur(t)); h.r.raycast = () => { }; u.add(h.r); } h.r.visible = true; this.schraffur(t); } else if (h.r) h.r.visible = false; } return m;
  }
  matBauen() { return new THREE.MeshPhysicalMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, stencilRef: 0, stencilZPass: THREE.ReplaceStencilOp }); }
  // Schnittfläche: Wo man nach dem Aufschneiden zuerst die Rückseite sieht, ist Material. Dort wird schraffiert.
  schraffur(e) {
    const m = e.rueck || (e.rueck = new THREE.MeshBasicMaterial({ side: THREE.BackSide, toneMapped: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    if (!m.userData.fertig) { m.userData.fertig = true; const r = { value: this.teile.size % 2 ? 1 : -1 }; m.onBeforeCompile = s => { Object.assign(s.uniforms, { uDpr: this.uDpr, uTinte: this.uTinte, uSchraff: r }); s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uDpr; uniform vec3 uTinte; uniform float uSchraff;\nvoid main() {').replace('#include <opaque_fragment>', 'vec2 sp = gl_FragCoord.xy / uDpr; float sh = abs(fract((sp.x + uSchraff * sp.y) / 9.0) - 0.5) * 9.0; outgoingLight = mix(mix(diffuse, vec3(1.0), 0.12), uTinte, (1.0 - smoothstep(0.3, 1.0, sh)) * 0.5);\n#include <opaque_fragment>'); }; }
    m.color.set(e.farbe || '#c9ced4'); m.clippingPlanes = [this.ebene]; return m;
  }
  teilSetzen(t, n) { // t: {id, farbe, stoff, lagen, aus}, n: Netz
    let e = this.teile.get(t.id); if (!e) this.teile.set(t.id, e = { id: t.id, gruppen: [] });
    if (n && n !== e.netz) {
      e.geo?.dispose(); e.linGeo?.dispose(); e.netz = n; const g = e.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(n.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n.nor, 3)); g.setIndex(new THREE.BufferAttribute(n.idx, 1)); g.computeBoundingSphere(); if (n.masse) g.boundingBox = new THREE.Box3(V(...n.masse.min), V(...n.masse.min.map((x, i) => x + n.masse.gr[i]))); else g.computeBoundingBox();
      const [hart, zart] = kantenSortieren(n); e.linGeo = new LineSegmentsGeometry(); e.linGeo.setPositions(hart.length ? hart : new Float32Array(6)); e.zartGeo?.dispose(); e.zartGeo = zart.length ? new LineSegmentsGeometry().setPositions(zart) : null; for (const u of e.gruppen) this.welt.remove(u); e.gruppen = [];
    }
    Object.assign(e, { farbe: t.farbe, stoff: t.stoff, aus: !!t.aus, name: t.name, blass: !!t.blass }); this.werkstoff(e);
    const L = t.lagen?.length ? t.lagen : [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]];
    while (e.gruppen.length > L.length) this.welt.remove(e.gruppen.pop());
    while (e.gruppen.length < L.length && e.geo) { const u = new THREE.Group(), m = new THREE.Mesh(e.geo, e.mat), l = new LineSegments2(e.linGeo, this.linieMat); m.castShadow = m.receiveShadow = true; m.userData.t = e; u.matrixAutoUpdate = false; l.raycast = () => { }; u.add(m, l); let z = null; if (e.zartGeo) { z = new LineSegments2(e.zartGeo, this.zartMat); z.raycast = () => { }; u.add(z); } u.userData = { t: e, m, l, z }; this.welt.add(u); e.gruppen.push(u); }
    if (this.schnitt) this.werkstoff(e); e.gruppen.forEach((u, i) => { u.userData.i = i; u.userData.lage = new THREE.Matrix4().set(...L[i], 0, 0, 0, 1); u.visible = !e.aus; u.userData.m.material = e.mat; u.userData.l.visible = !e.blass && this.stil !== 'echt'; if (u.userData.z) u.userData.z.visible = u.userData.l.visible; }); this.stand = {}; this.lagen(); return e;
  }
  teilWeg(id) { const e = this.teile.get(id); if (!e) return; for (const u of e.gruppen) this.welt.remove(u); e.geo?.dispose(); e.linGeo?.dispose(); e.zartGeo?.dispose(); e.mat?.dispose(); e.rueck?.dispose(); this.teile.delete(id); this.lagen(); }
  leeren() { for (const id of [...this.teile.keys()]) this.teilWeg(id); }
  kasten(sichtbar) { const b = new THREE.Box3(), c = new THREE.Box3(); for (const e of this.teile.values()) { if (!e.geo || (sichtbar && e.aus)) continue; for (const u of e.gruppen) b.union(c.copy(e.geo.boundingBox).applyMatrix4(u.matrix)); } return b; }
  lagen() { // Explosion: Teile vom Schwerpunkt weg schieben, vor allem nach oben und unten
    const b = new THREE.Box3(), c = new THREE.Box3(); for (const e of this.teile.values()) if (e.geo) for (const u of e.gruppen) b.union(c.copy(e.geo.boundingBox).applyMatrix4(u.userData.lage)); this.ruhe = b.clone();
    const m = b.isEmpty() ? V(0, 0, 0) : b.getCenter(V(0, 0, 0)); m.z = b.isEmpty() ? 0 : b.min.z + (b.max.z - b.min.z) * 0.32;
    for (const e of this.teile.values()) for (const u of e.gruppen) { const p = c.copy(e.geo.boundingBox).applyMatrix4(u.userData.lage).getCenter(V(0, 0, 0)).sub(m); u.matrix.copy(u.userData.lage); if (this.zug) u.matrix.premultiply(new THREE.Matrix4().makeTranslation(p.x * this.zug * 0.55, p.y * this.zug * 0.55, p.z * this.zug * 3.4)); u.matrixWorldNeedsUpdate = true; }
    this.modellRadius = b.isEmpty() ? 60 : b.getSize(V(0, 0, 0)).length() / 2 * (1 + this.zug * 2); this.welt.updateMatrixWorld(true); this.schattenNeu = true; this.schnittStellen(); this.kameraStellen();
  }
  setzeZug(z) { this.zug = z; this.lagen(); }
  linienfarbe() { this.linieMat.color.set(this.dunkel && this.stil === 'roentgen' ? 0xdfe5ec : this.dunkel ? 0x0b0d0f : 0x15181c); if (this.stil === 'roentgen') this.linieMat.opacity = this.dunkel ? 0.5 : 0.7; }
  setzeStil(s) { this.stil = s; const echt = s === 'echt'; this.renderer.shadowMap.enabled = echt; this.sonne.visible = echt; this.sonne.castShadow = echt; this.kopflicht.intensity = echt ? 0.35 : s === 'roentgen' ? 0.8 : 1.4; this.szene.environmentIntensity = echt ? 0.85 : 1; this.linieMat.opacity = echt ? 0 : s === 'roentgen' ? 0.7 : 0.92; for (const e of this.teile.values()) { this.werkstoff(e); for (const u of e.gruppen) { u.userData.l.visible = !echt && !e.blass; if (u.userData.z) u.userData.z.visible = !echt && !e.blass; } } this.linienfarbe(); this.schattenNeu = true; this.zeichnen(); }
  thema(dunkel) { const t = dunkel ? 0x0b0d0f : 0x15181c, g = dunkel ? 0x30d158 : 0x00ae42; for (const m of [this.wahlMat, this.wahlLinie, this.wahlLinieDuenn]) m.color.set(g); this.zartMat.color.set(t); this.schnittMat.color.set(t); this.uTinte.value.set(t); this.dunkel = dunkel; this.linienfarbe(); this.bodenMesh.material.opacity = dunkel ? 0.55 : 0.34; this.schattenNeu = true; this.zeichnen(); }

  // ---------- Schnitt ----------
  schnittSeite(achse) { return V(0, 0, 1).applyQuaternion(this.q).getComponent({ x: 0, y: 1, z: 2 }[achse]) < 0; }
  setzeSchnitt(s) { const neu = !!s !== !!this.schnitt; this.schnitt = s; for (const m of [this.linieMat, this.zartMat]) { m.clippingPlanes = s ? [this.ebene] : null; m.clipping = !!s; m.stencilWrite = !!s; m.stencilRef = 1; m.stencilFunc = THREE.NotEqualStencilFunc; if (neu) m.needsUpdate = true; } this.bs.tiefe.clippingPlanes = s ? [this.ebene] : null; this.bs.tiefe.needsUpdate = true; this.schattenNeu = true; if (neu) { for (const e of this.teile.values()) this.werkstoff(e); } this.schnittStellen(); this.zeichnen(); }
  schnittStellen() {
    if (this.schnittLinie) { this.szene.remove(this.schnittLinie); this.schnittLinie.geometry.dispose(); this.schnittLinie = null; } if (!this.schnitt) return;
    if (this.schnitt.fest) { this.ebene.setFromNormalAndCoplanarPoint(V(...this.schnitt.n), V(...this.schnitt.o)); return; }
    const { achse, bei, um } = this.schnitt, b = this.kasten(true), i = { x: 0, y: 1, z: 2 }[achse], a = b.min.getComponent(i), e = b.max.getComponent(i), w = a + (e - a) * bei, n = V(0, 0, 0).setComponent(i, um ? 1 : -1); this.ebene.setFromNormalAndCoplanarPoint(n, V(0, 0, 0).setComponent(i, w)); this.schnitt.wert = w;
    const seg = []; for (const t of this.teile.values()) if (!t.aus && t.geo) for (const u of t.gruppen) schneiden(t.netz, u.matrix, this.ebene, seg);
    if (seg.length) { const g = new LineSegmentsGeometry(); g.setPositions(seg); this.schnittLinie = new LineSegments2(g, this.schnittMat); this.schnittLinie.raycast = () => { }; this.schnittLinie.visible = true; this.szene.add(this.schnittLinie); }
  }

  // ---------- Bodenschatten ----------
  bodenschattenBauen() {
    const g = this.bs = { ziel: new THREE.WebGLRenderTarget(512, 512), blur: new THREE.WebGLRenderTarget(512, 512), kam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) }; g.ziel.texture.generateMipmaps = g.blur.texture.generateMipmaps = false;
    this.bodenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: g.ziel.texture, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc })); this.bodenMesh.renderOrder = -1; this.szene.add(this.bodenMesh);
    g.tiefe = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); g.tiefe.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace(/gl_FragColor = vec4\( vec3\( 1\.0 - fragCoordZ \), opacity \);/, 'gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 1.6 ) );'); }; g.tiefe.depthTest = g.tiefe.depthWrite = true;
    const m = S => { const x = new THREE.ShaderMaterial(S); x.depthTest = false; return x; }; g.h = m(HorizontalBlurShader); g.v = m(VerticalBlurShader); g.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), g.h); g.quadKam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); g.quad.frustumCulled = false;
  }
  bodenschatten() {
    this.schattenNeu = false; const b = this.kasten(true), g = this.bs, r = this.renderer; this.bodenMesh.visible = !b.isEmpty() && !this.fest && !this.schattenAus; if (!this.bodenMesh.visible) return;
    const s = b.getSize(V(0, 0, 0)), m = b.getCenter(V(0, 0, 0)), k = Math.max(s.x, s.y) * 1.5 + 20, hoehe = Math.max(12, Math.min(s.z, k * 0.45)); Object.assign(g.kam, { left: -k / 2, right: k / 2, top: k / 2, bottom: -k / 2, near: 0, far: hoehe }); g.kam.position.set(m.x, m.y, b.min.z - 0.01); g.kam.up.set(0, 1, 0); g.kam.lookAt(m.x, m.y, b.min.z + 1); g.kam.updateProjectionMatrix(); g.kam.updateMatrixWorld();
    this.bodenMesh.scale.set(-k, k, 1); this.bodenMesh.position.set(m.x, m.y, b.min.z - 0.02);
    const alt = [this.szene.overrideMaterial, this.szene.environment]; this.bodenMesh.visible = false; const lin = []; this.szene.traverse(o => { if (o.isLineSegments2 && o.visible) { o.visible = false; lin.push(o); } }); const mk = this.marken.visible, ex = this.extra.visible; this.marken.visible = this.extra.visible = false; const sh = r.shadowMap.enabled; r.shadowMap.enabled = false;
    this.szene.overrideMaterial = g.tiefe; r.setRenderTarget(g.ziel); r.clear(); r.render(this.szene, g.kam); this.szene.overrideMaterial = alt[0]; for (const o of lin) o.visible = true; this.marken.visible = mk; this.extra.visible = ex; r.shadowMap.enabled = sh;
    for (const f of [3.2, 1.2]) for (const [q, z, mat] of [[g.ziel, g.blur, g.h], [g.blur, g.ziel, g.v]]) { mat.uniforms.tDiffuse.value = q.texture; (mat.uniforms.h || mat.uniforms.v).value = f / 256; g.quad.material = mat; r.setRenderTarget(z); r.clear(); r.render(g.quad, g.quadKam); }
    r.setRenderTarget(null); this.bodenMesh.visible = true;
    const d = this.sonne, R = this.modellRadius * 1.25; d.position.set(m.x - R * 0.9, m.y - R * 1.2, m.z + R * 2.1); d.target.position.copy(m); d.target.updateMatrixWorld(); Object.assign(d.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 0.1, far: R * 6 }); d.shadow.camera.updateProjectionMatrix(); d.shadow.mapSize.set(2048, 2048); d.shadow.bias = -0.0006; d.shadow.normalBias = R / 900; d.shadow.radius = 5;
  }

  // ---------- Zeichnen ----------
  zeichnen() { if (this.geplant) return; this.geplant = true; requestAnimationFrame(() => { this.geplant = false; this.jetzt(); }); }
  jetzt() {
    if (this.schattenNeu) this.bodenschatten(); const k = this.kamera;
    this.kopflicht.position.copy(k.position).add(V(-0.55, 0.75, 0.35).multiplyScalar(this.dist * 0.7).applyQuaternion(this.q)); this.kopflicht.target.position.copy(this.ziel); this.kopflicht.target.updateMatrixWorld();
    this.renderer.render(this.szene, k); this.beim.gezeichnet?.();
  }
  bildDaten(hinter = '#ffffff', breite = 2000) { // Foto der Ansicht
    const w = this.w, h = this.h, r = this.renderer; r.setPixelRatio(breite / w); r.setSize(w, h, false); this.uDpr.value = breite / w; this.jetzt(); const c = document.createElement('canvas'); c.width = this.bild.width; c.height = this.bild.height; const x = c.getContext('2d'); x.fillStyle = hinter; x.fillRect(0, 0, c.width, c.height); x.drawImage(this.bild, 0, 0); r.setPixelRatio(this.dpr); r.setSize(w, h, false); this.uDpr.value = this.dpr; this.jetzt(); return c;
  }

  // ---------- Anfassen ----------
  treffen(x, y, nur) { // Was liegt unter dem Finger? {t, i, flaeche, kante, p}
    this.strahlVon(x, y); const m = []; for (const e of this.teile.values()) if (!e.aus && !e.blass && (!nur || nur === e.id)) for (const u of e.gruppen) m.push(u.userData.m);
    const h = this.strahl.intersectObjects(m, false).filter(q => !this.schnitt || this.ebene.distanceToPoint(q.point) >= -1e-6); if (!h.length) return this.kanteNah(x, y, null, nur);
    const t = h[0].object.userData.t, u = h[0].object.parent, f = flaecheVon(t.netz, h[0].faceIndex), k = this.kanteNah(x, y, u, nur, h[0].distance); return { t, i: u.userData.i, flaeche: f, p: h[0].point.toArray(), ...(k ? { kante: k.kante } : {}) };
  }
  kanteNah(x, y, gruppe, nur, weit = Infinity) {
    let best = null, bd = matchMedia('(pointer: coarse)').matches ? 15 : 7; const us = gruppe ? [gruppe] : [...this.teile.values()].filter(e => !e.aus && !e.blass && (!nur || nur === e.id)).flatMap(e => e.gruppen); const M = new THREE.Matrix4(), W = this.w / 2, H = this.h / 2, a = V(0, 0, 0), b = V(0, 0, 0), kp = this.kamera.position;
    for (const u of us) {
      const n = u.userData.t.netz; if (!n) continue; if (!gruppe && us.length > 40) continue; M.multiplyMatrices(this.kamera.projectionMatrix, this.kamera.matrixWorldInverse).multiply(u.matrixWorld); const L = n.linien;
      n.kanten.forEach((k, ki) => { for (let j = k[0]; j < k[0] + k[1]; j += 2) { a.fromArray(L, j * 3).applyMatrix4(M); b.fromArray(L, j * 3 + 3).applyMatrix4(M); const ax = (a.x + 1) * W, ay = (1 - a.y) * H, bx = (b.x + 1) * W, by = (1 - b.y) * H, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)), d = Math.hypot(ax + dx * t - x, ay + dy * t - y); if (d < bd) { const m = M.elements, tief = i => m[3] * L[i] + m[7] * L[i + 1] + m[11] * L[i + 2] + m[15], wa = tief(j * 3), wb = tief(j * 3 + 3), w = V(0, 0, 0).fromArray(L, j * 3).lerp(V(0, 0, 0).fromArray(L, j * 3 + 3), t * wa / ((1 - t) * wb + t * wa)).applyMatrix4(u.matrixWorld); if (w.distanceTo(kp) > weit * 1.004 + 0.4 || (this.schnitt && this.ebene.distanceToPoint(w) < -1e-3)) continue; bd = d; best = { t: u.userData.t, i: u.userData.i, kante: ki, p: w.toArray() }; } } });
    } return best;
  }
  markenLeeren() { for (const o of [...this.marken.children]) { o.geometry.dispose(); this.marken.remove(o); } }
  markieren(liste) { // [{id, i, flaeche} | {id, i, kante} | {id}]
    this.markenLeeren();
    for (const w of liste) {
      const e = this.teile.get(w.id); if (!e?.geo) continue; const us = w.i === undefined ? e.gruppen : [e.gruppen[w.i]].filter(Boolean);
      for (const u of us) {
        let o; if (w.kante !== undefined) { const k = e.netz.kanten[w.kante]; if (!k) continue; const g = new LineSegmentsGeometry(); g.setPositions(e.netz.linien.slice(k[0] * 3, (k[0] + k[1]) * 3)); o = new LineSegments2(g, this.wahlLinie); o.raycast = () => { }; }
        else if (w.flaeche !== undefined) { const f = e.netz.flaechen[w.flaeche]; if (!f) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', e.geo.attributes.position); g.setIndex(new THREE.BufferAttribute(e.netz.idx.slice(f[0], f[0] + f[1]), 1)); o = new THREE.Mesh(g, this.wahlMat); }
        else { o = new LineSegments2(e.linGeo.clone(), this.wahlLinieDuenn); o.raycast = () => { }; }
        o.matrixAutoUpdate = false; o.matrix.copy(u.matrix); o.renderOrder = 5; this.marken.add(o);
      }
    }
    this.marken.updateMatrixWorld(true); this.zeichnen();
  }
}

// Die äußersten Punkte eines Teils in 26 Richtungen: reicht, um es passend ins Bild zu setzen
const RICHTUNGEN = []; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) if (x || y || z) { const l = Math.hypot(x, y, z); RICHTUNGEN.push([x / l, y / l, z / l]); }
function huelle(n) { return n.huelle ||= (() => { const P = n.pos, w = new Float64Array(26).fill(-Infinity), k = new Int32Array(26); for (let i = 0; i < P.length; i += 3) for (let r = 0; r < 26; r++) { const d = RICHTUNGEN[r], s = P[i] * d[0] + P[i + 1] * d[1] + P[i + 2] * d[2]; if (s > w[r]) { w[r] = s; k[r] = i; } } return [...new Set(k)].map(i => [P[i], P[i + 1], P[i + 2]]); })(); }

// Kanten, an denen die Fläche weich weiterläuft (Rundungen, Nähte), getrennt von den harten
function kantenSortieren(n) {
  if (n.sortiert) return n.sortiert; const P = n.pos, N = n.nor, L = n.linien, I = n.idx, ort = new Map(), nr = (A, i) => { const x = Math.round(A[i] * 250), y = Math.round(A[i + 1] * 250), z = Math.round(A[i + 2] * 250); return (x + 1048576) * 4398046511104 + (y + 1048576) * 2097152 + z + 1048576; };
  const lp = new Int32Array(L.length / 3); for (let i = 0; i < lp.length; i++) { const k = nr(L, i * 3); let j = ort.get(k); if (j === undefined) ort.set(k, j = ort.size); lp[i] = j; }
  const vp = new Int32Array(P.length / 3); for (let i = 0; i < vp.length; i++) { const j = ort.get(nr(P, i * 3)); vp[i] = j === undefined ? -1 : j; }
  // Je Kantenstück die Normalen der beiden angrenzenden Flächen vergleichen
  const G = ort.size, st = new Map(); for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) { const a = I[i + e], b = I[i + (e + 1) % 3], x = vp[a], y = vp[b]; if (x < 0 || y < 0 || x === y) continue; const k = x < y ? x * G + y : y * G + x, o = st.get(k); if (o === undefined) st.set(k, a * 4 + 1); else if (o % 4 === 1) { const c = (o - 1) / 4, d = [a, b].reduce((m, v) => Math.max(m, N[c * 3] * N[v * 3] + N[c * 3 + 1] * N[v * 3 + 1] + N[c * 3 + 2] * N[v * 3 + 2]), -1); st.set(k, d > 0.985 ? 2 : 3); } }
  const hart = [], zart = []; for (const k of n.kanten) { let ja = 0, nein = 0; for (let j = k[0]; j < k[0] + k[1]; j += 2) { const x = lp[j], y = lp[j + 1], w = st.get(x < y ? x * G + y : y * G + x); if (w === 2) ja++; else if (w === 3) nein++; } const z = ja > nein ? zart : hart; for (let j = k[0] * 3; j < (k[0] + k[1]) * 3; j++) z.push(L[j]); }
  return n.sortiert = [new Float32Array(hart), new Float32Array(zart)];
}

// ---------- Netz auswerten ----------
export function flaecheVon(n, dreieck) { const i = dreieck * 3, f = n.flaechen; let a = 0, b = f.length - 1; while (a < b) { const m = (a + b + 1) >> 1; f[m][0] <= i ? a = m : b = m - 1; } return a; }
export function flaechenInfo(n, i) {
  const f = n.flaechen[i], P = n.pos, I = n.idx, N = n.nor; let A = 0; const m = [0, 0, 0], nn = [0, 0, 0];
  for (let j = f[0]; j < f[0] + f[1]; j += 3) { const a = I[j] * 3, b = I[j + 1] * 3, c = I[j + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, s = Math.hypot(x, y, z) / 2; A += s; nn[0] += x; nn[1] += y; nn[2] += z; for (let k = 0; k < 3; k++) m[k] += s * (P[a + k] + P[b + k] + P[c + k]) / 3; }
  const l = Math.hypot(...nn) || 1, aus = { t: f[2], m: m.map(x => x / (A || 1)), n: nn.map(x => x / l), inhalt: A };
  if (f[2] === 'CYLINDRE') { const a = I[f[0]] * 3; let best = 0; for (let j = f[0]; j < f[0] + f[1]; j++) { const b = I[j] * 3, dn = [0, 1, 2].map(k => N[a + k] - N[b + k]), q = dn[0] ** 2 + dn[1] ** 2 + dn[2] ** 2; if (q > best) { best = q; const ax = [N[a + 1] * N[b + 2] - N[a + 2] * N[b + 1], N[a + 2] * N[b] - N[a] * N[b + 2], N[a] * N[b + 1] - N[a + 1] * N[b]], al = Math.hypot(...ax); aus.r = Math.abs(dn.reduce((s, x, k) => s + x * (P[a + k] - P[b + k]), 0) / q); if (al > 1e-3) aus.achse = ax.map(x => x / al); aus.c = [0, 1, 2].map(k => P[a + k] - N[a + k] * dn.reduce((s, x, kk) => s + x * (P[a + kk] - P[b + kk]), 0) / q); } } }
  return aus;
}
export function kantenInfo(n, i) {
  const k = n.kanten[i], L = n.linien; let s = 0; const st = []; for (let j = k[0]; j < k[0] + k[1]; j += 2) { const a = [L[j * 3], L[j * 3 + 1], L[j * 3 + 2]], b = [L[j * 3 + 3], L[j * 3 + 4], L[j * 3 + 5]], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); st.push([a, b, l]); s += l; }
  let h = s / 2, m = st[0][0]; for (const [a, b, l] of st) { if (h <= l) { const t = l ? h / l : 0; m = a.map((x, q) => x + (b[q] - x) * t); break; } h -= l; }
  const a = st[0][0], b = st.at(-1)[1], d = b.map((x, q) => x - a[q]), dl = Math.hypot(...d); return { t: k[2], l: s, m, r: k[3] || 0, a, b, ...(k[2] === 'LINE' && dl ? { d: d.map(x => x / dl) } : {}) };
}
function schneiden(n, M, ebene, aus) { // Schnittlinie eines Netzes mit der Ebene
  const e = ebene.clone().applyMatrix4(M.clone().invert()), N = e.normal, c = e.constant, P = n.pos, I = n.idx, m = M.elements, v = P.length / 3, d = schneiden.d?.length >= v ? schneiden.d : schneiden.d = new Float32Array(v * 1.5 | 0); let pos = false, neg = false;
  for (let i = 0, j = 0; i < v; i++, j += 3) { const x = d[i] = N.x * P[j] + N.y * P[j + 1] + N.z * P[j + 2] + c; if (x > 0) pos = true; else neg = true; } if (!pos || !neg) return;
  const p = (a, b) => { const t = d[a] / (d[a] - d[b]), x = P[a * 3] + (P[b * 3] - P[a * 3]) * t, y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t, z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t; aus.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); };
  for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], q = I[i + 2], s = (d[a] > 0) + (d[b] > 0) * 2 + (d[q] > 0) * 4; if (s === 0 || s === 7) continue; if (s === 1 || s === 6) { p(a, b); p(a, q); } else if (s === 2 || s === 5) { p(b, a); p(b, q); } else { p(q, a); p(q, b); } }
}
