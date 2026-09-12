// LA FICHE D'ORDRE DU BUREAU NE SE FIGE PAS (refonte V7, lot 3b).
//
// CE QU'IL MESURE, et c'est une seule chose : un ordre qui CHANGE pendant que
// sa fiche est ouverte se voit dans la fiche. Avant ce lot, `RosterWindow.tsx`
// tenait un `OrderView` COPIE au moment du clic et jamais re-derive : on
// pouvait clore un ordre et continuer a lire "Marquer clos" dans la fiche
// restee ouverte par-dessus.
//
// LE GESTE QUI CHANGE L'ORDRE VIENT DE DEHORS, ET IL LE FAUT. Le seul geste
// interne (le bouton "Marquer clos" de la fiche) REFERME la fiche : il ne peut
// donc rien prouver sur une fiche qui reste ouverte. On clot par le moteur, et
// la chaine est reelle de bout en bout : `order.clore` ecrit la cloture ET emet
// `project.changed` (supervisor.mjs), evenement sur lequel le front relit
// `order.list` (useRoster.ts). Aucun sondage n'est en jeu : au bureau il n'y a
// pas de tick, et ce vecteur ne pretend donc pas mesurer une fraicheur
// periodique - il mesure qu'un EVENEMENT traverse jusqu'a la fiche ouverte.
//
// PAR LA SOCKET DE LA PAGE, JAMAIS PAR CELLE DU VECTEUR. Le pont de dev est
// mono-client : un appel `rpc` du vecteur pendant qu'une page est ouverte rend
// cette page sourde pour la suite, sans erreur. On capture donc la socket de
// l'application (script d'init) et on parle par elle, comme accord.verif.mjs.
//
// UN ORDRE **ET UN AGENT** PAR SCENARIO, et les deux moities de cette regle ont
// ete apprises a leurs depens.
//   1er jet : les deux scenarios partageaient le meme ordre. Le premier le
//   CLOSAIT, et une carte close quitte "En cours" (`colonnes-planning.mjs`,
//   filtre `!o.clos`) : le second ne trouvait plus rien a cliquer.
//   2e jet : deux ordres distincts, mais pour le MEME agent. Or "En cours" est
//   un etat COURANT et garde AU PLUS UNE carte par agent (l'ordre `acked` le
//   plus recent). Le second ordre a donc mange la place du premier, et le
//   scenario sans levier cherchait une carte que la derivation n'avait aucune
//   raison de rendre.
// Dans les deux cas le rouge parlait de ma mecanique de test, pas du produit.
// Chaque scenario a desormais son ordre ET son destinataire.
//
// LA SONDE REND LE TEXTE, PAS SEULEMENT DES BOOLEENS. Premier jet : elle rendait
// trois predicats, tous faux, et il etait impossible de savoir POURQUOI. Une
// sonde qui jette ce qu'elle a vu ne se diagnostique pas.
//
// CE QU'IL NE MESURE PAS, et pourquoi ce n'est pas un oubli : la garantie
// "la fiche ne survit pas a son referent" (un ordre DISPARU de la liste ferme
// la fiche). Elle n'est pas exercable ici : le bus est en AJOUT SEUL
// (`tousLesOrdres` derive de `readAllEnvelopes`) et il n'existe AUCUN verbe de
// retrait d'ordre - grep a zero sur `order.delete|order.retrait|supprimerOrdre|
// retirerOrdre` dans `sidecar/src/`, le 12/09. Fabriquer un scenario de
// disparition prouverait autre chose que ce qui peut arriver. Cette garantie
// est donc prouvee LA OU elle peut l'etre, a l'unite :
// `src/lib/fiche-ordre.test.mjs`, cas "E".
//
// Usage : node verify/fiche-ordre.verif.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launchPage, makeCheck, startPreview } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { poserEnveloppe, enveloppe } from "./decor-ordres.mjs";
import { ongletHaut } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-fiche-"));

// UN ORDRE ET UN AGENT PAR SCENARIO : "En cours" ne garde qu'UNE carte par
// agent, donc deux ordres sur le meme destinataire n'en montreraient qu'une.
const ORDRES = {
  vif: {
    id: "2026-09-12-1000-claudette-fiche-vive",
    titre: "Fiche vive, elle suit son ordre",
    to: "claudette",
    h: 10,
  },
  fige: {
    id: "2026-09-12-1100-vigie-fiche-figee",
    titre: "Fiche figee, temoin du levier",
    to: "vigie",
    h: 11,
  },
};

const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });
const rpc = (m, p) => pont.rpc(m, p);

