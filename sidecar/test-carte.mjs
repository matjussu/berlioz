// VECTEUR test-carte (Lot 1b CARTE DES CHEMINS, 07/09).
//
// G4 : la carte ne cite JAMAIS un outil que la session ne monte pas. Le test
// contient son propre TEMOIN POSITIF (avec le connecteur, la famille cite
// l'outil) et l'assertion FALSIFIABLE (sans le connecteur, la famille est
// indisponible et ne cite pas l'outil), cassee par
// ROSTER_SABOTAGE=carte-cite-outil-absent.
import assert from "node:assert/strict";
import { carteDesChemins, formaterCarte, FAMILLES } from "./src/poste/carte.mjs";

const WEB = { web: { ok: true }, windows: { ok: false }, navigateur: { ok: false } };
const trouve = (lignes, cle) => lignes.find((l) => l.cle === cle);

// --- structure : une ligne par famille, deterministe ---
{
  const l1 = carteDesChemins({ slug: "x", connecteurs: [], posteBackends: WEB });
  const l2 = carteDesChemins({ slug: "x", connecteurs: [], posteBackends: WEB });
  assert.equal(l1.length, FAMILLES.length, "une ligne par famille");
  assert.deepEqual(l1, l2, "deterministe : memes entrees, meme carte");
  console.log("OK structure/determinisme");
}

// --- web public : toujours disponible, cite les bons outils ---
{
  const lignes = carteDesChemins({ slug: "x", connecteurs: [], posteBackends: WEB });
  const web = trouve(lignes, "web-public");
  assert.equal(web.disponible, true);
  assert.ok(/WebSearch/.test(web.texte) && /WebFetch/.test(web.texte) && /poste_web_lire/.test(web.texte));
  console.log("OK web-public");
}

// --- paliers 2-3 non branches : indisponibles AVEC raison (jamais omis) ---
{
  const lignes = carteDesChemins({ slug: "x", connecteurs: [], posteBackends: WEB });
  const nav = trouve(lignes, "page-connectee");
  assert.equal(nav.disponible, false);
  assert.ok(/Lot 3/.test(nav.texte), "navigateur dit pourquoi (Lot 3)");
  const win = trouve(lignes, "fichier-commande");
  assert.equal(win.disponible, false);
  assert.ok(/Lot 2/.test(win.texte), "windows dit pourquoi (Lot 2)");
  // et NE citent PAS l'outil absent
  assert.ok(!/poste_nav_/.test(nav.texte), "G4 : nav absent ne cite pas poste_nav_*");
  assert.ok(!/poste_shell/.test(win.texte), "G4 : windows absent ne cite pas poste_shell");
  console.log("OK paliers non branches");
}

// --- TEMOIN POSITIF : avec le connecteur, la famille cite l'outil ---
{
  const lignes = carteDesChemins({ slug: "jarvis", connecteurs: ["gmail", "google-drive", "google-agenda"], posteBackends: WEB });
  const mails = trouve(lignes, "mails");
  assert.equal(mails.disponible, true, "avec gmail : mails disponible");
  assert.ok(/Gmail natif/.test(mails.texte), "avec gmail : cite Gmail natif");
  assert.ok(/navigateur/i.test(mails.texte), "rappelle de NE PAS utiliser le navigateur");
  const drive = trouve(lignes, "drive");
  assert.equal(drive.disponible, true);
  assert.ok(/Drive/.test(drive.texte));
  console.log("OK temoin positif (connecteur present)");
}

// --- G4 : SANS le connecteur, la famille est indisponible ET ne cite pas
//     l'outil. FALSIFIE par ROSTER_SABOTAGE=carte-cite-outil-absent. ---
{
  const lignes = carteDesChemins({ slug: "claudette", connecteurs: ["vercel"], posteBackends: WEB });
  const mails = trouve(lignes, "mails");
  assert.equal(mails.disponible, false,
    "G4 : sans le connecteur gmail, mails est indisponible (falsifie par carte-cite-outil-absent)");
  assert.ok(!/Gmail natif/.test(mails.texte),
    "G4 : sans le connecteur, la carte NE cite PAS l'outil");
  assert.ok(/non attribue/.test(mails.texte), "dit pourquoi : non attribue");
  console.log("OK G4 (connecteur absent -> pas d'outil cite)");
}

