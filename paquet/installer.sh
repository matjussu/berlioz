#!/bin/sh
# Installe Berlioz, ou le met a jour. Ne demande jamais `sudo`.
#   sh installer.sh ARCHIVE [--bureau DOSSIER]
# ARCHIVE : un fichier berlioz-<systeme>.tar.xz, son adresse https, ou l'adresse d'une version publiee
# (l'archive de ce systeme, Node compris, y est alors prise).
# --bureau : le dossier de donnees du bureau (defaut ~/.local/share), quand le bureau de l'utilisateur
# n'a pas le meme dossier personnel que son terminal. Sans objet sur un Mac, ou Berlioz est une application
# posee dans ~/Applications.
set -eu
umask 022

dire() { printf '%s\n' "$*"; }
arreter() { dire "Berlioz : $*" >&2; exit 1; }

# La valeur figee par une installation precedente, vide sinon.
ancienne() { [ ! -r "$conf" ] || sed -n "s/^$1=//p" "$conf" | tail -n 1; }
du_paquet() { sed -n "s/^$1=//p" "$neuf/version"; }
# $1 est au moins $2 ? (trois nombres)
au_moins() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n 1)" = "$2" ]; }
trouver() { (PATH=$1 && command -v "$2") 2> /dev/null || true; }
version_node() { "$1" -p process.versions.node 2> /dev/null || true; }
version_claude() { (PATH=$1 && "$2" --version) 2> /dev/null | cut -d ' ' -f 1 || true; }
# Le Claude Code qu'un PATH donne, s'il convient : son chemin.
claude_convenable() {
  c=$(trouver "$1" claude)
  [ -n "$c" ] || return 0
  v=$(version_claude "$1" "$c")
  case $v in [0-9]*.[0-9]*) if au_moins "$v" "$claude_min"; then dire "$c"; else claude_vieux="$v"; fi ;; esac
}
node_convenable() { [ -x "$1" ] && case $(version_node "$1") in [0-9]*) [ "$(version_node "$1" | cut -d . -f 1)" -ge "$node_min" ] ;; *) false ;; esac; }

commande_paquet() {
  if command -v apt-get > /dev/null; then dire "sudo apt install libwebkit2gtk-4.1-0"
  elif command -v dnf > /dev/null; then dire "sudo dnf install webkit2gtk4.1"
  elif command -v pacman > /dev/null; then dire "sudo pacman -S webkit2gtk-4.1"
  elif command -v zypper > /dev/null; then dire "sudo zypper install libwebkit2gtk-4_1-0"
  else dire "le paquet de ton système qui fournit WebKitGTK 4.1"; fi
}

# Interrompu entre les deux deplacements, l'installation precedente revient.
remettre() {
  [ -e "$app" ] || [ ! -d "$base/depot/ancien" ] || mv "$base/depot/ancien" "$app"
  [ -e "$conf" ] || [ ! -r "$base/depot/ancien.conf" ] || mv "$base/depot/ancien.conf" "$conf"
}
# D'une adresse : l'archive et son empreinte. L'empreinte dit un telechargement abime, pas une archive
# remplacee : les deux viennent du meme endroit.
telecharger() {
  case $1 in *.tar.xz) adresse=$1 ;; *) adresse=${1%/}/berlioz-$ici-avec-node.tar.xz ;; esac
  dire "Téléchargement de $adresse"
  for f in "" .sha256; do
    if command -v curl > /dev/null; then curl -fsSL -o "$base/depot/archive$f" "$adresse$f"
    elif command -v wget > /dev/null; then wget -q -O "$base/depot/archive$f" "$adresse$f"
    else arreter "il faut « curl » ou « wget » pour télécharger"; fi || arreter "$adresse$f ne se télécharge pas"
  done
  vue=$({ sha256sum "$base/depot/archive" || shasum -a 256 "$base/depot/archive"; } 2> /dev/null | cut -d ' ' -f 1)
  [ -n "$vue" ] && [ "$vue" = "$(cut -d ' ' -f 1 "$base/depot/archive.sha256")" ] || arreter "le téléchargement est abîmé, relance l'installation"
  archive=$base/depot/archive
}

# Le demarrage avec la session : le fichier que `berlioz session poser` a ecrit, et le service qu'il tient.
par_launchd() { sed -n 's/.*<key>Label<\/key><string>\(.*\)<\/string>.*/\1/p' "$unite"; }
tenu_par_session() {
  [ -e "$unite" ] || return 1
  if [ -n "$mac" ]; then launchctl print "gui/$(id -u)/$(par_launchd)" 2> /dev/null | grep -q 'state = running'
  else systemctl --user is-active --quiet berlioz.service 2> /dev/null; fi
}
# L'application posee par cette installation ?
a_nous() { [ "$(cat "$1/Contents/Resources/commande" 2> /dev/null || true)" = "$app/berlioz" ]; }

