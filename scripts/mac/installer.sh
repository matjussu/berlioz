#!/usr/bin/env bash
# Installeur Berlioz pour macOS (portage macOS v1, lot 6 - spec Jarvis du 22/09/2026).
#
# Produit et installe Berlioz.app depuis un clone du depot, SANS STT. Idempotent
# et relancable. Chaque etape dit ce qu'elle fait ; un prerequis manquant ARRETE
# le script avec un message clair et un code de sortie non nul, jamais une
# installation silencieuse d'un outil non liste.
#
# NON MESURE DEPUIS WSL (regle 13, ecrit le 22/09/2026 cote Linux) : brew, le
# build `tauri build --target aarch64-apple-darwin`, open, xattr, screencapture,
# lsof cote macOS, et le format de `claude auth status` cote macOS. Les gardes de
# prerequis, le parsing et les messages KO ont des temoins.
set -euo pipefail

REPO_DEFAUT="$HOME/projets/berlioz"
DEPOT="matjussu/berlioz"
PORT=8790
DATE="$(date +%Y-%m-%d-%H%M%S)"
LOG="$HOME/berlioz-install-$DATE.log"

# Journalise tout (tee) des le depart.
exec > >(tee -a "$LOG") 2>&1
echo "== Installeur Berlioz macOS - $DATE =="
echo "Journal : $LOG"

echec() { echo "KO : $1" >&2; exit "${2:-1}"; }

# --- 1. Prerequis (verifie et AFFICHE ; manquant = arret clair) --------------
echo "-- 1. Prerequis --"
command -v xcode-select >/dev/null || echec "xcode-select absent (Xcode Command Line Tools requis)" 2
echo "Xcode CLT : $(xcode-select -p 2>&1)"
command -v brew >/dev/null || echec "Homebrew absent (voir https://brew.sh)" 2
echo "Homebrew : $(brew --version | head -1)"
command -v git >/dev/null || echec "git absent" 2
echo "git : $(git --version)"
command -v gh >/dev/null || echec "gh (GitHub CLI) absent" 2
gh auth status >/dev/null 2>&1 || echec "gh non authentifie (lancer : gh auth login)" 2
echo "gh : authentifie"
command -v claude >/dev/null || echec "claude (Claude Code CLI) absent" 2
echo "claude : $(claude --version 2>&1 | head -1)"
# Auth abonnement : `claude auth status` rend du JSON (mesure WSL 22/09, a
# CONFIRMER sur macOS). loggedIn:true + authMethod:"claude.ai" = abonnement connecte,
# sans lancer d'agent.
AUTH="$(claude auth status 2>/dev/null || true)"
echo "$AUTH" | grep -q '"loggedIn": *true' || echec "claude non connecte (lancer : claude auth login)" 2
if ! echo "$AUTH" | grep -q '"authMethod": *"claude.ai"'; then
  echo "AVERTISSEMENT : claude connecte mais pas par abonnement claude.ai (authMethod inattendu)"
fi
echo "claude : connecte"

# --- 2. Outils de build (installe via brew si absents ; cmake NON requis) -----
echo "-- 2. Outils de build --"
maj_node="$(node -v 2>/dev/null | sed -n 's/^v\([0-9][0-9]*\).*/\1/p')"
if [ -n "$maj_node" ] && [ "$maj_node" -ge 22 ]; then
  echo "node : $(node -v) (>= 22, ok)"
else
  echo "node < 22 ou absent : brew install node@22"
  brew install node@22
  # node@22 est keg-only : on l'expose pour ce script.
  PATH="$(brew --prefix node@22)/bin:$PATH"
  export PATH
  echo "node : $(node -v)"
fi
# Le MOTEUR resout SON node >= 22 independamment au lancement (node-moteur.mjs,
# lot 3 : nvm puis homebrew/volta/fnm). Ici on ne garantit que le node du BUILD.
command -v pnpm >/dev/null || { echo "pnpm absent : brew install pnpm"; brew install pnpm; }
echo "pnpm : $(pnpm --version)"
command -v cargo >/dev/null || { echo "rust/cargo absent : brew install rust"; brew install rust; }
echo "rust : $(cargo --version)"

# --- 3. Le depot -------------------------------------------------------------
echo "-- 3. Depot --"
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RACINE="$(cd "$ICI/../.." && pwd)"
if [ -f "$RACINE/src-tauri/tauri.conf.json" ]; then
  REPO="$RACINE"
  echo "Lance depuis le clone : $REPO"
  git -C "$REPO" pull --ff-only || echo "AVERTISSEMENT : git pull --ff-only a echoue, on garde l'etat courant"
elif [ -d "$REPO_DEFAUT/.git" ]; then
  REPO="$REPO_DEFAUT"
  echo "Clone existant : $REPO (pull --ff-only)"
  git -C "$REPO" pull --ff-only || echo "AVERTISSEMENT : git pull --ff-only a echoue, on garde l'etat courant"
else
  REPO="$REPO_DEFAUT"
  echo "Clone de $DEPOT dans $REPO"
  gh repo clone "$DEPOT" "$REPO"
fi
cd "$REPO"

# --- 4. Dependances ----------------------------------------------------------
echo "-- 4. Dependances --"
pnpm install
# sidecar/ s'installe EN STANDALONE (piege documente) : --ignore-workspace.
( cd sidecar && pnpm install --ignore-workspace )

# --- 5. Build macOS (aarch64, hote=macos, transport=ws) ----------------------
echo "-- 5. Build macOS --"
VITE_BERLIOZ_TRANSPORT=ws VITE_BERLIOZ_HOTE=macos \
  pnpm tauri build --config src-tauri/tauri.macos.conf.json --target aarch64-apple-darwin
BUNDLE="$REPO/src-tauri/target/aarch64-apple-darwin/release/bundle"
APP="$(find "$BUNDLE/macos" -maxdepth 1 -name '*.app' 2>/dev/null | head -1)"
[ -n "$APP" ] || echec "aucun .app produit sous $BUNDLE/macos/" 3
echo "App produite : $APP"
DMG="$(find "$BUNDLE/dmg" -maxdepth 1 -name '*.dmg' 2>/dev/null | head -1 || true)"
[ -n "$DMG" ] && echo "DMG produit : $DMG"

# --- 6. Installation dans /Applications --------------------------------------
echo "-- 6. Installation --"
nom_app="$(basename "$APP")"
cible="/Applications/$nom_app"
if [ -d "$cible" ]; then
  sauve="/Applications/${nom_app%.app}-sauvegarde-$DATE.app"
  echo "Sauvegarde de l'app precedente : $sauve"
  mv "$cible" "$sauve"
fi
cp -R "$APP" "$cible"
# App NON signee (pas de compte Apple Developer) : on retire la quarantaine.
xattr -dr com.apple.quarantine "$cible" 2>/dev/null || echo "AVERTISSEMENT : xattr a echoue (quarantaine peut-etre deja absente)"
echo "Installee : $cible"

# --- 7. Temoin de fin (le moteur demarre-t-il ?) -----------------------------
echo "-- 7. Temoin de demarrage du moteur --"
open -a "$cible"
if "$ICI/verifier.sh"; then
  echo "OK : Berlioz installee et moteur demarre (port $PORT + supervisor.ready)"
  exit 0
else
  echec "le moteur n'a pas demarre dans le delai imparti (detail ci-dessus, cf verifier.sh)" 4
fi
