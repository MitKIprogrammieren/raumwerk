# Raumwerk

Eigenes CAD-Programm für Browser, Handy und Rechner, im Aussehen von SchichtLohn („SL-Look“).
Ein 3D-Modell drehen, Teile ausblenden, auseinanderziehen, aufschneiden – und selbst zeichnen:
Skizzen, Grundkörper, Löcher, Rundungen, Fasen, Aushöhlen, Verbinden, Spiegeln, Reihen.
Ausgabe als STEP (Fusion, SolidCraft), 3MF mit Farben (Bambu Studio), STL und Bild.

Als Beispiel ist das Reaktionsspiel „Flitzefinger“ mit allen Teilen dabei.

## Aufbau

| Ordner / Datei | Was |
|---|---|
| `app/index.html`, `app/stil.css` | Seite und Aussehen |
| `app/app.js` | Bedienung: Werkzeuge, Karten, Listen, Fenster |
| `app/ansicht.js` | 3D-Ansicht (three.js): Kamera, Finger, Schnitt, Explosion, Auswahl |
| `app/skizze.js`, `app/formen.js` | Zeichnen auf einer Ebene, Einrasten, Maße |
| `app/rechnen.js`, `app/arbeiter.js`, `app/kern.js` | Schritte eines Teils ausrechnen, läuft neben der Oberfläche |
| `app/ausgabe.js` | STL und 3MF schreiben |
| `app/speicher.js` | Projekte merken: Server, Claude-Konto oder nur dieser Browser |
| `app/zeichen.js` | Symbole und Logo aus Schichten |
| `app/lib/` | three.js, replicad, OpenCascade (gepackt), Schrift und Lizenzen |
| `server/server.py` | Kleiner Server für den NUC, nur Standardbibliothek |
| `nuc/compose.yaml` | Der Docker-Stack `raumwerk` (Port 8140) |
| `tools/selbsttest.py` | Vor jedem Hochladen laufen lassen |

## Auf dem NUC

Der Stack holt beim Start `server/server.py` aus `main` und danach alle 10 Minuten den neuesten Stand der App.
Ohne Internet läuft der letzte Stand weiter. Daten liegen unter `/opt/stacks/raumwerk/daten`:
`projekte/`, `formen/` (geladene STEP-Körper), `verlauf/` (ein Stand je Tag, höchstens 30) und `papierkorb/`.

## Lizenzen

three.js und replicad: MIT. OpenCascade: LGPL 2.1, unverändert eingebunden (`replicad-opencascadejs` 1.2.1).
Schrift Barlow: SIL Open Font License. Die Texte liegen in `app/lib/`.
