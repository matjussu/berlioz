#!/usr/bin/env bash
# deploy-rebuild-front.sh - Rebuild PROPRE CIBLE du binaire Berlioz prod pour
# reparer la GUI blanche "asset not found: index.html" (order 2026-08-21-0808).
#
# CAUSE MESUREE (pas supposee) : ce N'EST PAS un embed stale. Le build 07:19 a
# re-embarque le front frais (fingerprint lib-berlioz_lib 07:19:15 ; cles
# index.html + assets hashes courants presentes ; blob brotli-compresse, non
# vide). MAIS le build incremental 07:19 a recompile lib+bin sans re-run le
# build-script tauri-build (dernier run 20/08 11:55) -> incoherence incrementale
# lib/build-script. `cargo clean -p berlioz` force build.rs + generate_context +
# relink a se regenerer ENSEMBLE. C'est un TEST FALSIFIABLE + candidat-fix :
#   - si la GUI rend apres -> l'incoherence incrementale etait la cause ;
#   - si le gate RUNTIME reste ROUGE -> bug resolver config/version reel, on
#     escalade (repro minimal scaffold stock vs notre config, pin tauri 2.11.5).
#
# GATES (ne JAMAIS declarer "repare" sans les deux, les deux FALSIFIABLES) :
#   STATIQUE : le binaire embarque la cle index.html + EXACTEMENT le set d'assets
#     hashes du dist courant. Falsif : le pointer sur berlioz.prev (vieux hash)
#     DOIT rougir. Attrape la classe "embed stale/mismatch".
#   RUNTIME  : la fenetre rendue NE contient PAS "asset not found" ET montre
#     l'app. Falsif : le binaire casse actuel DOIT rougir. Attrape "embarque mais
#     pas servi" = le trou qui a laisse passer l'ecran blanc jusqu'a Matteo.
#     Verdict = capture Windows cote Jarvis (le verify-kit v2 pilote l'app en
#     mode navigateur/dev-bridge WS, il NE teste PAS le rendu Tauri PROD).
#
# PROD op : VALIDEE par Matteo, LANCEE par Matteo via `! bash scripts/deploy-rebuild-front.sh`.
# RAM tendue (OOM 19/08) : app stoppee AVANT le build, aucun build concurrent.
# PID exact via /proc (jamais pkill -f / pgrep -f). Pont 8790 JAMAIS touche
# (fuser -k 8790 = ecran noir 6.17). Orphelins seulement sur 9800/9810.
#
# Usage :
#   bash scripts/deploy-rebuild-front.sh            # rebuild + relance provisoire
#   bash scripts/deploy-rebuild-front.sh --rollback # revenir a berlioz.prev
set -uo pipefail

HOME_DIR="${HOME:-/home/matteo_linux}"
PROD="$HOME_DIR/berlioz-production"
SRC_TAURI="$PROD/src-tauri"
RELEASE_BIN="$SRC_TAURI/target/release/berlioz"
PREV_BIN="$SRC_TAURI/target/release/berlioz.prev"
DIST_ASSETS="$PROD/dist/assets"
STT_DIR="$HOME_DIR/.berlioz-stt"
STT_BIN="$STT_DIR/berlioz-stt"
STT_MODEL="$STT_DIR/ggml-distil-fr.bin"
STT_DICO="$STT_DIR/corrections.json"
PORTS_BERLIOZ=(9800 9810)     # daemons enfants du supervisor. JAMAIS 8790 (pont).
SUPERVISOR_JS="$PROD/sidecar/src/supervisor.mjs"
LOG="$STT_DIR/rebuild-front-$(date +%Y%m%d-%H%M%S 2>/dev/null || echo run).log"
SHOT="$STT_DIR/rebuild-front-render.png"

# toolchain (cf peine "export PATH node" : on l'explicite)
export PATH="$HOME_DIR/.cargo/bin:$HOME_DIR/.nvm/versions/node/v22.22.1/bin:$PATH"

say() { echo "[rebuild-front] $*" | tee -a "$LOG"; }
die() { echo "[rebuild-front] ECHEC: $*" | tee -a "$LOG" >&2; exit 1; }

# --- PID exact de l'app GUI : /proc/<pid>/exe == chemin reel du binaire.
#     Aucun motif : on lit le lien, on compare au chemin, on agit par kill <pid>.
app_pids() {
  local real; real="$(readlink -f "$RELEASE_BIN" 2>/dev/null)"
  [ -n "$real" ] || return 0
  local p
  for p in /proc/[0-9]*; do
    [ "$(readlink -f "$p/exe" 2>/dev/null)" = "$real" ] && echo "${p#/proc/}"
  done
}
# supervisor = node dont la cmdline porte le chemin EXACT de supervisor.mjs.
supervisor_pids() {
  local p
  for p in /proc/[0-9]*; do
    tr '\0' ' ' < "$p/cmdline" 2>/dev/null | grep -qF -- "$SUPERVISOR_JS" && echo "${p#/proc/}"
  done
}

