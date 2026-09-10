// PONT DE TEST : un dev-bridge isole, JAMAIS sur le port de la production.
//
// Pourquoi ce module existe (BACKLOG 6.17). Trente vecteurs de verify/
// faisaient `fuser -k 8790/tcp` avant de demarrer leur pont, parce que le
// front portait `ws://localhost:8790` en dur et que la seule facon de le
// satisfaire etait de liberer le port de Berlioz. Trois coupures rapprochees
// le 03/08 au matin ont fait renoncer la sentinelle : 13 minutes d'ecran noir
// sur le telephone de Matteo. Le mecanisme exact etait un vecteur de
// VERIFICATION qui tuait la PRODUCTION.
//
// dev-bridge.mjs:14 lit `ROSTER_BRIDGE_PORT` (defaut 8790) ; supervisor.mjs:922
// lit `ROSTER_MOBILE_PORT` (defaut 8792). Les deux ports sont donc
// surchargeables. Ce helper alloue un port LIBRE au systeme, spawn le pont
// dessus, et interdit par une GARDE de viser le port de la prod : un 31e
// vecteur qui copierait l'ancien motif ne peut plus tuer Berlioz.
//
// LOCALISATION. Ce module est BERLIOZ-LOCAL (il reference sidecar/src/
// dev-bridge.mjs et ./node_modules/.bin/vite, qui ne resolvent que dans le cwd
// de Berlioz). Il n'a donc rien a faire dans le kit partage cross-projets
// verify-kit/harness.mjs : il en importe seulement `freePort`, par chemin
// RELATIF (fix 6.18, l'import absolu portait /home/matteo_linux en dur).
import { spawn, execSync } from "node:child_process";
import net from "node:net";
import { freePort } from "../../.claude/verify-kit/harness.mjs";

// Les ports que sert la PRODUCTION. Les viser est interdit : c'est la
// propriete que ce module garantit, et le test de falsification la casse
// deliberement (test-pont-de-test.mjs) pour prouver que la garde rougit.
export const PORTS_PRODUCTION = Object.freeze([8790, 8792]);

/**
 * Refuse un port de production. Levee explicite, jamais un silence : un pont
 * de test sur 8790 tuerait le Berlioz servi au telephone.
 * Exportee pour que le test de falsification puisse forcer sa branche.
 */
export function garderPortProd(port, role = "pont") {
  if (PORTS_PRODUCTION.includes(Number(port)))
    throw new Error(
      `port de production interdit pour un ${role} de test : ${port} ` +
        `(8790 = dev-bridge, 8792 = mobile). Un vecteur ne tue jamais la prod.`
    );
  return Number(port);
}

/** Tue par PORT, jamais par un grep sur un nom de process (qui se tue lui-meme). */
function tuerPort(port) {
  garderPortProd(port, "nettoyage");
  try {
    execSync(`fuser -k ${port}/tcp 2>/dev/null`);
  } catch {
    /* port deja libre */
  }
}

function attendreWs(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), timeoutMs);
    child.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
}

/**
 * ATTEND QUE LE PORT ACCEPTE VRAIMENT UNE CONNEXION.
 *
 * `attendreWs` ne prouve PAS que le pont ecoute : elle prouve qu'il a IMPRIME
 * une ligne. Et dev-bridge.mjs imprime `ws://...` (ligne 209) juste apres avoir
 * APPELE `serveur.listen()` (ligne 166), qui est asynchrone - la ligne sort donc
 * AVANT que la socket accepte. Un vecteur qui se connecte tout de suite court
 * contre le bind.
 *
 * Mesure du 2026-09-11 (lot V7 0a), sur la transition phase A -> phase B de
 * berlioz-surfaces rejouee dix fois : 7 echecs sur 10, `Error: dev-bridge
 * injoignable`, sur main comme sur la branche. Le temoin qui a designe la cause :
 * au moment de l'echec, le pont est VIVANT (`exitCode` null) et le port est
 * parfois deja en LISTEN, parfois pas encore. Ce n'etait donc ni un orphelin qui
 * squatte le port (mesure : le port est rendu des la mort du precedent), ni la
 * resolution de `localhost` (mesure : il ne resout qu'en 127.0.0.1 sur ce poste),
 * ni les daemons MCP fuites (corriges par ailleurs, sans effet sur ce chiffre).
 * C'est un temoin vert sur l'EXISTENCE d'une ligne, muet sur l'ABOUTISSEMENT du
 * bind.
 *
 * On mesure donc ce qui compte : une connexion TCP qui aboutit.
 */
