// Draht zum Rechenkern im Hintergrund. Je Teil zählt nur die neueste Anfrage.
export class Kern {
  constructor(beiFortschritt) { this.offen = new Map(); this.nr = 0; this.warte = new Map(); this.laeuft = new Map(); this.fortschritt = beiFortschritt; this.vorraete = new Set(); }
  starten() {
    if (this.bereit) return this.bereit; this.w = new Worker(new URL('./arbeiter.js', import.meta.url), { type: 'module' });
    this.w.onmessage = e => { const m = e.data; if (m.art === 'fortschritt') return this.fortschritt?.(m.anteil); const o = this.offen.get(m.nr); if (!o) return; this.offen.delete(m.nr); m.fehler ? o.nein(new Error(m.fehler)) : o.ja(m); };
    this.w.onerror = e => { for (const o of this.offen.values()) o.nein(new Error(e.message || 'Der Rechenkern ist ausgefallen')); this.offen.clear(); };
    return this.bereit = this.frage('starten', {}).then(() => { this.da = true; });
  }
  frage(art, daten, weg = []) { return new Promise((ja, nein) => { const nr = ++this.nr; this.offen.set(nr, { ja, nein }); this.w.postMessage({ nr, art, ...daten }, weg); }); }
  async vorratBereit(quellen, holen) { for (const q of quellen) if (!this.vorraete.has(q)) { const d = await holen(q); if (!d) throw new Error('Die Geometrie zu „' + q + '“ fehlt'); await this.frage('vorrat', { quelle: q, ...d }); this.vorraete.add(q); } }
  // Rechnet ein Teil. Kommt währenddessen eine neuere Fassung, wird die alte übersprungen (Antwort null).
  rechnen(schluessel, daten) {
    return new Promise((ja, nein) => { const w = this.warte.get(schluessel); if (w) w.ja(null); this.warte.set(schluessel, { daten, ja, nein }); this.weiter(schluessel); });
  }
  weiter(s) { if (this.laeuft.get(s)) return; const w = this.warte.get(s); if (!w) return; this.warte.delete(s); this.laeuft.set(s, true); this.frage('rechnen', w.daten).then(w.ja, w.nein).finally(() => { this.laeuft.delete(s); this.weiter(s); }); }
}
// Gepackte Dateien liegen als Text vor (base64 von gzip), damit sie überall geladen werden dürfen.
export function ausText(t) { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
export async function entpacken(u) { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
export async function packen(u) { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
export function zuText(u) { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
