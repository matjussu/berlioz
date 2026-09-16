// Pont WebSocket vers le supervisor : expose le supervisor sur ws://<host>:8790,
// une ligne JSON-lines <=> un message WS, dans les deux sens. Mono-client : le
// dernier client connecte recoit tout.
//
// DEUX ROLES (correctif regle 13, 30/08 - l'entete disait "dev NAVIGATEUR seul",
// c'etait faux) : (1) mode dev navigateur, `node src/dev-bridge.mjs` puis
// `pnpm dev` cote front ; (2) LANCEUR FOREGROUND DE PROD en chemin B, spawn par
// l'app Tauri via `wsl.exe -e bash -lc "cd ~/projets/berlioz && exec node
// sidecar/src/dev-bridge.mjs"` (ENGINE_SCRIPT dans wsl-wake.mjs, valide littero
// par src-tauri/capabilities/default.json). Ce fichier pose aussi les chemins STT
// WSL-side (plus bas). Ce n'est donc PAS un outil de dev seul.

import { spawn } from "node:child_process";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { resoudreNodeMoteur } from "./node-moteur.mjs";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { readJsonLines } from "./protocol.mjs";
import { sabotaged } from "./sabotage.mjs";
import { evenementRetenuPourConnexion } from "./dev-bridge-retention.mjs";
import { PONT_LOOPBACK_HOST } from "../../src/lib/transport-ws.mjs";
import {
  creerJournal,
  installerFiletFatal,
  resumerSortie,
  resumerRequete,
  provoquerSiDemande,
  tronquer,
} from "./journal-moteur.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.ROSTER_BRIDGE_PORT || 8790);

// JOURNAL DISQUE (ordre 2026-09-16-1350, PR 1) : pourquoi et comment dans
// journal-moteur.mjs. Meme WORKSPACE que le superviseur (supervisor.mjs, meme
// variable, meme defaut), donc le meme fichier du jour pour les deux etages.
// Le filet est pose ici, avant toute autre action du pont.
const WORKSPACE = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
const journal = creerJournal({ workspace: WORKSPACE, source: "pont" });
installerFiletFatal(journal);
const teeSuperviseur = !sabotaged("journal-moteur-sans-tee");
// Ce que le pont dit lui-meme (decision du node, watchdog, sortie du
// superviseur) part sur son stderr, comme avant, ET dans le journal : c'est
// precisement ce qui explique un « transport ferme ».
function direPont(message) {
  console.error(message);
  journal.ligne(message);
}
journal.ligne(`demarrage du pont : node ${process.version}, port ${PORT}, workspace ${WORKSPACE}`);
// INTERFACE D'ECOUTE (Lot 3.2, accord de famille). Defaut = LOOPBACK IPv4
// (`PONT_LOOPBACK_HOST`, source unique partagee avec l'app cote agentHost). Le
// gate historique "on ne bind loopback QU'APRES avoir mesure que le forwarding
// l'atteint" est LEVE : mesure live du 30/08 (Test-NetConnection = TcpTestSucceeded
// sur 127.0.0.1, le forwarding Windows->WSL atteint le bind loopback IPv4). On ne
// bind donc plus `*` (toutes interfaces = RPC superviseur expose au reseau WSL) ;
// loopback-seul par defaut. IPv4 EXPLICITE car l'app resout aussi 127.0.0.1 (fin
// de l'ambiguite localhost->::1, meme source, cf transport-ws.mjs). Surchargeable
// par ROSTER_BRIDGE_HOST (levier de falsification de l'accord de famille : le
// forcer sur `::1` fait rater la connexion IPv4 de l'app - voir
// sidecar/test-bind-family.mjs).
const HOST = process.env.ROSTER_BRIDGE_HOST || PONT_LOOPBACK_HOST;

