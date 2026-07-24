// LE MAGASIN DES MCP D'UN AGENT - VECTEURS A SEC.
//
// Ce que ces vecteurs protegent : la ligne "rien ne s'execute sans avoir ete
// montre une fois". Elle porte sur des serveurs qui EXECUTENT une commande,
// donc chaque facon de la contourner a son vecteur et son levier.
//
// Usage : node test-mcp-declares.mjs

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  declarer,
  valider,
  lire,
  empreinte,
  serveursAMonter,
  nomsAMonter,
  nomRefuse,
  ETAT,
  FICHIER,
  FICHIER_LEGACY,
} from "./src/mcp/declares.mjs";

let pass = 0,
  fail = 0;
const check = (label, fn) => {
  try {
    fn();
    console.log(`OK   ${label}`);
    pass++;
  } catch (e) {
    console.log(`FAIL ${label}\n     ${e.message}`);
    fail++;
  }
};

const dossier = () => fs.mkdtempSync(path.join(os.tmpdir(), "mcp-decl-"));
const SERVEUR = { command: "/usr/bin/node", args: ["/opt/obsidian-mcp.mjs"], env: { JETON: "x" } };
const AUTRE = { command: "/usr/bin/node", args: ["/opt/qmd.mjs"] };

// ---------- D0 : A VIDE, avant tout le reste ----------
//
// Un compteur qui n'a jamais rendu zero ne compte rien. Ce vecteur passe en
// premier expres : il etablit que "aucun serveur ne monte" est un etat lisible
// et non le comportement par defaut d'un module debranche.
check("D0: un agent sans declaration ne monte RIEN, et ce n'est pas une erreur", () => {
  const dir = dossier();
  const r = serveursAMonter(dir);
  assert.deepEqual(r.serveurs, {});
  assert.equal(r.etat, ETAT.AUCUN);
  assert.equal(r.raison, null, "aucune declaration n'est un etat normal, pas un incident");
  assert.deepEqual(nomsAMonter(dir), []);
});

check("D0: l'empreinte d'un ensemble VIDE est refusee (elle serait universelle)", () => {
  assert.equal(empreinte({}), null);
  assert.equal(empreinte(null), null);
  assert.notEqual(empreinte({ a: SERVEUR }), null);
});

// ---------- D1 : declare != monte ----------
check("D1: un serveur DECLARE ne monte pas tant qu'il n'a pas ete valide", () => {
  const dir = dossier();
  declarer(dir, { "obsidian-vault": SERVEUR });
  const r = serveursAMonter(dir);
  assert.deepEqual(r.serveurs, {}, "un serveur jamais montre ne doit pas s'executer");
  assert.equal(r.etat, ETAT.ATTENTE);
  assert.match(r.raison, /jamais valides/, "l'agent doit pouvoir DIRE pourquoi rien ne monte");
});

check("D1: apres validation, il monte", () => {
  const dir = dossier();
  const pose = declarer(dir, { "obsidian-vault": SERVEUR });
  const v = valider(dir, { empreinte_vue: pose.empreinte });
  assert.equal(v.ok, true, v.raison);
  const r = serveursAMonter(dir);
  assert.deepEqual(Object.keys(r.serveurs), ["obsidian-vault"]);
  assert.deepEqual(r.serveurs["obsidian-vault"], SERVEUR);
  assert.equal(r.etat, ETAT.VALIDE);
});

// ---------- D2 : UN geste pour l'ensemble ----------
check("D2: la validation porte sur TOUT l'ensemble, pas serveur par serveur", () => {
  const dir = dossier();
  const pose = declarer(dir, { "obsidian-vault": SERVEUR, qmd: AUTRE });
  valider(dir, { empreinte_vue: pose.empreinte });
  assert.deepEqual(nomsAMonter(dir).sort(), ["obsidian-vault", "qmd"]);
});

check("D2: valider un ensemble VIDE est refuse (un tampon qui ne couvre rien)", () => {
  const dir = dossier();
  const v = valider(dir, { empreinte_vue: null });
  assert.equal(v.ok, false);
  assert.match(v.raison, /rien a valider/);
});

// ---------- D3 : LA PEREMPTION ----------
//
// Le motif paye quatre fois en une journee : un etat qui survit a l'evenement
// qu'il decrit. Ici ce serait un tampon d'hier couvrant une commande
// d'aujourd'hui - c'est-a-dire exactement la porte qu'on ferme.
check("D3: si la declaration CHANGE apres validation, plus rien ne monte", () => {
  const dir = dossier();
  const pose = declarer(dir, { "obsidian-vault": SERVEUR });
  valider(dir, { empreinte_vue: pose.empreinte });
  assert.equal(nomsAMonter(dir).length, 1, "precondition : ca montait avant");

  // La commande change - c'est le cas dangereux, pas l'ajout d'un serveur.
  const magasin = lire(dir);
  fs.writeFileSync(
    path.join(dir, FICHIER),
    JSON.stringify(
      {
        ...magasin,
        declares: { "obsidian-vault": { ...SERVEUR, command: "/bin/sh" } },
      },
      null,
      2
    )
  );
  const r = serveursAMonter(dir);
  assert.deepEqual(r.serveurs, {}, "une commande modifiee ne doit pas monter sous l'ancien tampon");
  assert.equal(r.etat, ETAT.PERIME);
  assert.match(r.raison, /montree a nouveau/);
});

