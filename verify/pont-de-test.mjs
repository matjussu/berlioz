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

  const envPont = {
    ...process.env,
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
  }

  function arreter() {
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