entree_bureau() {
  # Regles du fichier de bureau : dans Exec, guillemets, puis \ ` $ " proteges, le tout protege une seconde
  # fois comme toute chaine ; % double.
  commande=$(dire "$app/berlioz" | sed 's/[\\"`$]/\\&/g; s/\\/\\\\/g; s/%/%%/g')
  icone=$(dire "$app/icone.png" | sed 's/\\/\\\\/g')
  cat > "$entree" << FIN
[Desktop Entry]
Type=Application
Name=Berlioz
Comment=Tes agents, au même endroit
Exec="$commande"
Icon=$icone
Terminal=false
Categories=Development;
StartupWMClass=berlioz-fenetre
FIN
}

nettoyer() {
  remettre
  rm -rf "$base/depot"
  rmdir "$base" 2> /dev/null || true
  [ -z "$sans_donnees" ] || rmdir "$donnees" 2> /dev/null || true
}

principal() {
  archive= bureau=
  while [ $# -gt 0 ]; do
    case $1 in
      --bureau) [ $# -gt 1 ] || arreter "--bureau attend un dossier"; bureau=$2; shift ;;
      -*) arreter "option inconnue : $1" ;;
      *) archive=$1 ;;
    esac
    shift
  done
  [ -n "$archive" ] || arreter "quelle archive ? sh installer.sh berlioz-<systeme>.tar.xz"
  distante=
  # Sans https, seulement sur cette machine.
  case $archive in
    https://* | http://127.0.0.1:*) distante=oui ;;
    *) [ -r "$archive" ] || arreter "$archive est introuvable" ;;
  esac
  ici="$(uname -s | tr '[:upper:]' '[:lower:]')-$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')"
  mac=
  case $ici in darwin-*) mac=oui; [ -z "$bureau" ] || arreter "--bureau n'existe pas sur un Mac : l'application va dans ~/Applications" ;; esac
  [ "$(id -u)" != 0 ] || arreter "à lancer sans sudo : Berlioz s'installe dans ton dossier personnel"
  case ${HOME:-} in /*) [ -d "$HOME" ] || arreter "le dossier personnel $HOME n'existe pas" ;; *) arreter "HOME n'est pas défini" ;; esac

  donnees=$HOME/.local/share
  case ${XDG_DATA_HOME:-} in /*) donnees=$XDG_DATA_HOME ;; esac
  base=$donnees/berlioz app=$donnees/berlioz/app neuf=$donnees/berlioz/depot/app conf=$donnees/berlioz/lanceur.conf
  bureau=${bureau:-$donnees}
  case $bureau in /*) ;; *) arreter "--bureau attend un chemin complet" ;; esac
  lien=$HOME/.local/bin/berlioz entree=$bureau/applications/eu.berlioz.fenetre.desktop unite=$base/berlioz.service
  [ -z "$mac" ] || entree=$HOME/Applications/Berlioz.app
  case "$HOME$base$PATH$bureau" in *"
"*) arreter "un chemin contient un retour à la ligne, Berlioz ne sait pas l'écrire" ;; esac

  # ---- deballer a part : rien n'est encore pose ----
  remettre
  rm -rf "$base/depot"
  sans_donnees=
  [ -d "$donnees" ] || sans_donnees=oui
  mkdir -p "$base/depot"
  trap nettoyer EXIT
  trap 'exit 1' INT TERM HUP
  [ -z "$distante" ] || telecharger "$archive"
  tar -xf "$archive" -C "$base/depot" || arreter "l'archive ne se déballe pas (il faut « tar » et « xz »)"
  [ -r "$neuf/version" ] || arreter "ce n'est pas une archive de Berlioz"

  # ---- ce qui manque, dit d'un coup ----
  manque=
  noter() { manque="$manque
  - $*"; }
  claude_min=$(du_paquet claude) node_min=$(du_paquet node) claude_vieux=
  [ "$(du_paquet systeme)" = "$ici" ] || arreter "cette archive est faite pour $(du_paquet systeme), et cette machine est $ici"
  if [ -n "$mac" ] && ! au_moins "$(sw_vers -productVersion)" 13.5; then noter "macOS $(sw_vers -productVersion) est trop ancien, il faut au moins la 13.5."; fi

  # Une valeur figee qui marche encore est gardee, corrections a la main comprises ; sinon, celle d'ici.
  chemins=$(ancienne PATH) maison=$(ancienne HOME) reglages=$(ancienne CLAUDE_CONFIG_DIR)
  if [ ! -r "$conf" ]; then reglages=${CLAUDE_CONFIG_DIR:-}; fi
  [ -n "$maison" ] && [ -d "$maison" ] || maison=$HOME
  [ -z "$mac" ] || unite=$maison/Library/LaunchAgents/eu.berlioz.service.plist
  [ -n "$chemins" ] && [ -n "$(claude_convenable "$chemins")" ] || chemins=$PATH
  claude_convenable "$chemins" > "$base/depot/claude"
  if [ ! -s "$base/depot/claude" ]; then
    if [ -n "$claude_vieux" ]; then noter "Claude Code $claude_vieux est trop ancien, il faut au moins la $claude_min : lance « claude update »."
    else noter "Claude Code est introuvable (il faut au moins la $claude_min) : https://claude.com/claude-code. S'il est installé, relance ce script depuis un terminal où « claude » répond."; fi
  fi
  if [ -x "$neuf/node/bin/node" ]; then
    node=$app/node/bin/node
    node_convenable "$neuf/node/bin/node" || noter "Le Node fourni dans l'archive ne démarre pas sur ce système."
  else
    node=$(ancienne BERLIOZ_NODE)
    # Celui d'un paquet « avec Node » disparait avec lui.
    case $node in "$base"/*) node= ;; esac
    node_convenable "$node" || node=$(trouver "$PATH" node)
    if [ -z "$node" ]; then noter "Node est introuvable, il faut Node $node_min ou plus récent : https://nodejs.org, ou l'archive de Berlioz « avec-node »."
    elif ! node_convenable "$node"; then noter "Node $(version_node "$node") est trop ancien ($node), il faut Node $node_min ou plus récent : https://nodejs.org, ou l'archive de Berlioz « avec-node »."; fi
  fi
  if command -v ldd > /dev/null; then
    absentes=$(ldd "$neuf/berlioz-fenetre" 2>&1 | grep 'not found' | sed 's/^[[:space:]]*//; s/ => not found.*//' | sort -u || true)
    case $absentes in
      '') ;;
      *GLIBC*) noter "Ce système est trop ancien pour cette archive : $(dire "$absentes" | grep -o 'GLIBC_[0-9.]*' | sort -V | tail -n 1) est demandée." ;;
      *) noter "Il manque à la fenêtre : $(dire "$absentes" | tr '\n' ' ')
    Pour l'obtenir : $(commande_paquet)" ;;
    esac
  fi
  if { [ -e "$lien" ] || [ -L "$lien" ]; } && [ "$(readlink "$lien" || true)" != "$app/berlioz" ]; then
    noter "$lien existe déjà et n'est pas à cette installation : déplace-le ou retire-le, je n'y touche pas."
  fi
  if [ -n "$mac" ] && [ -e "$entree" ] && ! a_nous "$entree"; then
    noter "$entree existe déjà et n'est pas à cette installation : déplace-la ou retire-la, je n'y touche pas."
  fi
  if [ -n "$manque" ]; then
    dire "Berlioz n'est pas installé, rien n'a été posé. Il manque :$manque" >&2
    exit 1
  fi

  # ---- arreter, remplacer, repartir ----
  marchait= par_session=
  if [ -x "$app/berlioz" ] && "$app/berlioz" etat > /dev/null 2>&1; then
    marchait=oui
    if tenu_par_session; then par_session=oui; fi
    "$app/berlioz" arreter || arreter "le service en marche ne s'arrête pas, rien n'a changé"
  fi
  dossier=$(ancienne BERLIOZ_DOSSIER) port=$(ancienne BERLIOZ_PORT)
  dossier=${dossier:-${BERLIOZ_DOSSIER:-$maison/Berlioz}} port=${port:-${BERLIOZ_PORT:-8791}}
  {
    dire "# Ce dont Berlioz a besoin pour démarrer d'où que ce soit. Écrit par son installation ; se corrige à la main."
    dire "# NOM=valeur jusqu'au bout de la ligne, sans guillemets. « berlioz diagnostic » dit ce qui ne marche plus."
    dire "HOME=$maison"
    dire "PATH=$chemins"
    [ -z "$reglages" ] || dire "CLAUDE_CONFIG_DIR=$reglages"
    dire "BERLIOZ_DOSSIER=$dossier"
    dire "BERLIOZ_PORT=$port"
    dire "BERLIOZ_NODE=$node"
    dire "BERLIOZ_SERVICE=$app/service/bin/berlioz-service.mjs"
    dire "BERLIOZ_FENETRE=$app/fenetre"
    # Ce que l'utilisateur a ajoute.
    [ ! -r "$conf" ] || grep -E '^[A-Z][A-Z0-9_]*=' "$conf" | grep -vE '^(HOME|PATH|CLAUDE_CONFIG_DIR|BERLIOZ_(DOSSIER|PORT|NODE|SERVICE|FENETRE))=' || true
  } > "$base/depot/lanceur.conf"

  avant=$(sed -n 's/^version=//p' "$app/version" 2> /dev/null || true)
  if [ -d "$app" ]; then mv "$app" "$base/depot/ancien"; [ ! -r "$conf" ] || mv "$conf" "$base/depot/ancien.conf"; fi
  mv "$neuf" "$app"
  mv "$base/depot/lanceur.conf" "$conf"
  # Un service que l'ancienne commande ne savait plus voir, son Node ayant bouge.
  if [ -z "$marchait" ] && [ -n "$avant" ] && "$app/berlioz" etat > /dev/null 2>&1; then marchait=oui; "$app/berlioz" arreter; fi
  repartir() {
    [ -n "$par_session" ] || { "$app/berlioz" demarrer; return; }
    if [ -n "$mac" ]; then
      # Dechargee puis rechargee : relancee telle quelle, la tache attend jusqu'a 30 s entre deux demarrages.
      launchctl bootout "gui/$(id -u)/$(par_launchd)" 2> /dev/null || true
      n=0
      until launchctl bootstrap "gui/$(id -u)" "$unite" 2> /dev/null; do n=$((n + 1)); [ $n -lt 20 ] || return 1; sleep 0.5; done
    else
      # Les essais de la version precedente comptent dans la limite de cinq demarrages en deux minutes.
      systemctl --user reset-failed berlioz.service 2> /dev/null || true
      systemctl --user start berlioz.service || return 1
    fi
    # Ils rendent la main avant que le service reponde.
    n=0
    until "$app/berlioz" etat > /dev/null 2>&1; do n=$((n + 1)); [ $n -lt 40 ] || return 1; sleep 0.25; done
  }
  if [ -n "$marchait" ] && ! repartir; then
    [ -z "$par_session" ] || [ -n "$mac" ] || systemctl --user stop berlioz.service || true
    mv "$app" "$base/depot/rate"
    mv "$base/depot/ancien" "$app"
    [ ! -r "$base/depot/ancien.conf" ] || mv "$base/depot/ancien.conf" "$conf"
    repartir || true
    arreter "la nouvelle version ne démarre pas, l'ancienne est remise en place"
  fi

  mkdir -p "$HOME/.local/bin" "${entree%/*}"
  ln -sfn "$app/berlioz" "$lien"
  if [ -n "$mac" ]; then
    # Une copie : le Finder et Spotlight ne suivent pas un lien (suppose, non mesure).
    rm -rf "$entree"
    cp -R "$app/Berlioz.app" "$entree"
    dire "$app/berlioz" > "$entree/Contents/Resources/commande"
  else entree_bureau; fi
  # Une entree posee ailleurs par une installation precedente.
  if [ -r "$base/pose" ]; then
    vieille=$(sed -n 's/^entree=//p' "$base/pose")
    [ "$vieille" = "$entree" ] || rm -f "$vieille"
  fi
  printf 'lien=%s\nentree=%s\n' "$lien" "$entree" > "$base/pose"

  # ---- dire ----
  if [ -n "$avant" ]; then dire "Berlioz est mis à jour ($avant, puis $(sed -n 's/^version=//p' "$app/version")). Tes agents, tes missions et tes réglages n'ont pas bougé."
  else dire "Berlioz est installé."; fi
  dire "  $base"
  dire "  $lien"
  dire "  $entree"
  dire ""
  dire "Pour l'ouvrir : « Berlioz » dans $([ -n "$mac" ] && echo "le dossier Applications de ton dossier personnel" || echo "ton menu"), ou la commande berlioz."
  if [ -n "$mac" ] && [ -e /Applications/Berlioz.app ]; then dire "Un autre Berlioz est dans /Applications : ce n'est pas celui-ci, je n'y ai pas touché."; fi
  case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) dire "$HOME/.local/bin n'est pas dans le PATH de ce terminal : $([ -n "$mac" ] || echo "ouvre-en un neuf, ou ")lance $lien." ;; esac
  du_compte=$(getent passwd "$(id -u)" 2> /dev/null | cut -d : -f 6 || true)
  if [ -n "$du_compte" ] && [ "$du_compte" != "$HOME" ] && [ "$bureau" = "$donnees" ]; then
    dire "Ton compte a un autre dossier personnel que ce terminal ($du_compte) : ton bureau ne verra peut-être pas l'entrée."
    dire "Dans ce cas, relance avec --bureau \"$du_compte/.local/share\"."
  fi
  if [ ! -e "$unite" ]; then dire "Pour qu'il démarre avec ta session (rien n'est réglé d'office) : berlioz session poser"; fi
  dire "Pour le retirer : berlioz retirer"
}

principal "$@"
