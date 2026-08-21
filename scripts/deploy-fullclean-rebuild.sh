#!/usr/bin/env bash
# deploy-fullclean-rebuild.sh - FULL clean rebuild du binaire Berlioz prod
# (adaptation de deploy-rebuild-front.sh : `cargo clean` COMPLET au lieu de
# `-p berlioz`). Order 2026-08-21-0808, plan B, demande Matteo.
#
# POURQUOI full clean : le rebuild -p berlioz a REPRODUIT le 'asset not found:
# index.html' (gate runtime rouge, 20449). Cause mesuree (Jarvis, sur le binaire
# vivant) : cles embarquees toutes avec slash de tete (/index.html) mais lookup
# runtime SANS slash (index.html) -> 404. Mismatch de normalisation codegen
# (tauri-build 2.6.3) vs runtime (tauri 2.11.x). Le full clean recompile EN PLUS
# tauri/wry/webkit-sys : memes sources+versions -> reproduira PROBABLEMENT le meme
# bug, MAIS il elimine l'hypothese "artefact de dep corrompu" et donne une base
# de build DISTRIBUABLE propre. Si le gate runtime reste rouge -> on enchaine sur
# le downgrade de versions tauri (le vrai fix racine candidat).
#
# ATTENTION : full cargo clean EFFACE tout target/. Le binaire de secours est
# donc sauve HORS target/ (sinon le clean le detruit).
#
# GATES falsifiables (idem deploy-rebuild-front.sh) :
#   STATIQUE : le binaire embarque index.html + le set d'assets courant.
#   RUNTIME  : la fenetre NE montre PAS 'asset not found' ET affiche l'app
#     -> verdict = capture Windows cote Jarvis (anti-fantome), pas le verify-kit.
#
# PROD op : VALIDEE par Matteo, LANCEE par Jarvis/Matteo via `! bash`. Build LONG
# (recompile tauri/wry, ~10-20 min) + RAM lourde : app stoppee AVANT, AUCUN autre
# build/gros travail en parallele (OOM 19/08). PID exact via /proc (jamais
# pkill -f). Pont 8790 JAMAIS touche. Orphelins 9800/9810 seulement.
#
# Usage :
#   bash scripts/deploy-fullclean-rebuild.sh            # full clean + rebuild + relance provisoire
#   bash scripts/deploy-fullclean-rebuild.sh --rollback # revenir au binaire de secours
set -uo pipefail

HOME_DIR="${HOME:-/home/matteo_linux}"
PROD="$HOME_DIR/berlioz-production"
SRC_TAURI="$PROD/src-tauri"
RELEASE_BIN="$SRC_TAURI/target/release/berlioz"
DIST_ASSETS="$PROD/dist/assets"
STT_DIR="$HOME_DIR/.berlioz-stt"
STT_BIN="$STT_DIR/berlioz-stt"
STT_MODEL="$STT_DIR/ggml-distil-fr.bin"
STT_DICO="$STT_DIR/corrections.json"
# Secours HORS target/ (le full clean detruit target/) :
BACKUP_BIN="$STT_DIR/berlioz.backup-fullclean"
PORTS_BERLIOZ=(9800 9810)     # daemons enfants. JAMAIS 8790 (pont).
SUPERVISOR_JS="$PROD/sidecar/src/supervisor.mjs"
LOG="$STT_DIR/fullclean-rebuild-$(date +%Y%m%d-%H%M%S 2>/dev/null || echo run).log"
SHOT="$STT_DIR/fullclean-rebuild-render.png"

export PATH="$HOME_DIR/.cargo/bin:$HOME_DIR/.nvm/versions/node/v22.22.1/bin:$PATH"

say() { echo "[fullclean] $*" | tee -a "$LOG"; }
die() { echo "[fullclean] ECHEC: $*" | tee -a "$LOG" >&2; exit 1; }

app_pids() {
  local real; real="$(readlink -f "$RELEASE_BIN" 2>/dev/null)"
  [ -n "$real" ] || return 0
  local p
  for p in /proc/[0-9]*; do
    [ "$(readlink -f "$p/exe" 2>/dev/null)" = "$real" ] && echo "${p#/proc/}"
  done
}
supervisor_pids() {
  local p
  for p in /proc/[0-9]*; do
    tr '\0' ' ' < "$p/cmdline" 2>/dev/null | grep -qF -- "$SUPERVISOR_JS" && echo "${p#/proc/}"
  done
}

