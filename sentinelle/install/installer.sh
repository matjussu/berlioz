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
#
# CHEMIN ABSOLU, RESOLU ICI, et pas un nom nu. Mesure du 31/07 a 12h36 : la
# config portait `["pnpm", ...]`, le service systemd utilisateur a un PATH
# minimal (neuf repertoires, aucun nvm), et `spawn` a emis un ENOENT
# ASYNCHRONE qui a TUE la sentinelle. Le meme raisonnement que pour
# l'interpreteur node epingle plus bas : ce qui est resolu a l'installation ne
# depend plus de l'environnement du service.
#
# Pourquoi ici plutot qu'un PATH complet dans l'unite : les deux figent la
# version de node, donc ni l'un ni l'autre n'est plus durable. Ce qui les
# separe est la FACON D'ECHOUER. Un chemin absolu est verifie AVANT le
# lancement (`resoudreBinaire`) et l'echec est nomme sur la page ; un nom nu
# resolu par le PATH echoue a l'interieur de `spawn`, de facon asynchrone -
# c'est-a-dire exactement le defaut qu'on vient de payer.
#
# CE QUI EST LANCE : le sidecar, pas l'application de bureau. Mesure du 31/07 :
# le gestionnaire systemd utilisateur ne porte NI DISPLAY NI WAYLAND_DISPLAY,
# donc `tauri dev` n'a pas d'ecran ou s'ouvrir depuis ce contexte - c'est ce
# qu'avait deja constate la mesure du 22/07. Le sidecar, lui, sert la vue
# mobile sans affichage, et c'est ce dont on a besoin quand on relance a
# distance : etre injoignable est justement la situation ou l'on n'est pas
# devant l'ecran.
if [ ! -f "$HOME/.roster-sentinelle/config.json" ]; then
  NODE_POUR_CONFIG="$(command -v node)"
  cat > "$HOME/.roster-sentinelle/config.json" <<JSON
{
  "argv": ["$NODE_POUR_CONFIG", "$REPO/sidecar/src/dev-bridge.mjs"],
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
# L'EN-TETE DU GABARIT NE SUIT PAS DANS LA COPIE INSTALLEE. Il decrit un
# fichier modele ; recopie tel quel, il ferait dire a l'unite active qu'elle
# n'est pas l'unite active. C'est exactement le defaut du 31/07, ou la copie
# installee affirmait "NON INSTALLE" en tournant depuis des jours. On coupe
# donc au repere et on estampille ce que cette copie EST.
{
  cat <<ENTETE
# Unite systemd (utilisateur) de la sentinelle Berlioz - COPIE INSTALLEE,
# produite par sentinelle/install/installer.sh a partir du gabarit du depot.
# Ne pas l'editer a la main : une reinstallation l'ecrase. Le modele vit dans
# $SRC/$UNITE.
#
# Etat reel de cette unite : \`systemctl --user is-active $UNITE\`.
ENTETE
  sed -e "1,/^# --- fin en-tete gabarit ---\$/d" \
      -e "s|%h/projets/berlioz|$REPO|g" \
      -e "s|/usr/bin/env node|$NODE_BIN|g" \
      "$SRC/$UNITE"
} > "$DEST/$UNITE"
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