// STT WSL-side (Lot 1 migration). En chemin B, le front ne spawn plus le
// superviseur : c'est CE lanceur qui pose les chemins du binaire + modele STT
// (ils vivent dans le depot, cote WSL), au lieu de l'injection front. Un env
// deja fourni reste PRIORITAIRE. L'existence est reverifiee cote superviseur
// -> un chemin absent (modele non telecharge) desactive le STT proprement.
const sttDir = path.join(__dirname, "..", "..", "src-tauri", "stt-resources");
// LE NODE DU SUPERVISEUR (ordre 2026-09-15-1243). Ce pont tourne sur le node
// de l'app, /usr/bin/node v20 en prod (mesure du 15/09 : un `bash -lc` ne charge
// pas nvm). Il lance le superviseur avec un node >= 22 en chemin ABSOLU et met
// son dossier bin EN TETE du PATH transmis, pour que tout ce que le moteur lance
// par `node` ou `#!/usr/bin/env node` (qmd, mcp-proxy, mcpvault, serveurs MCP
// stdio des agents) suive. Decision et messages : node-moteur.mjs.
//
// OU SE VOIT LA DECISION, et c'est une limite nommee : sur le stderr de ce pont
// (l'app le route vers la console de la webview, `[wsl-engine err]`,
// agentHost.ts) et dans l'evenement `moteur.node`, renvoye a CHAQUE connexion
// comme `supervisor.ready`. Aucun ecran ne l'affiche : sans outillage, elle ne se
// voit nulle part. La mesure de reference reste /proc/<pid>/exe du superviseur.
const nodeMoteur = resoudreNodeMoteur();
const ligneNodeMoteur = JSON.stringify({
  event: "moteur.node",
  params: {
    mode: nodeMoteur.mode,
    source: nodeMoteur.source,
    bin: nodeMoteur.bin,
    version: nodeMoteur.version,
    pont: { bin: process.execPath, version: process.version },
    messages: nodeMoteur.messages,
  },
});
direPont(
  `[dev-bridge] node du superviseur : ${nodeMoteur.mode} (${nodeMoteur.source}) ` +
    `${nodeMoteur.bin ?? "node du PATH"}${nodeMoteur.version ? ` ${nodeMoteur.version}` : ""}` +
    (nodeMoteur.messages.length ? ` - ${nodeMoteur.messages.join(" ; ")}` : "")
);
// stderr en `pipe` et non plus `inherit` : le pont le recopie sur son propre
// stderr a l'octet pres (l'app le lit toujours, `[wsl-engine err]`) ET ligne a
// ligne dans le journal. En `inherit`, la pile imprimee par Node a la mort du
// superviseur ne passait jamais par le pont.
const sup = spawn(nodeMoteur.bin ?? "node", [path.join(__dirname, "supervisor.mjs")], {
  stdio: ["pipe", "pipe", "pipe"],
  env: {
    ...process.env,
    ...(nodeMoteur.dossierBin
      ? { PATH: `${nodeMoteur.dossierBin}${path.delimiter}${process.env.PATH ?? ""}` }
      : {}),
    BERLIOZ_STT_BIN: process.env.BERLIOZ_STT_BIN || path.join(sttDir, "berlioz-stt"),
    BERLIOZ_STT_MODEL: process.env.BERLIOZ_STT_MODEL || path.join(sttDir, "ggml-distil-fr.bin"),
  },
});

sup.stderr.on("data", (morceau) => process.stderr.write(morceau));
// La fin de stderr est attendue avant de sortir (voir sup.on("exit") plus bas) :
// 'exit' peut arriver avant les dernieres lignes, et ce sont celles de la pile.
const stderrSuperviseurLu = new Promise((resolve) => {
  const rl = readline.createInterface({ input: sup.stderr, crlfDelay: Infinity });
  rl.on("line", (l) => {
    if (teeSuperviseur) journal.ligne(`sup stderr: ${tronquer(l)}`);
  });
  rl.on("close", resolve);
});
// Un superviseur mort ferme son stdin : l'ecriture suivante (message WS, retour
// OAuth) leve EPIPE sur ce flux, et un 'error' sans ecouteur tuerait le pont par
// dessus la vraie cause. On l'ecrit et on laisse sup.on("exit") conclure.
sup.stdin.on("error", (e) => journal.ligne(`stdin du superviseur : ${e?.code ?? ""} ${e?.message ?? e}`));

let client = null;
const backlog = []; // events emis avant la connexion du client (dont supervisor.ready)
// `supervisor.ready` est retenu pour TOUS les clients, pas seulement le
// premier. Sans cela le backlog etait a usage unique : une connexion ephemere
// (poser un decor de test) ou un simple rechargement de page consommait
// l'evenement, et la page suivante restait en "Connexion au superviseur"
// pour toujours - loadLists n'est declenche que par lui (defaut du 22/07,
// trouve par le vecteur regles-ui).
let readyLine = null;
// Lot 3bis : poste.journal RETENU comme supervisor.ready -> re-envoye a CHAQUE
// connexion, sinon la surface Actions machine est vide au demarrage (le backlog est
// a usage unique). Le superviseur l'emet des le ready ; on garde le DERNIER.
let dernierPoste = null;
// Lot 0b (V7) : `quota.observed` RETENU pour la meme raison, et pour une de plus -
// le superviseur ne l'emet qu'au CHANGEMENT de la vue (usage-oauth.mjs, `aChange`),
// donc un client arrive apres coup n'en verra pas un seul tant que le pourcentage
// ne bouge pas, et affichera "non mesure" alors que la mesure existe. On garde la
// DERNIERE vue connue. Le pourquoi complet et la mesure du 11/09 : dev-bridge-retention.mjs.
let dernierQuota = null;

