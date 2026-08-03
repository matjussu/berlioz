#!/usr/bin/env bash
# DEPLOYER EN PRODUCTION - le seul geste qui met du code sur le telephone.
#
# POURQUOI CE SCRIPT EXISTE. Jusqu'au 03/08, la sentinelle relancait Berlioz
# depuis l'arbre de TRAVAIL (`~/projets/berlioz`). Toute branche montee pour
# une verification partait donc en production au relevement suivant : trois
# fois en deux jours, dont une le 02/08 sans qu'aucun humain ne fasse le
# moindre geste - la sentinelle l'a fait seule pendant que des vecteurs
# tuaient le pont. Depuis la separation, la production vit dans un arbre a
# elle, et plus rien de ce qui se passe dans l'arbre de travail ne l'atteint.
#
# LA CONTREPARTIE, DITE FRANCHEMENT : mettre du code en production est
# maintenant un GESTE. Merger sur `main` ne suffit plus. Ce script EST ce
# geste, et il n'y en a pas d'autre.
#
# CE QUI ARRIVE QUAND ON L'OUBLIE - la question que l'ordre du 03/08 demande
# de traiter explicitement. La production continue de servir le dernier commit
# deploye. C'est un echec par RETARD, pas par erreur : le telephone sert du
# code merge et revu, simplement plus ancien. Et il ne se cache pas, parce que
# la page PORTE sa version (`<meta name="berlioz-version">`) : « on a oublie de
# deployer » se lit en trois secondes sur l'ecran. A comparer a ce qu'on
# remplace, ou le telephone servait une branche de travail que personne
# n'avait decide d'y mettre, sans que rien ne le dise. On echange un oubli
# visible et sans danger contre un accident invisible et dangereux.
#
# DERIVE, PAS MAINTENU EN PARALLELE (piste 6.10 du BACKLOG). Ce script ne
# contient AUCUN chemin d'arbre de production en dur. Il lit celui que la
# sentinelle utilise reellement, dans sa config - la meme valeur que celle qui
# decide ce qui est servi. Il n'existe donc pas d'etat ou le script deploierait
# ailleurs que la ou la production lit : les deux ne peuvent pas diverger,
# puisque c'est la meme source.
#
# Usage : bash scripts/deployer-production.sh [--sans-relance]
set -euo pipefail

CONFIG="$HOME/.roster-sentinelle/config.json"
SANS_RELANCE=0
[ "${1:-}" = "--sans-relance" ] && SANS_RELANCE=1

echo "== Ou vit la production =="
if [ ! -f "$CONFIG" ]; then
  echo "ERREUR : $CONFIG absent. La sentinelle n'est pas installee, il n'y a" >&2
  echo "  donc pas de production a deployer. Voir sentinelle/install/." >&2
  exit 1
fi
# On lit le chemin du programme LANCE, pas le `cwd`. Les deux pointent le meme
# arbre aujourd'hui, mais un seul des deux DECIDE : les modules de Berlioz se
# resolvent par `import.meta.url`, donc l'arbre servi est celui d'ou viennent
# les FICHIERS, jamais celui du repertoire courant. Mesure du 03/08 :
# `supervisor.mjs` fait `versionArbre(path.join(__dirname, "..", ".."))` et
# `mobile/server.mjs` sert ses fichiers depuis `path.dirname(import.meta.url)`.
# Deduire l'arbre du `cwd` marcherait aujourd'hui et mentirait le jour ou les
# deux different - c'est-a-dire exactement le jour ou on aurait besoin de lui.
PROD="$(node -e '
  const c = require(process.argv[1]);
  const p = c.argv && c.argv[1];
  if (!p) { console.error("config.argv[1] absent"); process.exit(1); }
  // <arbre>/sidecar/src/dev-bridge.mjs -> <arbre>
  console.log(require("node:path").resolve(p, "..", "..", ".."));
' "$CONFIG")"
echo "arbre de production : $PROD"

if [ ! -d "$PROD/.git" ]; then
  echo "ERREUR : $PROD n'a pas de .git EN DOSSIER." >&2
  echo "  Un worktree git n'irait pas : son .git est un FICHIER, et les deux" >&2
  echo "  releveurs de version (sentinelle et Berlioz) lisent .git/HEAD en" >&2
  echo "  direct. Mesure du 03/08 : versionArbre(worktree) rend null, donc le" >&2
  echo "  badge afficherait « version non lue » - on aveuglerait l'instrument" >&2
  echo "  qui rend justement les deploiements visibles. La production doit" >&2
  echo "  etre un CLONE." >&2
  exit 1
fi

