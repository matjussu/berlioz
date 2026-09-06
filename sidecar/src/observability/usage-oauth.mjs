// QUOTA D'ABONNEMENT - source UNIQUE : l'endpoint usage OAuth de Claude Code.
//
// CE QUE CE MODULE REMPLACE, ET POURQUOI. Jusqu'au 06/09, la barre haute etait
// alimentee par deux sources que le SDK expose, et les deux mentaient a leur
// facon (mesure Jarvis 18h35, moteur vivant PID 116915, prod 0ca8eb3) :
//   - `rate_limit_event` (contrat stable SDK 0.3.215) : un VRAI evenement, mais
//     son champ `utilization` est OPTIONNEL et arrivait ABSENT (statut + reset
//     seuls) -> jauge hachuree sans %.
//   - amorcage `usage_EXPERIMENTAL_MAY_CHANGE...` : une API declaree instable,
//     dont toute fenetre portait `amorce:true` donc se rendait hachuree par
//     conception, et dont un compartiment opaque (`nimbus_quill` a 0 %) faisait
//     apparaitre une TROISIEME jauge via horizonDe() (toute fenetre inconnue
//     tombait dans son propre horizon).
// Resultat mesure : trois jauges hachurees, aucun pourcentage.
//
// LA BONNE SOURCE est l'endpoint que Claude Code interroge lui-meme pour
// `/usage`. Appele a 18h35 : HTTP 200, il rend un tableau `limits[]` deja
// pret a l'affichage (kind + percent + resets_at + severity). Decision Matteo
// (cadrage 06/09) : cet endpoint est la source SEULE ; la jauge Semaine montre
// `weekly_all` (tous modeles), la limite par modele `weekly_scoped` reste au
// SURVOL - ce qui revient sur la regle "plus contraignante" du 26/07.
//
// RESERVE : endpoint interne NON DOCUMENTE, susceptible de changer sans preavis
// (BACKLOG). Le temoin de rupture est explicite : HTTP != 200 ou `limits`
// absent -> on degrade vers l'aveu (derniere valeur puis hachures), jamais un 0
// par defaut ni un chiffre invente.
//
// LE JETON NE SORT JAMAIS DE CE MODULE. Il est lu dans ~/.claude/.credentials.json
// A CHAQUE appel (Claude Code le renouvelle ; Berlioz ne rafraichit rien), passe
// a fetch, et n'est jamais journalise, emis dans un evenement, ni transmis au
// front. La vue publique ne porte que des pourcentages, des heures et des
// severites.
//
// REGLE PRODUIT (afficher, ne pas decider) : aucune comparaison de GRANDEUR sur
// l'utilisation ne pilote un comportement ici. La seule comparaison numerique du
// fichier porte sur `percent` (branche de falsification, ci-dessous) et sert a
// PROUVER la liste blanche, pas a brider. Verifie par test-donnees-observables
// A12 (balayage de sidecar/src).

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { sabotaged } from "../sabotage.mjs";

const ENDPOINT = "https://api.anthropic.com/api/oauth/usage";
const BETA = "oauth-2025-04-20";
const CREDENTIALS = join(homedir(), ".claude", ".credentials.json");

// PEREMPTION : au-dela de 5 min sans mesure fraiche, on ne promet plus le
// chiffre (hachures), sans pour autant le jeter - la valeur et son age restent.
const PEREMPTION_MS = 5 * 60_000;
// SANS-OBJET : un 401/403 PERSISTANT (pas un blip de renouvellement de jeton)
// signifie que cet abonnement ne porte pas ces limites (cle API, Bedrock,
// Vertex). Deux echecs d'auth consecutifs suffisent a le declarer.
const AUTH_ECHECS_SANS_OBJET = 2;

// LISTE BLANCHE, par `kind`. Deux slots FIXES a l'ecran (libelles constants),
// plus le scoped reserve au survol. Tout autre compartiment (`nimbus_quill`,
// `seven_day_opus`, `tangelo`...) est IGNORE : c'est ce qui rend impossible une
// troisieme jauge. Les slots existent meme si leur kind manque dans la reponse :
// le libelle reste, la valeur devient null (hachure), jamais une jauge fantome.
const SLOTS = [
  { horizon: "cinq-heures", libelle: "Quota 5 h", kind: "session" },
  { horizon: "sept-jours", libelle: "Quota semaine", kind: "weekly_all" },
];
const KIND_SCOPED = "weekly_scoped";

