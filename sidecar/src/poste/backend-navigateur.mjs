// POSTE DE TRAVAIL - backend NAVIGATEUR (paliers 2-3, Lot 3, 07/09), cote superviseur.
//
// Detient le Playwright MCP (mode --extension, transport HTTP) en processus LONGUE
// VIE, lance par le superviseur - MEMES REGLES que le pont Python (pont-windows.mjs) :
// paresseux (rien lance tant qu'aucun geste nav), relance sur mort, timeout sur
// chaque appel (jamais un hang), raison explicite. Le superviseur en est CLIENT
// MCP via client-mcp-http.mjs (HTTP fait main, ZERO dep cliente).
//
// Topologie mesuree 07/09 (client-mcp-http + conception) : stdio --extension
// n'ouvre AUCUN port et cherche un Chrome local (mesure : "Playwright Extension
// not found in ~/.config/google-chrome") ; il faut donc --port pour qu'une
// extension DISTANTE (le Chrome Windows de Matteo) joigne le serveur. Bind
// 127.0.0.1 D'ABORD (decision Jarvis 07/09) : le Chrome de Matteo joint le relais
// par localhost comme berlioz.exe joint 8790, sans exposer le pilotage du Chrome
// au-dela de la machine. 0.0.0.0 + --allowed-hosts seulement si l'e2e l'impose.
//
// G6 : un geste nav sans extension connectee rend la RAISON, jamais un timeout
// muet (browser_tabs sans extension rend une ERREUR D'OUTIL explicite, mesure
// 07/09 : "Playwright Extension not found..."). Levier poste-nav-extension-absente.
// G7 : voir finaliserSnapshotNav (geste.mjs), applique par le superviseur.
//
// FALSIFIABLE A SEC : `spawnFn` et `clientFactory` injectables (faux process +
// faux client) permettent de tester G6 sans un vrai Chrome ni un vrai serveur.