relaunch() {
  local -a envv=(
    DISPLAY=:0 WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/1000/
    WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1
    "BERLIOZ_STT_BIN=$STT_BIN" "BERLIOZ_STT_MODEL=$STT_MODEL"
  )
  [ -f "$STT_DICO" ] && envv+=( "BERLIOZ_STT_CORRECTIONS_FILE=$STT_DICO" )
  [ -x "$RELEASE_BIN" ] || { say "relaunch: binaire absent, rien a relancer"; return 1; }
  say "relance detachee du binaire (dmabuf off + env STT)"
  setsid env "${envv[@]}" "$RELEASE_BIN" >>"$LOG" 2>&1 < /dev/null &
  disown 2>/dev/null || true
}

restore_backup() {
  [ -f "$BACKUP_BIN" ] || { say "pas de binaire de secours ($BACKUP_BIN)"; return 1; }
  mkdir -p "$(dirname "$RELEASE_BIN")"
  cp -f "$BACKUP_BIN" "$RELEASE_BIN" && chmod +x "$RELEASE_BIN"
}

stop_app() {
  local sup
  sup="$(supervisor_pids)"
  for s in $sup; do say "stop supervisor pid=$s"; kill -TERM "$s" 2>/dev/null || true; done
  for a in $(app_pids); do say "stop app pid=$a"; kill -TERM "$a" 2>/dev/null || true; done
  for _ in $(seq 1 10); do [ -z "$(app_pids)" ] && break; sleep 1; done
  for a in $(app_pids); do say "SIGKILL residuel app pid=$a"; kill -KILL "$a" 2>/dev/null || true; done
  sleep 1
  for port in "${PORTS_BERLIOZ[@]}"; do
    [ "$port" = "8790" ] && die "garde-fou: refus de toucher 8790"
    if command -v fuser >/dev/null 2>&1 && fuser "$port/tcp" >/dev/null 2>&1; then
      say "kill orphelin daemon port $port"; fuser -k "$port/tcp" 2>/dev/null || true
    fi
  done
}

rollback() {
  say "ROLLBACK : restauration du binaire de secours ($BACKUP_BIN)"
  restore_backup || die "restauration KO (secours absent)"
  stop_app
  relaunch
  for _ in $(seq 1 20); do [ -n "$(app_pids)" ] && break; sleep 1; done
  [ -n "$(app_pids)" ] && say "app restauree pid=$(app_pids | head -1)" || say "ATTENTION: app non remontee apres rollback"
  say "rollback termine. NB: le front reste casse (etat d'avant), mais l'app tourne."
}

# ---------- mode rollback explicite ----------
if [ "${1:-}" = "--rollback" ]; then rollback; exit 0; fi

# ---------- 0. PREFLIGHT (echoue AVANT de couper l'app / clean) ----------
[ -d "$PROD/.git" ] || die "arbre prod introuvable: $PROD"
OLD_HEAD="$(git -C "$PROD" rev-parse HEAD 2>/dev/null)" || die "git indisponible"
say "prod HEAD: $OLD_HEAD"
for r in berlioz-stt ggml-distil-fr.bin; do
  t="$SRC_TAURI/stt-resources/$r"
  [ -e "$t" ] || die "resource STT absente: $t (relance le staging avant)"
  [ -s "$(readlink -f "$t")" ] || die "resource STT vide/lien casse: $t"
done
say "resources STT OK (symlinks resolus, survivent au clean : hors target/)"
grep -qE '^\s*esbuild:\s*true' "$PROD/pnpm-workspace.yaml" || die "esbuild non approuve dans pnpm-workspace.yaml"
command -v cargo >/dev/null || die "cargo introuvable dans PATH"
command -v pnpm  >/dev/null || die "pnpm introuvable dans PATH"
[ -x "$RELEASE_BIN" ] || die "binaire release introuvable a sauvegarder: $RELEASE_BIN"
# disque : full clean va tout recompiler
AVAIL_K="$(df -Pk "$SRC_TAURI" 2>/dev/null | awk 'NR==2{print $4}')"
[ -n "$AVAIL_K" ] && say "espace dispo sur le FS build: $((AVAIL_K/1024/1024)) G"