// --- G13 (lot6 Point 3) : en mode PROMPT, les lignes de paliers DEFERENT a
//     poste_capacites (etat live), ne figent PAS la disponibilite au montage, dans
//     les DEUX sens. Temoin positif + contre-controle (poste_capacites = pas prompt,
//     reflete le live). FALSIFIE par carte-prompt-live-fige. ---
{
  // Contexte prompt : windows/nav "montes" (ok=true), comme la carte de agent-child.
  const MONTE = { web: { ok: true }, windows: { ok: true }, navigateur: { ok: true } };
  const prompt = carteDesChemins({ slug: "jarvis", connecteurs: [], posteBackends: MONTE, pourPrompt: true });
  const nav = trouve(prompt, "page-connectee");
  const win = trouve(prompt, "fichier-commande");
  // Cite l'outil (monte) : G4 tient en prompt.
  assert.ok(/poste_nav_/.test(nav.texte), "prompt : cite l'outil monte (poste_nav_*)");
  // WITNESS G13 : DEFERE a poste_capacites, dit "ne te fie pas a un etat memorise".
  assert.ok(/poste_capacites/.test(nav.texte) && /ne te fie pas a un etat memorise/.test(nav.texte),
    "G13 : en prompt, la ligne palier defere a poste_capacites (falsifie par carte-prompt-live-fige)");
  assert.ok(/ne te fie pas a un etat memorise/.test(win.texte), "G13 : idem pour le palier fichier-commande");

  // CONTRE-CONTROLE : poste_capacites (pourPrompt:false) reflete le LIVE, PAS le
  //  deferral, dans les DEUX sens. Ces assertions restent VERTES sous le levier
  //  (elles ne sont pas en mode prompt) : le levier ne rougit QUE le witness.
  const capOk = carteDesChemins({ slug: "jarvis", connecteurs: [], posteBackends: MONTE, pourPrompt: false });
  const navOk = trouve(capOk, "page-connectee");
  assert.equal(navOk.disponible, true, "capacites live branche : disponible");
  assert.ok(!/ne te fie pas a un etat memorise/.test(navOk.texte), "capacites : pas le deferral du prompt (c'est le live)");
  const capOff = carteDesChemins({ slug: "jarvis", connecteurs: [], posteBackends: { web: { ok: true }, windows: { ok: false }, navigateur: { ok: false } }, pourPrompt: false });
  const navOff = trouve(capOff, "page-connectee");
  assert.equal(navOff.disponible, false, "capacites live non branche : indisponible (l'autre sens du live)");
  console.log("OK G13 deferral prompt vs live capacites");
}

// --- joindre Matteo : cite le canal telegram si l'agent l'a en pair ---
{
  const avecTg = carteDesChemins({ slug: "jarvis", connecteurs: [], peers: [{ slug: "tg:matteo" }], posteBackends: WEB });
  const m1 = trouve(avecTg, "message-matteo");
  assert.ok(/tg:matteo/.test(m1.texte), "avec canal tg : cite le canal");
  const sansTg = carteDesChemins({ slug: "claudette", connecteurs: [], peers: [{ slug: "jarvis" }], posteBackends: WEB });
  const m2 = trouve(sansTg, "message-matteo");
  assert.ok(/arbitrage_poser/.test(m2.texte), "sans canal tg : arbitrage_poser");
  assert.ok(!/tg:/.test(m2.texte), "sans canal tg : ne cite pas de canal tg");
  console.log("OK joindre Matteo");
}

// --- formaterCarte : texte lisible ---
{
  const txt = formaterCarte(carteDesChemins({ slug: "x", connecteurs: [], posteBackends: WEB }));
  assert.ok(/CARTE DES CHEMINS/.test(txt));
  assert.equal(txt.split("\n").length, FAMILLES.length + 1, "titre + une ligne par famille");
  console.log("OK formaterCarte");
}

console.log("\ntest-carte : TOUT VERT");
