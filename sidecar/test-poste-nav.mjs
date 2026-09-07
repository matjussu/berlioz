// VECTEUR test-poste-nav (Lot 3 POSTE DE TRAVAIL - navigateur connecte, 07/09).
//
// Porte deux garanties et le client HTTP fait main :
//   - CLIENT SSE (D2b) : `messagesDeSse` et le client sont rejoues sur des
//     FIXTURES REELLES capturees le 07/09 (@playwright/mcp 0.0.80). Le jour ou le
//     serveur change de cadre SSE ou de protocolVersion, ca ROUGIT ICI, pas en prod.
//   - G6 (levier poste-nav-extension-absente) : un geste nav sans extension rend la
//     RAISON, jamais un hang. Le vecteur asserte la LIVRAISON (extension connectee
//     -> le geste aboutit) ; sous le levier, le backend rend {ok:false} -> l'assertion
//     de livraison ROUGIT, avec le controle defensif "l'echec porte une raison".
//   - G7 (levier poste-nav-snapshot-vide, jumeau de G5) : finaliserSnapshotNav rend
//     l'instantane REEL, jamais vide sur une page chargee.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { messagesDeSse, creerClientMcpHttp } from "./src/poste/client-mcp-http.mjs";
import { creerBackendNavigateur } from "./src/poste/backend-navigateur.mjs";
import { finaliserSnapshotNav, bornerSnapshotNav, SNAPSHOT_MAX_CHARS_DEFAUT, VERBES_NAV, cibleGesteNav } from "./src/poste/geste.mjs";
import { OUTILS_POSTE, creerServeurPoste } from "./src/poste/serveur.mjs";

const FIXT = fileURLToPath(new URL("./test/fixtures/mcp-sse-2026-09-07/", import.meta.url));
const lireFixture = (nom) => fs.readFileSync(FIXT + nom, "utf8");

// Reponse HTTP factice (headers.get insensible a la casse), pour piloter le client
// sur une fixture SANS reseau.
function fauxRes(texte, status = 200, headers = {}) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { ok: status < 400, status, headers: { get: (k) => h.get(String(k).toLowerCase()) ?? null }, text: async () => texte };
}

// --- messagesDeSse sur les fixtures REELLES (D2b : cadre + protocolVersion) ---
{
  const init = messagesDeSse(lireFixture("initialize.body"));
  assert.equal(init.length, 1, "initialize.body : 1 message SSE");
  assert.equal(init[0].result.protocolVersion, "2025-06-18",
    "protocolVersion 2025-06-18 (fixture reelle 07/09 - rougit si le serveur change)");
  assert.equal(init[0].result.serverInfo.name, "Playwright", "serverInfo.name = Playwright");

  const tools = messagesDeSse(lireFixture("tools-list.body"));
  assert.equal(tools[0].result.tools.length, 24, "tools/list : 24 outils (fixture reelle)");
  const noms = tools[0].result.tools.map((t) => t.name);
  for (const n of ["browser_navigate", "browser_snapshot", "browser_take_screenshot",
                   "browser_click", "browser_type", "browser_press_key", "browser_tabs"]) {
    assert.ok(noms.includes(n), `outil browser mappe present : ${n}`);
  }
  // Schema mesure : click/type prennent `target` (PAS `ref`) ; screenshot exige `scale`.
  const click = tools[0].result.tools.find((t) => t.name === "browser_click");
  assert.ok(click.inputSchema.required.includes("target"), "browser_click requiert `target` (le ref), pas `ref`");
  const shot = tools[0].result.tools.find((t) => t.name === "browser_take_screenshot");
  assert.ok(shot.inputSchema.required.includes("scale"), "browser_take_screenshot requiert `scale`");

  const tabs = messagesDeSse(lireFixture("tabs-noext.body"));
  assert.equal(tabs[0].result.isError, true, "browser_tabs sans extension : isError");
  assert.ok(/Playwright Extension not found/.test(tabs[0].result.content[0].text),
    "erreur extension-absente presente dans la fixture (source de la raison G6)");
  console.log("OK client SSE : cadre + protocolVersion + schemas (fixtures reelles 07/09)");
}