import { spawn as nodeSpawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { creerClientMcpHttp } from "./client-mcp-http.mjs";
import { sabotaged } from "../sabotage.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// bin: {"playwright-mcp":"cli.js"} (mesure 07/09). On lance `node cli.js` plutot
// que le .bin (independant du bit d'execution / du shebang).
export const CLI_PLAYWRIGHT_MCP = path.join(__dirname, "..", "..", "node_modules", "@playwright", "mcp", "cli.js");

// JETON D'APPAIRAGE de l'extension (lot 3bis, 07/09). L'extension "Playwright
// Extension" dans le Chrome de Matteo affiche un jeton d'appairage. Il est range
// HORS depot, mode 600, a WORKSPACE/poste-nav/extension-token (WORKSPACE =
// ROSTER_WORKSPACE || ~/AgentDesk). playwright-core le lit dans
// process.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN (mesure 07/09, coreBundle.js :
// `const token = process.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN; if (token)
// url.searchParams.set("token", token)`) et l'ajoute a l'URL de relais que joint
// l'extension. SECRET : le backend le passe en env du process MCP et le REDACTE des
// logs ; jamais dans le depot, jamais dans un message, jamais affiche.
export function cheminJetonExtension() {
  const ws = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
  return path.join(ws, "poste-nav", "extension-token");
}
/** Lit le jeton (trim) ou null si absent/illisible. Ne jette jamais, ne logue jamais. */
export function lireJetonExtension() {
  try {
    const p = cheminJetonExtension();
    if (!fs.existsSync(p)) return null;
    const t = fs.readFileSync(p, "utf8").trim();
    return t || null;
  } catch { return null; }
}

// EXECUTABLE du navigateur a ouvrir (lot 3bis, 07/09). En mode --extension, le
// relais Playwright OUVRE LUI-MEME un navigateur sur la page connect.html - c'est
// CE navigateur dont l'extension joint le relais (mesure 07/09, playwright-core
// coreBundle.js ~73064 : `spawn(executablePath, [href], { detached, ... })`). Sans
// executablePath, playwright prend le Chrome LOCAL (registry.findExecutable) : le
// Chrome Linux du moteur, PAS celui de Matteo - c'est pourquoi mon e2e a marche
// (mon Chrome Linux) mais la recette de Matteo exige SON Chrome Windows. On passe
// donc l'exe Windows : l'interop WSL spawne le .exe avec l'URL en argument, Windows
// Chrome s'ouvre sur connect.html dans son profil par defaut (celui de Matteo, avec
// l'extension appairee) et joint ws://localhost:<relais> (Windows->WSL, S2).
// playwright-core lit ce chemin dans cliOptions.executablePath (flag
// --executable-path) OU PLAYWRIGHT_MCP_EXECUTABLE_PATH (mesure 07/09, coreBundle.js
// resolveExtensionOptions). NON secret (contrairement au jeton) -> passe en argv,
// visible en `ps` et debuggable.
export const CHROME_WINDOWS_DEFAUT = "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe";
export function cheminChromeConfigure() {
  const ws = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
  return path.join(ws, "poste-nav", "chrome-path");
}
/**
 * Resout l'executable du navigateur a ouvrir, ou null (= Chrome local du moteur) :
 *   1) WORKSPACE/poste-nav/chrome-path (une ligne = le chemin) s'il existe ;
 *   2) sinon le Chrome Windows au chemin standard S'IL est present sur ce poste ;
 *   3) sinon null (playwright prend le Chrome local, comme l'e2e sous Linux).
 * Ne jette jamais. Le defaut est GARDE par un existsSync : on ne passe jamais un
 * chemin qui n'existe pas (playwright echouerait au spawn du navigateur).
 */
export function resoudreExecutableNavigateur() {
  try {
    const f = cheminChromeConfigure();
    if (fs.existsSync(f)) {
      const p = fs.readFileSync(f, "utf8").trim();
      if (p) return p;
    }
  } catch { /* illisible : on tente le defaut */ }
  try { if (fs.existsSync(CHROME_WINDOWS_DEFAUT)) return CHROME_WINDOWS_DEFAUT; } catch { /* ignore */ }
  return null;
}

const delai = (ms) => new Promise((r) => setTimeout(r, ms));

// verbe poste -> outil browser_* + fabrique d'arguments + forme de sortie.
// SCHEMAS MESURES 07/09 (protocolVersion 2025-06-18, @playwright/mcp 0.0.80) :
// browser_click / browser_type prennent `target` (le ref rendu par
// browser_snapshot) + `element` (description humaine optionnelle), PAS `ref`
// comme le supposait l'ordre ; browser_take_screenshot exige `scale`.
const MAPPING = {
  nav_ouvrir:  { outil: "browser_navigate",        args: (p) => ({ url: String(p.url ?? "") }) },
  nav_lire:    { outil: "browser_snapshot",        args: (p) => (p.ref ? { target: p.ref } : {}), sortie: "texte" },
  nav_capture: { outil: "browser_take_screenshot", args: () => ({ scale: "css" }), sortie: "image" },
  nav_cliquer: { outil: "browser_click",           args: (p) => ({ target: p.ref, element: p.element }) },
  nav_saisir:  { outil: "browser_type",            args: (p) => ({ target: p.ref, text: String(p.texte ?? ""), submit: !!p.valider }) },
  nav_touche:  { outil: "browser_press_key",       args: (p) => ({ key: String(p.touche ?? "") }) },
  nav_onglets: { outil: "browser_tabs",            args: (p) => ({ action: p.action, index: p.index, url: p.url }) },
};

/**
 * G12 (lot6 Point 2, 07/09) : identifie l'onglet connect.html - la page "Welcome"
 * que le relais Playwright ouvre LUI-MEME pour appairer l'extension (mesure lot 3bis,
 * `chrome-extension://<id>/connect.html?...`) et qui RESTE ouverte apres l'attachement.
 * PUR. Rend l'INDEX de CET onglet dans la liste rendue par browser_tabs, ou null s'il
 * n'y est pas. Ne matche JAMAIS un onglet http(s) de Matteo : contre-controle, on ferme
 * CELUI-la, jamais au hasard. Format browser_tabs (coreBundle renderTabsMarkdown, lu le
 * 07/09) : "- <i>:[ (current)] [<titre>](<url>)".
 *
 * Levier `poste-nav-onglet-connect-au-hasard` : rend l'index du PREMIER onglet liste,
 * quel que soit son URL -> sur une liste ou connect.html n'est pas en tete il designe un
 * onglet ORDINAIRE, et sur une liste SANS connect.html il en designe un au lieu de null
 * -> le vecteur qui exige "l'index rendu est celui de connect.html, sinon null" ROUGIT.
 */
export function indexOngletConnect(texteOnglets) {
  const lignes = String(texteOnglets ?? "").split("\n");
  if (sabotaged("poste-nav-onglet-connect-au-hasard")) {
    for (const l of lignes) {
      const m = l.match(/^-\s*(\d+):/);
      if (m) return Number(m[1]); // ferme au hasard : le premier onglet, quel qu'il soit
    }
    return null;
  }
  for (const l of lignes) {
    const mi = l.match(/^-\s*(\d+):/);
    if (!mi) continue;
    const mu = l.match(/\]\((.*)\)\s*(?:\[crashed\])?\s*$/);
    const url = mu ? mu[1] : "";
    if (/chrome-extension:\/\//.test(url) && /connect\.html/.test(url)) return Number(mi[1]);
  }
  return null;
}

/**
 * @param {object} [opt]
 * @param {Function} [opt.spawnFn]        remplace le spawn du serveur (tests)
 * @param {Function} [opt.clientFactory]  ({port,host}) => client MCP (tests)
 * @param {Function} [opt.lireJeton]      () => string|null, le jeton d'appairage (tests)
 * @param {Function} [opt.resoudreExecutable] () => string|null, l'exe navigateur a ouvrir (tests)
 * @param {number}   [opt.port]
 * @param {string}   [opt.host]
 * @param {string}   [opt.cliPath]
 * @param {number}   [opt.timeoutMs]
 * @param {number}   [opt.demarrageMs]
 * @param {Function} [opt.onLog]
 * @param {{avant:(e:{verbe:string,cible:string})=>{ok:boolean}, resultat:(e:{verbe:string,cible:string,ok:boolean,detail?:string})=>void}} [opt.journaliserSysteme]
 *        Journalise un geste SYSTEME du poste (fermeture de l'onglet Welcome) avec la
 *        discipline G2 (intention avant, resultat apres). Fourni par le superviseur, ou
 *        la journalisation vit. SANS lui, le backend NE ferme PAS l'onglet : un geste
 *        sur la machine de Matteo doit laisser une trace (ADR 07/09, le journal est le
 *        seul garde-fou du poste).
 */
export function creerBackendNavigateur({
  spawnFn, clientFactory, lireJeton = lireJetonExtension,
  resoudreExecutable = resoudreExecutableNavigateur,
  port = Number(process.env.ROSTER_POSTE_NAV_PORT) || 9333,
  host = "127.0.0.1",
  cliPath = CLI_PLAYWRIGHT_MCP,
  timeoutMs = 30000,
  demarrageMs = 20000,
  onLog,
  journaliserSysteme,
} = {}) {
  let child = null;
  let client = null;
  let ready = false;
  let demarrageEnCours = null;
  let relances = 0;
  let arrete = false;
  // Lot6 Point 2 : l'onglet connect.html (Welcome) que le relais ouvre pour appairer
  // l'extension reste ouvert apres l'attachement. On le ferme UNE fois, apres le premier
  // geste abouti (extension confirmee attachee). tentativesNettoyage borne les essais :
  // sans ca, un onglet jamais trouve declencherait un browser_tabs a chaque geste.
  let ongletConnectNettoye = false;
  let tentativesNettoyage = 0;

  function faireClient() {
    if (clientFactory) return clientFactory({ port, host });
    // Host "localhost" impose par le check DNS-rebinding (mesure 07/09).
    return creerClientMcpHttp({ baseUrl: `http://localhost:${port}`, timeoutMs });
  }

  function demarrer() {
    if (ready) return Promise.resolve(true);
    if (demarrageEnCours) return demarrageEnCours;
    demarrageEnCours = (async () => {
      // --output-dir hors du depot : Playwright MCP ecrit sinon un dossier
      // .playwright-mcp/ dans le cwd du moteur (captures, sessions). On le range
      // dans un temp dedie pour ne jamais polluer l'arbre servi.
      const outDir = path.join(os.tmpdir(), "berlioz-poste-nav");
      const args = ["--extension", "--port", String(port), "--host", host, "--output-dir", outDir];
      // EXECUTABLE : quel navigateur le relais ouvre sur connect.html. Resolu ->
      // --executable-path <chemin> (Chrome Windows de Matteo) ; null -> non passe,
      // playwright prend le Chrome local (mon e2e Linux). NON secret : en argv.
      const executable = resoudreExecutable();
      if (executable) args.push("--executable-path", executable);
      // JETON : lu du fichier, passe en env du process MCP (jamais en argv). Sans jeton,
      // l'extension ne pourra pas s'appairer ; poste_capacites le DIT (G6, voir etat()).
      const jeton = lireJeton();
      const env = { ...process.env, ...(jeton ? { PLAYWRIGHT_MCP_EXTENSION_TOKEN: jeton } : {}) };
      child = spawnFn
        ? spawnFn({ cliPath, args })
        : nodeSpawn(process.execPath, [cliPath, ...args], { stdio: ["ignore", "ignore", "pipe"], env });
      // REDACTION : le serveur peut imprimer l'URL de relais (avec ?token=...) sur son
      // stderr ; on masque le jeton AVANT de le passer a onLog (jamais dans un log).
      child.stderr?.on?.("data", (d) => {
        let s = String(d);
        if (jeton) s = s.split(jeton).join("[TOKEN-REDACTE]");
        onLog?.(s);
      });
      child.on?.("error", (e) => onLog?.(`navigateur : erreur spawn ${String(e?.message ?? e)}\n`));
      child.on?.("exit", (code) => {
        ready = false; client = null;
        onLog?.(`navigateur MCP mort (code ${code})\n`);
        // RELANCE paresseuse (au prochain appel), sauf arret demande - meme esprit
        // que le pont Windows. L'appel sur un backend mort le respawn ou echoue
        // explicitement, jamais un succes fantome.
        if (!arrete) relances++;
      });
      client = faireClient();
      const limite = Date.now() + demarrageMs;
      while (Date.now() < limite && !arrete) {
        const init = await client.initialiser();
        if (init.ok) {
          ready = true;
          onLog?.(`navigateur MCP pret (${init.serverInfo?.name ?? "?"} sur ${host}:${port})\n`);
          return true;
        }
        await delai(300);
      }
      return false;
    })();
    return demarrageEnCours.finally(() => { demarrageEnCours = null; });
  }

  async function assurerPret() {
    if (ready && client) return true;
    if (arrete) return false;
    return demarrer();
  }

  /** Execute un geste nav (SANS le nettoyage de l'onglet Welcome, pour ne pas
   *  boucler quand le nettoyage lui-meme appelle browser_tabs). Rend {ok,
   *  texte|image_b64} ou {ok:false, raison}. */
  async function appelBrut(verbe, params = {}) {
    // G6 : extension absente -> RAISON, jamais un hang ni un succes fantome (levier).
    if (sabotaged("poste-nav-extension-absente")) {
      return { ok: false, raison: "extension Chrome non connectee (sabotage poste-nav-extension-absente)" };
    }
    const map = MAPPING[verbe];
    if (!map) return { ok: false, raison: `verbe navigateur inconnu : ${verbe}` };
    if (!(await assurerPret())) {
      return { ok: false, raison: "navigateur non pret (Playwright MCP non demarre / timeout de demarrage)" };
    }
    let r;
    try {
      r = await client.appelOutil(map.outil, map.args(params));
    } catch (e) {
      return { ok: false, raison: `navigateur : appel echoue (${String(e?.message ?? e).slice(0, 140)})` };
    }
    if (!r.ok) return { ok: false, raison: r.raison || "echec de l'outil navigateur" };
    if (map.sortie === "image") {
      const data = r.image?.data;
      if (!data) return { ok: false, raison: "capture navigateur : aucune image rendue" };
      return { ok: true, image_b64: data, media_type: r.image?.mimeType || "image/png" };
    }
    return { ok: true, texte: r.texte ?? "" };
  }

  /**
   * G12 (lot6 Point 2) : ferme l'onglet connect.html UNE fois, l'extension une fois
   * attachee. Best-effort et CIBLE : on liste les onglets, on identifie le connect.html
   * (indexOngletConnect, jamais un onglet de Matteo) et on ferme CET index. Borne a
   * quelques tentatives - sinon un onglet jamais trouve rejouerait un browser_tabs a
   * chaque geste. Ne jette pas : un echec ici ne bloque JAMAIS le geste de l'agent.
   *
   * JOURNALISE COMME UN GESTE SYSTEME (reserve Jarvis 07/09) : c'est le PREMIER geste du
   * poste qui agit sur la machine de Matteo SANS que l'agent l'ait demande. Le journal
   * est le SEUL garde-fou du poste (ADR 07/09 : aucune approbation, journal + garde
   * catastrophe) : un geste qui n'y entre pas echappe au seul controle. On le journalise
   * donc en G2 (intention avant, resultat apres), marque slug "systeme" (pas l'agent).
   * INVARIANT : sans capacite de journalisation, ou si l'intention echoue a s'ecrire, on
   * NE ferme PAS - pas de trace, pas de geste.
   *
   * PORTEE mesuree A SEC : l'IDENTIFICATION (indexOngletConnect) et la journalisation
   * sont falsifiables sans navigateur ; que la fermeture n'affecte NI le relais NI
   * l'onglet courant de Matteo releve du COMPORTEMENT LIVE (extension reelle), a valider
   * en recette physique.
   */
  async function nettoyerOngletConnect() {
    if (ongletConnectNettoye) return;
    // Pas de capacite de journalisation -> pas de geste systeme (invariant "pas de
    // trace, pas de geste"). On ne re-essaie pas indefiniment.
    if (!journaliserSysteme) { ongletConnectNettoye = true; return; }
    tentativesNettoyage++;
    const liste = await appelBrut("nav_onglets", { action: "list" });
    if (liste.ok) {
      const idx = indexOngletConnect(liste.texte);
      // GARDE LOAD-BEARING (schema browser_tabs 07/09 : "If omitted for close, current
      // tab is closed") : on ne ferme JAMAIS sans un index verifie, sinon close fermerait
      // l'onglet COURANT de Matteo. Ne pas retirer ce `idx != null`.
      if (idx != null) {
        const cible = `onglet Welcome #${idx} (connect.html, menage systeme du poste)`;
        // G2 : intention AVANT la fermeture. Si le journal echoue (ou est sabote), on NE
        // ferme PAS et on re-essaiera : un geste sur la machine de Matteo sans trace est
        // exactement ce qu'on evite.
        const av = sabotaged("poste-menage-non-journalise") ? { ok: true } : journaliserSysteme.avant({ verbe: "nav_onglet_menage", cible });
        if (!av?.ok) return;
        // TOCTOU : entre ce list et ce close, si Matteo ouvre/ferme un onglet, l'index a
        // pu bouger. browser_tabs close ne cible QUE par index (schema 07/09 : `url` ne
        // sert qu'a `new`), il n'y a pas de parade propre. Fenetre courte + geste unique
        // -> acceptable ; et c'est journalise, donc si ca arrive Matteo verra QUEL index
        // a ete ferme et quand.
        const close = await appelBrut("nav_onglets", { action: "close", index: idx });
        // SABOTAGE poste-menage-non-journalise : on ferme mais on N'ECRIT PAS le resultat
        // (ni l'intention ci-dessus) -> un geste systeme non trace -> le vecteur qui exige
        // "la fermeture est journalisee (intention + resultat)" ROUGIT.
        if (!sabotaged("poste-menage-non-journalise")) {
          journaliserSysteme.resultat({ verbe: "nav_onglet_menage", cible, ok: close.ok, detail: close.ok ? undefined : close.raison });
        }
        if (close.ok) { ongletConnectNettoye = true; onLog?.(`onglet connect.html ferme (#${idx})\n`); return; }
      }
    }
    // Apres quelques tentatives sans trouver/fermer, on abandonne (benin : l'onglet
    // reste, c'etait cosmetique) plutot que de relister a chaque geste.
    if (tentativesNettoyage >= 3) ongletConnectNettoye = true;
  }

  /** Geste nav PUBLIC : appelBrut, puis - une fois l'extension confirmee attachee (un
   *  geste a abouti) - fermeture unique de l'onglet Welcome (Point 2), best-effort. */
  async function appel(verbe, params = {}) {
    const r = await appelBrut(verbe, params);
    if (r?.ok && !ongletConnectNettoye) {
      try { await nettoyerOngletConnect(); } catch { /* best-effort, ne bloque jamais le geste */ }
    }
    return r;
  }

  /** Etat pour poste_capacites : extension connectee ou non ET pourquoi (G6). */
  async function etat() {
    if (sabotaged("poste-nav-extension-absente")) {
      return { ok: false, raison: "extension Chrome non connectee (sabotage poste-nav-extension-absente)" };
    }
    // G6 : sans jeton d'appairage, l'extension ne peut PAS se connecter au relais ->
    // raison explicite qui NOMME le fichier a poser, jamais un timeout muet (et on ne
    // spawne meme pas le MCP pour rien).
    if (!lireJeton()) {
      return { ok: false, raison: `jeton d'extension absent : ${cheminJetonExtension()}` };
    }
    if (!(await assurerPret())) {
      return { ok: false, raison: "Playwright MCP non demarre (voir logs superviseur)" };
    }
    // Sonde LIVE, sans effet de bord : browser_tabs(list). Sans extension, l'outil
    // rend une erreur explicite (mesure 07/09) -> raison remontee, jamais un hang.
    const r = await appel("nav_onglets", { action: "list" });
    if (!r.ok) return { ok: false, raison: r.raison };
    return { ok: true, raison: "extension connectee" };
  }

  return {
    appel,
    etat,
    estVivant: () => ready,
    relances: () => relances,
    arreter: () => {
      arrete = true;
      try { child?.kill?.("SIGTERM"); } catch { /* deja mort */ }
    },
  };
}