ARBRE_TRAVAIL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ "$(cd "$PROD" && pwd -P)" = "$(cd "$ARBRE_TRAVAIL" && pwd -P)" ]; then
  echo "ERREUR : l'arbre de production EST l'arbre de travail ($PROD)." >&2
  echo "  C'est precisement la fenetre que ce dispositif ferme. Refus." >&2
  exit 1
fi

echo
echo "== Avant =="
AVANT="$(git -C "$PROD" rev-parse --short HEAD)"
echo "production a : $AVANT"
# LA GARDE PORTE SUR LES FICHIERS SUIVIS, ET LES NON-SUIVIS SONT DITS SANS
# BLOQUER. Le premier jet refusait sur `status --porcelain` tout court, et il
# s'est bloque lui-meme au deuxieme passage : l'etape d'installation ci-dessous
# produit `sidecar/pnpm-lock.yaml`, non suivi, donc le deploiement suivant
# refusait de partir a cause de sa propre execution precedente. Une garde qui
# ferme le chemin normal ne protege plus, elle se fait contourner.
#
# Ce que la garde protege vraiment : qu'un `merge --ff-only` n'ecrase pas une
# modification faite a la main dans l'arbre de production. Ca ne concerne que
# les fichiers SUIVIS - un fichier non suivi ne sera jamais ecrase par une
# avance rapide. On le signale quand meme : un fichier depose a la main dans un
# arbre de production reste une anomalie, elle ne justifie simplement pas de
# refuser le deploiement.
if [ -n "$(git -C "$PROD" status --porcelain --untracked-files=no)" ]; then
  echo "ERREUR : l'arbre de production a des modifications SUIVIES non commitees." >&2
  git -C "$PROD" status --short --untracked-files=no >&2
  echo "  Un arbre de production ne se modifie pas a la main. Rien n'est" >&2
  echo "  deploye : regler cela d'abord, en SACHANT ce qu'on jette." >&2
  exit 1
fi
NON_SUIVIS="$(git -C "$PROD" ls-files --others --exclude-standard)"
if [ -n "$NON_SUIVIS" ]; then
  echo "note : fichiers non suivis dans l'arbre de production (non bloquant,"
  echo "  une avance rapide ne les touchera pas) :"
  printf '  %s\n' $NON_SUIVIS
fi

echo
echo "== Recuperation et avance =="
git -C "$PROD" fetch origin main

# UN FICHIER NON SUIVI QUE LE COMMIT ENTRANT SUIT DESORMAIS ferait echouer
# l'avance rapide : git refuse d'ecraser un fichier local qu'il ne connait
# pas. Cas mesure le 03/08 : `sidecar/pnpm-lock.yaml`, genere ici meme par
# l'etape d'installation, puis versionne en depot (BACKLOG 6.14).
#
# ON NE NETTOIE PAS LARGE. Pas de `git clean`, qui appliquerait a tout l'arbre
# une decision qui ne porte que sur ces fichiers-la. On retire EXACTEMENT
# l'intersection : non suivi ici, ET suivi dans ce que l'on va recevoir. Un
# fichier depose a la main que le commit entrant ignore n'est pas touche - il
# reste signale plus haut.
CONFLITS="$(comm -12 \
  <(git -C "$PROD" ls-files --others --exclude-standard | sort) \
  <(git -C "$PROD" ls-tree -r --name-only origin/main | sort))"
if [ -n "$CONFLITS" ]; then
  echo "fichiers non suivis que le commit entrant apporte - remplaces par la version du depot :"
  printf '  %s\n' $CONFLITS
  for f in $CONFLITS; do rm -f "$PROD/$f"; done
fi

# --ff-only, jamais `reset --hard` : si l'avance n'est pas une simple
# avance rapide, on veut un REFUS bruyant, pas un ecrasement silencieux.
git -C "$PROD" merge --ff-only origin/main
APRES="$(git -C "$PROD" rev-parse --short HEAD)"
echo "production a : $APRES"

