# SONDE JETABLE (Lot 0, ordre 2026-09-07-1031). S4 partie B : cout d'un arbre
# UI Automation (pywinauto) sur Explorer et Chrome. Parcours BORNE (cap noeuds +
# budget temps) : l'arbre a11y de Chrome est enorme et s'active paresseusement,
# un .descendants() nu pourrait bloquer. On mesure ce que couterait REELLEMENT
# une lecture d'arbre par le pont.
import sys, json, time, ctypes
try:
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
except Exception:
    pass
def emit(o): print(json.dumps(o, ensure_ascii=False), flush=True)

try:
    ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
except Exception:
    pass

# Cout d'import + codegen comtypes (paye une fois par environnement, cache ensuite).
t0 = time.perf_counter()
import win32gui
from pywinauto import Desktop
t_import = (time.perf_counter() - t0) * 1000
t0 = time.perf_counter()
desk = Desktop(backend="uia")
t_desk = (time.perf_counter() - t0) * 1000
emit({"mesure": "S4-uia-init", "import_ms": round(t_import, 1), "desktop_ms": round(t_desk, 1)})

# Trouver une fenetre Explorer (CabinetWClass) et Chrome (Chrome_WidgetWin_1).
import subprocess
def scan():
    t = {}
    def cb(hwnd, _):
        if not win32gui.IsWindowVisible(hwnd): return
        cls = win32gui.GetClassName(hwnd)
        title = win32gui.GetWindowText(hwnd)
        if cls == "CabinetWClass" and "explorer" not in t:
            t["explorer"] = (hwnd, title)
        if cls == "Chrome_WidgetWin_1" and title and "chrome" not in t:
            t["chrome"] = (hwnd, title)
    win32gui.EnumWindows(cb, None)
    return t

targets = scan()
# Ouvrir un Explorer deterministe si aucun n'est present, pour mesurer. On note
# qu'on l'a ouvert pour le refermer a la fin (ne pas laisser de fenetre a Matteo).
explorer_ouvert_par_nous = None
if "explorer" not in targets:
    subprocess.Popen(["explorer.exe", r"C:\Windows"])
    for _ in range(30):  # ~6 s max
        time.sleep(0.2)
        targets = scan()
        if "explorer" in targets:
            explorer_ouvert_par_nous = targets["explorer"][0]
            break
emit({"mesure": "S4-uia-setup", "explorer_ouvert_par_la_sonde": explorer_ouvert_par_nous is not None})

def walk_borne(wrapper, max_nodes=400, budget_s=12.0):
    """BFS borne sur l'arbre UIA. Rend noeuds visites, profondeur atteinte, ms,
    et si on a ete coupe par le cap ou le budget (donc arbre plus grand)."""
    start = time.perf_counter()
    count = 0
    maxdepth = 0
    coupe = None
    queue = [(wrapper, 0)]
    while queue:
        if count >= max_nodes:
            coupe = "cap_noeuds"; break
        if time.perf_counter() - start > budget_s:
            coupe = "budget_temps"; break
        node, depth = queue.pop(0)
        count += 1
        maxdepth = max(maxdepth, depth)
        try:
            for ch in node.children():
                queue.append((ch, depth + 1))
        except Exception:
            pass
    return {
        "noeuds_visites": count, "profondeur": maxdepth,
        "ms": round((time.perf_counter() - start) * 1000, 1),
        "coupe": coupe, "reste_en_file": len(queue),
    }

for cle in ("explorer", "chrome"):
    if cle not in targets:
        emit({"mesure": "S4-uia-cible", "cible": cle, "present": False})
        continue
    hwnd, title = targets[cle]
    t0 = time.perf_counter()
    try:
        win = desk.window(handle=hwnd)
        # premier acces = declenche l'activation a11y (Chrome surtout)
        _ = win.element_info.name
        t_wrap = (time.perf_counter() - t0) * 1000
    except Exception as e:
        emit({"mesure": "S4-uia-cible", "cible": cle, "present": True, "erreur_wrap": str(e)[:200]})
        continue
    # depth 1
    t0 = time.perf_counter()
    try:
        n1 = len(win.children())
    except Exception as e:
        n1 = "err:" + str(e)[:80]
    t_d1 = (time.perf_counter() - t0) * 1000
    # arbre borne
    marche = walk_borne(win)
    emit({
        "mesure": "S4-uia-cible", "cible": cle, "present": True,
        "title": title[:60], "hwnd": hwnd,
        "wrap_ms": round(t_wrap, 1), "enfants_depth1": n1, "depth1_ms": round(t_d1, 1),
        "arbre_borne": marche,
    })

# Refermer l'Explorer qu'on a ouvert (WM_CLOSE), pour ne rien laisser trainer.
if explorer_ouvert_par_nous:
    try:
        win32gui.PostMessage(explorer_ouvert_par_nous, 0x0010, 0, 0)  # WM_CLOSE
        emit({"mesure": "S4-uia-cleanup", "explorer_referme": True})
    except Exception as e:
        emit({"mesure": "S4-uia-cleanup", "explorer_referme": False, "err": str(e)[:120]})
