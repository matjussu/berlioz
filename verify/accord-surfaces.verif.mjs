// L'ACCORD DES DEUX SURFACES SUR LE MEME ORDRE (lot 5, 01/08).
//
// CE QU'AUCUN VECTEUR NE FAISAIT AVANT CELUI-CI : lever le BUREAU et le
// TELEPHONE dans le meme run, sur le MEME espace de travail, et exiger qu'ils
// disent la meme chose. Chacun avait ses vecteurs, chacun etait vert, et ils
// se contredisaient - le bureau affichait « 2 ouvertes » quand le telephone
// affichait « 1 ouverte », sur les memes donnees, pendant douze heures.
//
// DEUX ASSERTIONS SEPAREES PEUVENT DIVERGER SANS QUE RIEN NE ROUGISSE. C'est
// exactement le defaut repare ici, et c'est pourquoi ce vecteur ne verifie pas
// deux compteurs cote a cote : il verifie leur EGALITE.
//
// LE REPLI QU'ON A REFUSE, et il faut qu'il reste refuse : lire le digest une
// fois et verifier que les deux ecrans en derivent « logiquement ». Ce serait
// comparer la donnee a elle-meme, et ca resterait vert le jour ou une surface
// la lit de travers - c'est-a-dire le jour du defaut. Ce qui tranche, c'est ce
// qui est RENDU, aux deux endroits.
//
// ET L'EGALITE NE SUFFIT PAS. Deux surfaces qui se trompent de la MEME facon
// s'accordent parfaitement. Le vecteur exige donc aussi la valeur ATTENDUE,
// connue du decor : trois ordres, dont un clos-non-livre, un livre, un ouvert.
//
// LE BUREAU A QUITTE CE VECTEUR LE 15/09 (recette de Matteo, ordre
// 2026-09-15-1108, R2). Les compteurs « Ouvertes » et « Clos » sont retires de
// la barre de specs du bureau, et avec eux leur marque `data-compteur` : il n'y
// a plus DEUX surfaces qui comptent les ordres d'un projet, donc plus d'accord a
// mesurer. Retires et nommes au titre de D7 : A0 (le bureau rend un compte), A2
// et A3 (l'egalite des deux comptes). A4 et A5, qui exigeaient la valeur ATTENDUE
// du decor, jugent desormais le TELEPHONE : la seconde moitie de la garantie -
// deux surfaces fausses de la meme facon s'accorderaient - ne porte plus que sur
// la seule surface qui compte encore. Le pont de dev et le serveur Vite, qui ne
// servaient que le bureau, sont retires avec lui.
//
// FALSIFICATION de l'ancienne garantie d'accord : sans objet depuis le retrait.
// Celle qui reste (A4/A5) est la valeur du decor lue sur le telephone.
//
// Usage : node verify/accord-surfaces.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  launchPage,
  makeCheck,
  freePort,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { garnir } from "./decor-tableau-bord.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-accord-"));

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

// UN SEUL DECOR, UN SEUL ESPACE. Si chaque surface avait le sien, on
// comparerait deux mondes et l'accord ne voudrait plus rien dire.
garnir(WS, ensureProject);

// LA VERITE DU DECOR, ecrite ici et pas deduite de ce que les ecrans rendent.
// Trois ordres : `ord-clos` (acked PUIS clos par l'humain), `ord-livre`
// (done), `ord-ouvert` (acked). Un seul est donc encore ouvert.
const ATTENDU_OUVERTES = 1;
const ATTENDU_CLOS = 1;

let srvMobile = null;
let s = null;
try {
  // ---------- le TELEPHONE : serveur mobile sur l'espace du decor ----------
  srvMobile = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    listerOrdres: () => tousLesOrdres(WS),
    apercuAsset: (slug, chemin) => previewAsset(WS, slug, chemin),
    etatAgents: () => [{ slug: "dev", name: "Dev", color: "#8a7f6a", status: "idle" }],
    sentinelleUrl: null,
  });
  const portMobile = await freePort(4671);
  await new Promise((r) => srvMobile.listen(portMobile, "127.0.0.1", r));
  const BASE_MOBILE = `http://127.0.0.1:${portMobile}`;
  const { code } = ouvrirAppairage(WS);
  const jeton = appairer(WS, { code, appareil: { nom: "telephone d'accord" } }).jeton;

  s = await launchPage({ initStorage: { roster_jeton: jeton } });

  // ---------- LE TELEPHONE REND SON COMPTE ----------
  await s.page.setViewportSize({ width: 390, height: 844 });
  await s.page.goto(BASE_MOBILE);
  await s.page.waitForFunction(
    () => document.querySelector("button.liste-projets__item[data-slug='plein']") !== null,
    { timeout: 30_000 }
  );
  await s.page.click("button.liste-projets__item[data-slug='plein']");
  await s.page.waitForFunction(
    () => document.querySelector('[data-pouls="ouvertes"]') !== null,
    { timeout: 20_000 }
  );
  await settle(s.page);
  const lireMobile = (nom) =>
    s.page.$eval(`[data-pouls="${nom}"]`, (e) => Number(e.textContent.match(/\d+/)?.[0]));
  const mobileOuvertes = await lireMobile("ouvertes");
  const mobileClos = await lireMobile("clos");

  check(
    Number.isInteger(mobileOuvertes),
    `A1 (precondition): l'ecran projet du TELEPHONE s'est charge et rend un compte (${mobileOuvertes})`
  );

  // ---------- ET IL A RAISON ----------
  // La verite vient du DECOR, pas de ce que l'ecran affiche.
  check(
    mobileOuvertes === ATTENDU_OUVERTES,
    `A4: le compte est JUSTE - un ordre clos-non-livre n'est pas ouvert ` +
      `(rendu=${mobileOuvertes}, attendu=${ATTENDU_OUVERTES})`
  );
  check(
    mobileClos === ATTENDU_CLOS,
    `A5: le geste de cloture est compte ` + `(rendu=${mobileClos}, attendu=${ATTENDU_CLOS})`
  );

  check(s.consoleErrors.length === 0, `A6: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srvMobile) await new Promise((r) => srvMobile.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