/**
 * PARSEUR PUR. Reponse de l'endpoint -> { retenues:[2], mesure_a }. Ne touche ni
 * au reseau, ni au disque, ni au magasin : testable a sec sur la fixture.
 *
 * @throws si `limits` n'est pas un tableau - c'est le temoin de rupture du
 *   contrat non documente, remonte tel quel par l'appelant pour degrader.
 */
export function parseUsage(json, { maintenant = new Date().toISOString() } = {}) {
  if (!json || !Array.isArray(json.limits)) {
    throw new Error("reponse usage sans tableau limits[] (contrat rompu)");
  }
  const limits = json.limits;
  const parKind = (k) => limits.find((l) => l && l.kind === k) ?? null;

  // Survol de la semaine : la limite par modele, si l'endpoint la donne.
  const sc = parKind(KIND_SCOPED);
  const scoped = sc
    ? {
        modele: sc.scope?.model?.display_name ?? null,
        utilisation: typeof sc.percent === "number" ? sc.percent : null,
        reinitialise_a: sc.resets_at ?? null,
        severite: sc.severity ?? null,
      }
    : null;

  const retenues = SLOTS.map((slot) => {
    let src;
    if (slot.kind !== "session" && sabotaged("quota-liste-blanche-off")) {
      // FALSIFICATION (regle 9). Sous ce levier, le slot Semaine cesse de prendre
      // STRICTEMENT `weekly_all` et retient la plus haute des limites non-session
      // - l'ancien defaut "plus contraignante" plus un compartiment opaque
      // suffisent alors a deborder (ex: nimbus_quill a 99 %). Sans levier, ce
      // compartiment n'existe nulle part a l'ecran. Le tri porte sur `percent`
      // (pas `utilisation`) : ce n'est pas une decision de gestion, c'est la
      // preuve que la liste blanche est porteuse.
      src =
        limits
          .filter((l) => l && l.kind !== "session" && typeof l.percent === "number")
          .sort((a, b) => b.percent - a.percent)[0] ?? null;
    } else {
      src = parKind(slot.kind);
    }
    return {
      horizon: slot.horizon,
      libelle: slot.libelle,
      utilisation: src && typeof src.percent === "number" ? src.percent : null,
      reinitialise_a: src?.resets_at ?? null,
      mesure_a: maintenant,
      severite: src?.severity ?? null,
      // La limite par modele voyage sur le slot Semaine, pour le survol.
      scoped: slot.horizon === "sept-jours" ? scoped : null,
    };
  });

  return { retenues, mesure_a: maintenant };
}

// -------------------------------------------------------------------------
// MAGASIN GLOBAL. Le quota est celui de l'ABONNEMENT, partage par tous les
// agents : une seule mesure, jamais une par agent (le ranger dans l'etat d'un
// agent ferait croire a deux consommations distinctes).

let derniere = null; // { retenues, mesure_a } de la derniere mesure REUSSIE
let echecsAuth = 0; // 401/403 consecutifs
let sansObjet = false; // fige a true apres un 401/403 persistant
let enVol = false; // garde anti-recouvrement : un seul GET a la fois
// JSON de la derniere vue REELLEMENT emise (mesurerEtEnregistrer a rendu true).
// On compare CONTRE ELLE, jamais contre l'etat de debut d'appel : la peremption
// bascule avec le TEMPS, ENTRE deux polls, et comparer debut/fin d'un meme appel
// ne la verrait jamais (meme age des deux cotes) - le front garderait un %
// perime jusqu'a une reouverture de fenetre.
let derniereVueEmise = null;

/** Remet le magasin a zero. Reserve aux tests : un test n'herite pas d'un autre. */
export function reinitialiser() {
  derniere = null;
  echecsAuth = 0;
  sansObjet = false;
  enVol = false;
  derniereVueEmise = null;
}

/** Lit le jeton d'abonnement. Il NE SORT PAS d'ici : rendu a fetchUsage seul. */
function lireJeton() {
  const creds = JSON.parse(readFileSync(CREDENTIALS, "utf8"));
  const jeton = creds?.claudeAiOauth?.accessToken;
  if (typeof jeton !== "string" || !jeton) throw new Error("jeton claudeAiOauth absent");
  return jeton;
}

