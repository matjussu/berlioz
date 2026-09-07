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
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { creerClientMcpHttp } from "./client-mcp-http.mjs";
import { sabotaged } from "../sabotage.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// bin: {"playwright-mcp":"cli.js"} (mesure 07/09). On lance `node cli.js` plutot
// que le .bin (independant du bit d'execution / du shebang).
export const CLI_PLAYWRIGHT_MCP = path.join(__dirname, "..", "..", "node_modules", "@playwright", "mcp", "cli.js");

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
 * @param {object} [opt]
 * @param {Function} [opt.spawnFn]        remplace le spawn du serveur (tests)
 * @param {Function} [opt.clientFactory]  ({port,host}) => client MCP (tests)
 * @param {number}   [opt.port]
 * @param {string}   [opt.host]
 * @param {string}   [opt.cliPath]
 * @param {number}   [opt.timeoutMs]
 * @param {number}   [opt.demarrageMs]
 * @param {Function} [opt.onLog]
 */
export function creerBackendNavigateur({
  spawnFn, clientFactory,
  port = Number(process.env.ROSTER_POSTE_NAV_PORT) || 9333,
  host = "127.0.0.1",
  cliPath = CLI_PLAYWRIGHT_MCP,
  timeoutMs = 30000,
  demarrageMs = 20000,
  onLog,
} = {}) {
  let child = null;
  let client = null;
  let ready = false;
  let demarrageEnCours = null;
  let relances = 0;
  let arrete = false;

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
      child = spawnFn
        ? spawnFn({ cliPath, args })
        : nodeSpawn(process.execPath, [cliPath, ...args], { stdio: ["ignore", "ignore", "pipe"] });
      child.stderr?.on?.("data", (d) => onLog?.(String(d)));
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

  /** Execute un geste nav. Rend {ok, texte|image_b64} ou {ok:false, raison}. */
  async function appel(verbe, params = {}) {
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

  /** Etat pour poste_capacites : extension connectee ou non ET pourquoi (G6). */
  async function etat() {
    if (sabotaged("poste-nav-extension-absente")) {
      return { ok: false, raison: "extension Chrome non connectee (sabotage poste-nav-extension-absente)" };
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
