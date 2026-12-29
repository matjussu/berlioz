// Le service sans Claude Code : la porte, le programme de signal, le jeton, la vie d'un agent
// tenu par un faux harnais.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { Agents } from "../src/agents.mjs";
import { ouvrirFenetres } from "../src/fenetre.mjs";
import { ecrireJson, heure, jour, lieux, lireJson, preparerLieux } from "../src/fichiers.mjs";
import { gestesNotes } from "../src/notes.mjs";
import { ouvrirPorte, viderAttente } from "../src/porte.mjs";
import { gestesReglages } from "../src/reglages.mjs";

const SIGNAL = fileURLToPath(new URL("../bin/berlioz-signal.cjs", import.meta.url));
const neuf = () => { const l = lieux(fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-"))); preparerLieux(l); return l; };

function signaler(l, charge, { args = [], env = {} } = {}) {
  return new Promise((ok) => {
    const debut = Date.now();
    const p = spawn(process.execPath, [SIGNAL, ...args], {
      env: { PATH: process.env.PATH, BERLIOZ_PORTE: l.porte, BERLIOZ_ATTENTE: l.attente, BERLIOZ_AGENT: "a-1", BERLIOZ_LANCEMENT: "L", ...env },
    });
    let sortie = "";
    p.stdout.on("data", (d) => (sortie += d));
    p.on("close", (code) => ok({ code, sortie, ms: Date.now() - debut }));
    p.stdin.end(JSON.stringify(charge));
  });
}

test("berlioz-signal : transmet et rend la reponse du service", async () => {
  const l = neuf();
  const recus = [];
  const porte = await ouvrirPorte(l.porte, (e) => { recus.push(e); return { decision: "block", reason: "é" }; });
  const r = await signaler(l, { hook_event_name: "Stop", gros: "x".repeat(50_000) });
  porte.fermer();
  assert.deepEqual([r.code, JSON.parse(r.sortie)], [0, { decision: "block", reason: "é" }]);
  assert.equal(recus.length, 1);
  assert.deepEqual([recus[0].agent, recus[0].lancement, recus[0].genre, recus[0].charge.gros.length], ["a-1", "L", "signal", 4000]);
  assert.equal(fs.existsSync(l.attente), false);
});

test("berlioz-signal : service absent ou muet, l'agent passe et le signal attend", async () => {
  const l = neuf();
  const absent = await signaler(l, { n: 1 });
  const muet = net.createServer(() => {});
  await new Promise((ok) => muet.listen(l.porte, ok));
  const lent = await signaler(l, { n: 2 });
  muet.close();
  assert.deepEqual([absent.code, absent.sortie, lent.code, lent.sortie], [0, "", 0, ""]);
  assert.ok(lent.ms < 3000, `${lent.ms} ms`);
  assert.deepEqual(viderAttente(l.attente).map((e) => e.charge.n), [1, 2]);
  assert.deepEqual(viderAttente(l.attente), []);
});

test("ligne d'etat : celle de l'utilisateur s'affiche, service present ou non", async () => {
  const l = neuf();
  const env = { BERLIOZ_LIGNE_ETAT: "cat | tr a-z A-Z" };
  const r = await signaler(l, { modele: "opus" }, { args: ["ligne-etat"], env });
  assert.equal(r.sortie, '{"MODELE":"OPUS"}');
  assert.equal(fs.existsSync(l.attente), false);
});

// Un faux harnais : des terminaux qui ne font que retenir ce qu'on leur tape.
function fauxHarnais() {
  const h = { lances: [], ecouteurs: new Map(), jauge: () => null };
  const ouvrir = (mode) => (agent) => {
    let finir;
    const t = {
      pid: 999_999_999, vivant: true, tape: "", agent, mode,
      fin: new Promise((ok) => { finir = ok; }),
      surSortie: (f) => { t.dire = f; }, tampon: () => "TAMPON", tailler: () => {},
      frapper: (d) => { t.tape += d; },
      tuer: () => { t.vivant = false; finir({ code: 0, signal: 9 }); },
    };
    h.lances.push(t);
    return t;
  };
  h.lancer = ouvrir("lancer");
  h.reprendre = ouvrir("reprendre");
  h.signaux = (a, f) => { h.ecouteurs.set(a.nom, f); return () => {}; };
  h.recevoir = (nom, _, charge) => { h.ecouteurs.get(nom)(charge); return null; };
  h.ecrire = async (a, t) => { h.lances.at(-1).frapper(t); };
  h.eteindre = async () => { h.lances.at(-1).tuer(); };
  return h;
}

function monter(l = neuf()) {
  const h = fauxHarnais();
  const evenements = [];
  const agents = new Agents({ lieux: l, harnais: { "claude-code": h }, emettre: (e, p) => evenements.push([e, p]) });
  const dire = (signal, plus = {}, t = h.lances.at(-1)) =>
    agents.recevoir({ agent: t.agent.nom, lancement: t.agent.lancement, heure: Date.now(), genre: "signal", charge: { signal, ...plus } });
  return { l, h, agents, evenements, dire };
}

const attendre = async (f, ms = 3000) => {
  for (const t = Date.now(); Date.now() - t < ms; ) { if (f()) return; await new Promise((r) => setTimeout(r, 20)); }
  assert.fail("delai depasse");
};

test("mort sans signal : interrompu et alerte ; fermeture demandee : eteint sans alerte", async () => {
  const { l, h, agents, evenements, dire } = monter();
  const f = agents.ouvrir({ type: "travail" });
  assert.deepEqual([f.nom, f.etat, f.dossier], ["travail-1", "demarre", l.missions]);
  dire("allume", { source: "startup", session: "S1" });
  dire("message");
  assert.deepEqual([lireJson(l.agent("travail-1").fiche).etat, agents.fiche("travail-1").session], ["travaille", "S1"]);
  h.lances.at(-1).tuer();
  await attendre(() => agents.fiche("travail-1").etat === "interrompu");
  assert.equal(evenements.filter(([e]) => e === "alerte").length, 1);
  assert.equal((await agents.rallumer("travail-1")).etat, "demarre");
  assert.equal(h.lances.at(-1).mode, "reprendre");
  assert.equal((await agents.eteindre("travail-1")).etat, "eteint");
  assert.equal(evenements.filter(([e]) => e === "alerte").length, 1);
});

test("arret puis relance du service : l'agent allume revient, l'eteint reste eteint", async () => {
  const { l, h, agents, dire } = monter();
  agents.ouvrir({ type: "travail" });
  agents.ouvrir({ type: "travail" });
  await agents.eteindre("travail-2");
  dire("allume", { source: "startup", session: "S1" }, h.lances[0]);
  const arret = agents.arreter();
  dire("eteint", {}, h.lances[0]); // chacun signale sa fermeture en partant
  await arret;
  const b = monter(l);
  // Le dernier mot du programme precedent, sorti de la file d'attente, ne dit rien du nouveau.
  const reprise = b.agents.reprendreTous();
  await attendre(() => b.h.lances.length === 1);
  b.dire("allume", { source: "resume", session: "S1" });
  await reprise;
  b.dire("eteint", {}, h.lances[0]);
  assert.deepEqual(b.agents.lister().map((a) => [a.nom, a.etat, a.session]), [["travail-1", "libre", "S1"], ["travail-2", "eteint", null]]);
  assert.deepEqual(b.h.lances.map((t) => [t.mode, t.agent.session]), [["reprendre", "S1"]]);
  b.h.lances[0].tuer();
  await attendre(() => b.agents.fiche("travail-1").etat === "interrompu");
});

test("ecrire attend que l'agent soit pret et que sa permission soit repondue", async () => {
  const { h, agents, dire } = monter();
  agents.ouvrir({ type: "travail" });
  const envoi = agents.ecrire("travail-1", "salut");
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(h.lances[0].tape, "");
  dire("allume", { source: "startup" });
  dire("demande", { cle: "k", question: "P" });
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(h.lances[0].tape, "");
  dire("outil-fini", { cle: "k" });
  await envoi;
  assert.equal(h.lances[0].tape, "salut");
});

test("noms, equipiers et projets", () => {
  const { l, agents } = monter();
  assert.throws(() => agents.ouvrir({ type: "travail", projet: "mon Projet" }), /dossier_projets/);
  fs.mkdirSync(path.join(l.dossier, "p", "mon Projet"), { recursive: true });
  ecrireJson(l.reglages, { dossier_projets: path.join(l.dossier, "p") });
  assert.equal(agents.ouvrir({ type: "travail", projet: "mon Projet" }).nom, "mon-projet-1");
  const e = agents.ouvrir({ type: "equipier", parent: "mon-projet-1", role: "Vérif" });
  assert.deepEqual([e.nom, e.parent, e.projet], ["mon-projet-1.verif-1", "mon-projet-1", "mon Projet"]);
  for (const projet of ["../x", "/etc", "..", ".git"]) assert.throws(() => agents.ouvrir({ type: "travail", projet }), /sans chemin/);
  assert.throws(() => agents.ouvrir({ type: "equipier", parent: e.nom, role: "x" }), /n'est pas un agent de travail/);
  ecrireJson(l.reglages, { principal: { nom: "essai-principal", dossier: path.join(l.dossier, "p") } });
  const p = agents.ouvrir({ type: "principal" });
  assert.deepEqual([p.nom, p.dossier], ["essai-principal", path.join(l.dossier, "p")]);
  assert.throws(() => agents.ouvrir({ type: "principal" }), /existe déjà/);
});

test("fenetres : jeton exige, sorties aux seules fenetres attachees", async () => {
  const { h, agents } = monter();
  const jeton = "j".repeat(48);
  const f = await ouvrirFenetres({ port: 0, jeton, agents, etat: async () => ({ version: "t" }) });
  const brancher = (suffixe) => new Promise((ok) => {
    const ws = new WebSocket(`ws://127.0.0.1:${f.port}/${suffixe}`);
    ws.recus = [];
    ws.on("message", (m) => ws.recus.push(JSON.parse(m)));
    ws.on("open", () => ok(ws)).on("error", (e) => ok(e.message));
  });
  for (const s of ["", "?jeton=", `?jeton=${"k".repeat(48)}`, "?jeton=j"]) assert.match(await brancher(s), /401/, s);
  const [a, b] = [await brancher(`?jeton=${jeton}`), await brancher(`?jeton=${jeton}`)];
  agents.ouvrir({ type: "travail" });
  a.send(JSON.stringify({ id: 1, method: "terminal.attacher", params: { nom: "travail-1", colonnes: 80, lignes: 24 } }));
  a.send(JSON.stringify({ id: 2, method: "constructor" }));
  a.send("pas du json");
  await attendre(() => a.recus.length === 3);
  assert.deepEqual(a.recus[0], { id: 1, ok: true, result: { tampon: "TAMPON" } });
  assert.deepEqual([a.recus[1].ok, a.recus[2].ok, a.recus[2].id], [false, false, null]);
  h.lances[0].dire("sortie");
  f.emettre("terminal.sortie", { nom: "travail-1", donnees: "x" });
  f.emettre("agent.change", {});
  await attendre(() => a.recus.length === 5 && b.recus.length === 1);
  assert.deepEqual([a.recus[3].params.donnees, b.recus[0].event], ["x", "agent.change"]);
  f.fermer();
});

test("activite : annoncee, rendue sur dix minutes, relue apres un redemarrage", () => {
  const { l, agents, evenements, dire } = monter();
  agents.ouvrir({ type: "travail" });
  const il_y_a = (min) => new Date(Date.now() - min * 60_000);
  fs.appendFileSync(path.join(l.signaux, `${jour()}.jsonl`), JSON.stringify({ heure: heure(il_y_a(11)), agent: "travail-1", signal: "outil", sens: "ecriture" }) + "\n");
  dire("outil", { outil: "Read", sens: "lecture" });
  const [, geste] = evenements.find(([e]) => e === "agent.activite");
  assert.deepEqual([geste.nom, geste.sens], ["travail-1", "lecture"]);
  const attendu = [{ heure: geste.heure, sens: "lecture" }];
  assert.deepEqual(agents.lister()[0].activite, attendu);
  assert.deepEqual(monter(l).agents.lister()[0].activite, attendu);
});

test("notes : ajoutees, cochees, retirees, gardees sur disque", () => {
  const l = neuf();
  const evenements = [];
  const g = gestesNotes(l, (e, p) => evenements.push([e, p.notes.length]));
  assert.deepEqual(g["notes.lister"](), []);
  const [n] = g["notes.ajouter"]({ texte: " Rappeler Ella " });
  assert.deepEqual([n.texte, n.fait], ["Rappeler Ella", false]);
  assert.equal(g["notes.cocher"]({ id: n.id })[0].fait, true);
  assert.equal(gestesNotes(l)["notes.lister"]()[0].fait, true);
  assert.throws(() => g["notes.retirer"]({ id: "x" }), /inconnue/);
  assert.throws(() => g["notes.ajouter"]({ texte: "  " }), /vide/);
  assert.deepEqual(g["notes.retirer"]({ id: n.id }), []);
  assert.deepEqual(evenements, [["notes.change", 1], ["notes.change", 1], ["notes.change", 0]]);
});

test("reglages : une cle a la fois, valeurs controlees", () => {
  const l = neuf();
  const g = gestesReglages(l);
  assert.deepEqual(g["reglages.lire"](), { dossier_projets: null, principal: null, liens: [] });
  g["reglages.ecrire"]({ dossier_projets: l.dossier, apparence: { theme: "nuit" } });
  const liens = [{ nom: "Clairière", url: "https://clairiere.eu" }];
  assert.deepEqual(g["reglages.ecrire"]({ liens }), { dossier_projets: l.dossier, principal: null, liens, apparence: { theme: "nuit" } });
  for (const faux of [
    { liens: [{ nom: "x", url: "javascript:alert(1)" }] }, { liens: "x" }, { dossier_projets: "projets" },
    { dossier_projets: "/absent/nulle/part" }, { principal: { nom: "../x" } }, { principal: { nom: "a.b" } },
  ]) assert.throws(() => g["reglages.ecrire"](faux), undefined, JSON.stringify(faux));
  assert.deepEqual(g["reglages.lire"]().liens, liens);
});
