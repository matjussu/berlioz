// GARANTIE regle 9 - LE QUOTA MESURE ATTEINT UN CLIENT ARRIVE APRES COUP
// (refonte V7, lot 0b, 2026-09-11).
//
// PROPRIETE PROTEGEE. Le superviseur n'emet `quota.observed` QU'AU CHANGEMENT de
// la vue publique (`aChange`, observability/usage-oauth.mjs) - un bon choix, c'est
// ce qui rend la peremption observable, mais il a un revers : l'evenement est emis
// UNE fois et jamais rejoue. Un client qui se connecte apres cette emission ne le
// verra donc jamais, et affichera le creux "non mesure" alors que le moteur, lui, a
// la mesure - jusqu'au prochain changement REEL de pourcentage, c'est-a-dire
// potentiellement des heures. L'ecran n'invente rien, mais il avoue une ignorance
// qui n'est plus la sienne.
//
// Le pont retient donc la DERNIERE vue connue et la re-envoie a CHAQUE connexion,
// exactement comme il le fait deja pour `supervisor.ready` et `poste.journal`.
//
// CE QUE CE VECTEUR MESURE, ET POURQUOI IL LUI FAUT DEUX CONNEXIONS. Le backlog du
// pont est a USAGE UNIQUE (`backlog.splice(0)` a la premiere connexion) : un vecteur
// qui n'ouvrirait qu'UNE socket recevrait l'evenement par le backlog et serait vert
// avec ou sans retention - il mesurerait le backlog, pas le rejeu. La premiere
// connexion est donc la pour CONSOMMER le backlog, et c'est la SECONDE qui juge.
// C'est aussi la situation reelle : poser un decor de test, fermer un onglet, ou
// simplement recharger la webview ouvre une premiere socket qui mange l'evenement.
//
// FALSIFICATION (regle 9) : levier `quota-non-rejoue` -> la retention est coupee ->
// la seconde connexion ne recoit plus rien -> l'assertion ROUGIT.
//
// ZERO QUOTA CONSOMME, ET ZERO RESEAU : le quota passe par le seam
// BERLIOZ_USAGE_FIXTURE (usage-oauth.mjs), qui sert une reponse figee depuis un
// fichier. Sans lui, ce vecteur interrogerait l'endpoint OAuth reel de Matteo et
// serait a la merci du reseau - exactement l'intermittence qu'il existe pour fermer.
//
// LA FALSIFICATION EST INTERNE, ET ELLE NE PEUT PAS ETRE AUTREMENT. Ce vecteur
// SPAWNE son propre pont, donc il compose lui-meme le `ROSTER_SABOTAGE` de
// l'enfant : un `ROSTER_SABOTAGE=...` pose sur la ligne de commande n'atteint
// jamais le superviseur mesure et laisserait le run VERT. Un script
// `:falsify` a ete ecrit puis RETIRE le 2026-09-11 pour cette raison - il
// annoncait une falsification qu'il etait incapable de produire, ce qui est
// pire que pas de falsification du tout. C'est le second test ci-dessous qui
// porte le levier, en le passant a l'enfant.
//
// Meme dispositif que sidecar/test-watchdog-close.mjs, pour la meme raison.
//
// Usage : node --test sidecar/test-quota-rejeu.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEVBRIDGE = path.join(__dirname, "src/dev-bridge.mjs");
const ENFANT = path.join(__dirname, "test/berlioz-child.mjs");
// Superviseur lean : pas de daemon qmd ni de vault partage, ils n'ont rien a faire ici.
const BASE_SABOTAGE = "qmd-http-partage-absent,vault-partage-absent";

let portSeq = 8841;
const nextPort = () => portSeq++;
const delai = (ms) => new Promise((r) => setTimeout(r, ms));

// FIXTURE : la forme REELLE de la reponse de l'endpoint usage OAuth. Les
// pourcentages sont choisis distincts et non ronds pour qu'une valeur lue par
// hasard ailleurs ne puisse pas passer pour celle-ci.
const FIXTURE = {
  limits: [
    { kind: "session", group: "session", percent: 37, severity: "normal", resets_at: "2026-09-11T22:10:00.000+00:00", scope: null, is_active: true },
    { kind: "weekly_all", group: "weekly", percent: 61, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
  ],
};

function attendrePont(port, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const essai = () => {
      const s = net.connect({ host: "127.0.0.1", port });
      s.on("connect", () => { s.destroy(); resolve(); });
      s.on("error", () => {
        s.destroy();
        if (Date.now() - t0 > timeoutMs) reject(new Error(`pont ${port} pas up dans le delai`));
        else setTimeout(essai, 60);
      });
    };
    essai();
  });
}

