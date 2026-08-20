#!/usr/bin/env node
// Faux binaire STT : remplace berlioz-stt dans les vecteurs (le spawn du vrai
// binaire est INJECTABLE par conception, voir sidecar/src/telegram/stt.mjs).
// Respecte le contrat de sortie du binaire reel : code 0 + stdout = JSON
// {text, segments, duration_s, model}. Aucun modele charge, aucun audio decode.
// Le texte est FIXE : la capture de la bulle vocale reste deterministe.

process.stdout.write(
  JSON.stringify({
    text: "salut Jarvis, un vocal de test",
    segments: 1,
    duration_s: 2,
    model: "distil-fr-stub",
  }) + "\n"
);
process.exit(0);
