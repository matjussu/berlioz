import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { refusCourrier } from "../src/courrier.mjs";
import { ecrireJson, lireJson } from "../src/fichiers.mjs";
import { GABARIT, TITRES_COMPTE_RENDU, lireMission, rappelFiche, resteAFaire, titresManquants } from "../src/mission.mjs";
import { Regles } from "../src/regles.mjs";
import { attendre, monter } from "./faux.mjs";

const FICHE = `# Mission

## Objectif
Fusionner a.txt
et b.txt.

## Tâches
- [x] lire
- [~] fusionner
- [?] choisir un nom
- [ ] ranger

## Attente
Attente : une réponse de l'utilisateur : « Quel nom ? »

## Journal
- 29/12 20h00 : début

## Compte rendu
### Ce que tu voulais
Un fichier.
### Ce qui est fait
Ce qui est fait tient en une ligne.
**Ce qui reste**
- [ ] ranger les vieux fichiers
2. prévenir Ella
Les difficultés : aucune
## Les règles à revoir
Rien.
`;

test("lecture d'une fiche remplie", () => {
  const m = lireMission(FICHE);
  assert.equal(m.objectif, "Fusionner a.txt et b.txt.");
  assert.deepEqual(m.taches.map((t) => t.etat), ["fait", "en-cours", "t-attend", "a-faire"]);
  assert.deepEqual(m.attente, { type: "reponse", question: "Quel nom ?" });
  assert.deepEqual(m.journal, ["29/12 20h00 : début"]);
  assert.deepEqual(titresManquants(m), []);
  assert.equal(m.compte_rendu["Ce qui est fait"], "Ce qui est fait tient en une ligne.");
  assert.deepEqual(resteAFaire(m), ["ranger les vieux fichiers", "prévenir Ella"]);
});

test("le gabarit est vide, et ses exemples ne passent pas pour du contenu", () => {
  const m = lireMission(GABARIT);
  assert.deepEqual([m.objectif, m.taches, m.attente, m.journal], ["", [], null, []]);
  assert.deepEqual(titresManquants(m), TITRES_COMPTE_RENDU);
  assert.match(rappelFiche(m, "/f"), /objectif.*Attente/s);
  assert.equal(rappelFiche(lireMission(FICHE), "/f"), null);
});

test("ligne Attente : formes rencontrees, derniere ligne retenue", () => {
  const lire = (t) => lireMission(`## Attente\n${t}\n`).attente;
  assert.deepEqual(lire("Attente : un ordre"), { type: "ordre", question: null });
  assert.deepEqual(lire("**Attente :** une réponse de l'utilisateur : on garde ?"), { type: "reponse", question: "on garde ?" });
  assert.deepEqual(lire("- Attente : la réponse de l’utilisateur"), { type: "reponse", question: "la réponse de l’utilisateur" });
  assert.equal(lire("Attente : une réponse : « a »\nAttente : un ordre").type, "ordre");
  assert.equal(lireMission("## Journal\nAttente : un ordre\n").attente.type, "ordre");
});

test("« Rien » n'est pas une chose a faire", () => {
  const reste = (t) => resteAFaire({ compte_rendu: { "Ce qui reste": t } });
  for (const t of ["Rien.", "- Rien à signaler", "Aucune", ""]) assert.deepEqual(reste(t), [], t);
  assert.deepEqual(reste("- Rien n'est testé sur Mac, le faire avant la sortie"), ["Rien n'est testé sur Mac, le faire avant la sortie"]);
});

test("regle du courrier, tout le tableau du contrat", () => {
  const p = { nom: "p", type: "principal" };
  const [a, b] = ["a", "b"].map((nom) => ({ nom, type: "travail" }));
  const [ea, eb] = [a, b].map((t) => ({ nom: `${t.nom}.e`, type: "equipier", parent: t.nom }));
  const tous = [p, a, b, ea, eb, null];
  const permis = tous.slice(0, 5).map((de) => [de.nom, tous.filter((v) => !refusCourrier(de, v, { nomVers: v?.nom ?? "Agent d'Ella" })).map((v) => v.nom)]);
  assert.deepEqual(permis, [["p", ["a", "b"]], ["a", ["p", "a.e"]], ["b", ["p", "b.e"]], ["a.e", ["a"]], ["b.e", ["b"]]]);
});

