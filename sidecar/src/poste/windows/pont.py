# PONT WINDOWS du POSTE DE TRAVAIL (Lot 2, paliers 4-5).
#
# Serveur stdio NDJSON LONGUE VIE, lance par le moteur (superviseur) via
# python.exe en interop WSL->Windows. Il tient les PRIMITIVES Windows ; le
# journal, l'attribution (slug), le garde catastrophe et le verrou vivent cote
# superviseur. Chaque requete {id, verbe, params} rend une reponse {id, ok, ...}
# ou {id, ok:false, raison} - JAMAIS un hang muet (G1/G3 cote superviseur).
#
# GOTCHAS MESURES (sondes 07/09), non negociables :
#  - stdout python.exe = cp1252 par defaut -> CRASHE sur un titre unicode. On
#    FORCE utf-8 (sinon le pont meurt en silence a la premiere chaine d'UI).
#  - DPI : per-monitor v2, sinon a 125% les coordonnees ecran sont virtualisees
#    et une action ciblee vise a cote.
#  - Action : CIBLEE par message sur un controle precis (WM_SETTEXT/WM_CHAR, UIA),
#    JAMAIS SendInput global (foreground-lock + collateral, mesure S5).
import sys, json, os, time, ctypes, base64, subprocess

try:
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    sys.stdin.reconfigure(encoding="utf-8")
except Exception:
    pass
try:
    ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # PER_MONITOR_AWARE_V2
except Exception:
    pass

def emit(o):
    sys.stdout.write(json.dumps(o, ensure_ascii=False) + "\n")
    sys.stdout.flush()

# --- imports lourds, une fois, avec cout mesure et report d'absence propre ---
_IMPORT_ERR = None
try:
    import win32gui, win32con, win32process
    import mss, mss.tools
except Exception as e:  # pragma: no cover
    _IMPORT_ERR = str(e)

_UIA_ERR = None
_Desktop = None
def _desktop():
    """pywinauto UIA charge PARESSEUSEMENT (codegen comtypes ~0.8s) : on ne le
    paie que si un verbe d'arbre/UIA est demande."""
    global _Desktop, _UIA_ERR
    if _Desktop is not None or _UIA_ERR is not None:
        return _Desktop
    try:
        from pywinauto import Desktop
        _Desktop = Desktop(backend="uia")
    except Exception as e:
        _UIA_ERR = str(e)
    return _Desktop


def h_ping(_):
    return {"ok": True, "pong": time.time(), "pid": os.getpid()}


def h_capture(p):
    mon = int(p.get("monitor", 1))
    with mss.MSS() as sct:
        cible = sct.monitors[mon] if 0 <= mon < len(sct.monitors) else sct.monitors[1]
        img = sct.grab(cible)
        png = mss.tools.to_png(img.rgb, img.size)
    return {"ok": True, "w": img.width, "h": img.height,
            "png_b64": base64.b64encode(png).decode("ascii"), "octets": len(png)}


def _fenetres():
    res = []
    def cb(hwnd, _):
        if not win32gui.IsWindowVisible(hwnd):
            return
        t = win32gui.GetWindowText(hwnd)
        if not t:
            return
        try:
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
        except Exception:
            pid = None
        res.append({"hwnd": hwnd, "titre": t[:120], "classe": win32gui.GetClassName(hwnd),
                    "pid": pid, "rect": list(win32gui.GetWindowRect(hwnd))})
    win32gui.EnumWindows(cb, None)
    return res


def h_fenetres(_):
    return {"ok": True, "fenetres": _fenetres()}


def h_arbre(p):
    hwnd = int(p.get("hwnd", 0))
    max_nodes = int(p.get("max_nodes", 300))
    budget_s = float(p.get("budget_s", 8.0))
    desk = _desktop()
    if desk is None:
        return {"ok": False, "raison": f"UIA indisponible : {_UIA_ERR}"}
    if not hwnd or not win32gui.IsWindow(hwnd):
        return {"ok": False, "raison": f"fenetre inconnue : hwnd={hwnd}"}
    try:
        win = desk.window(handle=hwnd)
        start = time.perf_counter()
        noeuds, coupe = [], None
        file = [(win, 0)]
        while file:
            if len(noeuds) >= max_nodes:
                coupe = "cap_noeuds"; break
            if time.perf_counter() - start > budget_s:
                coupe = "budget_temps"; break
            node, prof = file.pop(0)
            try:
                ei = node.element_info
                noeuds.append({"type": ei.control_type, "nom": (ei.name or "")[:80], "prof": prof})
                for ch in node.children():
                    file.append((ch, prof + 1))
            except Exception:
                pass
        return {"ok": True, "noeuds": noeuds, "coupe": coupe, "ms": round((time.perf_counter() - start) * 1000, 1)}
    except Exception as e:
        return {"ok": False, "raison": f"arbre : {str(e)[:160]}"}


