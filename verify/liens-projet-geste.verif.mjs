// LE GESTE : Matteo saisit, corrige et RETIRE un lien depuis le bureau
// (chantier C3 du 10/09, ordre 2026-09-10-0045).
//
// POURQUOI CE VECTEUR EXISTE. Tout le reste du lot est mesure a sec : le module
// pur a ses 39 assertions, le verbe `project.links.set` a D17 dans
// `test-projet.mjs`, la baseline visuelle photographie le bloc. Aucun des trois
// ne prouve qu'un HUMAIN peut declencher quoi que ce soit. C'est exactement la
// distinction « le moteur repond » / « l'utilisateur peut declencher », et c'est
// le defaut que ce chantier corrige : la section des liens existait depuis le
// 01/08 et affichait des adresses que personne ne pouvait saisir - un moteur qui
// repondait, un ecran qui montrait, et aucun geste entre les deux.
//
// TROIS GESTES, PAS UN. Le chemin nominal (ajouter) n'est pas le seul qui compte :
//   G1 AJOUTER  - une adresse tapee sans schema devient une ancre utilisable ;
//   G2 RETIRER  - un lien retire ne revient pas. C'est le geste que l'ancienne
//                 forme ne savait PAS faire (`model.mjs` fusionnait), donc le
//                 seul dont l'absence ne se serait vue nulle part ;
//   G3 REFUSER  - une adresse au schema interdit est refusee A L'ECRAN, avec sa
//                 raison, et rien n'est ecrit. Un refus muet aurait laisse Matteo
//                 devant un champ vide sans savoir pourquoi.
//
// LA VERITE EST LUE SUR LE DISQUE, jamais dans l'ecran seul : `readProject` apres
// chaque geste. Un ecran qui affiche ce qu'on vient d'y taper est vert meme quand
// rien n'a ete ecrit - c'est l'etat local du composant qu'on mesurerait, pas
// l'ecriture.
//
// ZERO QUOTA : aucune session SDK.
//
// LE LEVIER DOIT ATTEINDRE LE NAVIGATEUR, et c'est le piege de ce vecteur-ci.
// Le geste mesure ici s'execute dans la PAGE : c'est `uiSabotaged` qui le lit,
// donc `localStorage`, pas `process.env`. Passer `ROSTER_SABOTAGE` seul aurait
// sabote le MOTEUR pendant que l'ecran, lui, continuait de se comporter
// honnetement - et le vecteur serait reste vert en croyant avoir falsifie. Le
// vecteur relaie donc la variable dans la cle `roster:ui-sabotage` via
// `initStorage`, avant le premier script de la page.
//
// Usage : node verify/liens-projet-geste.verif.mjs
//   ROSTER_SABOTAGE=liens-url-brute         -> G1 ROUGIT (l'adresse part sans schema)
//   ROSTER_SABOTAGE=liens-schema-non-filtre -> G3 ROUGIT (l'ecran ne refuse plus)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { announceSabotage } from "../sidecar/src/sabotage.mjs";
import { ongletHaut, appMontee } from "./portes.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

announceSabotage((m) => console.log("[SABOTAGE]", JSON.stringify(m.params)));

const { ensureProject, readProject } = await import(
  path.join(RACINE, "sidecar/src/projects/model.mjs")
);

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "liens-geste-"));

/**
 * LES LEVIERS, RELAYES JUSQU'A LA PAGE. `uiSabotage` lit UNE fois au chargement
 * du module, donc la cle doit etre posee avant le premier script - c'est ce que
 * fait `initStorage`. Hors ROSTER_SABOTAGE, rien n'est pose et la page se
 * comporte exactement comme en production.
 */
const SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
const LEVIERS_UI = SABOTAGE ? { "roster:ui-sabotage": SABOTAGE } : undefined;

// LE PROJET N'A NI DEPOT GIT NI LIEN : c'est le cas ou tout le chantier se joue.
// Avant le 10/09 il n'avait aucun lien possible - ni derive (pas de remote) ni
// saisi (pas de champ) - et sa section restait invisible. Le vecteur part donc de
// l'etat le plus vide qui soit, celui d'ou le premier lien doit pouvoir naitre.
ensureProject(WS, "atelier", { name: "Atelier" });

const pont = await demarrerPontDeTest({
  workspace: WS,
  cwd: RACINE,
  env: { ROSTER_CHILD_PATH: path.join(RACINE, "sidecar/test/berlioz-child.mjs") },
});

/** Appel du moteur par le pont, pour ce que le decor ne peut pas ecrire. */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

// Un agent doit exister, sinon la fenetre ne monte pas ses onglets.
await rpc("agent.create", { slug: "intendant", name: "Intendant" });

const srvVite = await startPreview({ command: pont.viteCommand() });
let s = null;
const liensAuDisque = () => readProject(WS, "atelier").links ?? [];

/**
 * Enregistre, puis attend l'UNE DES DEUX ISSUES : le formulaire se ferme, ou une
 * erreur s'affiche. Attendre la seule issue heureuse ferait mourir le vecteur par
 * TIMEOUT sous un levier, au lieu de le faire rougir sur l'assertion qui compte -
 * un vecteur qui meurt ne nomme aucun defaut.
 */
async function enregistrer() {
  await s.page.click("[data-liens-enregistrer]");
  await s.page
    .waitForFunction(
      () =>
        document.querySelector("[data-liens-modifier]") !== null ||
        document.querySelector("[data-liens-erreur]") !== null,
      { timeout: 15_000 }
    )
    .catch(() => {});
  const erreur = await s.page.textContent("[data-liens-erreur]").catch(() => null);
  // Sortir de l'edition quoi qu'il arrive : le geste suivant part d'un ecran en
  // lecture, y compris quand celui-ci a echoue.
  if (await s.page.$("[data-liens-annuler]")) await s.page.click("[data-liens-annuler]");
  return { erreur };
}

