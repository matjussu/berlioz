// L'ACCORD DE L'ACCUEIL, sous node - refonte V7, lot 1b.
//
// Deux garanties, chacune avec son levier (ROSTER_SABOTAGE, injecte ici) :
//   pourquoi-invente                -> A2 ROUGIT : une ligne sans source s'ecrit
//   accord-issue-toujours-autorise  -> A5 ROUGIT : un refus s'efface en "Autorise"
// Les autres tests jugent la forme ; ils restent verts sous levier.

import test from "node:test";
import assert from "node:assert/strict";
import { MAX_OUTILS, derniersOutils, lignesPourquoi, issueAccord, arrivees, LIBELLES_ISSUE } from "./accord.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const pourquoiSabote = actifs.has("pourquoi-invente");
const issueSabotee = actifs.has("accord-issue-toujours-autorise");

// La forme REELLE d'une demande (agentHost.ts, ApprovalEntry) et d'un etat
// observe (ObservedState), reduite aux champs lus.
const DEMANDE = {
  approval_id: "ap-1",
  agent: "claudette",
  tool: "Bash",
  target: "git push origin main",
  action_kind: "other",
  title: "pousser la branche de correctif sur main",
  command: "git push origin main",
  cwd: "/home/matteo/projets/berlioz",
  risk: "high",
  context: "la branche porte le correctif de reprise",
  created_at: "2026-09-11T08:00:00.000Z",
  expires_at: "2026-09-11T08:30:00.000Z",
  status: "pending",
  relaye_vers: { canal: "telegram", connecteur: "tg-claudette", ok: false, erreur: "aucun chat apparie", publie_le: "2026-09-11T08:00:01.000Z" },
};
const OBSERVE = {
  plan: { total: 9, faits: 4, en_cours: "Câblage du connecteur", etape: 5, mesure_a: "2026-09-11T07:59:00.000Z", sous_agent_masque: false },
  tooling: {
    tools_used: [
      { name: "Read", count: 12, last_at: "2026-09-11T07:50:00.000Z" },
      { name: "Edit", count: 4, last_at: "2026-09-11T07:58:00.000Z" },
      { name: "Bash", count: 3, last_at: "2026-09-11T07:59:30.000Z" },
      { name: "Grep", count: 2, last_at: "2026-09-11T07:40:00.000Z" },
      { name: "Glob", count: 1, last_at: "2026-09-11T07:30:00.000Z" },
      { name: "Write", count: 1, last_at: "2026-09-11T07:20:00.000Z" },
      { name: "TodoWrite", count: 2, last_at: "2026-09-11T07:10:00.000Z" },
      { name: "WebSearch", count: 0, last_at: null },
    ],
  },
};

test("A1 - une demande complete : toutes les lignes, dans l'ordre de lecture", () => {
  const cles = lignesPourquoi(DEMANDE, OBSERVE).map((l) => l.cle);
  assert.deepEqual(cles, ["commande", "plan", "outils", "risque", "expiration", "relais"]);
  const relais = lignesPourquoi(DEMANDE, OBSERVE).find((l) => l.cle === "relais");
  assert.equal(relais.ok, false, "un echec de relais enregistre se dit");
  assert.equal(relais.erreur, "aucun chat apparie");
});

test("A2 - une ligne dont la source manque ne s'ecrit pas (ni zero, ni tiret)", () => {
  const nue = { approval_id: "ap-2", agent: "vigie", risk: "low", title: "lire un fichier" };
  const lignes = lignesPourquoi(nue, null, { sabote: pourquoiSabote });
  assert.deepEqual(
    lignes.map((l) => l.cle),
    ["risque"],
    `sans commande, sans plan, sans outils, sans expiration ni relais, seule la ligne de risque existe (rendu : ${JSON.stringify(lignes)})`,
  );
  // Un risque hors des trois niveaux du hub ne s'ecrit pas non plus.
  assert.deepEqual(lignesPourquoi({ ...nue, risk: "extreme" }, null).map((l) => l.cle), []);
});

test("A3 - aucune ligne sans source dans le moteur : ni tests, ni autorisation permanente", () => {
  const permises = new Set(["commande", "dossier", "plan", "outils", "risque", "expiration", "relais"]);
  for (const l of lignesPourquoi({ ...DEMANDE, tests: "OK", fichiers: 12 }, OBSERVE)) {
    assert.ok(permises.has(l.cle), `ligne inattendue : ${l.cle}`);
  }
  assert.equal(lignesPourquoi({ ...DEMANDE, command: null }, OBSERVE)[0].cle, "dossier", "sans commande, le dossier reste dit");
});

test("A4 - les derniers outils : du plus recent au plus ancien, plafond, sans date exclus", () => {
  assert.equal(MAX_OUTILS, 6);
  assert.deepEqual(derniersOutils(OBSERVE.tooling), ["Bash", "Edit", "Read", "Grep", "Glob", "Write"]);
  assert.deepEqual(derniersOutils(OBSERVE.tooling, 2), ["Bash", "Edit"]);
  assert.deepEqual(derniersOutils({ tools_used: [{ name: "WebSearch", count: 0, last_at: null }] }), []);
  assert.deepEqual(derniersOutils(null), []);
});

test("A5 - l'effacement dit la decision REELLE du moteur, jamais le clic", () => {
  const o = { sabote: issueSabotee };
  assert.deepEqual(issueAccord({ event: "approval.decided", params: { approval_id: "a", decision: "approved" } }, o), { id: "a", issue: "autorise" });
  assert.deepEqual(issueAccord({ event: "approval.decided", params: { approval_id: "b", decision: "denied" } }, o), { id: "b", issue: "refuse" });
  assert.deepEqual(issueAccord({ event: "approval.expired", params: { approval_id: "c" } }, o), { id: "c", issue: "expire" });
  assert.equal(issueAccord({ event: "approval.decided", params: { approval_id: "d", decision: "peut-etre" } }, o), null);
  assert.equal(issueAccord({ event: "approval.requested", params: { approval_id: "e" } }, o), null);
  assert.equal(issueAccord({ event: "approval.decided", params: {} }, o), null);
  assert.deepEqual(Object.keys(LIBELLES_ISSUE).sort(), ["autorise", "expire", "refuse"]);
});

test("A6 - les arrivees : rien au premier rendu, puis seulement les nouvelles", () => {
  assert.deepEqual(arrivees(null, ["a", "b"]), []);
  assert.deepEqual(arrivees(new Set(["a"]), ["a", "b", "c"]), ["b", "c"]);
  assert.deepEqual(arrivees(new Set(["a", "b"]), ["b"]), []);
});