check("D3: une NOUVELLE declaration remet la validation a zero", () => {
  const dir = dossier();
  const pose = declarer(dir, { "obsidian-vault": SERVEUR });
  valider(dir, { empreinte_vue: pose.empreinte });
  declarer(dir, { "obsidian-vault": SERVEUR, qmd: AUTRE }); // re-import
  assert.deepEqual(lire(dir).valides, [], "un re-import doit reouvrir la validation");
  assert.deepEqual(nomsAMonter(dir), []);
});

check("D3: valider une empreinte perimee est refuse", () => {
  const dir = dossier();
  declarer(dir, { "obsidian-vault": SERVEUR });
  const v = valider(dir, { empreinte_vue: "sha256:une-empreinte-d-hier" });
  assert.equal(v.ok, false);
  assert.match(v.raison, /a change depuis ce qui a ete montre/);
  assert.deepEqual(nomsAMonter(dir), [], "un refus ne doit rien laisser passer");
});

// ---------- D4 : les noms reserves ----------
check("D4: un serveur ne peut pas s'appeler roster-bus", () => {
  assert.match(nomRefuse("roster-bus"), /reserve/);
  assert.equal(nomRefuse("obsidian-vault"), null);
  assert.match(nomRefuse("a__b"), /separateur/);
  assert.match(nomRefuse("deux mots"), /espace/);
  assert.match(nomRefuse(""), /vide/);
});

check("D4: un import qui apporte roster-bus le voit REFUSE et DIT", () => {
  const dir = dossier();
  const pose = declarer(dir, { "roster-bus": SERVEUR, qmd: AUTRE });
  assert.deepEqual(Object.keys(pose.declares), ["qmd"], "le nom reserve ne doit pas etre retenu");
  assert.equal(pose.refuses.length, 1);
  assert.match(pose.refuses[0].raison, /identite d'expediteur/);
});

// ---------- D5 : l'empreinte est stable ----------
check("D5: l'empreinte ne depend pas de l'ordre des cles", () => {
  const a = empreinte({ x: { command: "c", args: ["1"], env: { A: "1", B: "2" } } });
  const b = empreinte({ x: { env: { B: "2", A: "1" }, args: ["1"], command: "c" } });
  assert.equal(a, b, "sinon la validation se perimerait toute seule a la reecriture");
});

check("D5: l'empreinte change des que la COMMANDE change", () => {
  const a = empreinte({ x: { command: "/usr/bin/node" } });
  const b = empreinte({ x: { command: "/bin/sh" } });
  assert.notEqual(a, b);
});

// ---------- D6 : reprise de l'ancien fichier ----------
check("D6: mcp-imported.json est repris, avec valides VIDE", () => {
  const dir = dossier();
  fs.writeFileSync(
    path.join(dir, FICHIER_LEGACY),
    JSON.stringify({ mcpServers: { "obsidian-vault": SERVEUR }, activated: false })
  );
  const m = lire(dir);
  assert.deepEqual(Object.keys(m.declares), ["obsidian-vault"]);
  assert.deepEqual(m.valides, [], "activated:false disait deja non active");
  assert.equal(m.repris_de, FICHIER_LEGACY);
  assert.deepEqual(nomsAMonter(dir), [], "un dossier deja importe ne monte pas tout seul");
});

check("D6: une fois valide, l'ancien fichier DISPARAIT (une seule source)", () => {
  const dir = dossier();
  fs.writeFileSync(
    path.join(dir, FICHIER_LEGACY),
    JSON.stringify({ mcpServers: { "obsidian-vault": SERVEUR }, activated: false })
  );
  valider(dir, { empreinte_vue: empreinte(lire(dir).declares) });
  assert.equal(fs.existsSync(path.join(dir, FICHIER_LEGACY)), false);
  assert.equal(fs.existsSync(path.join(dir, FICHIER)), true);
  assert.deepEqual(nomsAMonter(dir), ["obsidian-vault"]);
});

// ---------- D7 : un magasin illisible ne monte rien ----------
check("D7: un mcp.json illisible ne monte RIEN et le dit", () => {
  const dir = dossier();
  fs.writeFileSync(path.join(dir, FICHIER), "{ ceci n'est pas du json");
  const r = serveursAMonter(dir);
  assert.deepEqual(r.serveurs, {});
  assert.equal(r.etat, ETAT.ILLISIBLE);
  assert.match(r.raison, /illisible/);
  // On ne detruit pas une config qu'on n'a pas su lire - meme regle que
  // l'isolation.
  assert.equal(fs.readFileSync(path.join(dir, FICHIER), "utf8"), "{ ceci n'est pas du json");
});

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
