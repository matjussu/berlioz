// L'INTENDANCE : le journal de ce que l'agent a ecrit.
//
// SUITE A SEC : aucune session SDK, aucun agent. Ce fichier juge le JOURNAL et
// les etats qui s'en derivent, rien d'autre. Ce qu'un vrai agent fait de ces
// verbes est une autre garantie, et elle se paie en quota - elle ne peut pas
// etre rendue ici, et pretendre le contraire serait le mensonge habituel du
// transport simule.
//
// LA GARANTIE PROTEGEE : un import qui a touche de vrais fichiers et qui s'est
// casse en route ne peut pas se rendre comme un succes, ni comme un echec.
// C'est l'etat "partielle", et c'est le seul qui dise a l'utilisateur qu'il
// doit aller regarder.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  ouvrirOperation,
  noterEcriture,
  cloreOperation,
  lireOperation,
  listerOperations,
  operationEnCours,
  VERBES_INTENDANCE,
  consigneImport,
  consigneCreation,
  CLAUDE_MD_INTENDANT,
} from "./src/projects/intendance.mjs";

let echecs = 0;
const check = (ok, msg) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${msg}`);
  if (!ok) echecs++;
};

const neuf = () => fs.mkdtempSync(path.join(os.tmpdir(), "intendance-"));

console.log("\n--- A. Les quatre etats, et ils ne se confondent pas ---");

// A1 - en cours
{
  const ws = neuf();
  const id = ouvrirOperation(ws, { genre: "import", cible: "/x/projet" });
  check(lireOperation(ws, id).etat === "en-cours", "A1: ouverte et non close = EN COURS");
  check(operationEnCours(ws)?.id === id, "A1: l'operation en cours est retrouvable");
  fs.rmSync(ws, { recursive: true, force: true });
}

// A2 - faite
{
  const ws = neuf();
  const id = ouvrirOperation(ws, { genre: "import", cible: "/x/projet" });
  noterEcriture(ws, id, { verbe: "project.create", cible: "mon-projet", ok: true });
  noterEcriture(ws, id, { verbe: "project.chantier", cible: "revoir la CI", ok: true });
  cloreOperation(ws, id);
  const o = lireOperation(ws, id);
  check(o.etat === "faite" && o.reussies === 2 && o.echouees === 0, "A2: que des succes = FAITE");
  fs.rmSync(ws, { recursive: true, force: true });
}

// A3 - PARTIELLE : l'etat qui porte tout le lot
{
  const ws = neuf();
  const id = ouvrirOperation(ws, { genre: "import", cible: "/x/projet" });
  noterEcriture(ws, id, { verbe: "project.create", cible: "mon-projet", ok: true });
  noterEcriture(ws, id, { verbe: "project.decision", cible: "monorepo", ok: true });
  noterEcriture(ws, id, {
    verbe: "project.decision",
    cible: "choix du bundler",
    ok: false,
    detail: "fichier illisible",
  });
  cloreOperation(ws, id, { raison: "l'agent s'est arrete" });
  const o = lireOperation(ws, id);
  check(
    o.etat === "partielle",
    `A3: des succes ET des echecs = PARTIELLE (lu : ${o.etat}) - ni un succes, ni un echec`,
  );
  check(
    o.reussies === 2 && o.echouees === 1,
    `A3: le compte des deux cotes est rendu (${o.reussies} reussies, ${o.echouees} echouees)`,
  );
  check(
    o.ecritures.some((e) => !e.ok && e.detail === "fichier illisible"),
    "A3: l'echec est NOMME, avec son motif - sinon il faut aller lire le disque",
  );
  check(
    o.ecritures.filter((e) => e.ok).map((e) => e.cible).join(",") === "mon-projet,monorepo",
    "A3: ce qui a REELLEMENT ete ecrit est nomme, pas seulement compte",
  );
  fs.rmSync(ws, { recursive: true, force: true });
}

// A4 - vaine
{
  const ws = neuf();
  const id = ouvrirOperation(ws, { genre: "import", cible: "/x/vide" });
  noterEcriture(ws, id, { verbe: "project.create", cible: "x", ok: false, detail: "refus" });
  cloreOperation(ws, id);
  check(lireOperation(ws, id).etat === "vaine", "A4: aucune ecriture reussie = VAINE");
  fs.rmSync(ws, { recursive: true, force: true });
}

console.log("\n--- B. Ce que le journal doit refuser de faire ---");

// B1 - L'ETAT N'EST PAS DECLARABLE PAR L'APPELANT.
//
// C'est la garantie centrale. Si `cloreOperation` acceptait un etat, un
// appelant presse ecrirait "faite" par-dessus un journal qui porte trois
// echecs, et l'ecran mentirait avec l'autorite du moteur.
{
  const ws = neuf();
  const id = ouvrirOperation(ws, { genre: "import", cible: "/x" });
  noterEcriture(ws, id, { verbe: "project.create", cible: "a", ok: true });
  noterEcriture(ws, id, { verbe: "project.chantier", cible: "b", ok: false });
  // On tente de mentir par tous les canaux que l'API offre.
  cloreOperation(ws, id, { raison: "faite", etat: "faite", ok: true });
  const o = lireOperation(ws, id);
  check(
    o.etat === "partielle",
    `B1: un appelant NE PEUT PAS declarer l'etat (lu : ${o.etat}) - il se derive du journal`,
  );
  fs.rmSync(ws, { recursive: true, force: true });
}

