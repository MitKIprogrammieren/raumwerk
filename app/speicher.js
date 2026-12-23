// Projekte merken: an einem festen Ort (Claude-Konto oder eigener Server, also auf allen Geräten) und zusätzlich in diesem Browser.
let fern = null, idb = null; const mem = { p: new Map(), g: new Map() };
const oeffnen = () => new Promise(ja => { try { const r = indexedDB.open('raumwerk', 1); r.onupgradeneeded = () => { r.result.createObjectStore('p'); r.result.createObjectStore('g'); }; r.onsuccess = () => ja(r.result); r.onerror = () => ja(null); r.onblocked = () => ja(null); } catch (e) { ja(null); } });
const lokal = (s, art, ...a) => new Promise(ja => { if (!idb) { const m = mem[s]; if (art === 'put') { m.set(a[1], a[0]); return ja(true); } if (art === 'delete') { m.delete(a[0]); return ja(true); } if (art === 'getAll') return ja([...m.values()]); return ja(m.get(a[0])); } try { const t = idb.transaction(s, art === 'get' || art === 'getAll' ? 'readonly' : 'readwrite'), r = t.objectStore(s)[art](...a); r.onsuccess = () => ja(art === 'put' || art === 'delete' ? true : r.result); r.onerror = () => ja(undefined); } catch (e) { ja(undefined); } });
const mitFrist = (p, ms) => Promise.race([p, new Promise((_, n) => setTimeout(() => n(new Error('Zeit abgelaufen')), ms))]), name = s => s.replace(/[^\w-]/g, '_');
export async function starten() { idb = await oeffnen(); }
export const ort = () => fern ? 'fern' : idb ? 'browser' : 'sitzung';

// ---------- Fester Ort 1: Claude-Konto. Ein Eintrag darf höchstens 256 KiB groß sein, deshalb wird langer Text in Stücke geteilt. ----------
async function konto() {
  const c = globalThis.claude; if (!c?.use) return null; const [db, u] = await Promise.all([c.use('db'), c.use('user')]), wer = db && u && await u.id(); if (!wer) return null;
  const STUECK = 200000, ref = (art, id, i) => db.doc(`data/users/${wer}/${art}_${name(id)}_${i}`), kopf = async (art, id) => { const s = await mitFrist(ref(art, id, 0).get(), 15000); return s.exists ? s.data() : null; };
  const setzen = async (art, id, text, dazu) => { const n = Math.max(1, Math.ceil(text.length / STUECK)); for (let i = n - 1; i >= 0; i--) await ref(art, id, i).set({ art, n, t: text.slice(i * STUECK, (i + 1) * STUECK), ...(i ? {} : dazu) }); };
  const lesen = async (art, id) => { const x = await kopf(art, id); if (!x) return null; let t = x.t; for (let i = 1; i < x.n; i++) { const s = await mitFrist(ref(art, id, i).get(), 15000); if (!s.exists) return null; t += s.data().t; } return t; };
  const weg = async (art, id) => { const x = await kopf(art, id); if (x) for (let i = x.n - 1; i >= 0; i--) await ref(art, id, i).delete(); };
  return {
    liste: async () => (await mitFrist(db.collection(`data/users/${wer}`).where('art', '==', 'projekt').get(), 10000)).docs.map(d => d.data()).filter(x => x.id).map(x => ({ id: x.id, name: x.name, zeit: x.zeit })),
    laden: async id => { const t = await lesen('projekt', id); return t ? JSON.parse(t) : null; }, setzen: d => setzen('projekt', d.id, JSON.stringify(d), { id: d.id, name: d.name, zeit: d.zeit }), weg: id => weg('projekt', id),
    formDa: async q => !!await kopf('form', q), formLesen: q => lesen('form', q), formSetzen: async (q, t) => { if (t.length < 12e6) await setzen('form', q, t); }, formWeg: q => weg('form', q)
  };
}
// ---------- Fester Ort 2: eigener Server (NUC). Er setzt beim Ausliefern RAUMWERK_SERVER in die Seite. ----------
async function server() {
  const B = globalThis.RAUMWERK_SERVER; if (!B) return null; const ruf = async (p, o = {}, ms = 20000) => { const r = await mitFrist(fetch(B + p, o), ms); if (r.status === 404) return null; if (!r.ok) throw new Error('Server ' + r.status); return r; }, put = (p, t, ms) => ruf(p, { method: 'PUT', body: t }, ms);
  if (!await ruf('projekte', {}, 6000)) return null; const n = q => 'formen/' + name(q);
  return {
    liste: async () => (await (await ruf('projekte')).json()).projekte, laden: async id => (await ruf('projekte/' + name(id)))?.json() ?? null, setzen: d => put('projekte/' + name(d.id), JSON.stringify(d)), weg: id => ruf('projekte/' + name(id), { method: 'DELETE' }),
    formDa: async q => !!await ruf(n(q), { method: 'HEAD' }), formLesen: async q => (await ruf(n(q), {}, 60000))?.text() ?? null, formSetzen: (q, t) => put(n(q), t, 120000), formWeg: q => ruf(n(q), { method: 'DELETE' })
  };
}
// Kommt nach dem Start dazu; solange liegt alles in diesem Browser.
export async function verbinden() { try { fern = await server() || await konto(); } catch (e) { fern = null; } return !!fern; }

