#!/usr/bin/env bash
# Temoin de demarrage du moteur Berlioz (portage macOS v1, lot 6 - spec Jarvis
# du 22/09/2026). C'est l'etape 7 de l'installeur, REJOUABLE SEULE pour la
# recette et les re-tests.
#
# Attend jusqu'a 60 s que DEUX choses soient vraies ensemble :
#   - le port 8790 ecoute (le pont dev-bridge a bind son socket) ;
#   - le journal du jour contient supervisor.ready (le superviseur a boote).
# Imprime OK ou KO (avec ce qui manque) et sort avec le code correspondant.
#
# Le format du journal est mesure DANS LE CODE le 22/09 : dev-bridge.mjs
# journalise chaque evenement stdout du superviseur (l.148-151, resumerSortie) et
# le superviseur emet supervisor.ready (supervisor.mjs:6044), d'ou une ligne
# `evt {"event":"supervisor.ready",...}` dans <WORKSPACE>/logs/moteur-<date>.log.
# NON MESURE DEPUIS WSL : lsof et le demarrage reel de l'app cote macOS.
set -euo pipefail

PORT="${BERLIOZ_PORT:-8790}"
WORKSPACE="${ROSTER_WORKSPACE:-$HOME/AgentDesk}"
LOG="$WORKSPACE/logs/moteur-$(date +%Y-%m-%d).log"
DELAI="${BERLIOZ_DELAI:-60}"

port_ecoute() { lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; }
ready_journalise() { [ -f "$LOG" ] && grep -q "supervisor.ready" "$LOG"; }

echo "Attente (max ${DELAI}s) : port $PORT en ecoute ET supervisor.ready dans $LOG"
i=0
while [ "$i" -lt "$DELAI" ]; do
  if port_ecoute && ready_journalise; then
    echo "OK : port $PORT en ecoute ET supervisor.ready journalise ($LOG)"
    exit 0
  fi
  sleep 1
  i=$((i + 1))
done

# KO : dire precisement ce qui manque.
raison=""
port_ecoute || raison="port $PORT non en ecoute"
if ! ready_journalise; then
  raison="${raison:+$raison ; }supervisor.ready absent de $LOG"
fi
echo "KO : ${raison:-cause inconnue}"
exit 1
