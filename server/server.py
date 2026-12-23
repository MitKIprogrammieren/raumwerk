"""Raumwerk – eigenes CAD-Programm mit 3D-Ansicht (Web-App auf dem Proxmox-NUC).

Holt die App aus dem Repo MitKIprogrammieren/raumwerk (Ordner app/), prüft alle 10 Minuten auf einen
neuen Stand und speichert Projekte unter /daten/projekte. Ohne Internet läuft der letzte Stand weiter.
Nur Standardbibliothek, keine weiteren Pakete nötig.
"""
import gzip, hashlib, io, json, os, re, shutil, sys, tarfile, threading, time, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REPO = os.environ.get("REPO", "MitKIprogrammieren/raumwerk")
PORT = int(os.environ.get("PORT", "8140"))
DATEN = os.environ.get("DATEN", "/daten")
QUELLE = os.environ.get("QUELLE", "")  # nur zum Testen: Repo-Ordner auf der Platte statt GitHub
STAENDE, PROJEKTE, FORMEN, PAPIERKORB, VERLAUF = (os.path.join(DATEN, n) for n in ("staende", "projekte", "formen", "papierkorb", "verlauf"))
SPERRE = threading.Lock()
STAND = {"ordner": None, "sha": ""}
ARTEN = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
         ".txt": "text/plain; charset=utf-8", ".ttf": "font/ttf", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json"}
KOPF = """<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Raumwerk">
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="icon-180.png">
<script>globalThis.RAUMWERK_SERVER = "api/";</script>
</head>"""


# ---------- Stand der App ----------
def holen(url, zeit=60):
    r = urllib.request.Request(url, headers={"User-Agent": "raumwerk-nuc", "Accept": "application/vnd.github.sha"})
    with urllib.request.urlopen(r, timeout=zeit) as a:
        return a.read()


def packen(ordner):
    """Große Textdateien einmal vorab gepackt ablegen, damit sie auch unterwegs schnell laden."""
    for w, _, dateien in os.walk(ordner):
        for d in dateien:
            p = os.path.join(w, d)
            if os.path.splitext(d)[1] in (".js", ".css", ".json", ".txt", ".ttf", ".svg") and os.path.getsize(p) > 2000:
                with open(p, "rb") as f:
                    roh = f.read()
                g = gzip.compress(roh, 6, mtime=0)
                if len(g) < len(roh) * 0.95:
                    with open(p + ".gz", "wb") as f:
                        f.write(g)


def pruefen(ordner):
    return all(os.path.isfile(os.path.join(ordner, *n.split("/"))) for n in ("app/index.html", "app/app.js", "app/lib/kern-1.txt", "server/manifest.webmanifest"))


def aktualisieren():
    try:
        sha = holen(f"https://api.github.com/repos/{REPO}/commits/main", 20).decode().strip()
        if not re.fullmatch(r"[0-9a-f]{40}", sha):
            raise ValueError("keine Commit-Nummer")
    except Exception as e:
        print("Nach neuem Stand geschaut, GitHub antwortet nicht:", e, flush=True)
        return
    if sha == STAND["sha"]:
        return
    neu, ziel = os.path.join(STAENDE, "neu"), os.path.join(STAENDE, sha)
    try:
        shutil.rmtree(neu, ignore_errors=True)
        os.makedirs(neu)
        with tarfile.open(fileobj=io.BytesIO(holen(f"https://codeload.github.com/{REPO}/tar.gz/{sha}", 300)), mode="r:gz") as t:
            for m in t.getmembers():
                m.name = m.name.split("/", 1)[1] if "/" in m.name else ""
                if m.isfile() and m.name.startswith(("app/", "server/")):
                    t.extract(m, neu, filter="data")
        if not pruefen(neu):
            raise ValueError("Der neue Stand ist unvollständig")
        packen(neu)
        shutil.rmtree(ziel, ignore_errors=True)
        os.replace(neu, ziel)
        with open(os.path.join(STAENDE, "aktuell"), "w") as f:
            f.write(sha)
        STAND.update(ordner=ziel, sha=sha)
        print(f"Raumwerk-Stand {sha[:7]} geladen", flush=True)
        for n in os.listdir(STAENDE):  # ältere Stände wegräumen
            if re.fullmatch(r"[0-9a-f]{40}", n) and n != sha:
                shutil.rmtree(os.path.join(STAENDE, n), ignore_errors=True)
    except Exception as e:
        print("Der neue Stand ließ sich nicht laden, es läuft der bisherige:", e, flush=True)