// L'EMETTEUR DOIT EXISTER AUTANT QUE LE DESTINATAIRE : les reponses d'un ordre
// sont adressees A l'emetteur, et sans boite ou les ecrire elles disparaissent -
// l'ordre resterait "envoye" alors qu'il a ete accuse.
await rpc("agent.create", {
  slug: "jarvis",
  name: "Jarvis",
  description: "orchestration",
  allowed_tools: ["Read"],
  claude_md: "# Jarvis\n",
});
await rpc("agent.create", {
  slug: "claudette",
  name: "Claudette",
  description: "développement",
  allowed_tools: ["Read"],
  claude_md: "# Claudette\n",
});
// LE SECOND DESTINATAIRE existe pour une raison de derivation, pas de decor :
// "En cours" ne garde qu'une carte par agent, donc chaque scenario a besoin du
// sien pour que sa carte existe en meme temps que l'autre.
await rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "veille",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});

// DES ORDRES ACCUSES : ils ont donc une carte en "En cours", cliquable, et ils
// ne sont PAS clos - c'est l'etat de depart que la cloture devra faire bouger.
const ts = (h, m) => new Date(Date.UTC(2026, 8, 12, h, m)).toISOString();
let n = 0;
for (const o of Object.values(ORDRES)) {
  poserEnveloppe(
    WS,
    enveloppe({
      id: `fiche-${++n}`,
      ts: ts(o.h, 0),
      from: "jarvis",
      to: o.to,
      type: "order",
      payload: { order_id: o.id, title: o.titre, project: "berlioz", priority: "normal" },
    }),
  );
  poserEnveloppe(
    WS,
    enveloppe({
      id: `fiche-${++n}`,
      ts: ts(o.h, 1),
      from: o.to,
      to: "jarvis",
      type: "order-ack",
      payload: { order_id: o.id },
    }),
  );
}

const srv = await startPreview({ command: pont.viteCommand() });

/** Capture la socket de l'application : c'est par elle qu'on parlera au moteur
 *  pendant que la page est ouverte (pont mono-client). */
const INSTRUMENTS = () => {
  const Origine = window.WebSocket;
  window.WebSocket = class extends Origine {
    constructor(...a) {
      super(...a);
      window.__socketApp = this;
    }
  };
};

async function ouvrir(sabotage) {
  const s = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    init: INSTRUMENTS,
    initStorage: sabotage ? { "roster:ui-sabotage": sabotage } : null,
  });
  s.trames = [];
  s.erreurs = [];
  s.page.on("websocket", (ws) => ws.on("framereceived", (f) => s.trames.push(String(f.payload))));
  s.page.on("console", (m) => m.type() === "error" && s.erreurs.push(m.text()));
  s.page.on("pageerror", (e) => s.erreurs.push(String(e)));
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
  await s.page.waitForFunction(
    () =>
      document.querySelector('[data-surface="barre-haute"]') !== null &&
      document.querySelector('[data-surface="rideau"]') === null,
    null,
    { timeout: 30_000 },
  );
  return s;
}

let idAppel = 700_000;
/** Une requete par la socket de la PAGE ; sa reponse est lue dans ses trames. */
async function parLaPage(s, method, params) {
  const id = ++idAppel;
  await s.page.evaluate(
    ({ id, method, params }) => window.__socketApp.send(JSON.stringify({ id, method, params }) + "\n"),
    { id, method, params },
  );
  const fin = Date.now() + 10_000;
  while (Date.now() < fin) {
    for (const t of s.trames)
      for (const l of t.split("\n")) {
        let m;
        try {
          m = JSON.parse(l);
        } catch {
          continue;
        }
        if (m.id === id) {
          if (!m.ok) throw new Error(`${method} : ${m.error?.message ?? "echec"}`);
          return m.result;
        }
      }
    await s.page.waitForTimeout(50);
  }
  throw new Error(`${method} : aucune reponse par la socket de la page`);
}

/** L'etat de la fiche, TEXTE COMPRIS. Une sonde qui ne rend que des predicats
 *  ne se diagnostique pas quand ils sont tous faux. */
const etatFiche = (page) =>
  page.evaluate(() => {
    const f = document.querySelector('[data-surface="fiche-ordre"]');
    if (!f) return { absente: true };
    const t = f.innerText ?? "";
    return {
      absente: false,
      texte: t.replace(/\s+/g, " ").slice(0, 300),
      marquerClos: /Marquer clos/i.test(t),
      rouvrir: /Rouvrir/i.test(t),
      ditClos: /\bClos\b/i.test(t),
    };
  });

