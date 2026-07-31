#!/usr/bin/env bash
# Pose ou retire l'instrument de capture de l'arret. A lancer en root.
#
# Usage :
#   berlioz-capture-installer.sh            pose et demarre
#   berlioz-capture-installer.sh --retirer  arrete et retire
#
# CE QUE CET INSTRUMENT MODIFIE, ET QUI DOIT ETRE DEFAIT : une unite systeme
# dans /etc/systemd/system/. Rien d'autre. Le journal de capture reste dans
# /var/log/ apres retrait, c'est voulu : c'est la trace.

set -eu

UNITE=berlioz-capture-arret.service
SOURCE="$(cd "$(dirname "$0")" && pwd)/$UNITE"
CIBLE="/etc/systemd/system/$UNITE"

if [ "$(id -u)" -ne 0 ]; then
  echo "ECHEC : a lancer en root." >&2
  exit 1
fi

if [ "${1:-}" = "--retirer" ]; then
  systemctl disable --now "$UNITE" 2>/dev/null || true
  rm -f "$CIBLE"
  systemctl daemon-reload
  echo "Instrument retire. Le journal reste dans /var/log/berlioz-capture-arret.log"
  exit 0
fi

if [ ! -f "$SOURCE" ]; then
  echo "ECHEC : unite introuvable : $SOURCE" >&2
  exit 1
fi

cp "$SOURCE" "$CIBLE"
systemctl daemon-reload

# ROTATION AVANT DEMARRAGE, et pourquoi elle n'est pas cosmetique. Le journal
# est cumulatif : sans rotation, le controle ci-dessous trouverait le
# "controle positif OK" d'une pose PRECEDENTE et rendrait vert sans que le
# controle ait rejoue. Un vert herite d'un run mort est un faux vert.
for f in /var/log/berlioz-capture-arret.log /var/log/berlioz-capture-connexions.log; do
  [ -f "$f" ] && mv -f "$f" "$f.precedent"
done

# restart et non "enable --now" : si l'unite etait deja active, "enable --now"
# ne la redemarrerait pas, et on validerait un instrument qui tourne depuis
# avant la rotation, donc qui n'ecrit plus dans le fichier qu'on relira.
systemctl enable "$UNITE"
systemctl restart "$UNITE"

# On exige de voir l'instrument vivant ET son controle positif passe. Poser une
# unite et annoncer que c'est fait sans regarder si elle tourne, c'est
# exactement le faux vert qu'on cherche a eviter dans le test lui-meme.
sleep 4

if ! systemctl is-active --quiet "$UNITE"; then
  echo "ECHEC : l'unite ne tourne pas apres installation." >&2
  systemctl status "$UNITE" --no-pager -l | head -20 >&2
  exit 1
fi

if ! grep -q "controle positif OK" /var/log/berlioz-capture-arret.log 2>/dev/null; then
  echo "ECHEC : l'unite tourne mais son controle positif n'est pas passe." >&2
  echo "        Un journal vide apres le test serait alors illisible." >&2
  exit 1
fi

if [ ! -s /var/log/berlioz-capture-connexions.log ]; then
  echo "ECHEC : aucun releve de connexions. Le nom de bus capte serait" >&2
  echo "        inexploitable : on saurait qu'un appel a eu lieu, pas qui." >&2
  exit 1
fi

echo "Instrument pose, actif, controle positif passe."
echo "Il redemarrera avec la distribution. Journal : /var/log/berlioz-capture-arret.log"
