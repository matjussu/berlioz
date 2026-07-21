// CAPACITES DES MODELES - mesurees aupres du SDK, jamais devinees.
//
// Le SDK expose `query.supportedModels()`, qui rend pour chaque modele
// `supportsEffort` et `supportedEffortLevels`. On lit donc la capacite au lieu
// de maintenir une table figee : une table perimerait au prochain modele, et
// l'ecran afficherait alors un curseur inerte (ou masquerait un reglage
// pourtant disponible) sans que personne ne s'en apercoive.
//
// L'interrogation ne consomme AUCUN tour de modele : on ouvre la session en
// mode entree-flux et on ne pousse aucun message. Mesure : ~4s.

import { query } from "@anthropic-ai/claude-agent-sdk";

/**
 * Les modeles sont listes sous des ALIAS ("opus", "sonnet"), et leur
 * `resolvedModel` peut porter un suffixe de fenetre de contexte :
 * `claude-opus-4-8[1m]`. Or l'ecran de configuration persiste l'identifiant
 * nu (`claude-opus-4-8`).
 *
 * Sans cette normalisation, le rapprochement echouerait UNIQUEMENT sur Opus
 * (Sonnet et Haiku matchent exactement) : la capacite passerait pour inconnue
 * et le reglage disparaitrait pour le modele le plus utilise - un defaut qui
 * serait passe inapercu deux fois sur trois. Constate a la mesure, pas devine.
 */
export function normaliserId(id) {
  return String(id ?? "").replace(/\[[^\]]*\]$/, "");
}

/**
 * Rapproche un identifiant persiste des lignes mesurees.
 * Fonction PURE : elle se teste a sec en rejouant la charge REELLE renvoyee
 * par le SDK, sans ouvrir de session.
 *
 * Retourne `connu: false` quand le modele n'apparait pas dans la mesure. On
 * ne remplit alors RIEN par defaut : une capacite non mesuree se declare
 * inconnue, elle ne se suppose pas.
 */
export function capaciteEffort(lignes, modelId) {
  const cible = normaliserId(modelId);
  const ligne = (lignes ?? []).find(
    (m) => normaliserId(m.resolvedModel) === cible || normaliserId(m.value) === cible
  );
  if (!ligne) return { connu: false, supporte: false, niveaux: [] };
  // `supportsEffort` absent = le modele ne gere pas l'effort (cas mesure sur
  // Haiku : ni le drapeau, ni la liste de niveaux). Absence != inconnu ici,
  // puisque le modele EST dans la mesure.
  const supporte = ligne.supportsEffort === true;
  return {
    connu: true,
    supporte,
    niveaux: supporte ? (ligne.supportedEffortLevels ?? []) : [],
  };
}

// La mesure coute ~4s : on la garde en cache pour la duree du superviseur.
// Elle n'est PAS rafraichie en boucle - la capacite d'un modele ne change pas
// en cours de session.
let cache = null;

export async function mesurerModeles({ force = false } = {}) {
  if (cache && !force) return cache;
  let fermer;
  const jamais = new Promise((r) => (fermer = r));
  async function* entreeVide() {
    await jamais; // aucun message pousse => aucun tour consomme
  }
  const q = query({ prompt: entreeVide(), options: { cwd: process.cwd() } });
  try {
    const lignes = await q.supportedModels();
    cache = { mesure_a: new Date().toISOString(), lignes };
    return cache;
  } finally {
    fermer();
    try {
      await q.interrupt?.();
    } catch {
      // La fermeture d'une sonde ne doit jamais faire echouer l'appelant.
    }
  }
}

/**
 * Capacites d'effort pour une liste d'identifiants (ceux que l'ecran propose).
 * En cas d'echec de mesure, on retourne `mesure: false` : l'interface saura
 * qu'elle ne SAIT pas, au lieu d'afficher une capacite inventee.
 */
export async function capacitesEffort(modelIds = []) {
  try {
    const { mesure_a, lignes } = await mesurerModeles();
    const modeles = {};
    for (const id of modelIds) modeles[id] = capaciteEffort(lignes, id);
    return { mesure: true, mesure_a, modeles };
  } catch (e) {
    return { mesure: false, erreur: String(e?.message || e), modeles: {} };
  }
}