/** Ce que le Planning montre, pour diagnostiquer une carte introuvable. */
const texteDuPlanning = (page) =>
  page.evaluate(
    () =>
      (document.querySelector('[data-surface="planning"]')?.innerText ?? "(pas de surface planning)")
        .replace(/\s+/g, " ")
        .slice(0, 400),
  );

/**
 * Le scenario, joue a l'identique avec et sans levier : ouvrir la fiche d'un
 * ordre NON clos, le clore PAR LE MOTEUR pendant qu'elle est ouverte, et
 * regarder ce que la fiche dit ensuite.
 */
async function scenario(sabotage, ordre) {
  const s = await ouvrir(sabotage);
  try {
    await ongletHaut(s.page, "Planning");
    await s.page.waitForFunction(
      () => document.querySelector('[data-surface="planning"]') !== null,
      null,
      { timeout: 20_000 },
    );
    const cible = `[data-surface="planning"] button:has-text(${JSON.stringify(ordre.titre)})`;
    const carte = await s.page
      .waitForSelector(cible, { timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    if (!carte) {
      return { carteVue: false, planning: await texteDuPlanning(s.page), erreurs: s.erreurs };
    }
    await s.page.click(cible);
    await s.page.waitForFunction(
      () => document.querySelector('[data-surface="fiche-ordre"]') !== null,
      null,
      { timeout: 20_000 },
    );
    const avant = await etatFiche(s.page);

    // LA CLOTURE VIENT DU MOTEUR, pas du bouton de la fiche (qui la refermerait).
    await parLaPage(s, "order.clore", { order_id: ordre.id, note: null });

    // On attend que la fiche OUVERTE le dise. Le timeout est une mesure, pas une
    // patience : si rien n'arrive en 10 s, c'est que l'evenement ne traverse pas.
    const suivi = await s.page
      .waitForFunction(
        () => /Rouvrir/i.test(document.querySelector('[data-surface="fiche-ordre"]')?.innerText ?? ""),
        null,
        { timeout: 10_000 },
      )
      .then(() => true)
      .catch(() => false);

    return { carteVue: true, avant, apres: await etatFiche(s.page), suivi, erreurs: s.erreurs };
  } finally {
    await s.close();
  }
}

// ===========================================================================
// SANS LEVIER : la fiche suit l'ordre.
// ===========================================================================
{
  const r = await scenario(null, ORDRES.vif);
  check(r.carteVue === true, `la carte de l'ordre est sur le Planning (sinon : ${r.planning ?? ""})`);
  // TEMOIN DE DECOR d'abord : sans lui, "la fiche dit Rouvrir" pourrait etre
  // vrai parce que l'ordre etait deja clos au depart, et on mesurerait le decor.
  check(
    r.avant?.marquerClos === true && r.avant?.rouvrir === false,
    `TEMOIN decor : a l'ouverture, l'ordre n'est PAS clos - fiche = "${r.avant?.texte ?? "(absente)"}"`,
  );
  check(
    r.suivi === true,
    "D : l'ordre clos PENDANT que la fiche est ouverte se voit dans la fiche (elle offre Rouvrir)",
  );
  check(
    r.apres?.rouvrir === true && r.apres?.marquerClos === false,
    `D : le pied a bascule, il n'offre plus de clore un ordre deja clos - fiche = "${r.apres?.texte ?? "(absente)"}"`,
  );
  check(r.erreurs.length === 0, `0 erreur console (${r.erreurs.length})`);
  if (r.erreurs.length) console.error(r.erreurs);
}

// ===========================================================================
// SOUS LEVIER : le gel est de retour, et les checks ci-dessus DOIVENT rougir.
// ===========================================================================
{
  const r = await scenario("fiche-figee-a-l-ouverture", ORDRES.fige);
  check(
    r.carteVue === true && r.avant?.marquerClos === true,
    `TEMOIN : sous levier, la fiche s'ouvre pareil (le levier fige le rendu, il ne casse pas l'ouverture) - fiche = "${r.avant?.texte ?? "(absente)"}"`,
  );
  check(
    r.suivi === false && r.apres?.rouvrir === false,
    `TEMOIN : sous fiche-figee-a-l-ouverture, la fiche reste sur sa copie d'ouverture apres la cloture - le check D rougit - fiche = "${r.apres?.texte ?? "(absente)"}"`,
  );
  check(r.erreurs.length === 0, `page temoin : 0 erreur console (${r.erreurs.length})`);
  if (r.erreurs.length) console.error(r.erreurs);
}

await srv.stop?.();
pont.arreter();
done();
