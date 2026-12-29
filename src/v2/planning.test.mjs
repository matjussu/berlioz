import assert from "node:assert/strict";
import { test } from "node:test";
import { enLecture, lignesPlanning } from "./planning-lignes.ts";

const depuis = "2026-12-29T00:00:00Z";
const agent = (nom, etat, plus = {}) => ({ nom, type: "travail", etat, depuis, parent: null, question: null, ...plus });
const mission = (taches, etat = "ouverte") => ({ faits: { etat }, sections: { taches: taches.map(([e, texte]) => ({ etat: e, texte })) } });

test("chaque tâche tombe dans la colonne de sa marque, les faites sont comptées", () => {
  const [l] = lignesPlanning([agent("a", "travaille")], {
    a: mission([["fait", "1"], ["fait", "2"], ["en-cours", "3"], ["t-attend", "4"], ["a-faire", "5"], ["a-faire", "6"]]),
  });
  assert.deepEqual([l.aFaire, l.enCours, l.attend, l.faites], [["5", "6"], ["3"], ["4"], 2]);
});

test("une question sans tâche marquée occupe la colonne T'attend, et ne double pas une tâche", () => {
  const a = agent("a", "t-attend", { question: "Quel prix ?" });
  assert.deepEqual(lignesPlanning([a], { a: mission([]) })[0].attend, ["Quel prix ?"]);
  assert.deepEqual(lignesPlanning([a], { a: mission([["t-attend", "Prix"]]) })[0].attend, ["Prix"]);
});

test("ni équipier, ni principal, ni mission close ; celui qui attend passe devant", () => {
  const agents = [
    agent("p", "libre", { type: "principal" }),
    agent("a", "travaille"),
    agent("a.e", "travaille", { type: "equipier", parent: "a" }),
    agent("b", "t-attend"),
    agent("c", "eteint"),
  ];
  const m = { a: mission([]), b: mission([]), c: mission([], "close"), "a.e": mission([]), p: mission([]) };
  assert.deepEqual(lignesPlanning(agents, m).map((l) => l.agent.nom), ["b", "a"]);
});

test("une fiche illisible garde sa ligne et sa question ; une fiche pas encore lue se dit en lecture", () => {
  const agents = [agent("a", "travaille", { mission: "/m/a" }), agent("b", "t-attend", { mission: "/m/b", question: "Quel prix ?" }), agent("c", "libre", { mission: "/m/c" })];
  const lignes = lignesPlanning(agents, { a: null, b: null });
  assert.deepEqual(lignes.map((l) => [l.agent.nom, l.illisible, l.attend]), [["b", true, ["Quel prix ?"]], ["a", true, []]]);
  assert.equal(enLecture(agents, { a: null, b: null }), true);
  assert.equal(enLecture(agents, { a: null, b: null, c: mission([]) }), false);
  assert.equal(enLecture([agent("p", "libre", { type: "principal", mission: null })], {}), false);
});
