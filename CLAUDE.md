# Hinweise für Claude

- Raumwerk ist eine eigene App und bleibt getrennt von Bauwerk (Repo Werke). Nichts von hier dort einbauen.
- Commits als MitKIprogrammieren (`-c user.name="MitKIprogrammieren" -c user.email="MitKIprogrammieren@users.noreply.github.com"`).
- Bei allem Optischen erst eine Vorschau rendern und zeigen, dann einbauen. Aussehen: Stil „Klar“ aus SchichtLohn (`app/index.html` dort, `STILE.klar`), Symbole aus Schichtstreifen (`app/zeichen.js`).
- Vor jedem Hochladen `python3 tools/selbsttest.py` laufen lassen – nur hochladen, wenn „Alles in Ordnung.“ kommt.
- Der Stack `raumwerk` auf dem NUC (Port 8140) lädt `server/server.py` beim Start und `app/` alle 10 Minuten aus `main`. Ordner- und Dateinamen nicht ändern, ohne den Stack mit umzustellen. Änderungen an `server.py` greifen erst nach einem Neustart des Stacks.
- Dieselbe App läuft auch als Claude-Artefakt „Raumwerk“. Änderungen an `app/` dort ebenfalls einspielen, damit beide gleich bleiben. Der Server setzt nur beim Ausliefern `RAUMWERK_SERVER` in die Seite.