function monterRegles({ projet = false } = {}) {
  const m = monter();
  if (projet) {
    const dossier = path.join(m.l.dossier, "projets", "essai");
    fs.mkdirSync(dossier, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: dossier });
    ecrireJson(m.l.reglages, { dossier_projets: path.join(m.l.dossier, "projets") });
    m.projet = dossier;
  }
  m.regles = new Regles({ lieux: m.l, agents: m.agents, emettre: (e, p) => m.evenements.push([e, p]), patience: 200 });
  m.agents.regles = m.regles;
  m.ouvrir = (p) => {
    const f = m.agents.ouvrir(p);
    const t = m.h.lances.at(-1);
    const dire = (signal, plus) => m.dire(signal, plus, t);
    dire("allume", { source: "startup" });
    return { f, t, dire, nom: f.nom, etat: () => m.agents.fiche(f.nom), md: f.mission && path.join(f.mission, "mission.md") };
  };
  m.alertes = () => m.evenements.filter(([e]) => e === "alerte").map(([, p]) => p.type);
  return m;
}

test("ouverture : fiche au gabarit, faits, exclusion de git une seule fois", () => {
  const m = monterRegles({ projet: true });
  const a = m.ouvrir({ type: "travail", projet: "essai", sans_fin: true });
  assert.match(a.f.mission, /essai\/\.berlioz\/missions\/\d{4}-\d\d-\d\d-essai-1$/);
  assert.equal(fs.readFileSync(a.md, "utf8"), GABARIT);
  const faits = lireJson(path.join(a.f.mission, "faits.json"));
  assert.deepEqual([faits.titre, faits.etat, faits.sans_fin, faits.agent], [null, "ouverte", true, "essai-1"]);
  assert.ok(a.t.consigne.includes(a.md));
  const exclusion = path.join(m.projet, ".git/info/exclude");
  assert.match(fs.readFileSync(exclusion, "utf8"), /^\.berlioz\/$/m);
  fs.writeFileSync(exclusion, "");
  m.ouvrir({ type: "travail", projet: "essai" });
  assert.equal(fs.readFileSync(exclusion, "utf8"), "");
});

test("fin de tour : refusee une fois, puis l'etat vient de la ligne Attente", async () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail" });
  a.dire("message", { auteur: "utilisateur" });
  assert.match(a.dire("fin-de-tour", { relance: false }), /incomplète/);
  assert.equal(a.etat().etat, "travaille");
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  assert.equal(a.etat().etat, "libre");
  fs.writeFileSync(a.md, FICHE);
  a.dire("message", { auteur: "utilisateur" });
  assert.equal(a.dire("fin-de-tour", { relance: false }), null);
  assert.deepEqual([a.etat().etat, a.etat().question], ["t-attend", "Quel nom ?"]);
  await attendre(() => p.t.tape);
  assert.equal(p.t.tape, `[Berlioz] Mission ouverte : travail-1 sans projet. Objectif : Fusionner a.txt et b.txt. Fiche : ${a.md}`);
  m.regles.veiller();
  a.dire("fin-de-tour", { relance: false });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(p.t.tape.match(/Mission ouverte/g).length, 1);
  assert.equal(p.dire("fin-de-tour", { relance: false }), null);
});

test("cloture : compte rendu reclame, controle, recopie ; agent et equipier eteints", async () => {
  const m = monterRegles({ projet: true });
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail", projet: "essai" });
  const e = m.ouvrir({ type: "equipier", parent: a.nom, role: "relire" });
  assert.match(e.t.consigne, /Ton rôle : relire\./);
  fs.writeFileSync(a.md, FICHE.replace(/### Ce que tu voulais[\s\S]*/, ""));
  await m.regles.terminer(a.nom);
  await attendre(() => a.t.tape.includes("Les règles à revoir"));
  a.dire("message", { auteur: "berlioz" });
  assert.match(a.dire("fin-de-tour", { relance: false }), /Ce que tu voulais.*Les règles à revoir/);
  fs.writeFileSync(a.md, FICHE);
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  await attendre(() => a.etat().etat === "eteint" && e.etat().etat === "eteint");
  const faits = lireJson(path.join(a.f.mission, "faits.json"));
  assert.equal(faits.etat, "close");
  assert.ok(faits.close);
  assert.deepEqual(faits.equipiers, [{ nom: "essai-1.relire-1", role: "relire", etat: "rendu" }]);
  assert.equal(fs.readFileSync(path.join(m.projet, ".berlioz/reste-a-faire.md"), "utf8"), "# Reste à faire\n\n- ranger les vieux fichiers\n- prévenir Ella\n");
  await attendre(() => p.t.tape.includes(`[Berlioz] Mission close : essai-1 sur essai. Compte rendu : ${a.md}`));
  await assert.rejects(m.agents.rallumer(a.nom), /close/);
  assert.deepEqual(m.alertes(), []);
});

test("cloture sans compte rendu : la mission reste ouverte, l'utilisateur est alerte", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  const changements = () => m.evenements.filter(([e, p]) => e === "mission.change" && p.agent === a.nom).length;
  const avant = changements();
  await m.regles.terminer(a.nom);
  assert.equal(m.regles.lireFiche(a.nom).faits.etat, "en-cloture");
  assert.equal(changements(), avant + 1);
  // Un tour deja en cours finit avant que la demande soit lue : il ne compte pas.
  assert.match(a.dire("fin-de-tour", { relance: false }), /incomplet/);
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  assert.deepEqual(m.alertes(), []);
  a.dire("message", { auteur: "berlioz" });
  assert.match(a.dire("fin-de-tour", { relance: false }), /incomplet/);
  assert.equal(a.dire("fin-de-tour", { relance: true }), null);
  assert.deepEqual(m.alertes(), ["compte-rendu-incomplet"]);
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
  // Eteint pendant une cloture, ou service relance au milieu : la mission redevient ouverte.
  await m.regles.terminer(a.nom);
  await m.agents.eteindre(a.nom);
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
  assert.equal(m.alertes().filter((t) => t === "compte-rendu-incomplet").length, 2);
  const faits = path.join(a.f.mission, "faits.json");
  ecrireJson(faits, { ...lireJson(faits), etat: "en-cloture" });
  new Regles({ lieux: m.l, agents: m.agents, emettre: () => {} }).auDemarrage();
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
});

test("un agent sans fin se termine sans compte rendu, et revient seul tant qu'il n'est pas clos", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail", sans_fin: true });
  await m.agents.eteindre(a.nom);
  assert.equal(m.regles.estPermanent(a.etat()), true);
  await m.regles.terminer(a.nom);
  assert.equal(a.t.tape, "");
  assert.equal(m.regles.estPermanent(a.etat()), false);
});

