// Une image collee dans la fenetre : ce que Berlioz accepte, ou il la range, quand il l'efface.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import WebSocket from "ws";
import { attendre, monter, neuf } from "./faux.mjs";
import { ouvrirFenetres } from "../src/fenetre.mjs";
import { ClaudeCode, imagesPosees } from "../src/harnais/claude-code.mjs";
import { COLLEE_MAX, GARDEE_MS, effacerVieilles, gestesImages } from "../src/images.mjs";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

function pret() {
  const m = monter();
  const { nom } = m.agents.ouvrir({ type: "travail", nom_affiche: "Rapport" });
  m.colles = [];
  Object.assign(m.h, { saisieOuverte: () => m.h.ouverte ?? true, coller: async (a, chemin) => { m.colles.push([a.nom, chemin]); return m.h.prise ?? true; } });
  const coller = gestesImages({ lieux: m.l, agents: m.agents })["image.coller"];
  const { images } = m.l.agent(nom);
  return { ...m, nom, images, coller: (octets, plus) => coller({ nom, base64: octets.toString("base64"), ...plus }), rangees: () => (fs.existsSync(images) ? fs.readdirSync(images) : []) };
}

test("image collee : rangee chez l'agent, lisible par l'utilisateur seul, son chemin pose dans la saisie", async () => {
  const m = pret();
  m.dire("allume", { source: "startup" });
  const { chemin } = await m.coller(PNG);
  assert.deepEqual(m.colles, [[m.nom, chemin]]);
  assert.match(path.relative(m.images, chemin), /^\d{4}-\d\d-\d\d-\d{6}-[0-9a-f]{8}\.png$/);
  assert.ok(fs.readFileSync(chemin).equals(PNG));
  assert.deepEqual([chemin, m.images].map((f) => fs.statSync(f).mode & 0o777), [0o600, 0o700]);
  // Le type vient du contenu : c'est lui qui fait l'extension.
  for (const [tete, extension] of [["\xff\xd8\xff\xe0", "jpg"], ["GIF89a", "gif"], ["RIFF\0\0\0\0WEBPVP8 ", "webp"]]) {
    assert.equal(path.extname((await m.coller(Buffer.from(tete, "latin1"))).chemin), `.${extension}`);
  }
  // Un brouillon, un agent qui travaille ou qui a pose une question : l'utilisateur ecrit, l'image va avec.
  m.dire("message", { auteur: "utilisateur" });
  await m.coller(PNG);
});

