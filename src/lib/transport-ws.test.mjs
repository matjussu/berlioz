// Vecteur TRANSPORT WS (Lot 3.1c) : la decision de reconnexion NE relance PAS sur
// un echec de 1re connexion (socket jamais ouverte) - c'est CETTE relance qui,
// EN MEME TEMPS que #connecterAvecBackoff, ouvrait une 2e connexion au cold-start
// et figeait l'app derriere le pont mono-client (mesure live du 29/08 : 2
// connexions ESTABLISHED, reponse agent.list misroutee, ecran fige 13 min en
// silence).
//
// FALSIFICATION (regle 9, avant/apres). On modelise l'ANCIENNE decision fautive
// (`!arretVoulu` seul, qui ignorait `ouvert`) et on prouve que sur l'entree
// FATALE (1re connexion echouee : ouvert=false, arretVoulu=false) l'ancienne
// disait "reconnecte" (-> la race) la ou la nouvelle dit "non". Le test rougirait
// si doitReconnecter regressait vers l'ancien comportement.

import { test } from "node:test";
import assert from "node:assert/strict";
import { doitReconnecter } from "./transport-ws.mjs";

// La regression exacte a interdire : l'ancienne logique, telle qu'elle etait dans
// agentHost onclose avant le fix (`if (!this.arretVoulu) this.#reconnecter()`).
const ancienneDecisionFautive = (_ouvert, arretVoulu) => !arretVoulu;

test("1re connexion echouee (jamais ouverte) -> PAS de reconnexion (tue la race)", () => {
  // L'ENTREE FATALE. #connecterAvecBackoff possede deja le retry au cold-start ;
  // une reconnexion ici EN PLUS = 2 connexions = misroute mono-client.
  assert.equal(doitReconnecter(false, false), false, "ouvert=false, arretVoulu=false");
  // Differentiel : l'ancienne decision se trompait EXACTEMENT ici.
  assert.equal(
    ancienneDecisionFautive(false, false),
    true,
    "temoin : l'ancienne logique relancait bien la reconnexion sur ce cas (la fuite)"
  );
  assert.notEqual(
    doitReconnecter(false, false),
    ancienneDecisionFautive(false, false),
    "le fix DIFFERE de l'ancien comportement sur l'entree fatale"
  );
});

test("coupure SUBIE (socket ouverte puis tombee) -> reconnexion", () => {
  // Sans ca, apres un vrai drop en session l'app ne se rejoindrait jamais.
  assert.equal(doitReconnecter(true, false), true, "ouvert=true, arretVoulu=false");
});

test("fermeture VOULUE -> jamais de reconnexion (ouverte ou non)", () => {
  assert.equal(doitReconnecter(true, true), false, "stop delibere d'une socket ouverte");
  assert.equal(doitReconnecter(false, true), false, "stop delibere avant ouverture");
});

console.log("TRANSPORT-WS : reconnexion sur coupure subie seule, pas sur echec de 1re connexion");
