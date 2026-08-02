// REGRESSION VISUELLE DE L'ECRAN PROJET MOBILE (lot 1, 01/08).
//
// POURQUOI UNE SPEC SEPAREE DE `visual.spec.mjs`. Celle-la monte le pont de
// dev et capture l'application du POSTE ; elle ne peut pas voir la page
// mobile, qui est servie par un AUTRE serveur et n'est pas rendue par le
// bureau. Une baseline du bureau ne surveille donc rien de ce lot - c'est le
// motif « une surface qu'aucun vecteur ne charge ».
//
// CE QU'ELLE GARDE, ET QUE LE VECTEUR D'INTERACTIONS NE GARDE PAS. Le vecteur
// prouve des points (le nombre coupe, la section presente, le compte de
// cloture). Il ne voit pas une section qui deborde, un libelle tronque par la
// largeur, une hierarchie ecrasee. Deux instruments, deux natures de defaut.
//
// DETERMINISME : le decor pose ses dates en RELATIF (decor-tableau-bord.mjs),
// donc « il y a 3 h » se rend identiquement demain. Aucune date absolue, aucun
// identifiant tire au sort.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "/home/matteo_linux/projets/.claude/verify-kit/test.mjs";
import { settle, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { garnir } from "./decor-tableau-bord.mjs";
import { repondreArbitrage } from "../sidecar/src/decisions/repondre.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");

let WS = null;
let srv = null;
let BASE = null;
let JETON = null;
let magasinArbitrages = null;

test.beforeAll(async () => {
  WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-visuel-mobile-"));

  const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
  const { ensureProject, listProjects } = await import(
    path.join(RACINE, "sidecar/src/projects/model.mjs")
  );
  const { buildDigest, tousLesOrdres } = await import(
    path.join(RACINE, "sidecar/src/projects/aggregate.mjs")
  );
  const { previewAsset } = await import(path.join(RACINE, "sidecar/src/projects/preview.mjs"));
  const { ouvrirAppairage, appairer } = await import(
    path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
  );

  garnir(WS, ensureProject);
  // LE DECOR DES ARBITRAGES pose ses objets a l'instant du run : leur
  // anciennete se rend « a l'instant » aujourd'hui comme demain, donc la
  // capture ne vieillit pas toute seule.
  const { garnir: garnirArbitrages } = await import("./decor-arbitrages.mjs");
  const { MagasinArbitrages } = await import(
    path.join(RACINE, "sidecar/src/decisions/magasin.mjs")
  );
  magasinArbitrages = garnirArbitrages(WS, MagasinArbitrages);

  // Cable comme en prod. `withGit: false` : l'activite git d'un espace jetable
  // n'existe pas, et si elle existait elle rendrait la capture non
  // reproductible - un sha change a chaque commit.
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    listerOrdres: () => tousLesOrdres(WS),
    apercuAsset: (slug, chemin) => previewAsset(WS, slug, chemin),
    // DEUX AGENTS, ET C'EST LE POINT DE LA BASELINE DU PLANNING : un VIVANT
    // porteur d'un plan, un ETEINT. Les deux vides du plan - « aucune tache
    // annoncee » et « plan non lisible » - ne se distinguent que par leur
    // phrase, donc seule une capture montre qu'ils ne se ressemblent pas.
    etatAgents: () => [
      {
        slug: "dev",
        name: "Dev",
        color: "#8a7f6a",
        status: "working",
        plan: {
          total: 4,
          faits: 2,
          en_cours: "Relit le manifeste d'exposition",
          etape: 3,
          mesure_a: null,
          sous_agent_masque: false,
        },
      },
      { slug: "veille", name: "Veille", color: "#7a6a8a", status: "stopped", plan: null },
    ],
    // LES ARBITRAGES, branches comme en production. Sans eux la section rend
    // « pas pu etre lus » et la baseline garderait un ecran d'erreur en croyant
    // garder un ecran plein.
    listerArbitrages: () => magasinArbitrages.liste(),
    // Le geste de reponse, branche comme en production : sans lui la route
    // rendrait 501 et la baseline garderait un ecran dont les boutons ne
    // menent nulle part.
    repondreArbitrage: (params, ctx) => repondreArbitrage(magasinArbitrages, params, ctx),
    // VERSION FIGEE : le badge de l'entete est rendu sur toutes les pages
    // depuis le 02/08. Le laisser vide ferait garder « version non lue » a
    // toutes les baselines - un etat d'exception fige en reference - et le
    // brancher sur le vrai depot les ferait rougir a chaque commit.
    versionServie: {
      branche: "main",
      sha: "0000000",
      detache: false,
      portee: "commit d'origine, pas l'etat exact du code",
    },
    sentinelleUrl: null,
  });
  const port = await freePort(4631);
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  BASE = `http://127.0.0.1:${port}`;

  const { code } = ouvrirAppairage(WS);
  JETON = appairer(WS, { code, appareil: { nom: "telephone de baseline" } }).jeton;
  // LE DROIT D'AGIR, accorde au decor : sans lui l'appareil est en lecture
  // seule, et les baselines garderaient l'ecran SANS ses gestes - c'est-a-dire
  // l'etat d'exception plutot que celui de Matteo. Le second niveau est une
  // asymetrie du modele, pas un detail : il se demande explicitement.
  const { accorderAgir, etatAppairage } = await import(
    path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
  );
  const appareils = etatAppairage(WS).appareils ?? [];
  accorderAgir(WS, appareils[appareils.length - 1]?.id, { permanent: true });
});