function lancerPont({ port, sabotage }) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "quota-rejeu-"));
  const fixture = path.join(ws, "usage.json");
  fs.writeFileSync(fixture, JSON.stringify(FIXTURE));
  const proc = spawn("node", [DEVBRIDGE], {
    stdio: ["ignore", "ignore", "ignore"],
    env: {
      ...process.env,
      ROSTER_BRIDGE_PORT: String(port),
      ROSTER_BRIDGE_HOST: "127.0.0.1",
      ROSTER_WORKSPACE: ws,
      ROSTER_CHILD_PATH: ENFANT,
      BERLIOZ_USAGE_FIXTURE: fixture,
      // Le watchdog tue le moteur quand le dernier client part. Ce vecteur ferme
      // volontairement sa premiere socket : sans une grace large, il se tirerait
      // dessus entre les deux connexions.
      ROSTER_WATCHDOG_GRACE_MS: "60000",
      ROSTER_SABOTAGE: sabotage ? `${BASE_SABOTAGE},${sabotage}` : BASE_SABOTAGE,
    },
  });
  const etat = { proc, exited: false };
  proc.on("exit", () => { etat.exited = true; });
  return etat;
}

/**
 * Ouvre une socket, collecte les evenements recus pendant `fenetre` ms, referme.
 * Rend la liste des messages, bruts : le jugement se fait dehors.
 */
function ecouter(port, fenetre) {
  return new Promise((resolve, reject) => {
    const recu = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const fin = () => { try { ws.close(); } catch {} resolve(recu); };
    ws.on("open", () => setTimeout(fin, fenetre));
    ws.on("message", (d) => {
      for (const ligne of String(d).split("\n").filter(Boolean)) {
        try { recu.push(JSON.parse(ligne)); } catch { /* ligne partielle */ }
      }
    });
    ws.on("error", reject);
    setTimeout(() => reject(new Error("connexion ws timeout")), 10_000);
  });
}

const quotaMesure = (msgs) =>
  msgs.find((m) => m.event === "quota.observed" && m.params?.etat === "mesure");

const tuer = (e) => { if (!e.exited) { try { e.proc.kill("SIGKILL"); } catch {} } };

/**
 * Joue le scenario complet : premiere connexion qui CONSOMME le backlog, puis une
 * seconde qui n'a droit qu'a ce que le pont veut bien rejouer.
 */
async function scenario(sabotage) {
  const port = nextPort();
  const e = lancerPont({ port, sabotage });
  try {
    await attendrePont(port);
    // La premiere mesure est lancee au demarrage du superviseur (`void
    // declencherMesureQuota()`), mais elle passe par un await : on laisse le
    // temps a l'emission d'avoir lieu AVANT la premiere connexion, sinon le
    // backlog serait vide et les deux connexions seraient equivalentes.
    await delai(1500);
    const premiere = await ecouter(port, 1200);
    await delai(300);
    const seconde = await ecouter(port, 1200);
    return { premiere, seconde };
  } finally {
    tuer(e);
  }
}

test("POSITIF : une SECONDE connexion recoit la derniere vue de quota mesuree", async () => {
  const { premiere, seconde } = await scenario(null);

  // CONTROLE DE DECOR, et il n'est pas decoratif. Si la premiere connexion n'avait
  // rien recu, la seconde non plus, et l'assertion principale rougirait en
  // accusant la retention alors que le fautif serait la fixture, le seam, ou la
  // mesure elle-meme. Ce controle dit lequel des deux a lache.
  const q1 = quotaMesure(premiere);
  assert.ok(
    q1,
    "DECOR : la 1re connexion doit deja porter une vue de quota MESUREE (fixture + seam usage). " +
      `Recu : ${JSON.stringify(premiere.map((m) => m.event))}`,
  );
  assert.equal(q1.params.retenues.length, 2, "la vue mesuree porte ses deux retenues");

  const q2 = quotaMesure(seconde);
  assert.ok(
    q2,
    "la 2e connexion doit recevoir quota.observed alors que le superviseur n'a RIEN reemis " +
      `(le backlog a ete consomme par la 1re). Recu : ${JSON.stringify(seconde.map((m) => m.event))}`,
  );
  // LA MEME VUE, PAS UNE VUE. Rejouer un evenement vide, ou un `non-mesure`,
  // satisferait "elle recoit quelque chose" sans rien garantir du contenu.
  assert.equal(q2.params.etat, "mesure", "la vue rejouee est bien une MESURE, pas un aveu d'ignorance");
  assert.deepEqual(
    q2.params.retenues.map((r) => [r.horizon, r.utilisation]),
    [["cinq-heures", 37], ["sept-jours", 61]],
    "la vue rejouee porte les pourcentages de la fixture, a l'identique",
  );
});

test("FALSIFICATION (levier quota-non-rejoue) : la 2e connexion redevient aveugle", async () => {
  const { premiere, seconde } = await scenario("quota-non-rejoue");

  // Le levier ne doit toucher QUE la retention. La 1re connexion recoit toujours
  // l'evenement par le backlog : un levier qui casserait aussi la mesure ne
  // prouverait pas que c'est bien le rejeu qui portait la garantie.
  assert.ok(
    quotaMesure(premiere),
    "sous levier, la 1re connexion recoit ENCORE la vue par le backlog : le levier coupe le rejeu, pas la mesure",
  );
  assert.equal(
    quotaMesure(seconde),
    undefined,
    "sous levier, la 2e connexion ne recoit AUCUNE vue de quota - c'est le defaut du 10/09, remis a l'identique",
  );
});
