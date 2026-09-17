#!/usr/bin/env node
// Faux binaire STT : remplace berlioz-stt dans les vecteurs (le spawn du vrai
// binaire est INJECTABLE par conception, voir sidecar/src/telegram/stt.mjs).
// Respecte le contrat de sortie du binaire reel : code 0 + stdout = JSON
// {text, segments, duration_s, model}. Aucun modele charge, aucun audio decode.
// Le texte est FIXE : la capture de la bulle vocale reste deterministe.

// ECHEC INJECTABLE PAR VOCAL (lot D). Le binaire est appele avec "--input
// <.../tmp/<update_id>.oga>" (stt.mjs) : si BERLIOZ_STT_STUB_FAIL_UPDATE porte
// l'update_id du vocal a faire echouer, on sort en code 5 (contrat stt.mjs : 5 =
// transcription echec). Le connecteur pose alors transcription {state:"error"} ->
// "transcription impossible" a l'ecran (erreur VISIBLE, regle 9). Un echec de
// TELECHARGEMENT audio, lui, est seulement rejoue (connector.mjs), donc c'est bien
// le STT qu'il faut faire echouer pour ce cas. Inerte sans la variable.
const failUpdate = process.env.BERLIOZ_STT_STUB_FAIL_UPDATE;
if (failUpdate) {
  const i = process.argv.indexOf("--input");
  const input = i >= 0 ? String(process.argv[i + 1] ?? "") : process.argv.join(" ");
  if (input.includes(`${failUpdate}.oga`) || input.includes(failUpdate)) {
    process.stderr.write("stub STT: echec injecte (lot D)\n");
    process.exit(5);
  }
}

process.stdout.write(
  JSON.stringify({
    text: "salut Jarvis, un vocal de test",
    segments: 1,
    duration_s: 2,
    model: "distil-fr-stub",
  }) + "\n"
);
process.exit(0);