export async function liste() { // nur Name und Zeit; das Projekt selbst kommt erst beim Öffnen
  const l = new Map(); for (const p of await lokal('p', 'getAll') || []) if (p?.id) l.set(p.id, { id: p.id, name: p.name, zeit: p.zeit });
  if (fern) try { for (const x of await fern.liste()) { const a = l.get(x.id); if (!a || (x.zeit || 0) > (a.zeit || 0)) l.set(x.id, x); } } catch (e) { }
  return [...l.values()].sort((a, b) => (b.zeit || 0) - (a.zeit || 0));
}
export async function laden(id) { const a = await lokal('p', 'get', id); if (fern) try { const d = await fern.laden(id); if (d && (!a || (d.zeit || 0) > (a.zeit || 0))) return d; } catch (e) { } return a; }
// Immer nur ein Schreibvorgang zugleich; was währenddessen dazukommt, wird danach in einem Rutsch gesichert.
let laeuft = null, naechster = null;
export function sichern(dok) { naechster = { ...dok, zeit: Date.now() }; return laeuft ||= (async () => { let o = null; try { while (naechster) { const d = naechster; naechster = null; o = await lokal('p', 'put', d, d.id) ? idb ? 'browser' : 'sitzung' : null; if (fern) try { await fern.setzen(d); o = 'fern'; } catch (e) { o &&= 'nurhier'; } } } finally { laeuft = null; } return o; })(); }
const quellen = d => (d?.teile || []).flatMap(t => t.schritte.filter(s => s.typ === 'import' && s.quelle.startsWith('geo:')).map(s => s.quelle));
export async function loeschen(id) { // übernommene Formen mit löschen, wenn kein anderes Projekt sie braucht
  const weg = new Set(quellen(await laden(id))); if (weg.size) for (const p of await liste()) if (p.id !== id) for (const q of quellen(await laden(p.id))) weg.delete(q);
  await lokal('p', 'delete', id); if (fern) try { await fern.weg(id); } catch (e) { } for (const q of weg) { await lokal('g', 'delete', q); if (fern) try { await fern.formWeg(q); } catch (e) { } }
}
export async function geoSetzen(q, text) { await lokal('g', 'put', text, q); if (fern) try { await fern.formSetzen(q, text); } catch (e) { } }
export async function geoLesen(q) { const a = await lokal('g', 'get', q); if (a || !fern) return a; try { const t = await fern.formLesen(q); if (t) await lokal('g', 'put', t, q); return t; } catch (e) { return null; } }
// Was ohne Verbindung in diesem Browser entstanden ist, am festen Ort nachtragen
export async function nachtragen() { if (!fern) return; try { const da = new Map((await fern.liste()).map(x => [x.id, x.zeit || 0])); for (const p of await lokal('p', 'getAll') || []) if (p?.id && (p.zeit || 0) > (da.get(p.id) ?? -1)) { for (const q of quellen(p)) { const g = await lokal('g', 'get', q); if (g && !await fern.formDa(q)) await fern.formSetzen(q, g); } await fern.setzen(p); } } catch (e) { } }
