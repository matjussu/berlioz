// Les phrases d'erreur et le geste qui va avec.
import assert from "node:assert/strict";
import { test } from "node:test";
import { direAlerte, direSource, phraseAbime, phraseHarnais } from "./avis.ts";

const T = new Date(2026, 11, 29, 14, 50).getTime();
const agent = (nom, plus = {}) => ({ nom, nom_affiche: nom, type: "travail", etat: "travaille", dossier: `/home/example/${nom}`, interruption: null, ...plus });
const agents = [agent("main-agent", { nom_affiche: "main", type: "principal" }), agent("app-1"), agent("research", { nom_affiche: "Research", type: "persistant" })];
const dire = (a, l = agents) => direAlerte(a, l, T);

test("chaque alerte dit ce qui s'est passé, et mène à ce qui la règle", () => {
  assert.deepEqual(dire({ type: "boucle", agent: "app-1", avec: "research", reponses: 12 }), { phrase: "app-1 and Research keep answering each other: 12 replies without you.", geste: { libelle: "See their messages", vers: "app-1", onglet: "courrier", avec: "research" } });
  const rendu = dire({ type: "compte-rendu-incomplet", agent: "app-1", manque: ["What's left"] });
  assert.deepEqual([rendu.phrase, rendu.detail, rendu.geste.libelle, rendu.geste.onglet], ["app-1 didn't finish its report.", "Still missing: What's left.", "Open app-1", "mission"]);
  assert.deepEqual(dire({ type: "message-non-remis", agent: "main-agent" }), { phrase: "A message from Berlioz didn't reach main.", geste: { libelle: "Open main", vers: "main-agent" } });
  assert.deepEqual(dire({ type: "bloque-au-depart", agent: "app-1" }), { phrase: "app-1 needs an answer to start.", geste: { libelle: "Answer", vers: "app-1", onglet: "terminal" } });
});

test("un dossier partagé mène à l'autre agent, choisi comme le fait le service", () => {
  const ici = { dossier: "/home/example/shared" };
  const alerte = { type: "partage", agent: "research", texte: "app-1 works in this folder too." };
  const avec = (...autres) => dire(alerte, [agents[0], ...autres, { ...agents[2], ...ici }]);
  const deux = avec(agent("app-1", ici));
  assert.deepEqual([deux.phrase, deux.geste.libelle, deux.geste.vers], ["app-1 and Research work in the same folder: its settings run twice.", "Open app-1", "app-1"]);
  // Ni un équipier, ni un agent éteint, ni un autre permanent : le service ne parlait pas d'eux.
  const sans = avec(agent("app-1.tester-1", { ...ici, type: "equipier" }), agent("app-2", { ...ici, etat: "eteint" }), agent("studies", { ...ici, type: "persistant" }));
  assert.deepEqual(sans, { phrase: "Research: app-1 works in this folder too." });
});

test("un arrêt se dit loin de sa ligne, et se tait une fois l'agent reparti", () => {
  const arret = { cause: "limite-usage", quand: null, en_tour: null, ordinateur_redemarre: null, erreur: "Usage limit reached.", retour: null, reprise_prevue: new Date(2026, 11, 29, 16, 15).toISOString() };
  const a = { type: "interrompu", agent: "app-1" };
  assert.equal(dire(a, [agent("app-1", { etat: "interrompu", interruption: arret })]).phrase, "app-1: usage limit. Resumes at 16:15.");
  assert.equal(dire(a, [agent("app-1", { etat: "interrompu" })]).phrase, "app-1 stopped.");
  assert.equal(dire(a), null);
});

test("un fichier abîmé, Claude Code absent ou trop ancien", () => {
  const abime = (quoi, nom) => phraseAbime({ quoi, nom, fichier: "/f.json", message: "Said by the service." }, agents);
  assert.deepEqual([abime("agent", "shop-6"), abime("mission", "research"), abime("automatisation", "morning"), abime("neuf", "x")], ["shop-6 is missing: its file is damaged.", "The mission of Research can't be followed: its file is damaged.", "The automation morning won't run: its file is damaged.", "Said by the service."]);
  assert.equal(phraseHarnais({ version: null, minimum: "2.1.232" }), "Claude Code isn't installed.");
  assert.equal(phraseHarnais({ version: "2.1.198", minimum: "2.1.232" }), "Claude Code 2.1.198 is too old: Berlioz needs 2.1.232.");
});

test("une source qui ne se lit plus : réessayer, sauf si l'accès est refusé", () => {
  const source = (erreur, erreur_code) => ({ connecte: true, lu: null, erreur, erreur_code });
  assert.equal(direSource({ connecte: false }, null), null);
  assert.equal(direSource(source(null, null), null), null);
  assert.deepEqual(direSource(source("No answer.", "injoignable"), "13:15"), { phrase: "Not updated since 13:15.", geste: "reessayer" });
  assert.deepEqual(direSource(source("No answer.", undefined), null), { phrase: "Not read yet.", geste: "reessayer" });
  assert.deepEqual(direSource(source("Refused.", "refuse"), "13:15"), { phrase: "Sign-in refused.", geste: "reconnecter" });
});
