#!/bin/sh
# Le demarrage avec la session, pour de vrai, dans un gestionnaire systemd a part : ses dossiers, ses unites.
# Celui de l'utilisateur n'heberge que l'unite passagere `berlioz-essai-session`, arretee a la fin.
# Aucun agent n'est allume.
#   node paquet/construire.mjs ; sh service/recette/session.sh
set -u
depot=$(cd "$(dirname "$0")/../.." && pwd)
lieu=${RECETTE_DOSSIER:-/tmp/berlioz-essais-moteur}/recette-session
port=${RECETTE_PORT:-8792}
archive=$depot/paquet/sortie/berlioz-linux-x64.tar.xz
installer=$depot/paquet/sortie/installer.sh
gestion=berlioz-essai-session.service
maison=$lieu/maison unites=$lieu/maison/.config/systemd/user b=$lieu/maison/.local/bin/berlioz
rates=0
case $lieu in /tmp/*) ;; *) echo "RECETTE_DOSSIER : sous /tmp"; exit 1 ;; esac

verifier() { if [ "$1" = "$2" ]; then echo "OK    $3"; else echo "KO    $3 : « $1 » au lieu de « $2 »"; rates=$((rates + 1)); fi; }
P=$(dirname "$(command -v claude)"):$(dirname "$(command -v node)"):/usr/bin:/bin
echo "      HOME=$maison CLAUDE_CONFIG_DIR=(absent) PATH=$P"
e() { env -i HOME="$maison" PATH="$P" XDG_RUNTIME_DIR="$lieu/run" LANG=C.UTF-8 SYSTEMD_UNIT_PATH="$unites" BERLIOZ_PORT="$port" "$@"; }
ouvrir() {
  systemd-run --user --quiet --collect --unit=$gestion -p Delegate=yes env -i HOME="$maison" PATH="$P" XDG_RUNTIME_DIR="$lieu/run" LANG=C.UTF-8 SYSTEMD_UNIT_PATH="$unites" /usr/lib/systemd/systemd --user --unit=default.target
  n=0; until [ "$(e systemctl --user is-system-running 2> /dev/null)" = running ]; do n=$((n + 1)); [ $n -lt 40 ] || break; sleep 0.25; done
}
fermer() { systemctl --user stop $gestion 2> /dev/null; }
tourne() { n=0; until e "$b" status > /dev/null; do n=$((n + 1)); [ $n -lt 24 ] || { echo non; return; }; sleep 0.25; done; echo oui; }
programme() { sed -n 's/.*"pid": *\([0-9]*\).*/\1/p' "$maison/Berlioz/service.json"; }
trap fermer EXIT

fermer
# systemd y laisse des fichiers sans aucun droit.
[ ! -d "$lieu/run" ] || chmod -R u+rwX "$lieu/run"
rm -rf "$lieu"
mkdir -p "$unites" "$lieu/run"
chmod 700 "$lieu/run"
for t in basic shutdown exit; do printf '[Unit]\nDefaultDependencies=no\n' > "$unites/$t.target"; done
# Sans lui, ce gestionnaire ne sait pas se fermer.
printf '[Unit]\nDefaultDependencies=no\nAllowIsolate=yes\nWants=systemd-exit.service\n' > "$unites/exit.target"
cp /usr/lib/systemd/user/systemd-exit.service "$unites"
printf '[Unit]\nRequires=basic.target\nAfter=basic.target\n' > "$unites/default.target"
avant=$(ls "$unites")

e sh "$installer" "$archive" > "$lieu/dit" || cat "$lieu/dit"
ouvrir
verifier "$(e "$b" session)" "Berlioz doesn't start when you log in." "après l'installation, rien n'est réglé"
e "$b" session install
fermer; ouvrir
verifier "$(tourne)" oui "la session s'ouvre : Berlioz démarre seul"
verifier "$(e systemctl --user is-active berlioz.service)" active "tenu par la session"

ancien=$(programme)
e sh "$installer" "$archive" > "$lieu/dit"
verifier "$? $(e "$b" status > /dev/null && echo oui)" "0 oui" "mise à jour : il répond dès la fin de l'installation"
[ "$ancien" != "$(programme)" ]; verifier "$? $(e systemctl --user is-active berlioz.service)" "0 active" "un nouveau programme, toujours tenu par la session"

mkdir "$lieu/casse" && tar -xf "$archive" -C "$lieu/casse"
echo "throw new Error('cassé exprès');" > "$lieu/casse/app/service/src/service.mjs"
tar -cJf "$lieu/casse.tar.xz" -C "$lieu/casse" app
e sh "$installer" "$lieu/casse.tar.xz" > "$lieu/dit" 2>&1
verifier "$? $(grep -c "previous one is back in place" "$lieu/dit") $(tourne)" "1 1 oui" "une version cassée est refusée, l'ancienne repart"

dernier=$(programme)
e "$b" uninstall | sed 's/^/      | /'
verifier "$(kill -0 "$dernier" 2> /dev/null && echo vit)" "" "retiré : le programme est arrêté"
verifier "$(find "$unites" -type l | wc -l) $([ "$(ls "$unites" | grep -v '\.wants$')" = "$avant" ] && echo pareil)" "0 pareil" "plus aucune unité"
echo "$rates échec(s)"
exit $rates