function attendrePortOuvert(port, child, timeoutMs) {
  const fin = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const essayer = () => {
      // Un pont mort ne s'ouvrira jamais : on accuse tout de suite plutot que
      // d'attendre l'expiration, qui dirait "trop lent" au lieu de "mort".
      if (child.exitCode !== null || child.signalCode !== null) {
        reject(new Error(`dev-bridge mort avant d'ecouter (code ${child.exitCode}, signal ${child.signalCode})`));
        return;
      }
      if (Date.now() > fin) {
        reject(new Error(`dev-bridge n'ecoute pas sur ${port} apres ${timeoutMs} ms`));
        return;
      }
      const sock = net.connect({ host: "127.0.0.1", port });
      sock.once("connect", () => {
        sock.destroy();
        resolve();
      });
      sock.once("error", () => {
        sock.destroy();
        setTimeout(essayer, 40);
      });
    };
    essayer();
  });
}

/**
 * Demarre un dev-bridge de test isole et rend de quoi le piloter.
 *
 * @param {object}  opts
 * @param {string}  opts.workspace       ROSTER_WORKSPACE du pont (obligatoire).
 * @param {number} [opts.portStart=18790] plancher de recherche du port libre.
 * @param {boolean|number} [opts.mobile=false] alloue AUSSI un port mobile libre
 *        (ROSTER_MOBILE_PORT) : passer true pour un port auto, ou un plancher.
 * @param {string} [opts.sabotage]       ROSTER_SABOTAGE propage au pont.
 * @param {object} [opts.env]            variables d'environnement additionnelles.
 * @param {number} [opts.readyTimeoutMs=15000]
 * @param {number} [opts.rpcTimeoutMs=15000]
 * @param {number|null} [opts.portForce=null] port impose (tests uniquement) ;
 *        soumis a la garde, donc 8790/8792 leve.
 * @param {string} [opts.cwd] repertoire d'execution du pont. Defaut : process.cwd()
 *        (les vecteurs se lancent depuis la racine Berlioz, ou `sidecar/src/
 *        dev-bridge.mjs` resout). Certains vecteurs passaient un `cwd` explicite
 *        pour rester lancables depuis ailleurs : ils le repassent ici.
 * @returns {Promise<{port, portMobile, rpc, viteCommand, redemarrer, arreter, bridge}>}
 */
