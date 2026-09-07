# SONDE JETABLE (Lot 0, ordre 2026-09-07-1031). Pont stdio NDJSON minimal,
# lance par le harness Node via python.exe (interop WSL->Windows). Mesure S1 :
# demarrage, latence aller-retour, integrite d'une charge 2 Mo base64, survie.
# Ce n'est PAS le pont de production ; il ne fait que echo/ping/blob.
import sys, json, os, time, base64, hashlib

# Forcer des fins de ligne \n (pas \r\n) pour que le lecteur Node (readline sur
# \n) recoive des lignes propres, et flush a chaque ligne.
try:
    sys.stdout.reconfigure(newline="\n")
except Exception:
    pass

def emit(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()

# Ligne de disponibilite : le harness mesure spawn -> cette ligne = cold-start reel.
emit({"ready": True, "pid": os.getpid(), "py": sys.version.split()[0]})

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        msg = json.loads(line)
    except Exception as e:
        emit({"ok": False, "error": "json: " + str(e)})
        continue
    mid = msg.get("id")
    method = msg.get("method")
    if method == "ping":
        emit({"id": mid, "ok": True, "pong": time.time()})
    elif method == "blob":
        # Genere n octets DETERMINISTES (repro), renvoie base64 + sha256 des
        # octets bruts pour que le harness verifie l'integrite apres decodage.
        n = int(msg.get("params", {}).get("n", 0))
        raw = (b"BERLIOZ-POSTE-S1-" * ((n // 17) + 1))[:n]
        b64 = base64.b64encode(raw).decode("ascii")
        sha = hashlib.sha256(raw).hexdigest()
        emit({"id": mid, "ok": True, "n": n, "b64_len": len(b64), "sha256": sha, "b64": b64})
    elif method == "bye":
        emit({"id": mid, "ok": True, "bye": True})
        break
    else:
        emit({"id": mid, "ok": False, "error": "methode inconnue: " + str(method)})
