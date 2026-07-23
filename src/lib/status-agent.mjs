// CONTRAT D'ETAT D'UN AGENT - SOURCE UNIQUE.
//
// Ce module est L'INTERFACE PARTAGEE du vocabulaire de statut d'un agent, pas
// un detail interne du producteur. Il est importe par les TROIS cotes qui
// doivent s'accorder :
//   - le PRODUCTEUR   (sidecar/src/supervisor.mjs, `agentStatus`) qui EMET un statut,
//   - le CONSOMMATEUR MOBILE (sidecar/src/mobile/public/index.html, `etatAgent`)
//     qui le lit (le fichier est servi tel quel au navigateur, voir la route
//     `/status-agent.mjs` dans sidecar/src/mobile/server.mjs),
//   - le CONSOMMATEUR BUREAU (src/components/roster/*, `STATUS_LABEL` et les
//     comparaisons) via les types du sibling `status-agent.d.mts`.
//
// NE JAMAIS DUPLIQUER NI COPIER ces valeurs ailleurs. Le no-drift ne tient pas
// parce qu'on le surveille : il tient parce qu'il n'y a QU'UN fichier. Un
// littéral de statut ecrit en dur dans un consommateur rouvre la porte au
// desaccord que ce module ferme - c'est exactement le bug du 23/07 (l'ecran
// mobile lisait `a.running` quand l'API emettait `a.status`), rattrape par grep
// et non empeche par construction.
//
// PLACE : src/lib/ (et pas sidecar/) parce que c'est le home deja etabli du
// repo pour un contrat browser-safe partage entre les deux arbres - meme
// patron que hostReason.mjs (+ .d.mts), importe a la fois par le bureau .ts et
// par le sidecar .mjs. `tsconfig include:["src"]` met donc ce module DANS le
// programme TS : le bureau obtient les vrais types (union litterale), et
// l'exhaustivite de `Record<AgentState, ...>` est verifiee par tsc. Le jour ou
// la surface de contrat grandit (2e, 3e enum partage), un dossier `shared/`
// vaudra le detour ; pour un seul enum, src/lib/ suffit.
//
// BROWSER-SAFE, ZERO DEPENDANCE : aucun import (ni Node, ni DOM, ni sabotage).
// La falsification de ce contrat vit dans le VECTEUR (sidecar/test-status-enum.mjs),
// qui tourne sous Node et applique les leviers de sabotage - jamais ici, sinon
// le fichier ne serait plus chargeable par le navigateur mobile.

/**
 * Les cinq etats REELS qu'un agent peut porter. Mesures par grep exhaustif des
 * assignations `entry.status = "..."` du producteur (aucune valeur produite
 * dynamiquement). `error` est DISTINCT de `stopped` (un agent tombe n'est pas
 * un agent qu'on a arrete) - MOB8 l'exige, ce contrat le formalise.
 */
export const STATUS = Object.freeze({
  STARTING: "starting",
  IDLE: "idle",
  WORKING: "working",
  STOPPED: "stopped",
  ERROR: "error",
});

/**
 * Le VOCABULAIRE : toutes les valeurs de statut declarees, dans l'ordre. Un
 * consommateur ne doit traiter QUE des valeurs de cette liste, et il doit les
 * traiter TOUTES. L'egalite `handled(consommateur) === STATUS_VALUES` est la
 * garantie que le vecteur prouve, falsifiable des deux cotes.
 */
export const STATUS_VALUES = Object.freeze(Object.values(STATUS));

/** Vrai ssi `v` est une valeur de statut declaree. Deny-by-default cote appel. */
export function estStatusConnu(v) {
  return typeof v === "string" && STATUS_VALUES.includes(v);
}
