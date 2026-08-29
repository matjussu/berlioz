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
import { doitReconnecter, choisirCanalEnvoi } from "./transport-ws.mjs";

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

// --- CANAL D'ENVOI RPC (2e bug du cold-start) ---
// L'ancienne logique de request() routait par "un child existe-t-il ?"
// (`if (this.child) child.write else ws.send`). En chemin B, le fix foreground
// pose this.child (moteur WSL, lifecycle-only) -> l'ancienne route envoyait le RPC
// dans le stdin de wsl.exe/dev-bridge (non lu) au lieu du WS -> requete perdue.
const ancienneRouteFautive = (aWs, aChild) => (aChild ? "child" : aWs ? "ws" : null);

test("chemin B (WS + moteur lifecycle) -> RPC par le WS, PAS par le child", () => {
  // L'ENTREE FATALE : this.ws ET this.child poses (chemin B apres reveil).
  assert.equal(choisirCanalEnvoi(true, true), "ws", "aWs=true, aChild=true -> ws");
  // Differentiel : l'ancienne route envoyait par le child ici = le bug exact.
  assert.equal(ancienneRouteFautive(true, true), "child", "temoin : l'ancien child-first misroutait");
  assert.notEqual(
    choisirCanalEnvoi(true, true),
    ancienneRouteFautive(true, true),
    "le fix DIFFERE de l'ancien routage sur l'entree fatale (ws vs child)"
  );
});

test("chemin A (stdio, pas de WS) -> RPC par le child", () => {
  assert.equal(choisirCanalEnvoi(false, true), "child", "aWs=false, aChild=true -> child");
});

test("chemin B chaud (WS seul, pas de reveil) -> RPC par le WS", () => {
  assert.equal(choisirCanalEnvoi(true, false), "ws", "aWs=true, aChild=false -> ws");
});

test("rien de demarre -> null (l'appelant jette agent-host non demarre)", () => {
  assert.equal(choisirCanalEnvoi(false, false), null);
});

console.log("TRANSPORT-WS : reconnexion sur coupure subie seule + RPC par le WS quand il existe (child = lifecycle)");
