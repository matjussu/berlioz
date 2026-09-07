# SONDE JETABLE (Lot 0). S5b : ecrire dans un controle CIBLE precis SANS voler
# le focus et SANS input global. Deux mecanismes, temoin par WM_GETTEXT (lit le
# buffer reel du controle, independant du geste d'ecriture).
import sys, json, time, ctypes, subprocess, os
try: sys.stdout.reconfigure(encoding="utf-8", newline="\n")
except Exception: pass
def emit(o): print(json.dumps(o, ensure_ascii=False), flush=True)
try: ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
except Exception: pass

import win32gui, win32con
HERE = os.path.dirname(os.path.abspath(__file__))

# 1) Lancer la cible isolee (autre process), attendre sa fenetre + son EDIT.
cible = subprocess.Popen(["python.exe", os.path.join(HERE, "cible-win32.py")])
hwnd = hEdit = 0
for _ in range(40):
    time.sleep(0.2)
    hwnd = win32gui.FindWindow(None, "BERLIOZ-S5B-CIBLE")
    if hwnd:
        hEdit = win32gui.FindWindowEx(hwnd, 0, "EDIT", None)
        if hEdit: break
if not (hwnd and hEdit):
    emit({"mesure": "S5b", "ok": False, "erreur": "cible ou EDIT introuvable", "hwnd": hwnd, "hEdit": hEdit})
    try: cible.terminate()
    except Exception: pass
    sys.exit(0)
fg_avant = win32gui.GetForegroundWindow()
emit({"mesure": "S5b-cible", "hwnd": hwnd, "hEdit": hEdit, "foreground_avant": fg_avant})

def lire_buffer(h):
    # WM_GETTEXT : lit le buffer REEL du controle (temoin independant du setter)
    n = win32gui.SendMessage(h, win32con.WM_GETTEXTLENGTH, 0, 0)
    buf = ctypes.create_unicode_buffer(n + 1)
    win32gui.SendMessage(h, win32con.WM_GETTEXT, n + 1, ctypes.addressof(buf))
    return buf.value

# 2) Mecanisme A : SendMessage WM_SETTEXT sur le HWND du controle (cible, no focus)
MA = f"S5B-WM_SETTEXT-{int(time.time())}"
t0 = time.perf_counter()
win32gui.SendMessage(hEdit, win32con.WM_SETTEXT, 0, MA)
dtA = (time.perf_counter() - t0) * 1000
luA = lire_buffer(hEdit)
emit({"mesure": "S5b-A-wm_settext", "ecrit": MA, "relu": luA, "ok": luA == MA,
      "ms": round(dtA, 2), "focus_inchange": win32gui.GetForegroundWindow() == fg_avant})

# 3) Mecanisme B : UIA ValuePattern.SetValue sur le meme controle (cible, no focus)
MB = f"S5B-UIA-SetValue-{int(time.time())}"
res_uia = {}
try:
    from pywinauto import Desktop
    ed = Desktop(backend="uia").window(handle=hEdit)
    t0 = time.perf_counter()
    ed.set_edit_text(MB)  # passe par ValuePattern.SetValue en UIA
    dtB = (time.perf_counter() - t0) * 1000
    luB = lire_buffer(hEdit)
    res_uia = {"ecrit": MB, "relu": luB, "ok": luB == MB, "ms": round(dtB, 1),
               "focus_inchange": win32gui.GetForegroundWindow() == fg_avant}
except Exception as e:
    res_uia = {"erreur": str(e)[:200]}
emit({"mesure": "S5b-B-uia_setvalue", **res_uia})

# 4) Mecanisme C : "frappe" ciblee par PostMessage WM_CHAR (sans focus global)
win32gui.SendMessage(hEdit, win32con.WM_SETTEXT, 0, "")  # vider
MC = "S5B-WMCHAR"
t0 = time.perf_counter()
for ch in MC:
    win32gui.PostMessage(hEdit, win32con.WM_CHAR, ord(ch), 0)
time.sleep(0.2)
dtC = (time.perf_counter() - t0) * 1000
luC = lire_buffer(hEdit)
emit({"mesure": "S5b-C-wm_char", "ecrit": MC, "relu": luC, "ok": luC == MC,
      "ms": round(dtC, 1), "focus_inchange": win32gui.GetForegroundWindow() == fg_avant})

# 5) Nettoyage : fermer MA cible (WM_CLOSE), c'est ma fenetre.
win32gui.PostMessage(hwnd, win32con.WM_CLOSE, 0, 0)
time.sleep(0.3)
try: cible.terminate()
except Exception: pass
emit({"mesure": "S5b-cleanup", "cible_fermee": True})