// --- client round-trip sur fixture : initialise + un outil en erreur ---
{
  // initialise (Host localhost impose au serveur reel ; ici on sert la fixture)
  const fetchInit = async (_url, opts) => {
    const req = JSON.parse(opts.body);
    if (req.method === "notifications/initialized") return fauxRes("", 202);
    return fauxRes(lireFixture("initialize.body"), 200, { "content-type": "text/event-stream", "mcp-session-id": "sess-42" });
  };
  const c1 = creerClientMcpHttp({ baseUrl: "http://localhost:0", fetchImpl: fetchInit });
  const init = await c1.initialiser();
  assert.equal(init.ok, true, "client : initialise sur fixture");
  assert.equal(init.serverInfo.name, "Playwright", "client : serverInfo depuis la fixture");
  assert.equal(c1.sessionId(), "sess-42", "client : Mcp-Session-Id capture");

  // appelOutil sur la fixture tabs-noext : un OUTIL en erreur remonte une RAISON.
  const c2 = creerClientMcpHttp({ baseUrl: "http://localhost:0", fetchImpl: async () => fauxRes(lireFixture("tabs-noext.body"), 200, { "content-type": "text/event-stream" }) });
  const r = await c2.appelOutil("browser_tabs", { action: "list" });
  assert.equal(r.ok, false, "appelOutil : un outil isError rend ok:false");
  assert.ok(/Playwright Extension not found/.test(r.raison), "appelOutil : la raison porte le texte reel");
  console.log("OK client round-trip (initialize + isError sur fixtures)");
}

// --- backend : faux process + faux client (a sec, sans vrai Chrome) ---
function fauxSpawn() {
  const child = new EventEmitter();
  child.stderr = new PassThrough();
  child.exitCode = null;
  child.kill = () => {};
  return child;
}
function fauxClient({ connecte }) {
  return {
    async initialiser() { return { ok: true, serverInfo: { name: "FauxPlaywright" } }; },
    async appelOutil(name) {
      if (!connecte) return { ok: false, isError: true, raison: "### Error\nError: Playwright Extension not found ..." };
      if (name === "browser_snapshot") return { ok: true, texte: '- page "Exemple"\n  - link "Accueil" [ref=e1]' };
      if (name === "browser_take_screenshot") return { ok: true, image: { data: "iVBORw0KAAAA", mimeType: "image/png" } };
      if (name === "browser_tabs") return { ok: true, texte: "- 0: (current) Exemple" };
      return { ok: true, texte: `ok ${name}` };
    },
    sessionId: () => "faux",
  };
}

// --- G6 detection reelle : extension absente -> etat et geste rendent une RAISON
//     (ne rougit sous aucun levier : controle POSITIF de la porte G6). ---
{
  const absent = creerBackendNavigateur({ spawnFn: fauxSpawn, clientFactory: () => fauxClient({ connecte: false }), lireJeton: () => "faux-jeton", demarrageMs: 1500 });
  const e = await absent.etat();
  assert.equal(e.ok, false, "extension absente -> etat ok:false");
  assert.ok(typeof e.raison === "string" && /extension/i.test(e.raison), "etat dit pourquoi (extension)");
  const g = await absent.appel("nav_lire", {});
  assert.equal(g.ok, false, "geste sans extension -> echec explicite");
  assert.ok(g.raison && g.raison.length > 0, "echec EXPLICITE (raison), jamais un hang muet");
  console.log("OK G6 detection reelle (extension absente -> raison)");
}