test("mort d'un agent : mission interrompue, principal prevenu, rouverte s'il est rallume", async () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail" });
  a.t.tuer();
  await attendre(() => p.t.tape.includes("[Berlioz] Mission interrompue : travail-1 sans projet."));
  assert.equal(m.regles.faits(a.etat()).etat, "interrompue");
  await m.agents.rallumer(a.nom);
  m.dire("allume", { source: "resume" });
  assert.equal(m.regles.faits(a.etat()).etat, "ouverte");
});

test("courrier : refus, registre, et l'utilisateur qui ecrit a un equipier", async () => {
  const m = monterRegles();
  const p = m.ouvrir({ type: "principal" });
  const a = m.ouvrir({ type: "travail" });
  const e = m.ouvrir({ type: "equipier", parent: a.nom, role: "relire" });
  const envoyer = (qui, vers) => qui.dire("outil", { outil: "SendMessage", vers, debut: "x" });
  assert.equal(envoyer(e, a.nom), null);
  assert.match(envoyer(e, p.nom), /Destinataires permis : ton agent de travail/);
  assert.match(envoyer(e, "Agent d'Ella"), /ne peux pas écrire/);
  assert.equal(e.dire("outil", { outil: "SendMessage", vers: "main", debut: "x", sous_agent: true }), null);
  assert.equal(envoyer(a, e.nom), null);
  const envoi = { outil: "SendMessage", vers: e.nom, debut: "x" };
  assert.match(a.dire("outil", { ...envoi, reference: true, adresse_vers: "uds:/a/1.sock" }), /to = "uds:\/a\/1\.sock"/);
  assert.match(a.dire("outil", { ...envoi, adresse_vers: null }), /pas encore joignable/);
  await m.agents.eteindre(e.nom);
  assert.match(envoyer(a, e.nom), /éteint/);
  assert.deepEqual(m.regles.courrier.lister().map((l) => l.refuse), [false, true, true, false, true, true, true]);
  assert.equal(m.regles.courrier.lister({ agent: p.nom }).length, 1);
  assert.deepEqual(m.regles.courrier.lister({ depuis: "2100-01-01" }), []);
  await m.agents.rallumer(e.nom);
  m.dire("allume", { source: "resume" });
  m.dire("message", { auteur: a.nom, debut: "rien" });
  m.dire("message", { auteur: "utilisateur", debut: "Relis\naussi b" });
  await attendre(() => a.t.tape);
  assert.equal(a.t.tape, `[Berlioz] L'utilisateur a écrit à ${e.nom} : « Relis aussi b »`);
});

test("saisie prise : Berlioz ne tape rien, renonce et alerte", async () => {
  const m = monterRegles();
  const a = m.ouvrir({ type: "travail" });
  m.h.libre = false;
  assert.equal(await m.regles.prevenir(a.nom, "[Berlioz] x"), false);
  assert.equal(a.t.tape, "");
  assert.deepEqual(m.alertes(), ["message-non-remis"]);
  m.h.libre = true;
  assert.equal(await m.regles.prevenir(a.nom, "[Berlioz] y"), true);
  assert.equal(a.t.tape, "[Berlioz] y");
});