def schleife():
    while True:
        aktualisieren()
        time.sleep(600)


def letzter_stand():
    try:
        with open(os.path.join(STAENDE, "aktuell")) as f:
            sha = f.read().strip()
        o = os.path.join(STAENDE, sha)
        if re.fullmatch(r"[0-9a-f]{40}", sha) and pruefen(o):
            STAND.update(ordner=o, sha=sha)
            print("Zwischenstand", sha[:7], "bereit", flush=True)
    except OSError:
        pass


# ---------- Projekte ----------
def sicher(name):
    return re.fullmatch(r"[\w.-]{1,120}", name or "") and not name.startswith(".")


def schreiben(pfad, daten):
    t = f"{pfad}.{threading.get_ident()}.neu"
    with open(t, "wb") as f:
        f.write(daten)
        f.flush()
        os.fsync(f.fileno())
    os.replace(t, pfad)


def liste():
    l = []
    for n in os.listdir(PROJEKTE):
        if n.endswith(".json"):
            try:
                with open(os.path.join(PROJEKTE, n), encoding="utf-8") as f:
                    d = json.load(f)
                l.append({"id": d["id"], "name": d.get("name") or "Ohne Namen", "zeit": d.get("zeit") or 0})
            except (OSError, ValueError, KeyError):
                pass
    return sorted(l, key=lambda x: -x["zeit"])


def tagesstand(pfad, pid):
    """Vor dem ersten Speichern an einem Tag den bisherigen Stand aufheben, höchstens 30 je Projekt."""
    if not os.path.exists(pfad):
        return
    o = os.path.join(VERLAUF, pid)
    ziel = os.path.join(o, time.strftime("%Y-%m-%d") + ".json")
    if os.path.exists(ziel):
        return
    os.makedirs(o, exist_ok=True)
    shutil.copy2(pfad, ziel)
    for alt in sorted(os.listdir(o))[:-30]:
        os.remove(os.path.join(o, alt))


