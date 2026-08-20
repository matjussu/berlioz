#!/usr/bin/env bash
# deploy-stt.sh - Deploiement LIVE du STT vocal sur la GUI Berlioz DETACHEE.
#
# Contexte mesure (20/08) : l'app courante est le binaire RELEASE lance DETACHE
# (setsid, reparente a init) HORS sentinelle, sans env STT. La sentinelle
# systemd relance le dev-bridge headless, PAS cette GUI. L'env STT doit donc
# aller dans le RELANCEMENT de la GUI detachee, d'ou ce script.
#
# Ce qu'il fait, dans l'ordre, en s'arretant au premier echec dur :
#   1. materialise les assets STT hors repo (~/.berlioz-stt), chmod +x binaire
#   2. cd <prod> && git pull --ff-only origin main   (apporte le sidecar STT)
#   3. stop l'app GUI + supervisor par PID DERIVE (jamais pkill -f), kill
#      orphelins par PORT
#   4. relance le binaire release DETACHE avec BERLIOZ_STT_BIN/MODEL + DISPLAY
#   5. VERIF fraiche : nouveau supervisor porte bien l'env STT (/proc/environ),
#      daemons frais. Rollback (git + relance sans STT) si le release ne monte pas.
#
# PROD op : a VALIDER par Jarvis, a LANCER par Matteo (ou Jarvis sur ordre).
set -uo pipefail

HOME_DIR="${HOME:-/home/matteo_linux}"
PROD="$HOME_DIR/berlioz-production"
RELEASE_BIN="$PROD/src-tauri/target/release/berlioz"
SUPERVISOR_JS="$PROD/sidecar/src/supervisor.mjs"
SRC_ASSETS="$HOME_DIR/projets/berlioz/src-tauri/stt-resources"
STT_DIR="$HOME_DIR/.berlioz-stt"
STT_BIN="$STT_DIR/berlioz-stt"
STT_MODEL="$STT_DIR/ggml-distil-fr.bin"
STT_DICO="$STT_DIR/corrections.json"   # dico de corrections noms propres (editable en prod)
PORTS_BERLIOZ=(9800 9810)   # qmd + vault (daemons enfants du supervisor)
LOG="$HOME_DIR/.berlioz-stt/deploy-$(date +%Y%m%d-%H%M%S 2>/dev/null || echo run).log"

say() { echo "[deploy-stt] $*"; }
die() { echo "[deploy-stt] ECHEC: $*" >&2; exit 1; }

# --- derive le PID de l'app GUI par son CHEMIN EXACT (precis, pas un mot large).
#     pgrep -f sur le chemin ABSOLU complet ne peut matcher que ce binaire. On
#     LIT le pid, on agit ensuite par kill <pid> : jamais pkill -f qui tuerait
#     par motif.
app_pid() { pgrep -f -- "$RELEASE_BIN" | head -1; }
# supervisor = enfant node du pid app qui execute NOTRE supervisor.mjs.
supervisor_pid() {
  local appp="$1"
  [ -n "$appp" ] || { pgrep -f -- "$SUPERVISOR_JS" | head -1; return; }
  pgrep -P "$appp" -f -- "$SUPERVISOR_JS" | head -1
}

# ---------- 0. PREFLIGHT ----------
[ -x "$SRC_ASSETS/berlioz-stt" ] || die "binaire source absent: $SRC_ASSETS/berlioz-stt (lance scripts/preparer-stt-bundle.sh)"
[ -f "$SRC_ASSETS/ggml-distil-fr.bin" ] || die "modele source absent: $SRC_ASSETS/ggml-distil-fr.bin"
[ -d "$PROD/.git" ] || die "arbre prod introuvable: $PROD"
[ -x "$RELEASE_BIN" ] || die "binaire release introuvable: $RELEASE_BIN"
OLD_APP_PID="$(app_pid)"
say "app GUI courante: pid=${OLD_APP_PID:-aucune}"

# ---------- 1. MATERIALISER LES ASSETS STT (hors repo, survivent aux pull) ----
mkdir -p "$STT_DIR"
cp -f "$SRC_ASSETS/berlioz-stt" "$STT_BIN" || die "copie binaire STT"
cp -f "$SRC_ASSETS/ggml-distil-fr.bin" "$STT_MODEL" || die "copie modele STT"
chmod 0755 "$STT_BIN"
[ -s "$STT_BIN" ] && [ -s "$STT_MODEL" ] || die "assets STT vides apres copie"
say "assets STT en place: $STT_BIN ($(du -h "$STT_BIN" | cut -f1)), $STT_MODEL ($(du -h "$STT_MODEL" | cut -f1))"

# ---------- 2. PULL DU CODE PROD (rollback = ce SHA) ----------
OLD_HEAD="$(git -C "$PROD" rev-parse HEAD)"
say "prod HEAD avant pull: $OLD_HEAD"
git -C "$PROD" pull --ff-only origin main 2>&1 | tee -a "$LOG" || die "git pull --ff-only a echoue (arbre prod diverge ?) - rien touche"
NEW_HEAD="$(git -C "$PROD" rev-parse HEAD)"
say "prod HEAD apres pull: $NEW_HEAD"
grep -q "makeTranscriber" "$PROD/sidecar/src/telegram/stt.mjs" 2>/dev/null || die "le code STT n'est pas dans l'arbre prod apres pull (stt.mjs absent)"