async function fetchUsage() {
  const fixture = process.env.BERLIOZ_USAGE_FIXTURE;
  if (fixture) {
    // SEAM DE VERIFICATION (comme TG_FILE_TRANSPORT ou le stub STT) : sert une
    // reponse figee depuis un fichier, pour une capture DETERMINISTE et hors
    // reseau. Inerte en production (la variable n'existe pas) ; le jeton n'est
    // meme pas lu dans ce mode.
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(fixture, "utf8")) };
  }
  const jeton = lireJeton();
  // TIMEOUT OBLIGATOIRE (Node 22 natif). Sans lui, un endpoint qui PEND (socket
  // ouverte, aucune reponse) laisse l'await suspendu : `finally` ne relache
  // jamais `enVol`, et TOUS les polls suivants court-circuitent (if enVol return
  // false) -> jauge perimee hachuree en silence, definitivement, sans temoin. Le
  // timeout tombe dans le catch de l'appelant -> la degradation normale reprend
  // et `enVol` est relache.
  return fetch(ENDPOINT, {
    headers: { Authorization: `Bearer ${jeton}`, "anthropic-beta": BETA },
    signal: AbortSignal.timeout(10_000),
  });
}

/**
 * Mesure + enregistre. Rend `true` si la vue publique a CHANGE (donc s'il faut
 * emettre `quota.observed`). Ne JETTE jamais : un instrument de mesure qui casse
 * le moteur serait pire que le mal. Toute panne degrade vers l'aveu (derniere
 * valeur + age, puis hachures a 5 min), jamais un chiffre invente.
 */
export async function mesurerEtEnregistrer({ maintenant = () => new Date().toISOString() } = {}) {
  if (enVol) return false; // fins de tour groupees : on n'empile pas les GET
  enVol = true;
  try {
    const r = await fetchUsage();
    if (r.status === 401 || r.status === 403) {
      echecsAuth += 1;
      if (echecsAuth >= AUTH_ECHECS_SANS_OBJET) sansObjet = true;
      return aChange(maintenant);
    }
    echecsAuth = 0;
    if (!r.ok) return aChange(maintenant); // 5xx / 429 / ... : on garde la derniere valeur
    let json;
    try {
      json = await r.json();
    } catch {
      return aChange(maintenant); // corps illisible : degradation
    }
    derniere = parseUsage(json, { maintenant: maintenant() });
    sansObjet = false;
    return aChange(maintenant);
  } catch {
    // reseau coupe (timeout compris), creds illisibles, `limits` absent, corps
    // illisible : on degrade. `enVol` est relache par `finally`.
    return aChange(maintenant);
  } finally {
    enVol = false;
  }
}

// Rend true si la vue A EMETTRE a change depuis la DERNIERE vue emise (et met
// alors a jour la reference). Comparer a la derniere vue emise, et non a l'etat
// de debut d'appel, est ce qui rend la PEREMPTION observable : la bascule
// perime false->true se produit ENTRE deux polls, jamais dans un seul appel. Le
// premier poll qui franchit les 5 min rend donc true UNE fois, puis false (pas
// de spam). Idem pour le retour a "frais" ou le passage sans-objet.
function aChange(maintenant) {
  const vue = JSON.stringify(vuePublique({ maintenant: maintenant() }));
  if (vue === derniereVueEmise) return false;
  derniereVueEmise = vue;
  return true;
}

/**
 * Vue publique (QuotaView). Rend un ETAT nomme, jamais un nombre nu, et il
 * n'existe aucun chemin ou l'absence de mesure ressemble a zero.
 *
 *   sans-objet   401/403 persistant : ces limites ne s'appliquent pas.
 *   non-mesure   rien n'a encore ete mesure avec succes.
 *   mesure       une mesure existe ; `perime` dit si elle est trop vieille
 *                (>5 min) pour etre affichee en clair, auquel cas l'ecran
 *                hachure sans jeter la valeur ni son heure.
 */
export function vuePublique({ maintenant = new Date().toISOString() } = {}) {
  if (sansObjet) {
    return {
      etat: "sans-objet",
      raison:
        "Les limites de plan ne s'appliquent pas a cette session (auth refusee de facon persistante : cle API, Bedrock ou Vertex).",
      retenues: [],
      mesure_a: null,
      perime: false,
    };
  }
  if (!derniere) {
    return {
      etat: "non-mesure",
      raison: "Le moteur n'a pas encore obtenu de mesure de quota (endpoint usage OAuth).",
      retenues: [],
      mesure_a: null,
      perime: false,
    };
  }
  const age = new Date(maintenant).getTime() - new Date(derniere.mesure_a).getTime();
  const perime = Number.isFinite(age) && age > PEREMPTION_MS;
  return {
    etat: "mesure",
    raison: null,
    retenues: derniere.retenues,
    mesure_a: derniere.mesure_a,
    perime,
  };
}
