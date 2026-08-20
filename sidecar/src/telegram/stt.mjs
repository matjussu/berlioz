// Transcription d'un vocal via le binaire natif `berlioz-stt` (Ogg/Opus -> FR).
//
// Le spawn est INJECTABLE (spawnFn) : en test on remplace le binaire par un
// faux process, aucun modele charge, aucun octet decode. Le binaire lui-meme
// est valide a part (crate berlioz/stt, falsification decode + erreurs).
//
// Contrat de sortie du binaire (voir stt/README.md) :
//   code 0 -> stdout = JSON {text, segments, duration_s, model}
//   code 3 -> modele introuvable ; 4 -> audio illisible ; 5 -> transcription
// On NE laisse jamais un echec devenir un payload.text vide silencieux
// (regle 9) : le resultat porte toujours ok=false + une raison exploitable.

import { spawn } from "node:child_process";
import fs from "node:fs";

/**
 * @param {object} opts
 * @param {string} opts.bin chemin du binaire berlioz-stt
 * @param {string} opts.model chemin du modele GGML (parametrable, non fige)
 * @param {typeof spawn} [opts.spawnFn] spawn injectable (mock en test)
 */
export function makeTranscriber({ bin, model, spawnFn = spawn }) {
  // Un binaire livre comme ressource Tauri peut perdre son bit executable a
  // l'extraction (AppImage/deb). On le repose au montage, best-effort : sans
  // ca le spawn echouerait en EACCES a chaque vocal. Silencieux si le chemin
  // n'existe pas encore (dev) ou si le FS refuse (le spawn dira l'erreur).
  try {
    fs.chmodSync(bin, 0o755);
  } catch {}
  return function transcribe(inputPath, { language = "fr", threads = 4 } = {}) {
    return new Promise((resolve) => {
      const args = [
        "--model", model,
        "--input", inputPath,
        "--language", language,
        "--threads", String(threads),
        "--json",
      ];
      let child;
      try {
        child = spawnFn(bin, args);
      } catch (e) {
        resolve({ ok: false, code: -1, error: `spawn impossible: ${String(e)}` });
        return;
      }
      let out = "";
      let err = "";
      child.stdout?.on("data", (d) => (out += d));
      child.stderr?.on("data", (d) => (err += d));
      child.on("error", (e) =>
        resolve({ ok: false, code: -1, error: `binaire injoignable: ${String(e)}` })
      );
      child.on("close", (code) => {
        if (code === 0) {
          // stdout ne porte que le JSON (les logs whisper vont sur stderr),
          // mais on prend la derniere ligne non vide par prudence.
          const line = out.trim().split("\n").filter(Boolean).pop() ?? "";
          try {
            const j = JSON.parse(line);
            resolve({ ok: true, text: j.text ?? "", segments: j.segments ?? 0, duration_s: j.duration_s, model: j.model });
          } catch (e) {
            resolve({ ok: false, code, error: `JSON illisible: ${String(e)}` });
          }
        } else {
          const reason = err.trim().split("\n").filter(Boolean).pop() || `code ${code}`;
          resolve({ ok: false, code, error: reason });
        }
      });
    });
  };
}
