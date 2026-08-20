#!/usr/bin/env bash
# Materialise les ressources STT (binaire natif + modele distil) dans
# src-tauri/stt-resources/ AVANT `pnpm tauri build`, pour que le bundle Tauri
# les embarque (offline dES le download). Ces fichiers sont gitignores : ils
# ne vivent JAMAIS dans le depot (182 Mo a 617 Mo), ils sont reconstruits /
# retelecharges ici. A lancer sur la machine de BUILD.
#
# Runtime : 100% offline. C'est UNIQUEMENT le build qui peut fetch le modele.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RES="$ROOT/src-tauri/stt-resources"
BIN_SRC="$ROOT/stt/target/release/berlioz-stt"
MODEL_LOCAL="$ROOT/stt/models/ggml-distil-fr.bin"
MODEL_URL="https://huggingface.co/bofenghuang/whisper-large-v3-french-distil-dec8/resolve/main/ggml-model-q5_0.bin"

mkdir -p "$RES"

# 1. Binaire natif berlioz-stt (build release si absent). NB : le build exige
#    libclang (bindgen) - voir stt/README.md.
if [ ! -x "$BIN_SRC" ]; then
  echo "[stt-bundle] build release du binaire berlioz-stt..."
  ( cd "$ROOT/stt" && cargo build --release )
fi
cp "$BIN_SRC" "$RES/berlioz-stt"
chmod 0755 "$RES/berlioz-stt"

# 2. Modele distil (fetch une fois si absent ; le build a le reseau, pas le runtime).
if [ ! -f "$MODEL_LOCAL" ]; then
  echo "[stt-bundle] telechargement du modele distil-fr (~617 Mo, une fois)..."
  mkdir -p "$(dirname "$MODEL_LOCAL")"
  curl -fSL -o "$MODEL_LOCAL" "$MODEL_URL"
fi
cp "$MODEL_LOCAL" "$RES/ggml-distil-fr.bin"

echo "[stt-bundle] pret :"
ls -lh "$RES" | awk '{print "  " $5, $9}'
echo "[stt-bundle] -> lance maintenant : pnpm tauri build"
