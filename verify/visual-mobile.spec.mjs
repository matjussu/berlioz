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

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");

let WS = null;
let srv = null;
let BASE = null;
let JETON = null;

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

  // Cable comme en prod. `withGit: false` : l'activite git d'un espace jetable
  // n'existe pas, et si elle existait elle rendrait la capture non
  // reproductible - un sha change a chaque commit.
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    listerOrdres: () => tousLesOrdres(WS),
    apercuAsset: (slug, chemin) => previewAsset(WS, slug, chemin),
    etatAgents: () => [{ slug: "dev", name: "Dev", color: "#8a7f6a", status: "idle" }],
    sentinelleUrl: null,
  });
  const port = await freePort(4631);
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  BASE = `http://127.0.0.1:${port}`;

  const { code } = ouvrirAppairage(WS);
  JETON = appairer(WS, { code, appareil: { nom: "telephone de baseline" } }).jeton;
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