relaunch() {
  # relance detachee (setsid, reparente a init) + contournement WebKitGTK dmabuf
  # + env STT. stdout/err -> log. Survit a la fin du script (comme la cloture live).
  # Le dico n'est passe que s'il EXISTE (comme deploy-stt.sh : hot-editable en prod).
  local -a envv=(
    DISPLAY=:0 WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/1000/
    WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1
    "BERLIOZ_STT_BIN=$STT_BIN" "BERLIOZ_STT_MODEL=$STT_MODEL"
  )
  [ -f "$STT_DICO" ] && envv+=( "BERLIOZ_STT_CORRECTIONS_FILE=$STT_DICO" )
  say "relance detachee du binaire (dmabuf off + env STT)"
  setsid env "${envv[@]}" "$RELEASE_BIN" >>"$LOG" 2>&1 < /dev/null &
  disown 2>/dev/null || true
}

stop_app() {
  local pids sup
  sup="$(supervisor_pids)"
  for s in $sup; do say "stop supervisor pid=$s"; kill -TERM "$s" 2>/dev/null || true; done
  pids="$(app_pids)"
  for a in $pids; do say "stop app pid=$a"; kill -TERM "$a" 2>/dev/null || true; done
  for _ in $(seq 1 10); do [ -z "$(app_pids)" ] && break; sleep 1; done
  for a in $(app_pids); do say "SIGKILL residuel app pid=$a"; kill -KILL "$a" 2>/dev/null || true; done
  sleep 1
  # orphelins DAEMONS seulement (9800/9810). JAMAIS 8790.
  for port in "${PORTS_BERLIOZ[@]}"; do
    [ "$port" = "8790" ] && die "garde-fou: refus de toucher 8790"
    if command -v fuser >/dev/null 2>&1 && fuser "$port/tcp" >/dev/null 2>&1; then
      say "kill orphelin daemon port $port"; fuser -k "$port/tcp" 2>/dev/null || true
    fi
  done
}

rollback() {
  say "ROLLBACK : restauration de berlioz.prev"
  [ -f "$PREV_BIN" ] || die "pas de berlioz.prev a restaurer"
  stop_app
  cp -f "$PREV_BIN" "$RELEASE_BIN" || die "restauration binaire KO"
  relaunch
  for _ in $(seq 1 20); do [ -n "$(app_pids)" ] && break; sleep 1; done
  [ -n "$(app_pids)" ] && say "app restauree pid=$(app_pids | head -1)" || say "ATTENTION: app non remontee apres rollback"
  say "rollback termine. NB: le front reste casse (c'est l'etat d'avant), mais l'app tourne."
}

# ---------- mode rollback explicite ----------
if [ "${1:-}" = "--rollback" ]; then rollback; exit 0; fi

# ---------- 0. PREFLIGHT (echoue AVANT de couper l'app) ----------
[ -d "$PROD/.git" ] || die "arbre prod introuvable: $PROD"
OLD_HEAD="$(git -C "$PROD" rev-parse HEAD 2>/dev/null)" || die "git indisponible"
say "prod HEAD: $OLD_HEAD"
[ -z "$(git -C "$PROD" status --porcelain 2>/dev/null)" ] || say "NOTE: arbre non propre (staging stt-resources ignore = normal)"
# resources STT (le blocage d'hier) : presentes et resolvables
for r in berlioz-stt ggml-distil-fr.bin; do
  t="$SRC_TAURI/stt-resources/$r"
  [ -e "$t" ] || die "resource STT absente: $t (relance le staging avant, cf deploy-messages)"
  [ -s "$(readlink -f "$t")" ] || die "resource STT vide/lien casse: $t"
done
say "resources STT OK (symlinks resolus)"
# esbuild approuve (sinon pnpm install/build rougit) - deja committe PR #61
grep -qE '^\s*esbuild:\s*true' "$PROD/pnpm-workspace.yaml" || die "esbuild non approuve dans pnpm-workspace.yaml"
# toolchain
command -v cargo >/dev/null || die "cargo introuvable dans PATH"
command -v pnpm  >/dev/null || die "pnpm introuvable dans PATH"
[ -x "$RELEASE_BIN" ] || die "binaire release introuvable: $RELEASE_BIN"

# ---------- 1. STOP APP (RAM : liberer avant de builder) ----------
say "app GUI courante: pid=$(app_pids | tr '\n' ' ')"
stop_app

# ---------- 2. BACKUP binaire (rollback net) AVANT clean ----------
cp -f "$RELEASE_BIN" "$PREV_BIN" || die "backup berlioz.prev KO"
say "backup binaire -> $PREV_BIN"