def _lire_edit(h):
    n = win32gui.SendMessage(h, win32con.WM_GETTEXTLENGTH, 0, 0)
    buf = ctypes.create_unicode_buffer(n + 1)
    win32gui.SendMessage(h, win32con.WM_GETTEXT, n + 1, ctypes.addressof(buf))
    return buf.value


def _trouver_edit(hwnd):
    """Cherche le premier controle EDIT natif (HWND propre) dans la fenetre."""
    cible = [0]
    def cb(h, _):
        if cible[0]:
            return
        cls = win32gui.GetClassName(h)
        if "EDIT" in cls.upper() or "RICHEDIT" in cls.upper():
            cible[0] = h
    try:
        win32gui.EnumChildWindows(hwnd, cb, None)
    except Exception:
        pass
    return cible[0]


def h_fenetre_texte(p):
    """Lit le TEXTE d'un controle editable OU d'un DOCUMENT d'une fenetre - le
    corps, pas seulement le titre/la barre d'etat (trou du palier 4, recette 07/09).
    Trois voies, dans l'ordre : (1) EDIT/RICHEDIT natif via WM_GETTEXT ; (2) UIA
    TextPattern (DocumentRange.GetText, le corps d'un document) ; (3) UIA
    ValuePattern. Plafond max_chars, rend tronque + longueur_totale. Absence de
    texte lisible -> raison explicite, jamais un vide muet."""
    hwnd = int(p.get("hwnd", 0))
    max_chars = int(p.get("max_chars", 20000))
    if not hwnd or not win32gui.IsWindow(hwnd):
        return {"ok": False, "raison": f"fenetre inconnue : hwnd={hwnd}"}

    def rendre(texte, voie):
        total = len(texte)
        return {"ok": True, "voie": voie, "tronque": total > max_chars,
                "longueur_totale": total, "texte": texte[:max_chars]}

    # Voie 1 : controle EDIT/RICHEDIT natif (HWND propre) via WM_GETTEXT.
    hedit = _trouver_edit(hwnd)
    if hedit:
        t = _lire_edit(hedit)
        if t:
            return rendre(t, "wm_gettext_edit")
    # Voies 2 et 3 : UIA sur le premier controle Edit/Document.
    desk = _desktop()
    if desk is None:
        return {"ok": False, "raison": f"pas de texte via EDIT natif et UIA indisponible : {_UIA_ERR}"}
    try:
        win = desk.window(handle=hwnd)
        for ctrl in win.descendants():
            if ctrl.element_info.control_type not in ("Edit", "Document"):
                continue
            # Voie 2 : TextPattern - lit le CORPS d'un document (Notepad Win11,
            # WordPad, navigateur), la ou WM_GETTEXT ne rend rien.
            try:
                t = ctrl.iface_text.DocumentRange.GetText(-1)
                if t:
                    return rendre(t, "uia_textpattern")
            except Exception:
                pass
            # Voie 3 : ValuePattern.
            try:
                v = ctrl.iface_value.CurrentValue
                if v:
                    return rendre(v, "uia_valuepattern")
            except Exception:
                pass
            # Dernier recours : le texte du controle lui-meme.
            try:
                wt = ctrl.window_text()
                if wt:
                    return rendre(wt, "window_text")
            except Exception:
                pass
        return {"ok": False, "raison": "aucun texte lisible (ni EDIT natif, ni Document/Value UIA non vides)"}
    except Exception as e:
        return {"ok": False, "raison": f"lecture texte : {str(e)[:160]}"}


def h_saisir(p):
    """SAISIE CIBLEE par message sur un controle precis. Ne vole PAS le focus,
    n'utilise PAS SendInput global (mesure S5 : dangereux depuis l'interop)."""
    hwnd = int(p.get("hwnd", 0))
    texte = str(p.get("texte", ""))
    if not hwnd or not win32gui.IsWindow(hwnd):
        return {"ok": False, "raison": f"fenetre inconnue : hwnd={hwnd}"}
    fg_avant = win32gui.GetForegroundWindow()
    # 1) controle EDIT natif -> WM_SETTEXT (le plus fiable, mesure S5b)
    hedit = _trouver_edit(hwnd)
    if hedit:
        win32gui.SendMessage(hedit, win32con.WM_SETTEXT, 0, texte)
        relu = _lire_edit(hedit)
        return {"ok": relu == texte, "voie": "wm_settext", "control_hwnd": hedit,
                "relu": relu, "focus_inchange": win32gui.GetForegroundWindow() == fg_avant,
                **({} if relu == texte else {"raison": "relecture != ecrit"})}
    # 2) sinon UIA ValuePattern sur le premier Edit/Document
    desk = _desktop()
    if desk is None:
        return {"ok": False, "raison": f"pas de controle EDIT natif et UIA indisponible : {_UIA_ERR}"}
    try:
        win = desk.window(handle=hwnd)
        for ctrl in win.descendants():
            if ctrl.element_info.control_type in ("Edit", "Document"):
                try:
                    ctrl.set_text(texte)
                except Exception:
                    iface = ctrl.iface_value
                    iface.SetValue(texte)
                return {"ok": True, "voie": "uia_setvalue",
                        "focus_inchange": win32gui.GetForegroundWindow() == fg_avant}
        return {"ok": False, "raison": "aucun controle editable trouve dans la fenetre"}
    except Exception as e:
        return {"ok": False, "raison": f"saisie UIA : {str(e)[:160]}"}