# ---------- Antworten ----------
class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 120

    def log_message(self, *a):
        pass

    def senden(self, code, rumpf=b"", art="application/json; charset=utf-8", **kopf):
        if not isinstance(rumpf, (bytes, bytearray)):
            rumpf = (rumpf if isinstance(rumpf, str) else json.dumps(rumpf, ensure_ascii=False)).encode()
        self.send_response(code)
        self.send_header("Content-Type", art)
        self.send_header("Content-Length", str(len(rumpf)))
        self.send_header("Cache-Control", kopf.pop("cache", "no-store"))
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in kopf.items():
            self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(rumpf)

    def teile(self):
        return [urllib.parse.unquote(x) for x in self.path.split("?")[0].split("/") if x]

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        t = self.teile()
        if t == ["gesund"]:
            return self.senden(200 if STAND["ordner"] else 503, {"ok": bool(STAND["ordner"]), "stand": STAND["sha"][:7], "projekte": len(os.listdir(PROJEKTE))})
        if t[:1] == ["api"]:
            return self.api_lesen(t[1:])
        if not STAND["ordner"]:
            return self.senden(503, "Raumwerk wird gerade geladen. Bitte in einer Minute neu laden.", "text/plain; charset=utf-8", Retry_After="20")
        self.datei(t or ["index.html"])

    def datei(self, t):
        if any(x.startswith(".") or "/" in x or "\\" in x for x in t):
            return self.senden(404, "Nicht gefunden", "text/plain; charset=utf-8")
        eigen = len(t) == 1 and re.fullmatch(r"manifest\.webmanifest|icon(-\d+)?\.(png|svg)", t[0])
        p = os.path.join(STAND["ordner"], "server" if eigen else "app", *t)
        if not os.path.isfile(p):
            return self.senden(404, "Nicht gefunden", "text/plain; charset=utf-8")
        art = ARTEN.get(os.path.splitext(p)[1], "application/octet-stream")
        marke = f'"{STAND["sha"][:16] or int(os.path.getmtime(p))}-{os.path.getsize(p)}"'
        if self.headers.get("If-None-Match") == marke:
            self.send_response(304)
            self.send_header("ETag", marke)
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Content-Length", "0")
            return self.end_headers()
        kopf = {"cache": "no-cache", "ETag": marke, "Vary": "Accept-Encoding"}
        if t == ["index.html"]:
            with open(p, encoding="utf-8") as f:
                return self.senden(200, f.read().replace("</head>", KOPF, 1), art, **kopf)
        if "gzip" in (self.headers.get("Accept-Encoding") or "") and os.path.isfile(p + ".gz"):
            p += ".gz"
            kopf["Content_Encoding"] = "gzip"
        with open(p, "rb") as f:
            self.senden(200, f.read(), art, **kopf)

    def api_lesen(self, t):
        if t == ["projekte"]:
            return self.senden(200, {"projekte": liste()})
        if len(t) == 2 and t[0] in ("projekte", "formen") and sicher(t[1]):
            p = os.path.join(PROJEKTE, t[1] + ".json") if t[0] == "projekte" else os.path.join(FORMEN, t[1] + ".txt")
            try:
                with open(p, "rb") as f:
                    return self.senden(200, f.read(), ARTEN[os.path.splitext(p)[1]])
            except OSError:
                pass
        self.senden(404, {"ok": False})

    def do_PUT(self):
        t, n = self.teile(), int(self.headers.get("Content-Length") or 0)
        if len(t) != 3 or t[0] != "api" or t[1] not in ("projekte", "formen") or not sicher(t[2]):
            self.close_connection = True
            return self.senden(404, {"ok": False})
        if n > (16 if t[1] == "projekte" else 80) * 1024 * 1024:
            self.close_connection = True
            return self.senden(413, {"ok": False, "text": "zu groß"})
        daten = self.rfile.read(n)
        if t[1] == "projekte":
            try:
                d = json.loads(daten)
                if d["id"] != t[2] or not isinstance(d["teile"], list):
                    raise ValueError
            except (ValueError, KeyError, TypeError):
                return self.senden(400, {"ok": False, "text": "kein gültiges Projekt"})
            p = os.path.join(PROJEKTE, t[2] + ".json")
            with SPERRE:
                tagesstand(p, t[2])
                schreiben(p, daten)
        else:
            schreiben(os.path.join(FORMEN, t[2] + ".txt"), daten)
        self.senden(200, {"ok": True})

    def do_DELETE(self):
        t = self.teile()
        if len(t) != 3 or t[0] != "api" or t[1] not in ("projekte", "formen") or not sicher(t[2]):
            return self.senden(404, {"ok": False})
        n = t[2] + (".json" if t[1] == "projekte" else ".txt")
        p = os.path.join(PROJEKTE if t[1] == "projekte" else FORMEN, n)
        with SPERRE:
            if os.path.exists(p):  # nichts endgültig löschen, sondern in den Papierkorb legen
                os.replace(p, os.path.join(PAPIERKORB, time.strftime("%Y%m%d-%H%M%S-") + n))
        self.senden(200, {"ok": True})


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        # Der Browser hat die Verbindung einfach geschlossen (Tab zu, Startseite prüft nur kurz): kein Fehler
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


if __name__ == "__main__":
    for o in (STAENDE, PROJEKTE, FORMEN, PAPIERKORB, VERLAUF):
        os.makedirs(o, exist_ok=True)
    if QUELLE:
        STAND.update(ordner=QUELLE, sha=hashlib.sha1(str(time.time()).encode()).hexdigest())
    else:
        letzter_stand()
        threading.Thread(target=schleife, daemon=True).start()
    print(f"Raumwerk läuft auf Port {PORT}", flush=True)
    Server(("0.0.0.0", PORT), H).serve_forever()
