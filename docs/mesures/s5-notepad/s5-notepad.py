# SONDE JETABLE (Lot 0, ordre 2026-09-07-1031). S5 : clic + saisie reelle sur
# une fenetre Notepad, depuis WSL via python.exe interop. Verifie l'effet par
# DEUX temoins independants du geste de frappe :
#   (a) relecture du texte via UIA (structure)
#   (b) capture d'ecran (visuel = ce que Matteo voit), controle anti-noir en aval
# Mesure aussi la prise de focus (un process interop peut-il passer au 1er plan ?).
import sys, json, time, ctypes, subprocess, random
try:
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
except Exception:
    pass
def emit(o): print(json.dumps(o, ensure_ascii=False), flush=True)

try:
    ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # PER_MONITOR_AWARE_V2
except Exception:
    pass

import win32gui, win32process, win32api
from pywinauto import Desktop

MARQUEUR = f"BERLIOZ-POSTE-S5-{int(time.time())}-{random.randint(1000,9999)}"

def fenetres_notepad():
    res = []
    def cb(hwnd, _):
        if not win32gui.IsWindowVisible(hwnd): return
        cls = win32gui.GetClassName(hwnd)
        title = win32gui.GetWindowText(hwnd)
        # Notepad Win11 : class "Notepad" (classique) ou fenetre hote UWP.
        if cls == "Notepad" or (title and "Bloc-notes" in title) or (title and "Notepad" in title):
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            res.append({"hwnd": hwnd, "title": title, "class": cls, "pid": pid})
    win32gui.EnumWindows(cb, None)
    return res

# 1) Lancer notepad
proc = subprocess.Popen(["notepad.exe"])
np = None
for _ in range(40):  # ~8s
    time.sleep(0.2)
    fs = fenetres_notepad()
    if fs:
        np = fs[0]; break
if not np:
    emit({"mesure": "S5", "etape": "lancement", "ok": False, "erreur": "aucune fenetre Notepad apparue"})
    sys.exit(0)
emit({"mesure": "S5-lancement", "ok": True, "hwnd": np["hwnd"], "class": np["class"], "pid": np["pid"], "title": np["title"]})

hwnd = np["hwnd"]
# 2) Prise de focus / 1er plan (mesure : possible depuis interop WSL ?)
desk = Desktop(backend="uia")
win = desk.window(handle=hwnd)
foreground_ok = None
try:
    win.set_focus()
    time.sleep(0.3)
    fg = win32gui.GetForegroundWindow()
    foreground_ok = (fg == hwnd)
except Exception as e:
    foreground_ok = f"err:{str(e)[:100]}"
emit({"mesure": "S5-focus", "foreground_est_notepad": foreground_ok,
      "foreground_hwnd": win32gui.GetForegroundWindow()})

# 3) Clic reel au centre de la fenetre (zone d'edition), puis saisie
import pyautogui
pyautogui.FAILSAFE = False
rect = win32gui.GetWindowRect(hwnd)  # px physiques (per-monitor v2)
cx = (rect[0] + rect[2]) // 2
cy = (rect[1] + rect[3]) // 2 + 60  # un peu sous la barre de titre/onglets
t0 = time.perf_counter()
pyautogui.click(cx, cy)
time.sleep(0.15)
pyautogui.typewrite(MARQUEUR, interval=0.01)
t_saisie = (time.perf_counter() - t0) * 1000
emit({"mesure": "S5-saisie", "clic_xy": [cx, cy], "marqueur": MARQUEUR, "ms": round(t_saisie, 1)})

# 4a) TEMOIN A : relecture du texte via UIA (independant du geste de frappe)
time.sleep(0.3)
lu = None
methode_lecture = None
try:
    # chercher un controle editable et lire sa valeur/texte
    for ctrl in win.descendants():
        ct = ctrl.element_info.control_type
        if ct in ("Edit", "Document"):
            try:
                v = ctrl.get_value()  # ValuePattern
                methode_lecture = "ValuePattern.get_value"
            except Exception:
                v = ctrl.window_text()
                methode_lecture = "window_text"
            if v:
                lu = v; break
    if lu is None:
        # fallback : window_text de la fenetre entiere
        lu = win.window_text(); methode_lecture = "window.window_text"
except Exception as e:
    lu = f"err:{str(e)[:120]}"; methode_lecture = "exception"
temoin_a = (isinstance(lu, str) and MARQUEUR in lu)
emit({"mesure": "S5-temoin-A-uia", "marqueur_present": temoin_a,
      "methode": methode_lecture, "texte_lu_extrait": (lu[:120] if isinstance(lu, str) else lu)})

# 4b) TEMOIN B : capture d'ecran (ce que Matteo voit), sauvee cote WSL pour
# controle anti-noir en aval (GraphicsMagick). Chemin WSL brut (python.exe le lit/ecrit).
import mss, mss.tools
out = "/home/matteo_linux/projets/berlioz/docs/mesures/s5-notepad/ecran-s5.png"
with mss.mss() as sct:
    img = sct.grab(sct.monitors[1])
    mss.tools.to_png(img.rgb, img.size, output=out)
emit({"mesure": "S5-temoin-B-capture", "png": out, "px": list(img.size)})

# 5) Nettoyage : vider le buffer (Ctrl+A, Suppr) puis tuer le process (pas de
# dialogue de sauvegarde, pas de fichier, pas de restauration de session).
try:
    pyautogui.hotkey("ctrl", "a"); time.sleep(0.1)
    pyautogui.press("delete"); time.sleep(0.1)
except Exception:
    pass
try:
    subprocess.run(["taskkill", "/F", "/PID", str(np["pid"])],
                   capture_output=True, timeout=10)
    emit({"mesure": "S5-cleanup", "notepad_tue": True, "pid": np["pid"]})
except Exception as e:
    emit({"mesure": "S5-cleanup", "notepad_tue": False, "err": str(e)[:120]})