test.afterAll(async () => {
  if (srv) await new Promise((r) => srv.close(r));
  if (WS) fs.rmSync(WS, { recursive: true, force: true });
});

/** Ouvre la page mobile appairee et entre dans un projet. */
async function ouvrirProjet(page, slug, attendu) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((j) => localStorage.setItem("roster_jeton", j), JETON);
  await page.goto(BASE);
  await page.waitForFunction(
    (s) => document.querySelector(`button.liste-projets__item[data-slug='${s}']`) !== null,
    slug,
    { timeout: 30_000 }
  );
  await page.click(`button.liste-projets__item[data-slug='${slug}']`);
  await page.waitForFunction(
    (t) => document.querySelector(".entete__projet")?.textContent === t,
    attendu,
    { timeout: 15_000 }
  );
  await settle(page);
}

test("ecran projet mobile - garni", async ({ page }) => {
  await ouvrirProjet(page, "plein", "Projet Plein");
  // Pleine hauteur : la page defile, et c'est justement le bas de l'ecran
  // (backlog, decisions, mentions de coupe) que ce lot ajoute.
  await expect(page).toHaveScreenshot("mobile-projet-garni.png", { fullPage: true });
});

test("ecran projet mobile - vide, avec le bloc de fin", async ({ page }) => {
  await ouvrirProjet(page, "vide", "Projet Vide");
  await expect(page).toHaveScreenshot("mobile-projet-vide.png", { fullPage: true });
});

/**
 * CE QUE CETTE BASELINE MONTRE, ET CE QU'ELLE NE MONTRE PAS.
 *
 * Elle montre le cas `plan` : « 2 sur 4 » et l'etape en cours, sous le nom de
 * l'agent.
 *
 * Elle NE montre PAS le cas `illisible`, et la raison est une propriete de la
 * surface qu'il vaut mieux savoir : **le planning groupe par agent A PARTIR DES
 * ORDRES**, donc un agent sans ordre n'y figure pas du tout. L'agent eteint du
 * decor n'a pas d'ordre, il est donc absent - pas parce que son plan est
 * illisible, mais parce qu'il n'a rien a faire.
 *
 * Les trois genres restent couverts par `plan-sur-planning.verif.mjs`, qui les
 * exerce sur les deux surfaces et falsifie leur distinction. Ce qui est
 * NON MESURE ICI est donc l'apparence du cas illisible, pas son comportement.
 */
test("planning mobile - ce que chaque agent compte faire", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((j) => localStorage.setItem("roster_jeton", j), JETON);
  await page.goto(BASE);
  await page.waitForFunction(() => document.querySelector("#ouvrir-planning") !== null, {
    timeout: 30_000,
  });
  await page.click("#ouvrir-planning");
  await page.waitForFunction(
    () => document.querySelectorAll("[data-groupe-agent]").length >= 1,
    { timeout: 20_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("mobile-planning-plan.png", { fullPage: true });
});

// ---------------------------------------------------------------------------
// L'ACCUEIL DU TELEPHONE AVEC SES ARBITRAGES (lot 2 du chantier 4.0, 02/08).
//
// C'est la surface que Matteo a en poche quand il n'est pas au poste, donc la
// seule ou un trou coute vraiment. La baseline garde ce que le vecteur ne voit
// pas : une section qui deborde, un libelle coupe par la largeur, une
// hierarchie ecrasee entre la question, le rattachement et la recommandation.
// ---------------------------------------------------------------------------
test("accueil mobile - les arbitrages en attente", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((j) => localStorage.setItem("roster_jeton", j), JETON);
  await page.goto(BASE);
  await page.waitForFunction(
    () => document.querySelector('[data-section="arbitrages"] [data-arbitrage]') !== null,
    { timeout: 30_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("mobile-accueil-arbitrages.png", { fullPage: true });
});
