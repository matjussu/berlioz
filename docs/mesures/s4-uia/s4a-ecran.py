# SONDE JETABLE (Lot 0, ordre 2026-09-07-1031). S4 partie A : moniteurs, DPI,
# liste des fenetres top-level reelles, et temps d'une capture ecran mss.
# Tourne en python.exe Windows natif -> voit le VRAI bureau de Matteo.
import sys, json, time, ctypes

# GOTCHA MESURE (07/09) : stdout python.exe = cp1252 par defaut, crash sur un
# titre de fenetre unicode (‎). Le pont de prod DOIT forcer UTF-8.
try:
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
except Exception:
    pass

def emit(o): print(json.dumps(o, ensure_ascii=False), flush=True)

# DPI-aware per-monitor v2 : mss rend alors des pixels PHYSIQUES et les
# coordonnees seront coherentes (indispensable pour cliquer juste en S5).
try:
    ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # PER_MONITOR_AWARE_V2
    dpi_ctx = "per-monitor-v2"
except Exception as e:
    dpi_ctx = "echec:" + str(e)

sysdpi = None
try:
    sysdpi = ctypes.windll.user32.GetDpiForSystem()  # 96=100%, 120=125%, 144=150%
except Exception:
    pass

# --- Moniteurs via mss ---
import mss
sct = mss.mss()
mons = []
for i, m in enumerate(sct.monitors):
    mons.append({"idx": i, **m})  # idx 0 = union de tous les ecrans
emit({"mesure": "S4-moniteurs", "dpi_context": dpi_ctx, "GetDpiForSystem": sysdpi, "monitors": mons})

# --- Temps de capture ecran (moniteur principal = index 1) ---
target = sct.monitors[1] if len(sct.monitors) > 1 else sct.monitors[0]
times = []
last = None
for _ in range(5):
    t0 = time.perf_counter()
    img = sct.grab(target)
    dt = (time.perf_counter() - t0) * 1000
    times.append(dt)
    last = img
emit({
    "mesure": "S4-capture-mss",
    "cible": {"w": target["width"], "h": target["height"]},
    "taille_px": [last.width, last.height],
    "octets_bruts": len(last.rgb),
    "ms": {"min": round(min(times), 1), "median": round(sorted(times)[len(times)//2], 1), "max": round(max(times), 1)},
    "n": len(times),
})

# --- Liste des fenetres top-level (win32) : titres + classe + pid ---
import win32gui, win32process
wins = []
def cb(hwnd, _):
    if not win32gui.IsWindowVisible(hwnd):
        return
    title = win32gui.GetWindowText(hwnd)
    if not title:
        return
    cls = win32gui.GetClassName(hwnd)
    try:
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
    except Exception:
        pid = None
    rect = win32gui.GetWindowRect(hwnd)
    wins.append({"hwnd": hwnd, "title": title[:80], "class": cls, "pid": pid, "rect": rect})
win32gui.EnumWindows(cb, None)
emit({"mesure": "S4-fenetres", "n": len(wins), "wins": wins})
