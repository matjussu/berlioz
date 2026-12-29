import assert from "node:assert/strict";
import { test } from "node:test";
import { attendu, bande, entre, ligneJournal, missionsOuvertes, moment } from "./mission.ts";

const mission = (taches, etat = "ouverte") => ({
  faits: { etat },
  sections: { taches: taches.map(([e, texte]) => ({ etat: e, texte })) },
});
const midi = new Date(2026, 11, 29, 12, 0).getTime();

test("la bande montre la tâche en cours et la prochaine", () => {
  const m = mission([["fait", "a"], ["en-cours", "b"], ["en-cours", "c"], ["a-faire", "d"], ["a-faire", "e"]]);
  assert.deepEqual(bande(m), { enCours: "b", autres: 1, ensuite: "d" });
});

test("sans tâche en cours, celle qui attend l'utilisateur en tient lieu", () => {
  assert.equal(bande(mission([["t-attend", "q"], ["fait", "a"]])).enCours, "q");
  assert.equal(bande(mission([["en-cours", "b"]], "close")).enCours, null);
  assert.deepEqual(bande(mission([])), { enCours: null, autres: 0, ensuite: null });
});

test("une mission reste ouverte tant qu'elle n'est pas close, même agent éteint", () => {
  const agents = [
    { nom: "a", type: "travail", etat: "eteint" },
    { nom: "b", type: "travail", etat: "eteint" },
    { nom: "c", type: "travail", etat: "interrompu" },
    { nom: "sans-fiche", type: "travail", etat: "libre" },
    { nom: "p", type: "principal", etat: "libre" },
  ];
  const missions = { a: mission([]), b: mission([], "close"), c: mission([], "interrompue"), p: mission([]) };
  assert.deepEqual(missionsOuvertes(agents, missions).map((x) => x.agent.nom), ["a", "c"]);
});

test("le journal sépare le moment du texte, sous les formes qu'un agent lui donne", () => {
  const lire = (l) => ligneJournal(l, midi);
  assert.deepEqual(lire("29/12 09h40 : prototype montré"), { quand: "09h40", texte: "prototype montré" });
  assert.deepEqual(lire("28/12 20h00 : décision"), { quand: "28/12 20h00", texte: "décision" });
  assert.deepEqual(lire("**29/12 11:05** : décision"), { quand: "11h05", texte: "décision" });
  assert.deepEqual(lire("Décision sans heure"), { quand: "", texte: "Décision sans heure" });
});

test("un moment ne porte sa date que s'il n'est pas d'aujourd'hui", () => {
  assert.equal(moment(new Date(2026, 11, 29, 8, 5).toISOString(), midi), "08h05");
  assert.equal(moment(new Date(2026, 11, 28, 23, 59).toISOString(), midi), "28/12 23h59");
  assert.equal(moment("illisible", midi), "");
});

test("le courrier entre deux agents va dans les deux sens, et ignore les autres", () => {
  const l = (de, vers) => ({ de, vers });
  assert.equal(entre(l("a", "b"), "b", "a"), true);
  assert.equal(entre(l("a", "c"), "a", "b"), false);
});

test("un agent en attend un autre : connu, allumé, nommé en entier ou en court", () => {
  const chef = { nom: "essai-1", type: "travail", parent: null, etat: "travaille" };
  const relecteur = { nom: "essai-1.relecteur-1", type: "equipier", parent: "essai-1", etat: "travaille" };
  const m = (agent, type = "agent") => ({ sections: { attente: { type, question: null, agent } } });
  const agents = [chef, relecteur];
  assert.equal(attendu(chef, m("essai-1.relecteur-1"), agents), relecteur);
  assert.equal(attendu(chef, m("relecteur-1"), agents), relecteur);
  assert.equal(attendu(chef, m("relecteur-1"), [chef, { ...relecteur, etat: "eteint" }]), null, "éteint, il ne répondra pas");
  assert.equal(attendu(chef, m("autre-4"), agents), null);
  assert.equal(attendu(chef, m(null), agents), null, "pas encore nommé : l'agent travaille toujours");
  assert.equal(attendu(chef, m(null, "ordre"), agents), null);
  assert.equal(attendu({ ...chef, etat: "libre" }, m("relecteur-1"), agents), null);
  assert.equal(attendu(chef, undefined, agents), null);
});
