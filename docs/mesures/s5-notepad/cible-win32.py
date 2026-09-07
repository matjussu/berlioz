# SONDE JETABLE (Lot 0). Cible ISOLEE que je possede : fenetre Win32 + controle
# EDIT natif (HWND propre). Ne touche AUCUNE app de Matteo, ne vole pas le focus.
import sys, ctypes, win32gui, win32con, win32api
try: sys.stdout.reconfigure(encoding="utf-8")
except Exception: pass
# Meme conscience DPI que la sonde (per-monitor v2) : sinon a 125% les
# coordonnees ecran sont virtualisees et le clic pixel vise a cote.
try: ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
except Exception: pass

TITRE = "BERLIOZ-S5B-CIBLE"
hinst = win32api.GetModuleHandle(None)
wc = win32gui.WNDCLASS()
wc.lpszClassName = "BerliozS5bClass"
wc.hInstance = hinst
wc.lpfnWndProc = {win32con.WM_DESTROY: lambda h, m, w, l: win32gui.PostQuitMessage(0)}
atom = win32gui.RegisterClass(wc)
hwnd = win32gui.CreateWindow(atom, TITRE, win32con.WS_OVERLAPPEDWINDOW | win32con.WS_VISIBLE,
                             250, 250, 500, 120, 0, 0, hinst, None)
# EDIT cree APRES la fenetre (evite le timing WM_CREATE).
hEdit = win32gui.CreateWindow("EDIT", "", win32con.WS_CHILD | win32con.WS_VISIBLE | win32con.WS_BORDER,
                              10, 10, 460, 30, hwnd, 1, hinst, None)
# Pas de SetForegroundWindow : pas de vol de focus, c'est le but.
print(f"CIBLE prete hwnd={hwnd} edit={hEdit}", flush=True)
win32gui.PumpMessages()
