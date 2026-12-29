import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { suivant, vieNeuve } from "../src/etats.mjs";
import { traduire } from "../src/harnais/claude-code.mjs";

// Signaux enregistres le 29/12/2026 sur un vrai Claude Code 2.1.358.
const enregistres = (nom) =>
  fs.readFileSync(new URL(`./donnees/${nom}-2.1.358.jsonl`, import.meta.url), "utf8").trim().split("\n")
    .map((l) => JSON.parse(l)).filter((l) => l.genre === "signal").map((l) => traduire(l.charge));

const jouer = (signaux, vie = vieNeuve()) => signaux.reduce(suivant, vie);
const parcours = (signaux) => {
  let v = suivant(vieNeuve(), { signal: "lance" });
  return signaux.map((s) => { v = suivant(v, s); return [s.signal, v.etat]; });
};
const LANCE = [{ signal: "lance" }, { signal: "allume", source: "startup" }];

test("permission accordee puis refusee, signaux reels", () => {
  const signaux = enregistres("permission");
  assert.equal(signaux.length, 10);
  assert.deepEqual(parcours(signaux), [
    ["allume", "libre"], ["message", "travaille"], ["outil", "travaille"], ["demande", "t-attend"],
    ["outil-fini", "travaille"], ["fin-de-tour", "libre"],
    ["message", "travaille"], ["outil", "travaille"], ["demande", "t-attend"], ["eteint", "t-attend"],
  ]);
});

test("la question dit quelle permission, et disparait avec elle", () => {
  const [, , , demande, fini] = enregistres("permission");
  const v = jouer([...LANCE, { signal: "message" }, demande]);
  assert.equal(v.question, "Permission demandée : Bash (touch p3.txt && sleep 5)");
  assert.equal(suivant(v, fini).question, null);
  assert.equal(suivant(v, { signal: "reponse" }).etat, "travaille");
  assert.equal(suivant(v, { signal: "interruption" }).etat, "libre");
});

test("une permission en attente survit aux autres outils et a une touche sur un questionnaire", () => {
  const v = jouer([...LANCE, { signal: "message" }, { signal: "demande", cle: "a", question: "A" }]);
  assert.equal(suivant(v, { signal: "outil", outil: "Read" }).etat, "t-attend");
  assert.equal(suivant(v, { signal: "outil-fini", cle: "b" }).etat, "t-attend");
  assert.equal(suivant(v, { signal: "attend" }).etat, "t-attend");
  const deux = suivant(v, { signal: "demande", cle: "b", question: "B" });
  assert.equal(deux.question, "A");
  assert.equal(suivant(deux, { signal: "reponse" }).question, "B");
  const q = jouer([...LANCE, { signal: "message" }, { signal: "demande", cle: "q", question: "Q", questionnaire: true }]);
  assert.equal(suivant(q, { signal: "reponse" }).etat, "t-attend");
});

test("/clear change de session sans eteindre, signaux reels", () => {
  const signaux = enregistres("clear");
  assert.deepEqual(signaux.map((s) => s.signal), ["allume", "message", "fin-de-tour", "eteint", "allume", "message", "fin-de-tour"]);
  assert.notEqual(signaux[0].session, signaux[4].session);
  const v = jouer([{ signal: "lance" }, ...signaux]);
  assert.equal(v.fermee, false);
  assert.equal(suivant(v, { signal: "fin-programme" }).etat, "interrompu");
});

test("fin du programme : eteint si elle est signalee ou demandee, interrompu sinon", () => {
  const v = jouer([...LANCE, { signal: "message" }]);
  const fin = { signal: "fin-programme" };
  assert.equal(suivant(v, fin).etat, "interrompu");
  assert.equal(suivant(suivant(v, { signal: "eteint" }), fin).etat, "eteint");
  assert.equal(suivant(v, { ...fin, demandee: true }).etat, "eteint");
  // Reprise impossible : SessionEnd sans SessionStart (mesure du 29/12/2026).
  assert.equal(jouer([{ signal: "lance" }, { signal: "eteint" }, fin]).etat, "interrompu");
});

test("tours : resume de contexte, sous-agent attarde, interruption, inactivite", () => {
  const v = jouer([...LANCE, { signal: "message" }]);
  assert.equal(suivant(v, { signal: "allume", source: "compact" }).etat, "travaille");
  assert.equal(suivant(v, { signal: "allume", source: "resume" }).etat, "libre");
  assert.equal(suivant(v, { signal: "interruption" }).etat, "libre");
  assert.equal(suivant(v, { signal: "attend" }).etat, "libre");
  const l = suivant(v, { signal: "fin-de-tour" });
  assert.equal(suivant(l, { signal: "outil", sous_agent: true }).etat, "libre");
  assert.equal(suivant(l, { signal: "outil" }).etat, "travaille");
});

test("demarrage : demarre, puis la question au bout de 5 secondes, puis libre", () => {
  const v = suivant(vieNeuve(), { signal: "lance" });
  assert.deepEqual([v.etat, v.pret], ["demarre", false]);
  const q = suivant(v, { signal: "sans-nouvelles" });
  assert.deepEqual([q.etat, q.question], ["t-attend", "Répondre dans le terminal"]);
  const l = suivant(q, { signal: "allume", source: "startup" });
  assert.deepEqual([l.etat, l.question, l.pret], ["libre", null, true]);
  assert.equal(suivant(l, { signal: "sans-nouvelles" }), l);
});
