// VECTEUR test-poste (Lot 1a POSTE DE TRAVAIL, 07/09).
//
// Porte G1 : un outil poste_* sans backend rend une RAISON explicite, jamais un
// timeout muet. Falsifie par ROSTER_SABOTAGE=poste-backend-absent (voir la CASE
// POSTE-G1 dans test-falsification.mjs).
//
// Structure : d'abord des assertions PURES independantes du levier (elles
// passent toujours) ; puis le bloc G1 - normalement le backend LIVRE le contenu,
// sous levier il rend {ok:false, raison} SANS toucher le reseau, et l'assertion
// de livraison ROUGIT. Le bloc verifie AUSSI, avant de rougir, que l'echec est
// explicite (raison presente) et sans tentative reseau : un vrai timeout muet ou
// un hang ferait rougir pour la BONNE raison (ou serait tue par le timeout de la
// suite), jamais passer.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { capacitesPoste } from "./src/poste/capacites.mjs";
import { htmlVersMarkdown, lireWeb } from "./src/poste/backend-web.mjs";
import { journaliserPoste, lireJournalPoste } from "./src/poste/journal.mjs";
import { OUTILS_POSTE, creerServeurPoste } from "./src/poste/serveur.mjs";

// --- capacites (pur, independant du levier) ---
{
  const caps = capacitesPoste({ web: { ok: true }, windows: { ok: false }, navigateur: { ok: false } });
  assert.equal(caps.length, 3, "trois paliers");
  const web = caps.find((c) => c.cle === "web");
  assert.equal(web.disponible, true, "web dispo quand backend ok");
  const win = caps.find((c) => c.cle === "windows");
  assert.equal(win.disponible, false, "windows indispo au Lot 1");
  assert.ok(/Lot 2/.test(win.raison), "windows dit pourquoi (Lot 2)");
  const nav = caps.find((c) => c.cle === "navigateur");
  assert.ok(/Lot 3/.test(nav.raison), "navigateur dit pourquoi (Lot 3)");
  // une raison explicite fournie par le superviseur remonte telle quelle
  const caps2 = capacitesPoste({ web: { ok: false, raison: "backend web absent (test)" } });
  assert.equal(caps2.find((c) => c.cle === "web").raison, "backend web absent (test)");
  console.log("OK capacites");
}

// --- htmlVersMarkdown (pur) ---
{
  const html = `<html><head><title>Titre &amp; Co</title><style>.x{}</style></head>` +
    `<body><h1>Chapitre</h1><p>Bonjour <a href="/lien">ici</a></p><ul><li>un</li><li>deux</li></ul>` +
    `<script>mechant()</script></body></html>`;
  const { titre, markdown } = htmlVersMarkdown(html);
  assert.equal(titre, "Titre & Co", "titre decode");
  assert.ok(markdown.includes("# Chapitre"), "h1 -> #");
  assert.ok(markdown.includes("[ici](/lien)"), "lien -> markdown");
  assert.ok(markdown.includes("- un") && markdown.includes("- deux"), "liste");
  assert.ok(!markdown.includes("mechant"), "script retire du rendu");
  assert.ok(!markdown.includes(".x{}"), "style retire du rendu");
  console.log("OK htmlVersMarkdown");
}

// --- journal (attribution imposee, round-trip, temp dir) ---
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-journal-"));
  try {
    journaliserPoste(dir, { slug: "jarvis", palier: "web", verbe: "web_lire", cible: "http://x.test", ok: true });
    journaliserPoste(dir, { slug: "jarvis", palier: "web", verbe: "web_lire", cible: "http://y.test", ok: false, detail: "HTTP 404" });
    const lu = lireJournalPoste(dir);
    assert.equal(lu.length, 2, "deux lignes");
    assert.equal(lu[0].slug, "jarvis", "slug impose consigne");
    assert.ok(lu[0].ts, "horodatage present");
    assert.equal(lu[1].ok, false, "echec consigne");
    assert.equal(lu[1].detail, "HTTP 404", "detail consigne");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("OK journal");
}

// --- serveur : outils exposes + noms pre-approuves ---
{
  for (const nom of ["mcp__poste__poste_capacites", "mcp__poste__poste_web_lire",
                     "mcp__poste__poste_fenetres", "mcp__poste__poste_arbre",
                     "mcp__poste__poste_fenetre_texte",
                     "mcp__poste__poste_saisir", "mcp__poste__poste_shell",
                     "mcp__poste__poste_capture", "mcp__poste__poste_lancer",
                     "mcp__poste__poste_invoquer"]) {
    assert.ok(OUTILS_POSTE.includes(nom), `outil pre-approuve attendu : ${nom}`);
  }
  assert.equal(OUTILS_POSTE.length, 20, "20 outils poste pre-approuves (Lots 1a + 2 + 2b + 3 nav + 5 recettes)");
  // creation ne doit pas jeter (mock appel jamais invoque ici)
  const srv = creerServeurPoste(async () => ({ ok: true, data: [] }));
  assert.ok(srv, "serveur cree");
  console.log("OK serveur/outils");
}

// --- G1 : livraison quand backend present ; raison explicite (pas de timeout
//     muet) quand absent. FALSIFIE par ROSTER_SABOTAGE=poste-backend-absent. ---
{
  let appelsReseau = 0;
  const mockFetch = async () => {
    appelsReseau++;
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      headers: new Map([["content-type", "text/html"]]),
      text: async () => "<title>Page</title><body><h1>Titre</h1><p>Bonjour le monde</p></body>",
    };
  };

  const r = await lireWeb("http://exemple.test/page", { fetchImpl: mockFetch });

  // G1 : un echec (backend absent, sous levier) est EXPLICITE, jamais un hang.
  if (!r.ok) {
    assert.ok(typeof r.raison === "string" && r.raison.length > 0,
      "G1 : un echec du poste porte une raison explicite");
    assert.equal(appelsReseau, 0,
      "G1 : backend absent -> aucune tentative reseau (pas de timeout muet)");
  }

  // GARANTIE DE LIVRAISON. Vraie quand le backend est present ; falsifiee par
  // poste-backend-absent, qui rend {ok:false} -> cette assertion ROUGIT.
  assert.equal(r.ok, true,
    "poste_web_lire doit LIVRER le contenu quand le backend est present (falsifie par poste-backend-absent)");
  assert.ok(r.markdown.includes("Bonjour le monde"), "le markdown porte le contenu de la page");
  assert.equal(appelsReseau, 1, "le backend a bien lu la page une fois");
  console.log("OK G1 livraison + echec explicite");
}

console.log("\ntest-poste : TOUT VERT");