readJsonLines(sup.stdout, (msg) => {
  const line = JSON.stringify(msg);
  if (teeSuperviseur) journal.ligne(resumerSortie(msg, Buffer.byteLength(line)));
  if (msg.event === "supervisor.ready") readyLine = line;
  if (msg.event === "poste.journal" && evenementRetenuPourConnexion("poste.journal")) dernierPoste = line;
  if (msg.event === "quota.observed" && evenementRetenuPourConnexion("quota.observed")) dernierQuota = line;
  if (client?.readyState === 1) client.send(line);
  else backlog.push(line);
}, (err) => {
  // Une ligne non-JSON sur stdout (un console.log egare dans le superviseur ou
  // une dependance) etait jetee sans trace : readJsonLines n'avait pas d'onError ici.
  if (teeSuperviseur) journal.ligne(`sup stdout ${err.message}`);
});

// GARDE-FOU PASSIF (Lot 3.1c). Le pont est mono-client par conception (push -> la
// DERNIERE socket). Si un client en ouvre PLUSIEURS (bug client : fuite de
// reconnexion, corrige cote agentHost transport-ws.mjs), les reponses partent vers
// la mauvaise socket EN SILENCE -> app figee (mesure 29/08, 13 min muettes). Ce
// compteur ne change RIEN au routage : il rend seulement une future fuite VISIBLE.
const clients = new Set();

// WATCHDOG DE FIN DE VIE (fix orphelin app-close, mesure du 31/08). Quand l'app
// desktop se ferme, sa WS tombe (client parti) MAIS tuer/quitter l'app ne
// propage AUCUN signal ni EOF au node WSL : il est enfant de l'interop WSL2
// (Relay <- SessionLeader <- init), pas de l'app, et le teardown app est un
// `void child.kill()` fire-and-forget sur le wsl.exe Windows. Mesure aux DEUX
// morts d'app (window-close ET taskkill /F) : le moteur survit -> orphelin. Le
// SEUL signal fiable a cet instant = la deconnexion WS (l'ESTAB tombe des la
// fermeture, independant du teardown process casse).
//
// Regle : si l'unique client desktop part et que PERSONNE ne revient dans la
// grace, le moteur s'auto-termine (dev-bridge tue le superviseur ; son exit fait
// exit le pont via sup.on('exit')). La grace tolere le RELOAD webview (l'app se
// reconnecte au meme moteur en ~1-2s via connect-first). Garde cold-start : on
// ne s'arme QU'APRES la 1re connexion (un moteur fraichement reveille qui attend
// son 1er client ne se suicide pas). DESKTOP-ONLY : le mobile (:8792) est un
// DEPENDANT du moteur (supervisor.mjs "la vue mobile repart avec Roster"), pas un
// proprietaire de cycle de vie ; le garder en vie pour un mobile-only serait le
// 24/7 que la premisse interdit. Garantie regle 9 : sidecar/test-watchdog-close.mjs
// (positif exit + levier ROSTER_SABOTAGE=watchdog-off -> survit + gardes reload/cold-start).
const WATCHDOG_GRACE_MS = Number(process.env.ROSTER_WATCHDOG_GRACE_MS || 10000);
let clientDejaVu = false;
let graceTimer = null;

function annulerGrace() {
  if (graceTimer) {
    clearTimeout(graceTimer);
    graceTimer = null;
  }
}

function armerWatchdog() {
  // On (re)arme SEULEMENT s'il n'y a plus aucun client, apres qu'au moins un a
  // connecte, et sans le levier de falsification.
  if (clients.size > 0 || !clientDejaVu) return;
  if (sabotaged("watchdog-off")) return; // levier regle 9 : desarme -> moteur survit
  annulerGrace();
  graceTimer = setTimeout(() => {
    graceTimer = null;
    if (clients.size > 0) return; // un client est revenu pile a l'echeance
    direPont(
      `[dev-bridge] watchdog : client desktop parti depuis ${WATCHDOG_GRACE_MS}ms, aucun retour -> auto-terminaison du moteur`
    );
    sup.kill("SIGTERM"); // teardown propre du superviseur ; sup.on('exit') fait exit le pont
  }, WATCHDOG_GRACE_MS);
}

