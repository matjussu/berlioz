// TRACE DU PROMPT SYSTEME REELLEMENT REMIS AU SDK.
//
// Pourquoi cet instrument existe (24/07). Le temoin de test-memoire-e2e a
// echoue 1 fois sur 4. Le vecteur n'observait NULLE PART le prompt systeme :
// il voyait le fichier de memoire sur le disque et la reponse de l'agent, donc
// il ne pouvait pas distinguer "l'agent n'a pas recu sa memoire" (une course,
// defaut de production) de "il l'a recue et n'a pas repondu avec" (variance du
// modele). Deux causes, deux reparations opposees : conclure sans mesurer
// choisissait au hasard.
//
// CE QU'ON TRACE, ET POURQUOI CE N'EST PAS LA MEME CHOSE QUE blocMemoire().
// L'appelant passe l'OBJET D'OPTIONS qu'il remet a query(), pas la valeur de
// retour de blocMemoire. Tracer le retour de la fonction prouverait qu'elle
// sait calculer ; tracer l'objet prouve qu'il a ete TRANSMIS. C'est la
// difference entre l'echo et l'effet - le meme cran que le lot du pont, ou
// lire `system/init` revenait a lire un souvenir de l'etat.
//
// INERTE PAR DEFAUT. Sans ROSTER_TRACE_PROMPT_SYSTEME, cette fonction rend
// null sans rien lire ni ecrire, et l'objet d'options n'est jamais touche :
// un instrument qui modifie ce qu'il observe ne vaut rien.
//
// RISQUE DECLARE (arbitrage Jarvis, 24/07, regle 10 appliquee a l'outil
// lui-meme) : `append` est ecrit EN CLAIR. Dans les vecteurs, la memoire est
// FABRIQUEE et rien de reel ne fuit. Active sur un agent REEL, cette variable
// ecrirait l'index de memoire de cet agent dans un fichier du disque. Elle est
// reservee aux montages de test et ne doit jamais etre posee en production.
// Trace : docs/NON-VERIFIE.md.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Marqueur d'entete du bloc memoire, tel que memory/injection.mjs l'ecrit. */
const MARQUEUR_MEMOIRE = "MEMOIRE PROCEDURALE";

/**
 * Ecrit une ligne de trace si la variable est posee. Rend le chemin ecrit, ou
 * null quand l'instrument est inerte.
 *
 * NE JETTE JAMAIS. Un instrument de mesure qui casse le montage qu'il observe
 * serait un remede pire que le mal : un echec d'ecriture est signale par
 * `onErreur` et laisse la trace ABSENTE. Cote lecture, une trace absente se lit
 * NON MESURE, jamais "non injecte" - imputer a l'injection une panne
 * d'instrument serait l'erreur exacte que ce lot repare.
 */
export function tracerPromptSysteme(options, { slug, env = process.env, onErreur } = {}) {
  const cible = env.ROSTER_TRACE_PROMPT_SYSTEME;
  if (!cible) return null;
  try {
    const append = options?.systemPrompt?.append ?? "";
    const ligne = {
      slug: slug ?? null,
      pid: process.pid,
      ts: new Date().toISOString(),
      cwd: options?.cwd ?? null,
      append,
      sha256: crypto.createHash("sha256").update(append).digest("hex"),
      bytes: Buffer.byteLength(append),
      // Presence du BLOC, pas de la fonction qui le fabrique : c'est ce que le
      // SDK recoit qui compte.
      bloc_memoire_present: append.includes(MARQUEUR_MEMOIRE),
    };
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.appendFileSync(cible, `${JSON.stringify(ligne)}\n`);
    return cible;
  } catch (e) {
    onErreur?.(`trace du prompt systeme impossible : ${e.message}`);
    return null;
  }
}

/**
 * Relit les traces d'un fichier. Rend [] quand le fichier n'existe pas - c'est
 * a l'appelant de traiter le vide comme NON MESURE, et la sonde le fait.
 */
export function lireTraces(chemin) {
  let brut;
  try {
    brut = fs.readFileSync(chemin, "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const ligne of brut.split("\n")) {
    if (!ligne.trim()) continue;
    try {
      out.push(JSON.parse(ligne));
    } catch {
      /* ligne tronquee : on ne fabrique pas une mesure a partir d'un debris */
    }
  }
  return out;
}
