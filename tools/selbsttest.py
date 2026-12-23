#!/usr/bin/env python3
"""Selbsttest für Raumwerk – vor jedem Hochladen laufen lassen:  python3 tools/selbsttest.py"""
import gzip, json, os, re, shutil, socket, struct, subprocess, sys, tempfile, time, urllib.error, urllib.request
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEHLER = []


def pruefe(name, gut, info=""):
    print(("  ok     " if gut else "  FEHLER ") + name + ("" if gut else f"  → {info}"))
    if not gut:
        FEHLER.append(name)


def anfrage(basis, methode, pfad, rumpf=None, **kopf):
    daten = rumpf if isinstance(rumpf, (bytes, type(None))) else json.dumps(rumpf).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(basis + pfad, data=daten, method=methode, headers=kopf), timeout=20) as a:
            return a.status, a.read(), a.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def dateien():
    print("Dateien")
    h = open(f"{REPO}/app/index.html", encoding="utf-8").read()
    pruefe("Seite hat Kopf und Skript", "</head>" in h and 'src="app.js"' in h)
    fehlt = []
    for w, _, n in os.walk(f"{REPO}/app"):
        for d in n:
            p = os.path.join(w, d)
            if d.endswith(".js"):
                for m in re.findall(r"""(?:from|import)\s*['"](\./[^'"]+)['"]""", open(p, encoding="utf-8").read()):
                    if not os.path.isfile(os.path.join(w, m)):
                        fehlt.append(f"{d}: {m}")
    pruefe("Alle eingebundenen Dateien sind da", not fehlt, fehlt[:5])
    b = json.load(open(f"{REPO}/app/beispiele/flitzefinger.json", encoding="utf-8"))
    pruefe("Beispiel Flitzefinger vollständig", len(b["teile"]) == 49 and all(os.path.isfile(f"{REPO}/app/beispiele/flitz/{i}.txt") for i in range(49)))
    if shutil.which("node"):
        for d in sorted(os.listdir(f"{REPO}/app")):
            if d.endswith(".js"):
                with tempfile.TemporaryDirectory() as t:
                    shutil.copy(f"{REPO}/app/{d}", f"{t}/p.mjs")
                    r = subprocess.run(["node", "--check", f"{t}/p.mjs"], capture_output=True, text=True)
                    pruefe(f"{d} ohne Schreibfehler", r.returncode == 0, r.stderr[:300])