// SERVEUR HTTP EXPLICITE (fix retour OAuth, 08/09). Le pont 8790 est le SEUL port
// joignable depuis le navigateur Windows : le forwarding localhost WSL2 des ports
// FRAIS est casse sur cette machine (mesure 08/09, curl.exe round-trip depuis
// Windows -> reference_wsl2_dynamic_port_forwarding_broken). On greffe donc le RETOUR
// OAuth sur ce port deja joignable : la route GET /oauth-callback recoit la
// redirection Google, transmet {code,state} au superviseur (qui tient le capteur
// {state->resolve}), et rend une page de confirmation. Le WS est attache au MEME
// serveur (upgrade -> WS ; GET -> ce handler), comportement WS inchange.
const serveur = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  if (req.method === "GET" && u.pathname === "/oauth-callback") {
    const code = u.searchParams.get("code");
    const state = u.searchParams.get("state");
    const erreur = u.searchParams.get("error");
    // LEVIER regle 9 (oauth-callback-muet) : avaler le retour au lieu de le
    // transmettre -> le superviseur ne resout jamais -> reste non-connecte. Prouve
    // qu'un retour non transmis ne fabrique JAMAIS un faux "connecte".
    if (!sabotaged("oauth-callback-muet")) {
      try {
        sup.stdin.write(
          JSON.stringify({ method: "agenda.oauthCallback", params: { code, state, erreur } }) + "\n",
        );
      } catch {
        /* superviseur en arret : rien a transmettre */
      }
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(
      "<!doctype html><meta charset=utf-8><body style='font-family:system-ui;padding:2rem'>" +
        "Berlioz : consentement recu. Fermez cet onglet et revenez a l'application.</body>",
    );
    return;
  }
  // Parite avec l'ancien comportement WS-seul : tout le reste -> 426.
  res.writeHead(426, { "content-type": "text/plain; charset=utf-8" });
  res.end("Upgrade Required");
});
const wss = new WebSocketServer({ server: serveur });
serveur.listen({ host: HOST || undefined, port: PORT });
wss.on("connection", (ws) => {
  clients.add(ws);
  clientDejaVu = true; // arme la garde cold-start
  annulerGrace(); // un client (re)connecte -> on annule une eventuelle grace en cours (reload)
  if (clients.size > 1) {
    direPont(
      `[dev-bridge] ALERTE mono-client : ${clients.size} connexions simultanees - ` +
        `le push ne va qu'a la derniere, les autres perdent les reponses (fuite client ?)`
    );
  }
  ws.on("close", () => {
    clients.delete(ws);
    // Lot 2a : le client est parti -> desarmer toute surveillance d'asset (le
    // watcher ne doit pas survivre a la fenetre qui l'a ouvert). Sur reload, la
    // page re-arme a la reouverture du document. Le supervisor est encore vivant
    // (le watchdog ne le tue qu'apres la grace) donc l'ecriture stdin aboutit.
    try {
      sup.stdin.write(JSON.stringify({ method: "project.asset.watch", params: { on: false } }) + "\n");
    } catch {
      /* stdin deja ferme (supervisor en arret) : rien a desarmer */
    }
    armerWatchdog(); // plus de client apres qu'il y en a eu un -> grace puis auto-terminaison
  });
  client = ws;
  const lignes = backlog.splice(0);
  if (readyLine && !lignes.includes(readyLine) && !sabotaged("pont-sans-rejeu-ready")) {
    ws.send(readyLine); // avant le backlog : il le precede chronologiquement
  }
  // Lot 3bis : re-envoyer le DERNIER poste.journal a CETTE connexion (l'ecran = le
  // disque des le demarrage, pas seulement apres un geste). Le guard evite le double
  // envoi si le backlog le portait deja (1re connexion).
  if (dernierPoste && !lignes.includes(dernierPoste)) ws.send(dernierPoste);
  // Lot 0b : la DERNIERE vue de quota connue, a chaque connexion. Meme garde de
  // double envoi que ci-dessus (le backlog la porte deja a la 1re connexion).
  if (dernierQuota && !lignes.includes(dernierQuota)) ws.send(dernierQuota);
  // Le node du superviseur, a chaque connexion (voir `nodeMoteur` plus haut).
  ws.send(ligneNodeMoteur);
  for (const line of lignes) ws.send(line);
  ws.on("message", (data) => {
    const texte = String(data).trim();
    journal.ligne(resumerRequete(texte));
    sup.stdin.write(texte + "\n");
  });
});

sup.on("exit", (code, signal) => {
  // Le SIGNAL est ecrit : un superviseur tue (SIGKILL, SIGTERM du watchdog)
  // rend code null, que l'ancienne ligne ne distinguait pas d'une sortie en 1.
  direPont(`[dev-bridge] supervisor exit ${code}${signal ? ` (signal ${signal})` : ""}`);
  // On laisse arriver la fin de stderr (la pile), une seconde au plus : un
  // petit-enfant qui aurait herite du tube ne doit pas retenir le pont.
  const plafond = new Promise((resolve) => setTimeout(resolve, 1000));
  Promise.race([stderrSuperviseurLu, plafond]).then(() => process.exit(code ?? 1));
});
console.log(
  `[dev-bridge] ws://localhost:${PORT} (bind ${HOST ?? "*"}) -> supervisor pid ${sup.pid}`
);
journal.ligne(`pont lance : ecoute demandee sur ${HOST ?? "*"}:${PORT}, superviseur pid ${sup.pid}`);
provoquerSiDemande("pont");