echo
echo "== Dependances d'execution =="
# --ignore-workspace N'EST PAS DE LA SUPERSTITION, et le retirer casse la
# production en silence. Mesure du 03/08 : lance sans ce drapeau dans
# `<prod>/sidecar`, pnpm remonte au `pnpm-workspace.yaml` de la racine et
# installe les 426 paquets du FRONT (react, vite, tauri). Les trois seules
# dependances d'execution de la production - ws, zod, le SDK - restaient
# ABSENTES, et la commande rendait « done », zero erreur. Un succes qui porte
# sur autre chose que la demande.
#
# --frozen-lockfile : LA PRODUCTION NE RESOUT PLUS, ELLE APPLIQUE. Sans
# lockfile suivi, les versions etaient resolues a l'instant de l'installation,
# donc deux arbres installes a deux dates ne portaient pas le meme code -
# mesure du 03/08 : SDK 0.3.220 en production contre 0.3.215 dans l'arbre de
# travail, c'est-a-dire une production qui executait une version que rien
# n'avait testee. Le drapeau fait aussi ECHOUER l'installation si le lockfile
# ne correspond plus au package.json, au lieu de le mettre a jour en silence :
# une divergence doit se voir au deploiement, pas se resoudre toute seule.
( cd "$PROD/sidecar" && pnpm install --ignore-workspace --frozen-lockfile )

# ON VERIFIE LA PRESENCE, PAS LE SUCCES DE L'INSTALLATION - c'est tout l'objet
# du paragraphe ci-dessus : l'installation avait deja rendu « done » sur un
# arbre inerte.
echo
echo "versions reellement resolues en production :"
node -e '
  const path = require("node:path");
  const base = path.join(process.argv[1], "sidecar", "node_modules");
  let manquant = 0;
  for (const p of ["ws", "zod", "@anthropic-ai/claude-agent-sdk"]) {
    try {
      console.log("  " + p + " = " + require(path.join(base, p, "package.json")).version);
    } catch {
      console.log("  " + p + " = ABSENT");
      manquant++;
    }
  }
  if (manquant) {
    console.error("ERREUR : " + manquant + " dependance(s) d execution absente(s) : Berlioz ne demarrera pas.");
    process.exit(1);
  }
' "$PROD"
# Ces versions sont desormais FIGEES par `sidecar/pnpm-lock.yaml`, suivi en
# depot depuis le 03/08. On continue de les afficher : le lockfile dit ce qui
# DEVRAIT etre installe, ces lignes disent ce qui l EST. Les deux se
# confondent tant que rien ne va mal, et c est justement quand ils divergeront
# qu on voudra les avoir sous les yeux.

if [ "$SANS_RELANCE" = "1" ]; then
  echo
  echo "--sans-relance : le code est en place, Berlioz tourne encore l'ANCIEN."
  echo "Rien n'est en vigueur tant qu'il n'a pas ete relance."
  exit 0
fi

echo
echo "== Mise en vigueur =="
SECRET_F="$HOME/.roster-sentinelle/secret"
PORT="$(node -e 'console.log(require(process.argv[1]).port ?? 8791)' "$CONFIG")"
if [ ! -f "$SECRET_F" ]; then
  echo "ERREUR : secret de la sentinelle absent, impossible de relancer." >&2
  exit 1
fi
curl -fsS -X POST "http://127.0.0.1:$PORT/?s=$(cat "$SECRET_F")" \
  -d "a=redemarrer" -o /dev/null

echo "relance demandee, on attend l'EFFET (pas le code de retour)..."
PORT_MOBILE="${ROSTER_MOBILE_PORT:-8792}"
ATTENDU="$(git -C "$PROD" rev-parse --short HEAD)"
SERVI=""
for _ in $(seq 1 20); do
  sleep 1
  SERVI="$(curl -fsS --max-time 3 "http://127.0.0.1:$PORT_MOBILE/" 2>/dev/null \
    | grep -o '<meta name="berlioz-version" content="[^"]*"' \
    | sed -e 's/.*content="//' -e 's/"$//' || true)"
  [ -n "$SERVI" ] && break
done

echo
echo "== Verdict =="
echo "attendu servi : *$ATTENDU*"
echo "effectivement servi : ${SERVI:-(la page n a rien annonce)}"
# LE VERDICT PORTE SUR CE QUE LA PAGE ANNONCE, pas sur le 303 de la sentinelle.
# Un code de retour de relance ne prouve jamais qu'un code est en vigueur :
# lecon du 02/08 (« merge n'est pas applique ») et du lanceur Jarvis du 03/08,
# qui rendait 0 sur une session bloquee.
case "$SERVI" in
  *"$ATTENDU"*)
    echo
    echo "DEPLOYE : la production sert $ATTENDU (etait $AVANT)."
    ;;
  "")
    echo
    echo "ECHEC : la page ne repond pas ou n'annonce aucune version." >&2
    echo "  Berlioz n'a peut-etre pas redemarre. Voir http://127.0.0.1:$PORT/" >&2
    exit 1
    ;;
  *)
    echo
    echo "ECHEC : la page sert « $SERVI », pas $ATTENDU." >&2
    echo "  Le code est sur le disque et n'est PAS en vigueur." >&2
    exit 1
    ;;
esac