def server():
    print("Server")
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    daten = tempfile.mkdtemp()
    p = subprocess.Popen([sys.executable, "-B", f"{REPO}/server/server.py"], env={**os.environ, "PORT": str(port), "DATEN": daten, "QUELLE": REPO}, stdout=subprocess.DEVNULL, stderr=open(f"{daten}-fehler.txt", "w"))
    B = f"http://127.0.0.1:{port}"
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(B + "/gesund", timeout=2)
                break
            except OSError:
                time.sleep(0.1)
        c, r, k = anfrage(B, "GET", "/")
        pruefe("Startseite mit Server-Kennung", c == 200 and b'RAUMWERK_SERVER = "api/"' in r and b"manifest.webmanifest" in r, c)
        for n, art in (("/app.js", "text/javascript"), ("/lib/kern-1.txt", "text/plain"), ("/lib/Barlow-SemiBold.ttf", "font/ttf"), ("/icon-180.png", "image/png"), ("/manifest.webmanifest", "application/manifest+json")):
            c, r, k = anfrage(B, "GET", n)
            pruefe(f"{n} kommt richtig an", c == 200 and k["Content-Type"].startswith(art) and len(r) > 100, (c, k["Content-Type"]))
        c, r, k = anfrage(B, "GET", "/app.js")
        pruefe("Unveränderte Dateien werden nicht neu geladen", anfrage(B, "GET", "/app.js", **{"If-None-Match": k["ETag"]})[0] == 304)
        pruefe("Ausbrechen aus dem Ordner geht nicht", all(anfrage(B, "GET", x)[0] == 404 for x in ("/../server/server.py", "/%2e%2e/server/server.py", "/..%2fserver%2fserver.py", "/server.py", "/api/projekte/..%2f..%2fx")))
        d = {"v": 1, "id": "abc123", "name": "Würfel", "zeit": 5, "teile": []}
        pruefe("Projekt speichern", anfrage(B, "PUT", "/api/projekte/abc123", d)[0] == 200)
        l = json.loads(anfrage(B, "GET", "/api/projekte")[1])["projekte"]
        pruefe("Projekt in der Liste", l == [{"id": "abc123", "name": "Würfel", "zeit": 5}], l)
        pruefe("Projekt laden", json.loads(anfrage(B, "GET", "/api/projekte/abc123")[1]) == d)
        pruefe("Falsches Projekt wird abgelehnt", anfrage(B, "PUT", "/api/projekte/abc123", {"id": "x"})[0] == 400 and anfrage(B, "PUT", "/api/projekte/abc123", b"[]")[0] == 400)
        anfrage(B, "PUT", "/api/projekte/abc123", {**d, "zeit": 9})
        pruefe("Tagesstand aufgehoben", os.listdir(f"{daten}/verlauf/abc123") == [time.strftime("%Y-%m-%d") + ".json"])
        pruefe("Form speichern und laden", anfrage(B, "PUT", "/api/formen/geo_x", b"H4sI")[0] == 200 and anfrage(B, "GET", "/api/formen/geo_x")[1] == b"H4sI" and anfrage(B, "HEAD", "/api/formen/geo_x")[0] == 200 and anfrage(B, "HEAD", "/api/formen/geo_y")[0] == 404)
        anfrage(B, "DELETE", "/api/projekte/abc123")
        pruefe("Löschen legt in den Papierkorb", anfrage(B, "GET", "/api/projekte/abc123")[0] == 404 and len(os.listdir(f"{daten}/papierkorb")) == 1)
        g = json.loads(anfrage(B, "GET", "/gesund")[1])
        pruefe("Gesundheitsprüfung", g["ok"] is True and g["projekte"] == 0, g)
        for roh in (b"", b"GET /gesund HTTP/1.1\r\nHost: x\r\n\r\n"):  # wie ein Browser, der mitten drin auflegt
            v = socket.create_connection(("127.0.0.1", port))
            v.sendall(roh)
            if roh:
                v.recv(9)
            v.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
            v.close()
        time.sleep(0.4)
        t = open(f"{daten}-fehler.txt", encoding="utf-8").read()
        pruefe("Abgebrochene Verbindungen sind kein Fehler", not t, t[-200:])
    finally:
        p.terminate()
        p.wait()
        shutil.rmtree(daten, ignore_errors=True)
        os.remove(f"{daten}-fehler.txt")
    # Laden eines neuen Stands aus einem Archiv, wie es von GitHub kommt
    import importlib.util, io, tarfile
    sys.dont_write_bytecode = True
    os.environ["DATEN"] = t = tempfile.mkdtemp()
    m = importlib.util.module_from_spec(importlib.util.spec_from_file_location("rwserver", f"{REPO}/server/server.py"))
    m.__spec__.loader.exec_module(m)
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode="w:gz") as a:
        a.add(f"{REPO}/app", "raumwerk-main/app")
        a.add(f"{REPO}/server", "raumwerk-main/server")
    os.makedirs(m.STAENDE)
    sha = "a" * 40
    m.holen = lambda url, zeit=0: sha.encode() if "api.github" in url else b.getvalue()
    m.aktualisieren()
    o = f"{t}/staende/{sha}"
    pruefe("Neuer Stand von GitHub wird übernommen", m.STAND["sha"] == sha and m.pruefen(o) and gzip.decompress(open(f"{o}/app/app.js.gz", "rb").read()) == open(f"{REPO}/app/app.js", "rb").read())
    sha = "b" * 40
    m.holen = lambda url, zeit=0: sha.encode() if "api.github" in url else b"kaputt"
    m.aktualisieren()
    pruefe("Kaputter Stand wird nicht übernommen", m.STAND["sha"] == "a" * 40 and m.pruefen(o))
    m.STAND.update(ordner=None, sha="")
    m.letzter_stand()
    pruefe("Nach einem Neustart läuft der letzte Stand", m.STAND["sha"] == "a" * 40)
    shutil.rmtree(t, ignore_errors=True)


dateien()
server()
print("\nAlles in Ordnung." if not FEHLER else f"\n{len(FEHLER)} Fehler: " + ", ".join(FEHLER))
sys.exit(bool(FEHLER))