export async function demarrerPontDeTest({
  workspace,
  portStart = 18790,
  mobile = false,
  sabotage = null,
  env = {},
  readyTimeoutMs = 15_000,
  rpcTimeoutMs = 15_000,
  portForce = null,
  cwd = undefined,
} = {}) {
  if (!workspace) throw new Error("demarrerPontDeTest : workspace obligatoire");

  const port = garderPortProd(portForce ?? (await freePort(portStart)), "pont");
  const portMobile = mobile
    ? garderPortProd(await freePort(typeof mobile === "number" ? mobile : port + 2), "mobile")
    : null;

  // PAS DE SERVEURS MCP PARTAGES DANS UN PONT DE TEST.
  //
  // Mesure du 2026-09-11 (lot V7 0a) : CHAQUE pont de test laissait derriere lui
  // un `qmd mcp --http`, un `mcp-proxy` et le `mcpvault` que le proxy lance, et
  // aucun des trois ne mourait avec lui. Compte releve apres dix montages
  // successifs : 31 processus orphelins, dont une dizaine de `mcpvault` qui
  // relisent chacun le vault Obsidian entier. Le poste finissait par ne plus
  // suivre, et le pont suivant mourait a son demarrage sur un `EPIPE` non
  // gere (protocol.mjs, `write`) - d'ou le fameux `dev-bridge injoignable`.
  //
  // Le chiffre qui a rendu la cause visible : la meme sequence rejouee dix fois
  // donne 7 echecs sur 10, sur main comme sur la branche du lot, avec un
  // premier tour toujours vert. Ce n'est donc pas une course au demarrage
  // (mesure : le port est rendu immediatement) : c'est une accumulation.
  //
  // On coupe a la source. Le superviseur DEGRADE GRACIEUSEMENT quand ces
  // binaires manquent - c'est sa conception, ecrite sur place : `qmdHttpUrl`
  // reste null, `vaultHttpUrl` reste null, les agents retombent en stdio. Or un
  // pont de test fait tourner une DOUBLURE d'enfant (ROSTER_CHILD_PATH), qui
  // n'ouvre aucune session SDK et n'appelle aucun serveur MCP : ces daemons ne
  // servaient rien ici, ils ne faisaient que fuir.
  //
  // Un vecteur qui aurait besoin des vrais daemons passe son propre
  // ROSTER_QMD_BIN / ROSTER_MCP_PROXY_BIN dans `env` : le `...env` plus bas
  // ecrase ces deux lignes.
  const BINAIRE_ABSENT = "/nonexistent/berlioz-pont-de-test-aucun-daemon";

  const envPont = {
    ...process.env,
    ROSTER_QMD_BIN: BINAIRE_ABSENT,
    ROSTER_MCP_PROXY_BIN: BINAIRE_ABSENT,
    ROSTER_WORKSPACE: workspace,
    ROSTER_BRIDGE_PORT: String(port),
    ...(portMobile ? { ROSTER_MOBILE_PORT: String(portMobile) } : {}),
    ...(sabotage ? { ROSTER_SABOTAGE: sabotage } : {}),
    ...env,
  };

  const spawnBridge = () =>
    spawn("node", ["sidecar/src/dev-bridge.mjs"], {
      stdio: ["ignore", "pipe", "inherit"],
      env: envPont,
      ...(cwd ? { cwd } : {}),
    });

  let bridge = spawnBridge();
  await attendreWs(bridge, readyTimeoutMs);
  await attendrePortOuvert(port, bridge, readyTimeoutMs);

  // ARRET GARANTI DU PONT, MEME QUAND LE VECTEUR MEURT AVANT SON `finally`.
  //
  // Mesure du 2026-09-11 (lot V7 0a) : trois executions de suite se sont
  // arretees sur `Error: dev-bridge injoignable`, chacune apres qu'un pont
  // orphelin d'une execution precedente soit reste a ecouter sur 18790. Le
  // temoin est direct : `ss -ltn | grep 18790` montre un LISTEN sans vecteur en
  // cours, et le vecteur suivant repart vert des qu'on l'a tue.
  //
  // Le trou : `arreter()` n'est appele que par le `finally` d'un vecteur, et un
  // vecteur qui sort AVANT (exception, expiration, Ctrl+C, `done()` qui sort en
  // code 1) ne le rappelle jamais. C'est exactement le trou que le harnais du
  // kit a deja bouche pour ses serveurs de preview, avec le meme remede.
  //
  // SIGKILL et non SIGTERM : un gestionnaire 'exit' est SYNCHRONE, il n'a pas le
  // temps d'attendre un arret propre. Le pont ne tient aucun etat a sauver.
  const tuerAuCasOu = () => {
    try {
      bridge.kill("SIGKILL");
    } catch {
      /* deja mort */
    }
  };
  process.on("exit", tuerAuCasOu);

  /** Un appel au moteur, par le meme pont que l'ecran. Id monotone par appel. */
  let prochainId = 1;
  async function rpc(method, params) {
    const id = prochainId++;
    const ws = new WebSocket(`ws://localhost:${port}`);
    await new Promise((r, j) => {
      ws.addEventListener("open", r);
      ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
    });
    try {
      return await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), rpcTimeoutMs);
        ws.addEventListener("message", (e) => {
          for (const ligne of String(e.data).split("\n").filter(Boolean)) {
            let m;
            try {
              m = JSON.parse(ligne);
            } catch {
              continue;
            }
            if (m.id === id) {
              clearTimeout(t);
              m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
            }
          }
        });
        ws.send(JSON.stringify({ id, method, params }) + "\n");
      });
    } finally {
      ws.close();
    }
  }

  /**
   * Fragment de commande vite qui sert le front pointant CE pont, pas la prod.
   * Sans VITE_BRIDGE_PORT le front garde 8790 en dur. `{port}` est resolu par
   * startPreview (port de la preview, distinct du port du pont).
   */
  function viteCommand(extra = "") {
    const suffixe = extra ? ` ${extra}` : "";
    return `VITE_BRIDGE_PORT=${port} ./node_modules/.bin/vite --port {port} --strictPort${suffixe}`;
  }

  /** Redemarre le pont (rejeu : l'agent perd son process, pas sa memoire disque). */
  async function redemarrer() {
    bridge.kill();
    await new Promise((r) => bridge.on("exit", r));
    bridge = spawnBridge();
    await attendreWs(bridge, readyTimeoutMs);
    await attendrePortOuvert(port, bridge, readyTimeoutMs);
  }

  function arreter() {
    // On NE retire PAS `tuerAuCasOu` : un SIGTERM qui met du temps a aboutir
    // pendant que node sort laisserait exactement l'orphelin qu'on vient de
    // fermer. Un SIGKILL sur un process deja mort ne coute rien.
    try {
      bridge.kill();
    } catch {
      /* deja mort */
    }
  }

  return {
    port,
    portMobile,
    rpc,
    viteCommand,
    redemarrer,
    arreter,
    tuerResidu: () => tuerPort(port), // nettoyage d'un residu SUR LE PORT DE TEST, jamais la prod
    get bridge() {
      return bridge;
    },
  };
}
