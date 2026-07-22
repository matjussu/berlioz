#!/usr/bin/env bash
# Installe la sentinelle Roster comme unite systemd UTILISATEUR.
#
# Ce script modifie le poste. Il n'installe RIEN d'autre que cette unite :
# pas de paquet, pas de service systeme, aucun droit root. Tout ce qu'il
# ecrit vit sous ~/.config/systemd/user/ et ~/.roster-sentinelle/.
#
# Il est reversible par desinstaller.sh, qui defait exactement ceci.
#
# Usage : bash sentinelle/install/installer.sh
set -euo pipefail

UNITE="roster-sentinelle.service"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="$HOME/.config/systemd/user"
REPO="$(cd "$SRC/../.." && pwd)"

if ! command -v systemctl >/dev/null 2>&1; then
  echo "systemctl absent : ce poste n'a pas systemd, installation impossible." >&2
  exit 1
fi
if ! systemctl --user show-environment >/dev/null 2>&1; then
  echo "systemd utilisateur injoignable (session non systemd ?)." >&2
  exit 1
fi

mkdir -p "$DEST" "$HOME/.roster-sentinelle"

# La configuration dit QUOI lancer. argv fixe, jamais une chaine shell.
if [ ! -f "$HOME/.roster-sentinelle/config.json" ]; then
  cat > "$HOME/.roster-sentinelle/config.json" <<JSON
{
  "argv": ["pnpm", "tauri", "dev"],
  "cwd": "$REPO",
  "port": 8791,
  "observer_seulement": true
}
JSON
  echo "config.json cree en MODE OBSERVATION : elle repond, elle ne lance rien."
  echo "  (passer observer_seulement a false pour activer la relance automatique)"
fi

# L'INTERPRETEUR EST EPINGLE. Sous une session systemd, `/usr/bin/env node`
# resout le node du SYSTEME (v20 ici) et non celui de nvm : mesure du 22/07,
# la sentinelle sortait en erreur des le premier demarrage. On inscrit le
# chemin reel du node qui fait tourner le projet.
NODE_BIN="$(command -v node)"
echo "interpreteur epingle : $NODE_BIN ($($NODE_BIN --version))"
sed -e "s|%h/projets/roster-poc|$REPO|g" -e "s|/usr/bin/env node|$NODE_BIN|g" \
  "$SRC/$UNITE" > "$DEST/$UNITE"
systemctl --user daemon-reload
systemctl --user enable --now "$UNITE"

echo
systemctl --user --no-pager status "$UNITE" | head -5
echo
echo "Verification de la porte de vivacite (celle qu'interroge le telephone) :"
sleep 1
curl -fsS http://127.0.0.1:8791/api/vivant && echo
echo
echo "Secret d'administration (necessaire pour relancer depuis la page) :"
cat "$HOME/.roster-sentinelle/secret" 2>/dev/null || echo "(genere au premier demarrage)"
echo
echo "Pour tout defaire : bash sentinelle/install/desinstaller.sh"