test("image collee : refusee en clair, et rien n'est ecrit", async () => {
  const m = pret();
  const refus = (motif, octets = PNG, plus = {}) => assert.rejects(m.coller(octets, plus), motif);
  await refus(/^Error: Rapport hasn't finished starting/);
  m.dire("allume", { source: "startup" });
  await refus(/only takes PNG, JPEG, GIF and WebP/, Buffer.from("BM6x"));
  await refus(/only takes PNG, JPEG, GIF and WebP/, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"));
  await refus(/too big: Berlioz takes up to 10 MB/, Buffer.concat([PNG, Buffer.alloc(COLLEE_MAX)]));
  for (const base64 of [undefined, "", 3]) await refus(/didn't understand this window/, PNG, { base64 });
  await refus(/no agent called \.\.\/x/, PNG, { nom: "../x" });
  m.h.ouverte = false;
  await refus(/^Error: A question or a menu is open in the terminal of Rapport/);
  m.h.ouverte = true;
  m.dire("demande", { question: "Permission needed", appel: "t1" });
  await refus(/^Error: A question or a menu is open in the terminal of Rapport/);
  await m.agents.eteindre(m.nom);
  await refus(/^Error: Rapport is off\. Turn it on first\.$/);
  assert.deepEqual([m.rangees(), m.colles], [[], []]);
});

test("image collee : pas prise par Claude Code, l'erreur le dit ; jamais melee a un message de Berlioz", async () => {
  const m = pret();
  m.dire("allume", { source: "startup" });
  m.h.prise = false;
  await assert.rejects(m.coller(PNG), /couldn't read this image/);
  // Pendant que l'image se pose, un message suivi d'Entree l'enverrait a la place de l'utilisateur.
  let poser;
  m.h.coller = () => new Promise((ok) => { poser = ok; });
  const t = m.h.lances[0];
  const image = m.coller(PNG);
  await attendre(() => poser);
  const message = m.agents.ecrire(m.nom, "bonjour");
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(t.tape, "");
  poser(true);
  await Promise.all([image, message]);
  assert.equal(t.tape, "bonjour");
});

test("images : effacees apres une semaine, et seulement celles que Berlioz a rangees", () => {
  const l = neuf();
  const { images } = l.agent("a-1");
  fs.mkdirSync(images, { recursive: true });
  const poser = (nom, age) => { const f = path.join(images, nom); fs.writeFileSync(f, "x"); fs.utimesSync(f, new Date(Date.now() - age), new Date(Date.now() - age)); };
  poser("2026-12-20-101112-0123abcd.png", GARDEE_MS + 60_000);
  poser("2026-12-28-101112-0123abcd.png", GARDEE_MS - 60_000);
  poser("a-garder.png", 10 * GARDEE_MS);
  fs.mkdirSync(l.agent("sans-image").dossier);
  effacerVieilles(l);
  assert.deepEqual(fs.readdirSync(images).sort(), ["2026-12-28-101112-0123abcd.png", "a-garder.png"]);
});

test("image collee : la plus grande acceptee passe par la porte de la fenetre", async () => {
  const m = pret();
  m.dire("allume", { source: "startup" });
  const jeton = "j".repeat(48);
  const f = await ouvrirFenetres({ port: 0, jeton, agents: m.agents, etat: () => ({}), plus: gestesImages({ lieux: m.l, agents: m.agents }) });
  const ws = new WebSocket(`ws://127.0.0.1:${f.port}/?jeton=${jeton}`);
  await new Promise((ok, non) => ws.on("open", ok).on("error", non));
  const recu = new Promise((ok) => ws.on("message", (x) => ok(JSON.parse(x))).on("close", (code) => ok({ ferme: code })));
  const octets = Buffer.concat([PNG, Buffer.alloc(COLLEE_MAX - PNG.length)]);
  ws.send(JSON.stringify({ id: 1, method: "image.coller", params: { nom: m.nom, base64: octets.toString("base64") } }));
  const r = await recu;
  f.fermer();
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  assert.equal(fs.statSync(r.result.chemin).size, COLLEE_MAX);
});

// Un faux Claude Code qui prend l'image, ou laisse son chemin en texte.
async function face(prendre, depart = "") {
  const l = neuf();
  const F = "─".repeat(60);
  let contenu = depart;
  const tape = [];
  const cc = new ClaudeCode({ lieux: l, env: { BERLIOZ_CLAUDE: process.execPath }, ouvrirTerminal: () => {
    const t = {
      pid: 1, vivant: true, fin: new Promise(() => {}),
      ecran: () => ({ curseur: { x: 2, y: 1 }, lignes: [`${F}`, `❯ ${contenu}`, F].map((x) => ({ texte: x, vif: x })) }),
      frapper: (d) => { tape.push(d); setTimeout(() => { contenu += prendre(d); if (prendre.mort) t.vivant = false; }, 100); },
    };
    return t;
  } });
  const agent = { nom: "a-1", dossier: l.dossier, lancement: "x" };
  fs.mkdirSync(l.agent(agent.nom).dossier, { recursive: true });
  cc.lancer(agent);
  assert.equal(cc.saisieOuverte(agent), true);
  return { tape, prise: await cc.coller(agent, "/un dossier/x.png") };
}

test("collage : d'un seul tenant, et reussi quand une image de plus se montre", async () => {
  const colle = ["\x1b[200~/un dossier/x.png\x1b[201~"];
  assert.deepEqual(await face(() => "[Image #1]"), { tape: colle, prise: true });
  assert.deepEqual(await face(() => " [Image #2]", "Regarde [Image #1]"), { tape: colle, prise: true });
  // Le programme s'arrete sans l'avoir prise, avec deja une image dans la saisie : ce n'est pas la notre.
  assert.deepEqual(await face(Object.assign(() => "/un dossier/x.png", { mort: true }), "[Image #1]"), { tape: colle, prise: false });
  assert.equal(imagesPosees({ curseur: { x: 1, y: 0 }, lignes: [{ texte: " ❯ 1. Yes", vif: " ❯ 1. Yes" }] }), null);
});