# ---------- 3. CLEAN CIBLE + REBUILD ----------
say "cargo clean -p berlioz (force build.rs + generate_context + relink)"
( cd "$SRC_TAURI" && cargo clean -p berlioz ) >>"$LOG" 2>&1 || die "cargo clean -p berlioz KO"
say "pnpm tauri build --no-bundle (RAM: aucun autre build en parallele)"
if ! ( cd "$PROD" && pnpm tauri build --no-bundle ) >>"$LOG" 2>&1; then
  say "BUILD ECHOUE -> rollback binaire"
  cp -f "$PREV_BIN" "$RELEASE_BIN" 2>/dev/null || true
  relaunch
  die "build KO (voir $LOG), ancien binaire relance"
fi
[ -x "$RELEASE_BIN" ] || { cp -f "$PREV_BIN" "$RELEASE_BIN"; relaunch; die "binaire absent apres build, rollback"; }
say "build OK, binaire relink: $(stat -c %y "$RELEASE_BIN" | cut -d. -f1)"

# ---------- 4. GATE STATIQUE (embed) - falsifiable ----------
say "GATE STATIQUE : le binaire doit embarquer index.html + le set d'assets courant"
compgen -G "$DIST_ASSETS/*" >/dev/null || { cp -f "$PREV_BIN" "$RELEASE_BIN"; relaunch; die "GATE STATIQUE ROUGE: dist/assets vide (vite n'a rien produit), rollback"; }
grep -aqF 'index.html' "$RELEASE_BIN" || { cp -f "$PREV_BIN" "$RELEASE_BIN"; relaunch; die "GATE STATIQUE ROUGE: cle index.html absente du binaire, rollback"; }
missing=0
for f in "$DIST_ASSETS"/*; do
  name="$(basename "$f")"
  if ! grep -aqF "$name" "$RELEASE_BIN"; then say "  MANQUE dans le binaire: $name"; missing=1; fi
done
[ "$missing" = "0" ] || { cp -f "$PREV_BIN" "$RELEASE_BIN"; relaunch; die "GATE STATIQUE ROUGE: assets dist non embarques, rollback"; }
say "GATE STATIQUE VERT : index.html + $(ls "$DIST_ASSETS" | wc -l) assets courants embarques"
# temoin de falsification (doit etre ROUGE sur berlioz.prev) - informatif, ne bloque pas
prevname="$(ls "$DIST_ASSETS" | head -1)"
if grep -aqF "$prevname" "$PREV_BIN"; then
  say "  (temoin) berlioz.prev contient deja $prevname -> front inchange entre les 2 builds"
else
  say "  (temoin) berlioz.prev NE contient PAS $prevname -> gate discrimine bien l'ancien binaire"
fi

# ---------- 5. RELANCE PROVISOIRE ----------
relaunch
NEWPID=""
for _ in $(seq 1 25); do NEWPID="$(app_pids | head -1)"; [ -n "$NEWPID" ] && break; sleep 1; done
[ -n "$NEWPID" ] || { cp -f "$PREV_BIN" "$RELEASE_BIN"; relaunch; die "nouvelle app non remontee, rollback"; }
say "nouvelle app GUI pid=$NEWPID (PROVISOIRE, en attente du gate RUNTIME)"

# ---------- 6. GATE RUNTIME (rendu) - verdict Jarvis ----------
# Capture best-effort cote Windows pour Jarvis (il prononce le verdict : la
# fenetre montre l'app et PAS "asset not found"). Le headless ne peut pas le prouver.
if command -v powershell.exe >/dev/null 2>&1; then
  DEST_WIN="$(wslpath -w "$SHOT" 2>/dev/null)"
  powershell.exe -NoProfile -Command "
    Add-Type -AssemblyName System.Windows.Forms,System.Drawing
    \$b=[System.Windows.Forms.SystemInformation]::VirtualScreen
    \$bmp=New-Object System.Drawing.Bitmap \$b.Width,\$b.Height
    \$g=[System.Drawing.Graphics]::FromImage(\$bmp)
    \$g.CopyFromScreen(\$b.Location,[System.Drawing.Point]::Empty,\$b.Size)
    \$bmp.Save('$DEST_WIN')" >/dev/null 2>&1 && say "capture ecran -> $SHOT (a valider par Jarvis)"
fi

echo
say "==================== GATE RUNTIME EN ATTENTE ===================="
say "Binaire reconstruit et relance (pid=$NEWPID). Le swap est PROVISOIRE."
say "Jarvis doit confirmer par capture Windows que la fenetre Roster :"
say "  - NE montre PAS 'asset not found'  ET  - affiche bien l'application."
say "  -> VERT : c'est repare (Jarvis prononce le 'repare'), ne rien faire d'autre."
say "  -> ROUGE : lancer  bash scripts/deploy-rebuild-front.sh --rollback"
say "Backup pret: $PREV_BIN  |  Log: $LOG"
say "================================================================"