# ---------- 2bis. DICO DE CORRECTIONS (seed SI ABSENT, jamais d'ecrasement) ----
# Le dico est HOT-EDITABLE en prod (le connecteur le relit a chaque vocal). On
# ne le materialise donc QUE s'il n'existe pas encore : sinon un redeploy
# ECRASERAIT les ratures ajoutees a la main en prod. Pour re-semer depuis le
# repo : DEPLOY_RESEED_DICO=1, ou supprimer $STT_DICO avant de relancer.
DICO_SRC="$PROD/sidecar/src/telegram/stt-corrections.json"
if [ ! -f "$STT_DICO" ] || [ "${DEPLOY_RESEED_DICO:-0}" = "1" ]; then
  if [ -f "$DICO_SRC" ]; then
    cp -f "$DICO_SRC" "$STT_DICO"
    say "dico corrections seme depuis le repo -> $STT_DICO"
  else
    say "ATTENTION: dico source absent ($DICO_SRC) - corrections desactivees"
  fi
else
  say "dico corrections deja present (edite en prod ?), conserve: $STT_DICO"
fi

# ---------- 3. STOP APP + SUPERVISOR (par PID derive) + ORPHELINS PAR PORT ----
stop_tree() {
  local appp supp
  appp="$(app_pid)"; supp="$(supervisor_pid "$appp")"
  if [ -n "$supp" ]; then say "stop supervisor pid=$supp"; kill -TERM "$supp" 2>/dev/null || true; fi
  if [ -n "$appp" ]; then say "stop app pid=$appp"; kill -TERM "$appp" 2>/dev/null || true; fi
  # laisse le temps a l'arret propre (le supervisor kill ses daemons au shutdown)
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    [ -z "$(app_pid)" ] && break
    sleep 1
  done
  appp="$(app_pid)"
  if [ -n "$appp" ]; then say "SIGKILL residuel app pid=$appp"; kill -KILL "$appp" 2>/dev/null || true; sleep 1; fi
  # orphelins par PORT (daemons qui auraient survecu au supervisor)
  for p in "${PORTS_BERLIOZ[@]}"; do
    if command -v fuser >/dev/null 2>&1 && fuser "$p/tcp" >/dev/null 2>&1; then
      say "kill orphelin sur port $p"; fuser -k "$p/tcp" 2>/dev/null || true
    fi
  done
}
stop_tree

# ---------- 4. RELANCE DETACHEE AVEC ENV STT ----------
relaunch() {
  local with_stt="$1"
  local -a envv=( "DISPLAY=:0" "WAYLAND_DISPLAY=wayland-0" )
  if [ "$with_stt" = "stt" ]; then
    envv+=( "BERLIOZ_STT_BIN=$STT_BIN" "BERLIOZ_STT_MODEL=$STT_MODEL" )
    [ -f "$STT_DICO" ] && envv+=( "BERLIOZ_STT_CORRECTIONS_FILE=$STT_DICO" )
  fi
  say "relance ${with_stt} du release (detache, setsid)"
  # setsid + & + disown : detache de ce shell, reparente a init, survit a la
  # fin du script (comme la cloture live). stdout/err vers le log.
  setsid env "${envv[@]}" "$RELEASE_BIN" >>"$LOG" 2>&1 < /dev/null &
  disown 2>/dev/null || true
}
relaunch stt

# ---------- 5. VERIF FRAICHE (falsifiable) + ROLLBACK SI KO ----------
NEW_APP_PID=""
for _ in $(seq 1 30); do
  NEW_APP_PID="$(app_pid)"
  [ -n "$NEW_APP_PID" ] && [ "$NEW_APP_PID" != "$OLD_APP_PID" ] && break
  sleep 1
done
[ -n "$NEW_APP_PID" ] || {
  say "le release n'est pas remonte -> ROLLBACK"
  git -C "$PROD" reset --hard "$OLD_HEAD" >>"$LOG" 2>&1 || true
  relaunch nostt
  die "release non remonte, rollback code effectue"
}
say "nouvelle app GUI pid=$NEW_APP_PID"

# le supervisor met un instant a etre spawne par l'app
NEW_SUP=""
for _ in $(seq 1 30); do
  NEW_SUP="$(supervisor_pid "$NEW_APP_PID")"
  [ -n "$NEW_SUP" ] && break
  sleep 1
done
[ -n "$NEW_SUP" ] || die "supervisor non spawne par la nouvelle app (pid=$NEW_APP_PID) - a investiguer"
say "nouveau supervisor pid=$NEW_SUP"

# PREUVE que l'env STT a bien atterri dans le supervisor (regle 13 : mesure,
# pas supposition). /proc/<pid>/environ = NUL-separe.
if tr '\0' '\n' < "/proc/$NEW_SUP/environ" 2>/dev/null | grep -q "^BERLIOZ_STT_MODEL=$STT_MODEL$"; then
  say "OK: le supervisor porte BERLIOZ_STT_MODEL (env herite) -> STT actif (fichiers existent)"
else
  say "ATTENTION: BERLIOZ_STT_MODEL absent de l'env du supervisor. L'env ne s'est PAS propage au spawn (Command.create l'aurait efface ?). STT NON actif."
  say "-> le code est deploye mais le STT ne prendra pas ; a corriger cote lancement GUI avant de reessayer."
fi

# daemons frais (qmd/vault re-spawnes par le nouveau supervisor)
for p in "${PORTS_BERLIOZ[@]}"; do
  if command -v ss >/dev/null 2>&1 && ss -ltn 2>/dev/null | grep -q ":$p "; then
    say "daemon port $p: UP"
  else
    say "daemon port $p: (pas encore up, peut se lever a la demande)"
  fi
done

say "DEPLOIEMENT TERMINE. prod=$NEW_HEAD, app=$NEW_APP_PID, supervisor=$NEW_SUP. Log: $LOG"
say "Suite (Matteo) : relancer le connecteur Berlioz (@Roster3Bot) + un agent heberge, puis envoyer un VRAI vocal -> 👀 -> transcript a l'agent."