// B2 - UNE OPERATION INTERROMPUE GARDE SA TRACE.
//
// Le journal est ecrit AU MOMENT de l'ecriture. Un journal ecrit a la fin ne
// survit pas a ce qu'il est cense documenter : c'est exactement le cas d'un
// import coupe par un arret du moteur.
{
  const ws = neuf();
  const id = ouvrirOperation(ws, { genre: "import", cible: "/x" });
  noterEcriture(ws, id, { verbe: "project.create", cible: "survivant", ok: true });
  // Pas de cloture : le moteur est mort ici.
  const o = lireOperation(ws, id);
  check(
    o.etat === "en-cours" && o.reussies === 1,
    "B2: sans cloture, ce qui avait deja ete ecrit est toujours la",
  );
  check(
    o.ecritures[0].cible === "survivant",
    "B2: et il est nomme - une reprise sait ce qui existe deja",
  );
  fs.rmSync(ws, { recursive: true, force: true });
}

// B3 - GARDE ANTI-DEGENERESCENCE.
//
// Une operation SANS AUCUNE ecriture ne doit jamais se rendre comme faite.
// C'est la forme degeneree classique : la preuve porte sur zero element et
// passe quand meme.
{
  const ws = neuf();
  const id = ouvrirOperation(ws, { genre: "import", cible: "/x" });
  cloreOperation(ws, id);
  const o = lireOperation(ws, id);
  check(
    o.etat === "vaine",
    `B3: zero ecriture ne peut pas etre un succes (lu : ${o.etat}) - une preuve sur zero element echoue`,
  );
  fs.rmSync(ws, { recursive: true, force: true });
}

// B4 - LE PERIMETRE DES VERBES EST FERME.
{
  check(
    VERBES_INTENDANCE.length === 3 &&
      !VERBES_INTENDANCE.some((v) => /agent\.|channel\.|mcp\.|asset/.test(v)),
    `B4: l'intendant ne peut appeler que des verbes de projet, PLUS d'attache d'asset depuis le chantier reflet-du-dossier (${VERBES_INTENDANCE.join(", ")})`,
  );
}

console.log("\n--- C. Les consignes disent ou s'arreter ---");

// La consigne la plus importante n'est pas ce que l'agent doit faire, c'est ce
// qu'il ne doit pas faire. Un import qui modifie sa source n'est plus un
// import, et un motif de decision fabrique est pire qu'un motif absent.
{
  const c = consigneImport("/home/x/projet");
  check(/N'ECRIS RIEN dans le dossier source/i.test(c), "C1: la consigne d'import interdit d'ecrire dans la source");
  check(c.includes("/home/x/projet"), "C1: la consigne nomme le dossier a importer");
  check(
    /projet_creer/.test(c) && /projet_chantier/.test(c) && /projet_decision/.test(c) && !/projet_asset/.test(c),
    "C1: la consigne nomme les trois outils (plus d'attache d'asset : le dossier est scanne) - un agent ne devine pas une API",
  );
  const cc = consigneCreation({ nom: "Berlioz", but: "piloter des agents", dossiers: ["/a"] });
  check(/Berlioz/.test(cc) && /piloter des agents/.test(cc) && /\/a/.test(cc), "C2: la consigne de creation porte nom, but et dossiers");
  check(
    /n'existe pas, dis-le au lieu de le creer en silence/i.test(cc),
    "C2: un dossier lie absent doit etre DIT, pas cree en silence",
  );
  // Les retours a la ligne du CLAUDE.md sont de la mise en forme, pas du
  // contenu : on normalise avant de chercher une phrase, sinon l'assertion
  // rougit le jour ou quelqu'un rehabille un paragraphe.
  const md = CLAUDE_MD_INTENDANT.replace(/\s+/g, " ");
  check(
    /ne modifies JAMAIS le dossier source/i.test(md),
    "C3: le CLAUDE.md de l'intendant porte l'interdiction, pas seulement la consigne du tour",
  );
  check(
    /une justification fabriquee est pire qu'une absence/i.test(md),
    "C3: et il interdit d'inventer un motif de decision",
  );
}

console.log("\n--- D. Le classement des operations ---");
{
  const ws = neuf();
  const a = ouvrirOperation(ws, { genre: "import", cible: "/a", maintenant: "2026-07-31T01:00:00.000Z" });
  const b = ouvrirOperation(ws, { genre: "creation", cible: "/b", maintenant: "2026-07-31T02:00:00.000Z" });
  cloreOperation(ws, a);
  cloreOperation(ws, b);
  const l = listerOperations(ws);
  check(l[0].id === b && l[1].id === a, "D1: la plus recente en tete, ordre derive de l'horodatage et non du disque");
  fs.rmSync(ws, { recursive: true, force: true });
}

console.log(
  echecs === 0 ? "\nVERIF COMPLETE : tout est vert" : `\nVERIF : ${echecs} echec(s)`,
);
process.exit(echecs === 0 ? 0 : 1);