def h_invoquer(p):
    """Active un controle NOMME (bouton/lien) par UIA Invoke - cible, sans focus."""
    hwnd = int(p.get("hwnd", 0))
    nom = str(p.get("nom", ""))
    desk = _desktop()
    if desk is None:
        return {"ok": False, "raison": f"UIA indisponible : {_UIA_ERR}"}
    if not hwnd or not win32gui.IsWindow(hwnd):
        return {"ok": False, "raison": f"fenetre inconnue : hwnd={hwnd}"}
    try:
        win = desk.window(handle=hwnd)
        for ctrl in win.descendants():
            ei = ctrl.element_info
            if nom and ei.name == nom:
                try:
                    ctrl.invoke()
                except Exception:
                    ctrl.click_input()  # dernier recours, cible sur le controle
                return {"ok": True, "invoque": nom}
        return {"ok": False, "raison": f"controle nomme introuvable : {nom}"}
    except Exception as e:
        return {"ok": False, "raison": f"invoquer : {str(e)[:160]}"}


def h_lancer(p):
    """Lance une application / commande Windows. Rend le pid cree."""
    commande = p.get("commande")
    if not commande:
        return {"ok": False, "raison": "commande manquante"}
    try:
        if isinstance(commande, list):
            proc = subprocess.Popen(commande)
        else:
            proc = subprocess.Popen(str(commande), shell=True)
        return {"ok": True, "pid": proc.pid}
    except Exception as e:
        return {"ok": False, "raison": f"lancer : {str(e)[:160]}"}


def h_shell(p):
    """PowerShell. Le garde catastrophe est applique COTE SUPERVISEUR avant l'appel
    (plancher, decision Matteo) ; ici on execute et on rend le resultat."""
    commande = str(p.get("commande", ""))
    if not commande:
        return {"ok": False, "raison": "commande manquante"}
    try:
        r = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", commande],
            capture_output=True, text=True, timeout=float(p.get("timeout", 60)),
        )
        return {"ok": r.returncode == 0, "code": r.returncode,
                "stdout": r.stdout[:20000], "stderr": r.stderr[:4000]}
    except subprocess.TimeoutExpired:
        return {"ok": False, "raison": "timeout PowerShell"}
    except Exception as e:
        return {"ok": False, "raison": f"shell : {str(e)[:160]}"}


VERBES = {
    "ping": h_ping, "capture": h_capture, "fenetres": h_fenetres, "arbre": h_arbre,
    "fenetre_texte": h_fenetre_texte,
    "saisir": h_saisir, "invoquer": h_invoquer, "lancer": h_lancer, "shell": h_shell,
}

# Ligne de disponibilite : le superviseur mesure spawn -> cette ligne (cold-start).
emit({"ready": True, "pid": os.getpid(), "py": sys.version.split()[0],
      "import_err": _IMPORT_ERR})

for ligne in sys.stdin:
    ligne = ligne.strip()
    if not ligne:
        continue
    try:
        msg = json.loads(ligne)
    except Exception as e:
        emit({"ok": False, "raison": f"json : {e}"}); continue
    mid = msg.get("id")
    verbe = msg.get("verbe")
    if verbe == "bye":
        emit({"id": mid, "ok": True, "bye": True}); break
    h = VERBES.get(verbe)
    if not h:
        emit({"id": mid, "ok": False, "raison": f"verbe inconnu : {verbe}"}); continue
    if _IMPORT_ERR and verbe not in ("ping",):
        emit({"id": mid, "ok": False, "raison": f"dependances Windows absentes : {_IMPORT_ERR}"}); continue
    try:
        r = h(msg.get("params") or {})
    except Exception as e:
        r = {"ok": False, "raison": f"exception {verbe} : {str(e)[:160]}"}
    r["id"] = mid
    emit(r)
