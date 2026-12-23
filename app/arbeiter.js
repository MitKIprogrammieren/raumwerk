// Läuft im Hintergrund: lädt OpenCascade und rechnet, ohne dass die Ansicht ruckelt.
import opencascade from './lib/replicad_single.js';
import * as K from './rechnen.js';
import { ausText, entpacken } from './kern.js';

let oc = null; const staende = new Map(); const { R } = K;
const melden = a => postMessage({ art: 'fortschritt', anteil: a });
async function kernLaden() {
  const plan = await (await fetch(new URL('./lib/kern.json', import.meta.url))).json(); let da = 0; const texte = [];
  for (const d of plan.teile) { const r = await fetch(new URL('./lib/' + d, import.meta.url)); if (!r.ok) throw new Error('Der Zeichenkern lässt sich nicht laden'); const l = r.body.getReader(), td = new TextDecoder('latin1'); let t = ''; for (;;) { const { done, value } = await l.read(); if (done) break; t += td.decode(value, { stream: true }); da += value.length; melden(Math.min(0.97, da / plan.laenge)); } texte.push(ausText(t)); }
  const wasm = await entpacken(new Blob(texte)); texte.length = 0;
  oc = await opencascade({ print() { }, printErr() { }, instantiateWasm(imp, fertig) { WebAssembly.instantiate(wasm, imp).then(r => fertig(r.instance, r.module)); return {}; } });
  K.kernSetzen(oc); melden(1);
  try { await R.loadFont(await (await fetch(new URL('./lib/Barlow-SemiBold.ttf', import.meta.url))).arrayBuffer()); } catch (e) { }
}
// Lage: 12 Zahlen, zeilenweise (Drehung und Verschiebung)
function verlegen(form, l) { const t = new oc.gp_Trsf(); t.SetValues(...l); const o = new oc.TopLoc_Location(t), g = R.cast(form.wrapped.Moved(o, false)); o.delete(); t.delete(); return g; }
function umkehren(l) { const r = [l[0], l[4], l[8], l[1], l[5], l[9], l[2], l[6], l[10]], p = [l[3], l[7], l[11]], q = [0, 1, 2].map(i => -(r[i * 3] * p[0] + r[i * 3 + 1] * p[1] + r[i * 3 + 2] * p[2])); return [r[0], r[1], r[2], q[0], r[3], r[4], r[5], q[1], r[6], r[7], r[8], q[2]]; }
function mal(a, b) { const z = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) z.push(a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0)); return z; }
const EINS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
function rechne(teil, alle, tiefe = 0) {
  return K.teilRechnen(teil, id => { const b = alle?.find(t => t.id === id); if (!b || tiefe > 6) return null; const e = rechne(b, alle, tiefe + 1); if (!e.form) return null; const L = mal(umkehren(teil.lagen?.[0] || EINS), b.lagen?.[0] || EINS); return { form: verlegen(e.form, L), stand: JSON.stringify(b.schritte) + L.join() }; });
}
// OpenCascade erwartet lineare Farben und rechnet sie beim Schreiben um; ohne das kämen alle Farben zu hell in Fusion an
const linear = h => '#' + [1, 3, 5].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 255).toString(16).padStart(2, '0'); }).join('');
const antworten = {
  starten: kernLaden,
  async vorrat(m) { K.vorratSetzen(m.quelle, m.brep ?? new TextDecoder().decode(await entpacken(ausText(m.text)))); },
  rechnen(m) {
    const r = rechne(m.teil, m.alle), aus = { infos: r.infos, ebenen: r.ebenen };
    if (m.basis !== undefined) { const b = K.teilRechnen({ id: m.teil.id + '#basis', schritte: m.teil.schritte.slice(0, m.basis) }, id => null); aus.basis = b.form ? K.netz(b.form, 0.8) : null; }
    if (r.form) { aus.netz = K.netz(r.form, m.fein || 1); aus.masse = K.masse(r.form); } const weg = []; for (const n of [aus.netz, aus.basis]) if (n) weg.push(n.pos.buffer, n.nor.buffer, n.idx.buffer, n.linien.buffer); return [aus, weg];
  },
  async step(m) { const liste = []; for (const t of m.teile) { const r = rechne(t, m.alle); if (!r.form) continue; (t.lagen?.length ? t.lagen : [EINS]).forEach((l, i) => liste.push({ shape: verlegen(r.form, l), name: t.name + (t.lagen?.length > 1 ? ' ' + (i + 1) : ''), color: linear(t.farbe), alpha: 1 })); } const b = await R.exportSTEP(liste, { unit: 'MM' }); const p = await b.arrayBuffer(); return [{ daten: p }, [p]]; },
  async stepLesen(m) { const f = await R.importSTEP(new Blob([m.daten])); const s = f.solids, l = (s.length ? s : [f]).slice(0, 400); return { teile: l.map(x => ({ brep: x.serialize() })) }; },
  brep(m) { const r = rechne(m.teil, m.alle); return { brep: r.form?.serialize() }; }
};
let kette = Promise.resolve();
onmessage = e => { const m = e.data; kette = kette.then(async () => { try { const r = await antworten[m.art](m), [a, weg] = Array.isArray(r) ? r : [r || {}, []]; postMessage({ nr: m.nr, ...a }, weg); } catch (x) { postMessage({ nr: m.nr, fehler: String(x?.message || x || 'Unbekannter Fehler') }); } }); };
