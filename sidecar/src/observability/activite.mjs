// JOURNAL D'ACTIVITE D'UN AGENT, horodate, sur disque.
//
// POURQUOI SUR DISQUE. Les blocs tool_use arrivent deja nommes dans le flux, et
// l'interface les consomme (useRoster.ts). Mais rien n'etait garde : `toolTrace`
// est vide a chaque nouveau message et `tooling.tools_used` ne conserve que des
// compteurs. Sans persistance, un simple rechargement de fenetre efface
// l'historique et la bande repart vide - elle afficherait "il ne s'est rien
// passe" alors qu'il s'est passe une heure de travail. C'est la meme famille de
// mensonge que la bande plate pendant une delegation.
//
// FORME : un JSONL par agent, une ligne par appel d'outil. Append seulement,
// jamais de reecriture : deux ecritures concurrentes ne peuvent pas se corrompre
// mutuellement, au pire elles s'entrelacent proprement.
//
// CE QUE CE MODULE NE FAIT PAS : il ne calcule aucune duree, aucun taux, aucune
// moyenne. Il enregistre des instants mesures. La bande est un moniteur
// d'activite, pas un chronometre (intention de Matteo, 25/07).

import fs from "node:fs";
import path from "node:path";
import { sensOutil } from "./sens-outil.mjs";
import { sabotaged } from "../sabotage.mjs";

/** Au-dela, le fichier est taille par la fin : la bande ne montre que le recent. */
const LIGNES_MAX = 4000;
const LIGNES_APRES_TAILLE = 2000;

export const NOM_FICHIER = "activite.jsonl";

/**
 * Entrees d'activite portees par un message du flux SDK. Fonction PURE : elle
 * n'ecrit rien et ne lit aucune horloge autre que celle qu'on lui donne, pour
 * que les vecteurs puissent la juger sans disque ni temps qui passe.
 *
 * @returns {{at:string, outil:string, sens:string, id:string|null}[]}
 */
export function entreesDepuis(payload, maintenant = new Date().toISOString()) {
  if (payload?.type !== "assistant") return [];
  const blocs = payload.message?.content ?? [];
  const out = [];
  for (const c of blocs) {
    if (c?.type !== "tool_use" || !c.name) continue;
    out.push({
      at: maintenant,
      outil: c.name,
      sens: sensOutil(c.name, c.input ?? {}, c.caller ?? null),
      id: c.id ?? null,
    });
  }
  return out;
}

/** Ajoute des entrees au journal de l'agent. Silencieux si rien a ecrire. */
export function journaliser(agentDir, entrees) {
  if (!entrees?.length) return;
  // Levier : on n'ecrit rien. L'etat en memoire reste juste tant que la
  // fenetre vit, et l'historique disparait au rechargement - la bande repart
  // vide, comme s'il ne s'etait rien passe.
  if (sabotaged("activite-non-persistee")) return;
  const fichier = path.join(agentDir, NOM_FICHIER);
  fs.mkdirSync(agentDir, { recursive: true });
  fs.appendFileSync(fichier, entrees.map((e) => JSON.stringify(e)).join("\n") + "\n");
  tailler(fichier);
}

/**
 * Taille le journal par la FIN quand il devient long. On garde le recent, qui
 * est ce que la bande montre ; on jette l'ancien, qu'aucune surface ne lit.
 * Une taille qui echoue n'est jamais fatale : perdre la taille est benin,
 * perdre l'ecriture ne le serait pas.
 */
function tailler(fichier) {
  try {
    const lignes = fs.readFileSync(fichier, "utf8").split("\n").filter(Boolean);
    if (lignes.length <= LIGNES_MAX) return;
    fs.writeFileSync(fichier, lignes.slice(-LIGNES_APRES_TAILLE).join("\n") + "\n");
  } catch {
    /* la taille est du confort, pas une garantie */
  }
}

/**
 * Lit le journal d'un agent.
 *
 * IMPORTANT POUR L'AFFICHAGE : un journal ABSENT et un journal VIDE ne disent
 * pas la meme chose. Absent = cet agent n'a jamais rien fait qu'on ait observe,
 * donc NON MESURE. Vide sur la fenetre demandee = mesure, et il n'a rien fait
 * pendant cette fenetre. La premiere ne doit pas se rendre comme la seconde,
 * sinon un agent jamais demarre ressemble a un agent au repos.
 *
 * @returns {{mesure:boolean, entrees:array, depuis:string|null}}
 */
export function lireActivite(agentDir, { depuis = null, max = 500 } = {}) {
  const fichier = path.join(agentDir, NOM_FICHIER);
  if (!fs.existsSync(fichier)) return { mesure: false, entrees: [], depuis };
  let lignes;
  try {
    lignes = fs.readFileSync(fichier, "utf8").split("\n").filter(Boolean);
  } catch {
    return { mesure: false, entrees: [], depuis };
  }
  const entrees = [];
  for (const l of lignes) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue; // une ligne tronquee ne doit pas emporter le journal
    }
    if (depuis && e.at < depuis) continue;
    entrees.push(e);
  }
  return { mesure: true, entrees: entrees.slice(-max), depuis };
}
