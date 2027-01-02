import assert from "node:assert/strict";
import { test } from "node:test";
import { bande, direCoupure, entre, ligneJournal, missionsOuvertes, moment, neSeRelitPlus } from "./mission.ts";

const mission = (taches, etat = "ouverte") => ({
  faits: { etat },
  sections: { taches: taches.map(([e, texte]) => ({ etat: e, texte })) },
});
const midi = new Date(2026, 11, 29, 12, 0).getTime();

test("la bande montre la tâche en cours et la prochaine", () => {
  const m = mission([["fait", "a"], ["en-cours", "b"], ["en-cours", "c"], ["a-faire", "d"], ["a-faire", "e"]]);
  assert.deepEqual(bande(m), { titre: "In progress", actuelle: "b", autres: 1, ensuite: "d" });
});

test("sans tâche en cours, celle qui attend l'utilisateur en tient lieu, sous son propre titre", () => {
  assert.deepEqual(bande(mission([["t-attend", "q"], ["fait", "a"]])), { titre: "Waiting for you", actuelle: "q", autres: 0, ensuite: null });
  assert.equal(bande(mission([["t-attend", "q"], ["en-cours", "b"]])).titre, "In progress");
  const vide = { titre: "In progress", actuelle: null, autres: 0, ensuite: null };
  assert.deepEqual(bande(mission([["en-cours", "b"]], "close")), vide);
  assert.deepEqual(bande(mission([["t-attend", "q"]], "close")), vide);
  assert.deepEqual(bande(mission([])), vide);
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
  assert.deepEqual(lire("2026-12-29 09:40: prototype shown"), { quand: "09:40", texte: "prototype shown" });
  assert.deepEqual(lire("2026-12-28 20:00: decision"), { quand: "28 Dec 20:00", texte: "decision" });
  assert.deepEqual(lire("**2026-12-29 11:05**: decision"), { quand: "11:05", texte: "decision" });
  // Sans heure, le jour se dit toujours, même aujourd'hui : rien ne manque dans la colonne.
  assert.deepEqual(lire("2026-12-28: decision"), { quand: "28 Dec", texte: "decision" });
  assert.deepEqual(lire("2026-12-29: decision"), { quand: "29 Dec", texte: "decision" });
  assert.deepEqual(lire("**2026-12-29:** decision"), { quand: "29 Dec", texte: "decision" });
  // Ce qui n'est pas au format du contrat se montre entier, sans heure inventée.
  for (const l of ["Decision without a time", "29/12 09h40 : prototype montré"]) assert.deepEqual(lire(l), { quand: "", texte: l });
});

test("une coupure dit ce que Berlioz sait, et n'invente pas le reste", () => {
  const le = (j, h, m) => new Date(2026, 11, j, h, m).toISOString();
  const dit = (heure, reprise) => direCoupure({ heure, reprise }, midi);
  assert.equal(dit(le(29, 8, 32), le(29, 8, 35)), "Service stopped at 08:32, resumed at 08:35.");
  assert.equal(dit(le(28, 14, 32), le(28, 14, 35)), "Service stopped on 28 Dec 14:32, resumed at 14:35.");
  assert.equal(dit(le(28, 23, 58), le(29, 0, 3)), "Service stopped on 28 Dec 23:58, resumed on 29 Dec 00:03.");
  assert.equal(dit(le(29, 8, 32), null), "Service stopped at 08:32.");
  assert.equal(dit(null, le(28, 14, 35)), "Service stopped at an unknown time, resumed on 28 Dec 14:35.");
  assert.equal(dit(null, null), "Service stopped at an unknown time.");
  // Une vieille ligne n'a pas de cause : c'était le service.
  const parCause = (cause, reprise = le(29, 8, 35)) => direCoupure({ heure: le(29, 8, 32), reprise, cause }, midi);
  assert.equal(parCause("service"), "Service stopped at 08:32, resumed at 08:35.");
  assert.equal(parCause("limite-usage"), "Usage limit reached at 08:32, resumed at 08:35.");
  assert.equal(parCause("fournisseur", null), "Stopped by a Claude error at 08:32.");
  assert.equal(parCause("une-cause-a-venir"), "Stopped at 08:32, resumed at 08:35.");
});

test("un moment ne porte sa date que s'il n'est pas d'aujourd'hui", () => {
  assert.equal(moment(new Date(2026, 11, 29, 8, 5).toISOString(), midi), "08:05");
  assert.equal(moment(new Date(2026, 11, 28, 23, 59).toISOString(), midi), "28 Dec 23:59");
  assert.equal(moment("illisible", midi), "");
});

test("une lecture qui date dit son heure, et son jour s'il a changé", () => {
  assert.equal(neSeRelitPlus(new Date(2026, 11, 29, 8, 5).toISOString(), midi), "No longer updating, read at 08:05");
  assert.equal(neSeRelitPlus(new Date(2026, 11, 28, 23, 59).toISOString(), midi, "The service is busy."), "No longer updating, read on 28 Dec 23:59. The service is busy.");
});

test("le courrier entre deux agents va dans les deux sens, et ignore les autres", () => {
  const l = (de, vers) => ({ de, vers });
  assert.equal(entre(l("a", "b"), "b", "a"), true);
  assert.equal(entre(l("a", "c"), "a", "b"), false);
});