/** Pose un etat de depart PAR LE MOTEUR, puis recharge l'ecran dessus. */
async function poser(links) {
  await rpc("project.links.set", { slug: "atelier", links });
  await s.page.reload();
  await s.page.waitForFunction(appMontee, { timeout: 30_000 });
  await ongletHaut(s.page, "Projets");
  await s.page.click("button[data-projet='atelier']");
  await s.page.waitForFunction(
    () => document.querySelector("[data-liens-modifier]") !== null,
    { timeout: 15_000 }
  );
  await settle(s.page, { extraMs: 200 });
}

try {
  s = await launchPage({ device: "desktop", reducedMotion: "reduce", initStorage: LEVIERS_UI });
  const erreurs = [];
  s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  s.page.on("pageerror", (e) => erreurs.push(String(e)));
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srvVite.baseUrl, appMontee);
  await ongletHaut(s.page, "Projets");
  await s.page.click("button[data-projet='atelier']");
  await s.page.waitForFunction(
    () => document.querySelector('[data-bloc="liens-utiles"]') !== null,
    { timeout: 15_000 }
  );
  await settle(s.page, { extraMs: 300 });

  // TEMOIN : la section est bien VIDE au depart, et elle s'affiche quand meme.
  // Si elle etait deja pleine, G1 serait vrai sans le geste ; si elle etait
  // cachee, il n'y aurait aucune porte a pousser - c'est precisement le defaut
  // d'avant, ou une section vide se cachait faute de geste de saisie.
  check(
    liensAuDisque().length === 0,
    `T (temoin): le projet part SANS aucun lien (${liensAuDisque().length})`
  );
  check(
    (await s.page.textContent('[data-bloc="liens-utiles"]'))?.includes("Aucun lien"),
    "T: la section vide est visible et invite a en ajouter un"
  );

  // ---------- G1 : AJOUTER ----------
  await s.page.click("[data-liens-modifier]");
  await s.page.click("[data-liens-ajouter]");
  await s.page.fill("[data-lien-label='0']", "Site en production");
  // SANS SCHEMA, deliberement : c'est la forme la plus naturelle a taper, et
  // sans prefixe l'ancre serait RELATIVE - la webview naviguerait dans
  // l'application au lieu du site.
  await s.page.fill("[data-lien-url='0']", "www.les-100.fr");
  await enregistrer();

  const apresAjout = liensAuDisque();
  check(
    apresAjout.length === 1 && apresAjout[0].url === "https://www.les-100.fr",
    `G1: LE VRAI GESTE - le lien tape au bureau est ECRIT, avec son schema (${JSON.stringify(apresAjout)})`
  );
  const href = await s.page.getAttribute('[data-bloc="liens-utiles"] a', "href").catch(() => null);
  check(
    href === "https://www.les-100.fr",
    `G1b: ... et il redevient une ancre utilisable a l'ecran (${href})`
  );

  // ---------- G3 : REFUSER ----------
  // L'ETAT DE DEPART EST POSE PAR LE MOTEUR, pas herite de G1. Chainer les gestes
  // ferait dependre chaque assertion de la precedente : sous un levier qui casse
  // G1, G2 et G3 rougiraient par ricochet et on ne saurait plus lequel mesure
  // quoi (le vert d'a cote qui protege le rouge, en negatif).
  await poser([{ label: "Site en production", url: "https://www.les-100.fr" }]);

  await s.page.click("[data-liens-modifier]");
  await s.page.click("[data-liens-ajouter]");
  await s.page.fill("[data-lien-label='1']", "Piege");
  await s.page.fill("[data-lien-url='1']", "javascript:alert(1)");
  const refus = await enregistrer();
  check(
    /refus/i.test(refus.erreur ?? "") && /Piege/.test(refus.erreur ?? ""),
    `G3: le refus est DIT a l'ecran et NOMME le lien fautif (${refus.erreur})`
  );
  check(
    liensAuDisque().length === 1,
    `G3b: ... et rien n'est ecrit, pas meme le lien valide d'a cote (${liensAuDisque().length})`
  );

  // ---------- G2 : RETIRER ----------
  // LE GESTE QUE L'ANCIENNE FORME NE SAVAIT PAS FAIRE. `ensureProject` fusionnait
  // les liens (`{...cur.links, ...links}`), donc aucune valeur passee ne retirait
  // une cle : un lien saisi une fois etait definitif. Son absence ne se voyait
  // nulle part, puisqu'aucun ecran ne proposait de retirer quoi que ce soit.
  await poser([{ label: "Site en production", url: "https://www.les-100.fr" }]);

  await s.page.click("[data-liens-modifier]");
  await s.page.click("[data-lien-retirer='0']");
  await enregistrer();
  check(
    liensAuDisque().length === 0,
    `G2: un lien RETIRE disparait du disque et ne revient pas (${JSON.stringify(liensAuDisque())})`
  );
  check(
    (await s.page.textContent('[data-bloc="liens-utiles"]'))?.includes("Aucun lien"),
    "G2b: ... et l'ecran revient a son etat vide, invitation comprise"
  );

  check(erreurs.length === 0, `G4: 0 erreur console (${erreurs.length})`);
  if (erreurs.length) console.error(erreurs);
} finally {
  await s?.close();
  srvVite.stop?.();
  pont.arreter?.();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
