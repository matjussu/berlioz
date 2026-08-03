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
NODE_POUR_CONFIG="$(command -v node)"
if [ ! -f "$HOME/.roster-sentinelle/config.json" ]; then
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
else
  # UNE CONFIG EXISTANTE EST RE-POINTEE, PAS IGNOREE - et les REGLAGES sont
  # preserves. Les deux moities de cette phrase ont ete payees le 03/08, dans
  # le meme quart d'heure, en separant l'arbre de production de l'arbre de
  # travail :
  #
  #   - la version d'avant sautait le bloc quand le fichier existait. Relancer
  #     l'installateur depuis un AUTRE arbre laissait donc la config pointer
  #     l'ancien, alors que l'unite systemd, elle, etait bien regeneree vers le
  #     nouveau. L'installateur affirmait deployer un arbre et la production en
  #     servait un autre - sans rien dire, puisqu'il n'avait rien fait ;
  #   - contourner ca en supprimant le fichier avant de relancer a REMIS
  #     `observer_seulement` a `true` (le defaut prudent voulu, plus bas). La
  #     relance automatique de Berlioz s'est retrouvee eteinte chez Matteo,
  #     pendant son absence, par un geste cense la deplacer. Une reinstallation
  #     ne doit jamais changer un reglage que personne n'a demande de changer.
  #
  # On reecrit donc EXACTEMENT les deux champs qui decrivent OU vit le code, et
  # on reconduit tels quels ceux qui decrivent COMMENT la sentinelle se
  # comporte.
  node - "$HOME/.roster-sentinelle/config.json" "$REPO" "$NODE_POUR_CONFIG" <<'JS'
const fs = require("node:fs");
const [fichier, repo, nodeBin] = process.argv.slice(2);
const c = JSON.parse(fs.readFileSync(fichier, "utf8"));
const avant = { argv: c.argv?.[1], cwd: c.cwd };
c.argv = [nodeBin, repo + "/sidecar/src/dev-bridge.mjs"];
c.cwd = repo;
// `port` et `observer_seulement` ne sont PAS touches : ce sont des reglages,
// pas des chemins. Un champ absent recoit le defaut, un champ present survit.
if (c.port == null) c.port = 8791;
if (c.observer_seulement == null) c.observer_seulement = true;
fs.writeFileSync(fichier, JSON.stringify(c, null, 2) + "\n");
if (avant.cwd === c.cwd && avant.argv === c.argv[1]) {
  console.log("config.json deja sur cet arbre, chemins inchanges.");
} else {
  console.log("config.json RE-POINTEE vers cet arbre :");
  console.log("  lance  : " + avant.argv + "\n        -> " + c.argv[1]);
  console.log("  cwd    : " + avant.cwd + "\n        -> " + c.cwd);
}
console.log(
  "reglages preserves : port=" + c.port + ", observer_seulement=" + c.observer_seulement
);
JS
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

# INSTALLE N'EST PAS EN VIGUEUR, et l'installateur doit le dire lui-meme.
#
# `enable --now` ne redemarre PAS une unite deja active : le fichier sur
# disque peut donc pointer un arbre et le processus vivant en executer un
# autre, indefiniment. C'est ce qui s'est produit le 03/08 en separant l'arbre
# de production - l'ExecStart designait le nouvel arbre pendant que le
# processus tournait encore le code de l'ancien, depuis la veille.
#
# ON LE SIGNALE, ON NE LE CORRIGE PAS TOUT SEUL. Mesure du 03/08 : Berlioz est
# un ENFANT de la sentinelle (PPID), il partage le cgroup du service, et
# l'unite est en `KillMode=control-group`. Un `restart` insere ici couperait
# donc Berlioz - c'est-a-dire eteindrait le telephone - au milieu de ce qui se
# presente comme une installation. Le redemarrage est un geste a part, qui se
# prend en sachant ce qu'il coupe.
EXEC_VIVANT="$(systemctl --user show "$UNITE" -p ExecStart --value 2>/dev/null | grep -o 'argv\[\]=[^;]*' || true)"
if [ -n "$EXEC_VIVANT" ] && ! printf '%s' "$EXEC_VIVANT" | grep -qF "$REPO/sentinelle/sentinel.mjs"; then
  echo
  echo "ATTENTION : l'unite sur disque pointe cet arbre, le PROCESSUS VIVANT non."
  echo "  vivant  : $EXEC_VIVANT"
  echo "  attendu : $REPO/sentinelle/sentinel.mjs"
  echo "  La sentinelle continuera d'executer l'ancien code jusqu'a un"
  echo "  redemarrage. Pour le faire EN SACHANT CE QU'IL COUPE :"
  echo "      systemctl --user restart $UNITE"
  echo "  Ce redemarrage TUE Berlioz au passage (il est enfant de la sentinelle"
  echo "  et partage son cgroup, KillMode=control-group). Si"
  echo "  observer_seulement vaut false, la sentinelle le relevera seule en"
  echo "  quelques secondes ; sinon il faudra le redemarrer a la main."
fi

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