# ---------- 1. BACKUP binaire HORS target/ (le clean va tout effacer) ----------
cp -f "$RELEASE_BIN" "$BACKUP_BIN" || die "backup binaire de secours KO"
chmod +x "$BACKUP_BIN"
say "backup binaire de secours -> $BACKUP_BIN ($(du -h "$BACKUP_BIN" | cut -f1))"

# ---------- 2. STOP APP (RAM : liberer avant le gros build) ----------
say "app GUI courante: pid=$(app_pids | tr '\n' ' ')"
stop_app

# ---------- 3. FULL CARGO CLEAN + REBUILD (LONG) ----------
say "cargo clean COMPLET (efface tout target/, recompile tauri/wry/webkit-sys ; build LONG)"
( cd "$SRC_TAURI" && cargo clean ) >>"$LOG" 2>&1 || die "cargo clean KO"
say "pnpm tauri build --no-bundle (RAM: aucun autre build en parallele ; patiente ~10-20 min)"
if ! ( cd "$PROD" && pnpm tauri build --no-bundle ) >>"$LOG" 2>&1; then
  say "BUILD ECHOUE -> restauration du binaire de secours + relance"
  restore_backup || true
  relaunch
  die "build KO (voir $LOG), binaire de secours relance"
fi
[ -x "$RELEASE_BIN" ] || { restore_backup; relaunch; die "binaire absent apres build, secours relance"; }
say "build OK, binaire: $(stat -c %y "$RELEASE_BIN" | cut -d. -f1)"

# ---------- 4. GATE STATIQUE (embed) - falsifiable ----------
say "GATE STATIQUE : le binaire doit embarquer index.html + le set d'assets courant"
compgen -G "$DIST_ASSETS/*" >/dev/null || { restore_backup; relaunch; die "GATE STATIQUE ROUGE: dist/assets vide, secours relance"; }
grep -aqF 'index.html' "$RELEASE_BIN" || { restore_backup; relaunch; die "GATE STATIQUE ROUGE: cle index.html absente, secours relance"; }
missing=0
for f in "$DIST_ASSETS"/*; do
  name="$(basename "$f")"
  grep -aqF "$name" "$RELEASE_BIN" || { say "  MANQUE dans le binaire: $name"; missing=1; }
done
[ "$missing" = "0" ] || { restore_backup; relaunch; die "GATE STATIQUE ROUGE: assets dist non embarques, secours relance"; }
say "GATE STATIQUE VERT : index.html + $(ls "$DIST_ASSETS" | wc -l) assets courants embarques"
say "  (rappel : ce gate n'attrape PAS le bug de resolver /index.html-vs-index.html ; c'est le GATE RUNTIME qui tranche)"

# ---------- 5. RELANCE PROVISOIRE ----------
relaunch
NEWPID=""
for _ in $(seq 1 25); do NEWPID="$(app_pids | head -1)"; [ -n "$NEWPID" ] && break; sleep 1; done
[ -n "$NEWPID" ] || { restore_backup; relaunch; die "nouvelle app non remontee, secours relance"; }
say "nouvelle app GUI pid=$NEWPID (PROVISOIRE, en attente du gate RUNTIME)"

# ---------- 6. GATE RUNTIME (rendu) - verdict Jarvis, anti-fantome ----------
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
say "Full clean + rebuild fait, binaire relance (pid=$NEWPID). Swap PROVISOIRE."
say "Jarvis confirme par capture Windows (anti-fantome) que la fenetre Roster :"
say "  - NE montre PAS 'asset not found'  ET  - affiche bien l'app."
say "  -> VERT : c'est repare, Jarvis prononce le 'repare'."
say "  -> ROUGE (probable) : on enchaine sur le DOWNGRADE tauri. Pas besoin de"
say "     rollback (l'ancien etait aussi casse), on garde 20449->$NEWPID le plus frais."
say "Secours: $BACKUP_BIN  |  Log: $LOG  |  --rollback pour revenir au secours."
say "================================================================"
