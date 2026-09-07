# SONDE JETABLE (Lot 0, reserve Jarvis 07/09). S5c : distinguer PRISE DE FOCUS
# programmatique (SetForegroundWindow, bloquee - mesure S5) d'un CLIC souris
# SendInput aux coordonnees, qui active la fenetre sous le curseur comme un humain.
# Cible = MA fenetre Win32 isolee (cible-win32.py). AUCUN taskkill, WM_CLOSE seul.
import sys, json, time, ctypes, subprocess, os, random
try: sys.stdout.reconfigure(encoding="utf-8", newline="\n")
except Exception: pass
def emit(o): print(json.dumps(o, ensure_ascii=False), flush=True)
try: ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # per-monitor v2
except Exception: pass

import win32gui, win32con
HERE = os.path.dirname(os.path.abspath(__file__))

def lire_buffer(h):
    n = win32gui.SendMessage(h, win32con.WM_GETTEXTLENGTH, 0, 0)
    buf = ctypes.create_unicode_buffer(n + 1)
    win32gui.SendMessage(h, win32con.WM_GETTEXT, n + 1, ctypes.addressof(buf))
    return buf.value

# 1) Lancer MA cible isolee
cible = subprocess.Popen(["python.exe", os.path.join(HERE, "cible-win32.py")])
hwnd = hEdit = 0
for _ in range(40):
    time.sleep(0.2)
    hwnd = win32gui.FindWindow(None, "BERLIOZ-S5B-CIBLE")
    if hwnd:
        hEdit = win32gui.FindWindowEx(hwnd, 0, "EDIT", None)
        if hEdit: break
if not (hwnd and hEdit):
    emit({"mesure": "S5c", "ok": False, "erreur": "cible/EDIT introuvable"})
    try: cible.terminate()
    except Exception: pass
    sys.exit(0)

# 2) Elever en z-order SANS activer (SWP_NOACTIVATE) : rendre ma fenetre visible
# pour un clic pixel fiable, sans vol de focus programmatique.
HWND_TOPMOST = -1
SWP = win32con.SWP_NOMOVE | win32con.SWP_NOSIZE | win32con.SWP_NOACTIVATE
win32gui.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP)
time.sleep(0.2)

# 3) Coordonnees ecran du centre du controle EDIT (px physiques, per-monitor v2)
r = win32gui.GetWindowRect(hEdit)
cx, cy = (r[0] + r[2]) // 2, (r[1] + r[3]) // 2

# 4) CORRECTNESS : verifier la fenetre SOUS le curseur AVANT de cliquer. Si ce
# n'est pas ma cible, REFUSER (ne pas taper dans la mauvaise fenetre).
sous_curseur = win32gui.WindowFromPoint((cx, cy))
cible_ok = sous_curseur in (hEdit, hwnd)
emit({"mesure": "S5c-pre-clic", "clic_xy": [cx, cy], "hwnd_cible": hwnd, "hEdit": hEdit,
      "sous_curseur": sous_curseur, "cible_sous_curseur": cible_ok})
if not cible_ok:
    emit({"mesure": "S5c", "ok": False, "raison": "cible pas sous le curseur -> refus clic (correctness)"})
    win32gui.PostMessage(hwnd, win32con.WM_CLOSE, 0, 0)
    try: cible.terminate()
    except Exception: pass
    sys.exit(0)

# 5) Foreground AVANT
fg_avant = win32gui.GetForegroundWindow()

# 6) CLIC souris SendInput aux coordonnees (pas SetForegroundWindow)
import pyautogui
pyautogui.FAILSAFE = False
pyautogui.click(cx, cy)
time.sleep(0.25)
fg_apres = win32gui.GetForegroundWindow()

# 7) Frappe SendInput juste apres
MARQ = f"S5C-PIXEL-{int(time.time())}-{random.randint(100,999)}"
pyautogui.typewrite(MARQ, interval=0.01)
time.sleep(0.2)
relu = lire_buffer(hEdit)

emit({
    "mesure": "S5c-resultat",
    "fg_avant": fg_avant,
    "fg_apres": fg_apres,
    "clic_a_donne_focus_a_ma_fenetre": (fg_apres == hwnd),
    "marqueur": MARQ,
    "relu": relu,
    "frappe_ok": (relu == MARQ),
})

# 8) Nettoyage : WM_CLOSE de MA fenetre + terminate de MON process (jamais taskkill d'autrui)
win32gui.PostMessage(hwnd, win32con.WM_CLOSE, 0, 0)
time.sleep(0.3)
try: cible.terminate()
except Exception: pass
emit({"mesure": "S5c-cleanup", "cible_fermee_wm_close": True})
