#!/bin/sh
# Joue une commande du depot sur un Mac d'essai, depuis un autre poste : sa sortie, puis son code.
#   MAC_HOTE=mon-mac sh service/recette/mac.sh node service/recette/socle.mjs
#   MAC_HOTE         le Mac, tel que `ssh` le connait ; obligatoire
#   MAC_LIEU         le dossier d'essai, qui contient le depot dans `source/` (defaut ~/berlioz-essai du Mac)
#   MAC_TEMOIN       l'adresse d'un service a ne pas deranger : relevee avant, pendant et apres ; tout s'arrete
#                    s'il ne repond plus
#   MAC_DISQUE_MIN   en Gio, tout s'arrete au-dessous (defaut 4)
#   MAC_PATIENCE     en secondes (defaut 600) ; MAC_ENV='NOM=valeur' s'ajoute a l'environnement
# Par launchd, dans la session graphique : par SSH, le trousseau refuse et Claude Code n'est pas connecte.
# La tache et sa sortie restent dans MAC_LIEU ; rien n'est ecrit dans ~/Library.
set -u
hote=${MAC_HOTE:-}
[ -n "$hote" ] || { echo "MAC_HOTE : dis quel Mac, tel que ssh le connaît"; exit 1; }
patience=${MAC_PATIENCE:-600}
commande="$*"
[ -n "$commande" ] || { echo "quelle commande ?"; exit 1; }

# Entre apostrophes, pour le shell du Mac.
cite() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }

ssh -o ConnectTimeout=10 "$hote" "COMMANDE=$(cite "$commande") PLUS=$(cite "${MAC_ENV:-}") PATIENCE=$(cite "$patience") LIEU=$(cite "${MAC_LIEU:-}") TEMOIN=$(cite "${MAC_TEMOIN:-}") DISQUE_MIN=$(cite "${MAC_DISQUE_MIN:-4}") bash -s" <<'FIN'
set -u
lieu=${LIEU:-$HOME/berlioz-essai}
etiquette=eu.berlioz.essai.recette.$$
domaine=gui/$(id -u)
mkdir -p "$lieu/taches" "$lieu/tmp"
sortie=$lieu/taches/$$.txt script=$lieu/taches/$$.sh plist=$lieu/taches/$$.plist
etat() {
  libre=$(df -k / | awk 'NR==2 { print int($4 / 1048576) }')
  temoin=
  [ -z "$TEMOIN" ] || temoin=$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$TEMOIN")
  echo "     [$1] ${temoin:+service témoin $temoin, }$libre Gio libres"
  case $temoin in '' | 2* | 3*) [ "$libre" -ge "$DISQUE_MIN" ] ;; *) false ;; esac
}
etat avant || { echo "le service témoin ou le disque : rien n'est lancé"; exit 1; }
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
  # Trop peu de disque, ou le temoin muet deux fois de suite : tout s'arrete.
  [ $((n % 15)) -ne 0 ] || etat "$n s, $(memory_pressure -Q | tail -n 1)" || { sleep 5; etat "deuxième relevé" || echo "code=service témoin ou disque" > "$sortie.code"; }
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
