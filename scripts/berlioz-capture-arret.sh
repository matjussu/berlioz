#!/usr/bin/env bash
# Capture QUI demande l'arret de la distribution, pendant un test d'extinction.
#
# POURQUOI CE FICHIER EXISTE. Le journal du 31/07/2026 montre, a 19:06:21, que
# systemd-logind annonce "The system will power off now!" sept millisecondes
# apres que l'init WSL (PID 188) a annule son serveur p9
# ("Operation canceled @p9io.cpp:258 (AcceptAsync)"). C'est une correlation
# forte, pas une preuve : elle ne NOMME pas l'appelant. Ce script le nomme, en
# enregistrant les appels D-Bus a org.freedesktop.login1 avec le PID emetteur.
#
# OU IL ECRIT, ET POURQUOI LA. Dans /var/log/, pas dans /run/ ni /tmp/ : le
# disque de la distribution survit a son arret, la memoire non. Le fichier est
# donc relisible APRES le test, sans session vivante pour l'observer - c'est
# toute la contrainte de ce test.
#
# CE QU'IL NE PROUVE PAS. Si le journal reste vide alors que la distribution
# s'est bien arretee, cela ne veut PAS dire "personne n'a appele" : cela veut
# dire que l'arret n'est pas passe par un appel D-Bus a login1 observable ici
# (par exemple un signal envoye directement a PID 1). C'est un resultat, pas un
# silence : le noter tel quel et chercher ailleurs, ne pas conclure.
#
# Usage : sudo ./scripts/berlioz-capture-arret.sh
# A lancer AVANT de declencher l'extinction. Il s'arrete avec la distribution.

set -u

SORTIE=/var/log/berlioz-capture-arret.log

if [ "$(id -u)" -ne 0 ]; then
  echo "Ce script doit tourner en root : busctl monitor exige d'ecouter le bus systeme." >&2
  echo "Relancer : sudo $0" >&2
  exit 1
fi

# Temoin positif : si l'instrument ne peut pas ecouter, on doit le savoir
# MAINTENANT et pas en relisant un fichier vide apres le test.
if ! busctl --system status >/dev/null 2>&1; then
  echo "ECHEC : busctl ne parle pas au bus systeme. Instrument inutilisable." >&2
  exit 1
fi

{
  echo "=== capture demarree : $(date --iso-8601=seconds) ==="
  echo "=== boot noyau : $(cat /proc/sys/kernel/random/boot_id) ==="
  echo "=== instance : demarree a $(uptime -s) (attention : uptime mesure la VM, pas la distribution) ==="
} >> "$SORTIE"

# stdbuf : sans lui, la sortie de busctl reste dans un tampon et le fichier est
# vide au moment ou la distribution meurt. C'est exactement le mode de panne que
# cet instrument est cense eviter.
stdbuf -oL -eL busctl --system monitor org.freedesktop.login1 >> "$SORTIE" 2>&1 &
MONITEUR=$!

# RELEVE DES CONNEXIONS, et pourquoi il est indispensable. Mesure du 31/07 :
# busctl monitor rend "Sender=:1.34", un nom de bus, jamais un processus.
# "--augment-creds=yes" n'y change rien (teste le meme jour : aucune ligne de
# creds ajoutee). Seul "busctl list" resout un nom de bus en PID, processus et
# unite. Sans ce releve, on capterait l'appel fatal et on ne saurait toujours
# pas QUI l'a emis - c'est-a-dire exactement la question a laquelle cet
# instrument existe pour repondre.
# Cadence a la seconde et non a la minute : une connexion peut se creer, appeler
# et disparaitre en quelques millisecondes. Une seconde ne garantit pas de
# l'attraper ; c'est un compromis, pas une garantie. Si le nom reste non resolu
# apres le test, le dire, ne pas deviner.
CONNEXIONS=/var/log/berlioz-capture-connexions.log
(
  while true; do
    {
      echo "--- $(date --iso-8601=seconds) ---"
      busctl --system list --no-pager 2>&1
    } >> "$CONNEXIONS"
    sleep 1
  done
) &
RELEVEUR=$!
trap 'kill "$RELEVEUR" 2>/dev/null' EXIT

# CONTROLE POSITIF, dans le meme instrument et le meme run. Sans lui, un fichier
# vide apres le test serait illisible : "personne n'a demande l'arret" et "le
# moniteur n'ecoutait rien" rendent le meme resultat. On emet donc un appel
# login1 anodin (lecture d'une propriete, aucun effet) et on exige de le voir.
#
# LEVIER DE SABOTAGE, pour prouver que ce controle sait rougir. Poser le fichier
# /run/berlioz-sabotage avec le mot "muet" fait sauter l'emission de l'appel
# temoin : le moniteur ne voit alors rien, et l'installeur DOIT echouer. Sans ce
# levier, "le controle positif est passe" serait une phrase qu'on n'a jamais vue
# echouer, donc une phrase qui ne prouve rien. Le levier est un fichier de /run,
# donc il disparait au redemarrage et ne peut pas se fossiliser.
SABOTE=0
if [ "$(cat /run/berlioz-sabotage 2>/dev/null)" = "muet" ]; then
  SABOTE=1
  # Dans le journal systemd, PAS dans "$SORTIE" : le fichier relu apres le test
  # doit contenir ce que le moniteur a vu, rien que ca. Un marqueur de sabotage
  # au milieu des messages captes brouillerait la lecture.
  echo "SABOTAGE ACTIF : appel temoin non emis." >&2
fi

sleep 1
if [ "$SABOTE" = "1" ]; then
  :
else
  busctl --system call org.freedesktop.login1 /org/freedesktop/login1 \
    org.freedesktop.DBus.Properties Get ss \
    org.freedesktop.login1.Manager IdleHint >/dev/null 2>&1
fi
sleep 1

# On cherche LA trace de l'appel temoin, pas la croissance du fichier. Mesure du
# 31/07 : un controle base sur la taille reste vert meme sous sabotage, parce
# que le moniteur ecrit sa propre banniere ("Monitoring bus message stream.")
# entre les deux releves. Le fichier grossit donc sans que l'appel temoin soit
# passe. Un controle qu'un sabotage ne fait pas rougir ne controlait rien.
if ! grep -q 'IdleHint' "$SORTIE"; then
  echo "ECHEC : le controle positif n'a rien produit. Le moniteur n'ecoute pas." >&2
  echo "=== controle positif ECHOUE : capture abandonnee ===" >> "$SORTIE"
  kill "$MONITEUR" 2>/dev/null
  exit 1
fi

echo "=== controle positif OK : le moniteur voit bien les appels login1 ===" >> "$SORTIE"
echo "Capture active. Journal : $SORTIE"
echo "Declencher l'extinction maintenant. Ce script mourra avec la distribution."
wait "$MONITEUR"
