// VECTEUR test-poste-onglets (lot6 Point 2 - fermeture de l'onglet Welcome, 07/09).
//
// G12 : le relais Playwright ouvre LUI-MEME un onglet connect.html (Welcome) pour
// appairer l'extension, et il RESTE ouvert apres l'attachement. On le ferme UNE fois,
// CIBLE (jamais un onglet de Matteo). Deux niveaux, tous deux falsifies par le levier
// poste-nav-onglet-connect-au-hasard :
//   - indexOngletConnect (PUR) : identifie l'onglet connect.html dans la liste
//     browser_tabs, ou null. Temoin positif + CONTRE-CONTROLE (un onglet http n'est
//     jamais choisi ; sans connect.html -> null).
//   - backend : apres un geste abouti, ferme CET index une fois (pas a chaque geste).
//
// PORTEE (regle 13) : l'IDENTIFICATION est mesuree a sec ici. Que la fermeture
// n'affecte NI le relais NI l'onglet courant de Matteo releve du comportement LIVE de
// l'extension reelle (hors headless) -> recette physique.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { creerBackendNavigateur, indexOngletConnect } from "./src/poste/backend-navigateur.mjs";

// Format browser_tabs reel (coreBundle renderTabsMarkdown) : "- <i>:[ (current)] [<titre>](<url>)".
const AVEC_CONNECT =
  "- 0: (current) [LinkedIn - Accueil](https://www.linkedin.com/feed/)\n" +
  "- 1: [Playwright Extension](chrome-extension://abcdefghijklmnop/connect.html?mcpRelayUrl=ws://127.0.0.1:43955/extension/uuid&client=x&token=secret)";
const SANS_CONNECT =
  "- 0: (current) [LinkedIn - Accueil](https://www.linkedin.com/feed/)\n" +
  "- 1: [Gmail](https://mail.google.com/mail/u/0/)";

// --- indexOngletConnect PUR : temoin + contre-controle ---
{
  // WITNESS : connect.html a l'index 1.
  assert.equal(indexOngletConnect(AVEC_CONNECT), 1,
    "G12 : identifie l'onglet connect.html (index 1) (falsifie par poste-nav-onglet-connect-au-hasard)");
  // CONTRE-CONTROLE : sans connect.html, on ne designe RIEN (pas un onglet au hasard).
  assert.equal(indexOngletConnect(SANS_CONNECT), null,
    "G12 : aucun connect.html -> null (jamais un onglet http de Matteo)");
  // robustesse : liste vide / bruit -> null, jamais un throw.
  assert.equal(indexOngletConnect(""), null, "liste vide -> null");
  assert.equal(indexOngletConnect("No open tabs. Navigate to a URL to create one."), null, "message sans onglet -> null");
  console.log("OK indexOngletConnect (witness + contre-controle)");
}

// --- backend : ferme l'onglet connect UNE fois, sur le BON index ---
function fauxSpawn() {
  const child = new EventEmitter();
  child.stderr = new PassThrough();
  child.exitCode = null;
  child.kill = () => {};
  return child;
}
function fauxClientOnglets({ listeTexte, closeLog }) {
  return {
    async initialiser() { return { ok: true, serverInfo: { name: "FauxPW" } }; },
    async appelOutil(name, args) {
      if (name === "browser_tabs") {
        if (args.action === "list") return { ok: true, texte: listeTexte };
        if (args.action === "close") { closeLog.push(args.index); return { ok: true, texte: `closed ${args.index}` }; }
        return { ok: true, texte: `tabs ${args.action}` };
      }
      return { ok: true, texte: `ok ${name}` };
    },
    sessionId: () => "faux",
  };
}

{
  const closeLog = [];
  const backend = creerBackendNavigateur({
    spawnFn: fauxSpawn, clientFactory: () => fauxClientOnglets({ listeTexte: AVEC_CONNECT, closeLog }), demarrageMs: 1500,
  });
  await backend.appel("nav_ouvrir", { url: "https://x.test" });
  assert.deepEqual(closeLog, [1],
    "G12 : ferme l'onglet connect.html (#1), PAS l'onglet http de Matteo (#0)");
  // deuxieme geste : pas de re-fermeture (une fois seulement).
  await backend.appel("nav_ouvrir", { url: "https://y.test" });
  assert.deepEqual(closeLog, [1], "ne ferme qu'UNE fois (pas a chaque geste)");
  console.log("OK backend : ferme connect une fois, cible");
}

// --- CONTRE-CONTROLE backend : aucune connect.html -> on ne ferme RIEN ---
{
  const closeLog = [];
  const backend = creerBackendNavigateur({
    spawnFn: fauxSpawn, clientFactory: () => fauxClientOnglets({ listeTexte: SANS_CONNECT, closeLog }), demarrageMs: 1500,
  });
  await backend.appel("nav_ouvrir", { url: "https://x.test" });
  assert.deepEqual(closeLog, [],
    "aucun connect.html -> aucune fermeture (on ne ferme pas un onglet de Matteo au hasard)");
  console.log("OK contre-controle backend : rien a fermer -> rien de ferme");
}

console.log("\ntest-poste-onglets : TOUT VERT");
