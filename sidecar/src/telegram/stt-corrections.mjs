// Correction POST-transcription deterministe des mishearings CIBLES.
//
// L'amorçage whisper (initial_prompt) a ETE MESURE inefficace sur distil pour
// les noms propres (20/08 : "Jarvis" -> "l'agent d'oeuvre"/"Jean Deves" avec ET
// sans prompt, et le prompt degradait "Claudette") -> abandonne. Ici on corrige
// APRES coup, de facon deterministe : on ne remplace QUE des graphies fautives
// nommement listees, jamais un biais global. Zero degradation du reste.
//
// Le dico vit dans un FICHIER JSON editable (pas de rebuild ni redeploy pour
// ajouter une rature) : [{ "from": ["mauvaise graphie", ...], "to": "Terme" }].
// Relu a chaque appel -> une edition du fichier prend effet au vocal suivant.
//
// Matching : insensible a la casse, borne par des NON-LETTRES unicode
// (`(?<!\p{L})...(?!\p{L})`) pour ne jamais toucher un mot legitime plus large.
// Consigne de curation (regle : anti sur-remplacement) : ne JAMAIS mapper un
// mot francais courant et ambigu (ex "service", "charlie") - seulement des
// graphies distinctives et sures.

import fs from "node:fs";

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Charge et valide le dico. Silencieux (retourne []) si absent/illisible :
 *  une correction manquante ne doit jamais casser la livraison du vocal. */
export function loadCorrections(dicoPath) {
  if (!dicoPath || !fs.existsSync(dicoPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(dicoPath, "utf8"));
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((e) => e && typeof e.to === "string" && Array.isArray(e.from))
      .map((e) => ({
        to: e.to,
        from: e.from.map(String).filter((s) => s.trim().length > 0),
      }))
      .filter((e) => e.from.length > 0);
  } catch {
    return [];
  }
}

/**
 * Applique le dico a un texte. Retourne { text, applied } ou `applied` liste
 * les remplacements REELLEMENT faits (pour la trace/falsif).
 */
export function applyCorrections(text, corrections) {
  if (!text || !corrections || corrections.length === 0) {
    return { text: text ?? "", applied: [] };
  }
  let out = text;
  const applied = [];
  for (const entry of corrections) {
    for (const pat of entry.from) {
      const re = new RegExp(`(?<!\\p{L})${escapeRegex(pat)}(?!\\p{L})`, "giu");
      let count = 0;
      out = out.replace(re, () => {
        count++;
        return entry.to;
      });
      if (count > 0) applied.push({ from: pat, to: entry.to, count });
    }
  }
  return { text: out, applied };
}

/** Commodite : (re)lit le fichier ET applique. Edition du dico = gratuite. */
export function correct(text, dicoPath) {
  return applyCorrections(text, loadCorrections(dicoPath));
}
