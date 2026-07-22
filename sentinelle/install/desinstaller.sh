#!/usr/bin/env bash
# Defait exactement ce qu'installer.sh a fait.
#
# Ne touche PAS a ~/.roster-sentinelle/ par defaut : ce dossier contient
# l'etat et le secret, et les supprimer sans le dire serait une perte
# silencieuse. Passer --purge pour l'effacer aussi, en le sachant.
#
# Usage : bash sentinelle/install/desinstaller.sh [--purge]
set -euo pipefail

UNITE="roster-sentinelle.service"
DEST="$HOME/.config/systemd/user"

if systemctl --user list-unit-files 2>/dev/null | grep -q "^$UNITE"; then
  systemctl --user disable --now "$UNITE" || true
else
  echo "unite non installee, rien a arreter"
fi
rm -f "$DEST/$UNITE"
systemctl --user daemon-reload || true

echo "unite retiree."
if [ "${1:-}" = "--purge" ]; then
  rm -rf "$HOME/.roster-sentinelle"
  echo "~/.roster-sentinelle supprime (etat et secret compris)."
else
  echo "~/.roster-sentinelle CONSERVE (etat + secret). --purge pour l'effacer."
fi

echo
echo "Controle : la sentinelle ne doit plus repondre."
if curl -fsS -m 2 http://127.0.0.1:8791/api/vivant >/dev/null 2>&1; then
  echo "ATTENTION : quelque chose repond encore sur 8791." >&2
  exit 1
fi
echo "8791 muet : desinstallation confirmee."
