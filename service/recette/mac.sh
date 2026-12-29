#!/bin/sh
# Joue une commande du depot sur le Mac d'essai, depuis le PC : sa sortie, puis son code.
#   sh service/recette/mac.sh node service/recette/socle.mjs
#   MAC_ENV='BERLIOZ_SABOTAGE=x' MAC_PATIENCE=900 sh service/recette/mac.sh ...
# Par launchd, dans la session graphique : par SSH, le trousseau refuse et Claude Code n'est pas connecte.
# La tache et sa sortie restent dans ~/berlioz-essai/ ; rien n'est ecrit dans ~/Library. Prism et le disque
# sont releves avant et apres.
set -u
hote=${MAC_HOTE:-prism-mac}
patience=${MAC_PATIENCE:-600}
commande="$*"
[ -n "$commande" ] || { echo "quelle commande ?"; exit 1; }

# Entre apostrophes, pour le shell du Mac.
cite() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }

ssh -o ConnectTimeout=10 "$hote" "COMMANDE=$(cite "$commande") PLUS=$(cite "${MAC_ENV:-}") PATIENCE=$(cite "$patience") bash -s" <<'FIN'
set -u
lieu=$HOME/berlioz-essai
etiquette=eu.berlioz.essai.recette.$$
domaine=gui/$(id -u)
mkdir -p "$lieu/taches" "$lieu/tmp"
sortie=$lieu/taches/$$.txt script=$lieu/taches/$$.sh plist=$lieu/taches/$$.plist
etat() {
  libre=$(df -k / | awk 'NR==2 { print int($4 / 1048576) }')
  prism=$(curl -s -o /dev/null -m 10 -w '%{http_code}' http://127.0.0.1:8781/)
  echo "     [$1] Prism $prism, $libre Gio libres"
  [ "$prism" = 200 ] && [ "$libre" -ge 4 ]
}
etat avant || { echo "Prism ou le disque : rien n'est lancé"; exit 1; }
cat > "$script" <<SCRIPT
# pnpm, cargo et les fichiers temporaires ecrivent sinon dans ~/Library/Caches, ~/.local/state et ~/.cargo.
export pnpm_config_store_dir="$lieu/pnpm-store" pnpm_config_cache_dir="$lieu/pnpm-cache" pnpm_config_state_dir="$lieu/pnpm-etat"
export CARGO_HOME="$lieu/cargo" CARGO_BUILD_JOBS=2 TMPDIR="$lieu/tmp"
export RECETTE_PORT=8794 RECETTE_NOM=moteur-mac RECETTE_DOSSIER=/private/tmp/berlioz-essais-moteur $PLUS
cd "$lieu/source" || exit 1
echo "     HOME=\$HOME CLAUDE_CONFIG_DIR=\${CLAUDE_CONFIG_DIR-(absent)} node \$(node -v) claude \$(command -v claude)"
$COMMANDE
echo "code=\$?" > "$sortie.code"
SCRIPT
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$etiquette</string>
<key>ProgramArguments</key><array><string>/bin/zsh</string><string>-lc</string><string>. $script</string></array>
<key>StandardOutPath</key><string>$sortie</string>
<key>StandardErrorPath</key><string>$sortie</string>
<key>RunAtLoad</key><true/>
</dict></plist>
PLIST
trap 'launchctl bootout "$domaine/$etiquette" 2> /dev/null' EXIT
launchctl bootstrap "$domaine" "$plist" || exit 1
launchctl print "$domaine/$etiquette" > /dev/null 2>&1 && echo "     tâche vue par launchctl"
n=0
until [ -e "$sortie.code" ]; do
  n=$((n + 1)); sleep 1
  [ $n -lt "$PATIENCE" ] || { echo "code=trop long" > "$sortie.code"; }
  # Sous 4 Gio, ou si Prism ne repond plus deux fois de suite, tout s'arrete.
  [ $((n % 15)) -ne 0 ] || etat "$n s, $(memory_pressure -Q | tail -n 1)" || { sleep 5; etat "deuxième relevé" || echo "code=Prism ou disque" > "$sortie.code"; }
done
cat "$sortie"
launchctl bootout "$domaine/$etiquette" 2> /dev/null
sleep 1
etat après
echo "     tâches berlioz restantes : $(launchctl list | grep -c -i 'berlioz')"
code=$(sed 's/code=//' "$sortie.code")
rm -f "$plist" "$script" "$sortie.code"
echo "     code $code"
[ "$code" = 0 ]
FIN
