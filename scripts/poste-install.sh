#!/usr/bin/env bash
# INSTALLATION DES DEPENDANCES DU POSTE DE TRAVAIL (paliers 4-5, bureau Windows).
#
# Installe, cote PYTHON WINDOWS, en --user et SANS admin (mesure S3, 07/09), les
# dependances du pont : mss (capture), pywinauto (arbre UIA + saisie ciblee),
# pywin32 (win32gui), pyautogui (repli pixel, non mesure). Idempotent, lisible.
#
# Usage : bash scripts/poste-install.sh
# Rien a installer cote Linux : le pont tourne en python.exe Windows via interop.
set -u

REQ="sidecar/src/poste/windows/requirements.txt"
echo "== Installation des dependances du poste de travail (pont Windows) =="

# 1) python.exe Windows joignable via interop ?
if ! command -v python.exe >/dev/null 2>&1; then
  echo "ECHEC : python.exe (Windows) introuvable via l'interop WSL."
  echo "  -> Installe Python pour Windows (python.org), puis relance."
  exit 1
fi
VER="$(python.exe --version 2>&1)"
echo "  python.exe : $VER"

# 2) requirements present ?
if [ ! -f "$REQ" ]; then
  echo "ECHEC : $REQ introuvable (lance depuis la racine du depot berlioz)."
  exit 1
fi

# 3) pip --user, sans admin. On capture le code et on rend un rapport lisible.
echo "  pip install --user -r $REQ ..."
WINREQ="$(wslpath -w "$REQ" 2>/dev/null || echo "$REQ")"
if python.exe -m pip install --user -r "$WINREQ"; then
  echo
  echo "== OK : dependances installees (--user, sans admin). =="
  echo "-- verification des imports --"
  python.exe - <<'PY'
mods = ["mss", "pywinauto", "win32gui", "pyautogui"]
ok = True
for m in mods:
    try:
        __import__(m)
        print(f"  OK   {m}")
    except Exception as e:
        ok = False
        print(f"  MANQUE {m} : {e}")
raise SystemExit(0 if ok else 2)
PY
  rc=$?
  if [ $rc -eq 0 ]; then
    echo "== Tous les modules s'importent. Le pont est pret. =="
  else
    echo "== ATTENTION : un module ne s'importe pas (voir ci-dessus). =="
  fi
  exit $rc
else
  echo
  echo "== ECHEC de pip install. Rien n'a ete installe en admin. =="
  echo "  Verifie le reseau et que pip est present (python.exe -m pip --version)."
  exit 1
fi
