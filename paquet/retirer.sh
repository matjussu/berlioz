#!/bin/sh
# Retire ce que l'installation a pose, et rien d'autre. Se lance par `berlioz retirer`.
set -eu

dire() { printf '%s\n' "$*"; }
arreter() { dire "Berlioz: $*" >&2; exit 1; }

# Le tout dans une fonction : ce fichier s'efface lui-meme.
principal() {
  app=$(dirname "$(readlink -f "$0")")
  base=${app%/app}
  [ "$base/app" = "$app" ] && [ "${base##*/}" = berlioz ] && [ -r "$base/pose" ] && [ -r "$app/version" ] || arreter "$app isn't a Berlioz installation. Nothing was removed."
  dossier=$(sed -n 's/^BERLIOZ_DOSSIER=//p' "$base/lanceur.conf" | tail -n 1)
  lien=$(sed -n 's/^lien=//p' "$base/pose") entree=$(sed -n 's/^entree=//p' "$base/pose")

  "$app/berlioz" arreter || arreter "The service won't stop, so nothing was removed. Run berlioz diagnostic to see why."
  mac= unite=$base/berlioz.service
  if [ "$(uname -s)" = Darwin ]; then
    mac=oui
    unite=$(sed -n 's/^HOME=//p' "$base/lanceur.conf" | tail -n 1)/Library/LaunchAgents/eu.berlioz.service.plist
  fi
  if [ -e "$unite" ]; then
    # Celui que la session serait en train de lancer.
    if [ -n "$mac" ]; then launchctl bootout "gui/$(id -u)/$(sed -n 's/.*<key>Label<\/key><string>\(.*\)<\/string>.*/\1/p' "$unite")" 2> /dev/null || true
    else systemctl --user stop berlioz.service 2> /dev/null || true; fi
    "$app/berlioz" session retirer || arreter "Berlioz still starts at login and that can't be undone, so nothing else was removed. Try again."
  fi
  [ "$(readlink "$lien" || true)" != "$app/berlioz" ] || rm -f "$lien"
  if [ -z "$mac" ]; then rm -f "$entree"
  elif [ "$(cat "$entree/Contents/Resources/commande" 2> /dev/null || true)" = "$app/berlioz" ]; then rm -rf "$entree"; fi
  rm -rf "$app" "$base/depot"
  rm -f "$base/lanceur.conf" "$base/pose"
  rmdir "$base" 2> /dev/null || dire "$base still holds files that Berlioz didn't put there."

  dire "Berlioz is removed. These stay, on purpose:"
  [ ! -d "$dossier" ] || dire "  $dossier: your agents, their settings, your automations and your notes"
  dire "  .berlioz/ in each of your projects: their missions"
  for d in "$HOME/Library/WebKit/eu.berlioz.fenetre" "$HOME/Library/Caches/eu.berlioz.fenetre" "${XDG_DATA_HOME:-$HOME/.local/share}/eu.berlioz.fenetre" "${XDG_CACHE_HOME:-$HOME/.cache}/eu.berlioz.fenetre"; do
    [ ! -d "$d" ] || dire "  $d: what the window remembers (theme, layout)"
  done
  dire "  'Berlioz' in the system keychain: access to your calendar and emails, if you connected them"
}

principal
exit 0