// --- Jeton d'extension (lot 3bis) : sans jeton, poste_capacites NOMME le fichier
//     a poser (G6) ; avec jeton, on procede a la sonde live. lireJeton injectable :
//     le test ne depend pas du vrai ~/AgentDesk/poste-nav/extension-token. ---
{
  const sansJeton = creerBackendNavigateur({ spawnFn: fauxSpawn, clientFactory: () => fauxClient({ connecte: true }), lireJeton: () => null, demarrageMs: 1500 });
  const e = await sansJeton.etat();
  assert.equal(e.ok, false, "jeton absent -> etat ok:false (avant meme de spawner)");
  assert.ok(/jeton d'extension absent/.test(e.raison) && /extension-token/.test(e.raison), "G6 : la raison NOMME le fichier a poser");
  const avecJeton = creerBackendNavigateur({ spawnFn: fauxSpawn, clientFactory: () => fauxClient({ connecte: true }), lireJeton: () => "faux-jeton", demarrageMs: 1500 });
  assert.equal((await avecJeton.etat()).ok, true, "jeton present + extension connectee -> etat ok");
  console.log("OK jeton d'extension (G6 nomme le fichier absent)");
}

// --- Chemin de l'executable navigateur (lot 3bis) : en mode --extension le relais
//     OUVRE lui-meme un navigateur ; pour le Chrome WINDOWS de Matteo il faut lui
//     passer --executable-path <chrome.exe>. resoudreExecutable injectable : le test
//     ne depend pas d'un vrai chrome.exe sur ce poste. On CAPTURE les args du spawn. ---
{
  const spawnCapteur = (capt) => ({ args }) => { capt.args = args; return fauxSpawn(); };

  const cA = {};
  const avecExe = creerBackendNavigateur({
    spawnFn: spawnCapteur(cA), clientFactory: () => fauxClient({ connecte: true }),
    lireJeton: () => "faux-jeton", resoudreExecutable: () => "/mnt/c/faux/chrome.exe", demarrageMs: 1500,
  });
  await avecExe.appel("nav_onglets", { action: "list" });
  const i = cA.args.indexOf("--executable-path");
  assert.ok(i >= 0 && cA.args[i + 1] === "/mnt/c/faux/chrome.exe",
    "exe resolu -> --executable-path <chemin> passe au spawn (le relais ouvre CE navigateur)");

  const cB = {};
  const sansExe = creerBackendNavigateur({
    spawnFn: spawnCapteur(cB), clientFactory: () => fauxClient({ connecte: true }),
    lireJeton: () => "faux-jeton", resoudreExecutable: () => null, demarrageMs: 1500,
  });
  await sansExe.appel("nav_onglets", { action: "list" });
  assert.ok(!cB.args.includes("--executable-path"),
    "exe non resolu -> pas de --executable-path (playwright prend le Chrome local, comme l'e2e)");
  console.log("OK executable navigateur (--executable-path passe si resolu, absent sinon)");
}

// --- G6 LIVRAISON : extension connectee -> le geste ABOUTIT. FALSIFIE par
//     poste-nav-extension-absente (le backend court-circuite -> ok:false). ---
{
  const backend = creerBackendNavigateur({ spawnFn: fauxSpawn, clientFactory: () => fauxClient({ connecte: true }), demarrageMs: 1500 });
  const r = await backend.appel("nav_ouvrir", { url: "https://exemple.test" });
  // defensif : sous le levier l'echec doit porter une raison (jamais un mute/fantome)
  if (!r.ok) {
    assert.ok(typeof r.raison === "string" && r.raison.length > 0, "G6 : un echec nav porte une raison explicite");
  }
  assert.equal(r.ok, true,
    "G6 : un geste nav ABOUTIT quand l'extension est connectee (falsifie par poste-nav-extension-absente)");
  // capture : image remontee telle quelle
  const cap = await backend.appel("nav_capture", {});
  assert.equal(cap.ok, true, "capture aboutit");
  assert.ok(cap.image_b64 && cap.media_type, "capture rend image_b64 + media_type");
  console.log("OK G6 livraison (extension connectee -> geste aboutit)");
}

// --- G7 : instantane REEL, jamais vide sur page chargee. FALSIFIE par
//     poste-nav-snapshot-vide (finaliserSnapshotNav vide le texte). ---
{
  const plein = finaliserSnapshotNav({ ok: true, texte: '- page "X"\n  - link "A" [ref=e1]' });
  assert.ok(plein.texte.length > 0,
    "G7 : poste_nav_lire rend un instantane NON VIDE sur page chargee (falsifie par poste-nav-snapshot-vide)");
  // un echec du backend passe tel quel (raison preservee)
  const echec = finaliserSnapshotNav({ ok: false, raison: "navigateur non pret" });
  assert.equal(echec.ok, false, "un echec passe tel quel");
  assert.equal(echec.raison, "navigateur non pret", "raison preservee");
  console.log("OK G7 instantane non vide");
}

// --- G11 (lot6 Point 1) : un instantane plus long que la borne est TRONQUE et la
//     troncature est SIGNALEE (tronque + longueur_totale), jamais une coupe
//     silencieuse. FALSIFIE par poste-nav-borne-muette (coupe sans lever tronque). ---
{
  // Sous la borne : pas de troncature, longueur_totale renseignee quand meme.
  const court = bornerSnapshotNav({ ok: true, texte: '- page\n  - link [ref=e1]' }, { maxChars: 100 });
  assert.equal(court.tronque, false, "sous la borne : pas de troncature");
  assert.ok(court.longueur_totale > 0, "longueur_totale renseignee meme sans troncature");

  // Au-dela du defaut : instantane fabrique bien plus grand que 20000 (lignes de refs).
  const ligne = '  - listitem "element de contenu assez long pour peser dans l instantane" [ref=e999]\n';
  const longTexte = "- page\n" + ligne.repeat(6000); // ~ plusieurs centaines de milliers de chars
  const borne = bornerSnapshotNav({ ok: true, texte: longTexte });
  // Le bornage a TOUJOURS lieu (defaut 20000) - c'est le SIGNAL qui est en jeu ici.
  assert.ok(borne.texte.length <= SNAPSHOT_MAX_CHARS_DEFAUT, "borne : texte coupe sous le plafond par defaut");
  assert.equal(borne.longueur_totale, longTexte.length, "borne : longueur_totale = taille reelle avant coupe");
  // WITNESS G11 : au-dela de la borne, la troncature est SIGNALEE. Sous le levier
  // poste-nav-borne-muette, tronque reste faux (coupe silencieuse) -> ROUGIT ici.
  assert.equal(borne.tronque, true,
    "G11 : au-dela de la borne, tronque:true (falsifie par poste-nav-borne-muette : coupe silencieuse)");

  // Override max_chars : une borne plus petite tronque plus tot.
  const petite = bornerSnapshotNav({ ok: true, texte: longTexte }, { maxChars: 500 });
  assert.ok(petite.texte.length <= 500, "max_chars override applique");
  assert.equal(petite.tronque, true, "override : tronque signale");

  // Echec du backend : passe tel quel (raison preservee, pas de troncature fabriquee).
  const echec = bornerSnapshotNav({ ok: false, raison: "navigateur non pret" });
  assert.equal(echec.ok, false, "un echec passe tel quel");
  assert.equal(echec.raison, "navigateur non pret", "raison preservee");
  console.log("OK G11 borne nav_lire (troncature signalee, jamais silencieuse)");
}

// --- verbes + cibles + pre-approbation + serveur ---
{
  for (const n of ["nav_ouvrir", "nav_lire", "nav_capture", "nav_cliquer", "nav_saisir", "nav_touche", "nav_onglets"]) {
    assert.ok(VERBES_NAV.has(n), `verbe nav declare : ${n}`);
  }
  assert.equal(cibleGesteNav("nav_ouvrir", { url: "https://x.test" }), "https://x.test", "cible ouvrir = url");
  assert.ok(/ref=e5/.test(cibleGesteNav("nav_cliquer", { ref: "e5", element: "bouton" })), "cible cliquer porte le ref");
  for (const t of ["poste_nav_ouvrir", "poste_nav_lire", "poste_nav_cliquer", "poste_nav_saisir",
                   "poste_nav_touche", "poste_nav_onglets", "poste_nav_capture"]) {
    assert.ok(OUTILS_POSTE.includes(`mcp__poste__${t}`), `outil nav pre-approuve : ${t}`);
  }
  assert.equal(OUTILS_POSTE.length, 20, "20 outils poste pre-approuves (10 + 7 nav + 3 recette)");
  const srv = creerServeurPoste(async () => ({ ok: true, data: {} }));
  assert.ok(srv, "serveur cree avec les outils nav");
  console.log("OK verbes + cibles + pre-approbation + serveur");
}

console.log("\ntest-poste-nav : TOUT VERT");
