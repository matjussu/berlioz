// CE QUI EST SERVI LE DIT - vecteur du badge de version (02/08).
//
// LE DEFAUT QU'IL FERME. La sentinelle relance Berlioz depuis l'arbre de
// travail principal, donc n'importe quelle branche montee pour une verification
// part en production au relevement suivant. Deux fois en deux jours : le 01/08
// par un `git switch` volontaire - 50 minutes de code non merge sur le
// telephone de Matteo - et le 02/08 sans que personne fasse rien, la sentinelle
// l'ayant fait seule pendant que des vecteurs tuaient le pont. Les deux se
// seraient vus en trois secondes si la page l'avait dit.
//
// CE QUE CE VECTEUR NE PROUVE PAS, et il faut le lire avec : le badge ne FERME
// pas la fenetre, il la rend visible. Seul un arbre de production separe la
// fermerait, et c'est un arbitrage de Matteo.
//
// LE POINT DUR EST LE LEVIER. Un badge sans levier prouve seulement qu'il y a
// un badge. `version-badge-ment` le fait annoncer `main` alors qu'on sert une
// branche : l'assertion centrale doit alors rougir. Sans ca, on aurait remplace
// une fenetre invisible par une fenetre surveillee par un temoin qu'on n'a
// jamais vu rougir - ce qui est pire, parce qu'on cesserait de regarder.
//
// TROIS ETATS, comme partout : une version lue, une version ABSENTE (le serveur
// n'a pas su la relever), et le badge sabote. « Je ne sais pas quelle version
// je sers » ne doit jamais se rendre comme `main`.
//
// ZERO QUOTA : aucune session SDK, aucun depot reel - un faux `.git` de trois
// fichiers suffit, et il rend le SHA attendu previsible.
//
// Usage : node verify/version-servie.verif.mjs
//   (le levier `version-badge-ment` est pose PAR le vecteur, sur les deux bras
//   qui en ont besoin - il n'y a rien a passer en environnement)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  launchPage,
  makeCheck,
  freePort,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { versionArbre, libelleVersion } = await import(
  path.join(RACINE, "sidecar/src/version-arbre.mjs")
);

// ---------------------------------------------------------------------------
// LE RELEVEUR, a sec. Un faux depot : la valeur attendue est ECRITE ici, donc
// le vecteur ne se compare pas au resultat de la fonction qu'il juge.
// ---------------------------------------------------------------------------
const FAUX = fs.mkdtempSync(path.join(os.tmpdir(), "faux-depot-berlioz-"));
fs.mkdirSync(path.join(FAUX, ".git", "refs", "heads"), { recursive: true });
fs.writeFileSync(path.join(FAUX, ".git", "HEAD"), "ref: refs/heads/feature/un-essai\n");
fs.mkdirSync(path.join(FAUX, ".git", "refs", "heads", "feature"), { recursive: true });
fs.writeFileSync(
  path.join(FAUX, ".git", "refs", "heads", "feature", "un-essai"),
  "abcdef1234567890abcdef1234567890abcdef12\n"
);

const V = versionArbre(FAUX);
check(
  V?.branche === "feature/un-essai" && V?.sha === "abcdef1",
  `R1: le releveur rend la branche et le commit court (${V?.branche} ${V?.sha})`
);
check(
  libelleVersion(V) === "feature/un-essai · abcdef1",
  `R2: le libelle est celui que les deux surfaces diront (${libelleVersion(V)})`
);
check(
  libelleVersion(null) === "version non lue",
  "R3: une version ABSENTE se dit, elle ne se remplace pas par une valeur plausible"
);
check(
  typeof V?.portee === "string" && /non commitees/.test(V.portee),
  "R4: la valeur porte SA PROPRE LIMITE - le commit d'origine n'est pas l'etat exact du code"
);

// ---------------------------------------------------------------------------
// L'ECRAN
// ---------------------------------------------------------------------------
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-version-"));

/** Monte un serveur mobile appaire, ouvre la page, rend le texte de l'entete. */
async function surLEcran(versionServie, sabotage = null) {
  const port = await freePort(4617);
  const srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [],
    etatAgents: () => [],
    sentinelleUrl: null,
    ...(versionServie ? { versionServie } : {}),
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const { code } = ouvrirAppairage(WS);
  const jeton = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } }).jeton;
  const s = await launchPage({
    device: "mobile",
    initStorage: {
      roster_jeton: jeton,
      ...(sabotage ? { "roster:ui-sabotage": sabotage } : {}),
    },
  });
  const erreurs = [];
  s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  s.page.on("pageerror", (e) => erreurs.push(String(e)));
  try {
    await s.page.goto(`http://127.0.0.1:${port}`, { waitUntil: "networkidle" });
    await s.page.waitForFunction(() => document.querySelector("[data-version]") !== null, {
      timeout: 15_000,
    });
    return {
      texte: await s.page.evaluate(
        () => document.querySelector("[data-version]")?.textContent ?? ""
      ),
      titre: await s.page.evaluate(
        () => document.querySelector("[data-version]")?.getAttribute("title") ?? ""
      ),
      nonLue: await s.page.evaluate(
        () => document.querySelector("[data-version]")?.hasAttribute("data-non-lue") ?? false
      ),
      entete: await s.page.evaluate(
        () => document.querySelector(".entete__source")?.innerText ?? ""
      ),
      erreurs,
      page: s.page,
      fermer: async () => {
        await s.close().catch(() => {});
        await new Promise((r) => srv.close(r));
      },
    };
  } catch (e) {
    await s.close().catch(() => {});
    await new Promise((r) => srv.close(r));
    throw e;
  }
}

// ---- 1. la version servie s'affiche ----
{
  const e = await surLEcran(V);
  check(
    e.texte.includes("feature/un-essai") && e.texte.includes("abcdef1"),
    `E1: la page DIT quelle version la sert (« ${e.texte} »)`
  );
  check(
    /Berlioz/.test(e.entete),
    "E2: TEMOIN POSITIF - l'entete existe toujours, le badge s'y ajoute au lieu de la remplacer"
  );
  check(
    /non commitees/.test(e.titre),
    "E3: la limite voyage avec la valeur jusqu'a l'ecran (infobulle)"
  );
  check(e.erreurs.length === 0, `E4: 0 erreur console (${e.erreurs.length})`);
  await e.page.screenshot({ path: `${OUT}/version-servie.png`, fullPage: false });
  await e.fermer();
}

// ---- 2. version NON RELEVEE : l'ecran le dit, il n'invente pas ----
{
  const e = await surLEcran(null);
  check(
    e.nonLue && /non lue/i.test(e.texte),
    `E5: sans releve, la page dit qu'elle NE SAIT PAS (« ${e.texte} »)`
  );
  check(
    !/main/.test(e.texte),
    "E6: et elle ne dit surtout pas `main` - une valeur plausible serait pire qu'un aveu"
  );
  await e.fermer();
}

// ---- 3. LE LEVIER : on fait mentir le badge, et on exige qu'il mente ----
//
// C'est le point dur du lot. Un badge sans levier prouve seulement qu'il y a un
// badge : il pourrait etre un libelle en dur que rien ne relie a ce qui est
// servi. Ici on force le mensonge et on VERIFIE qu'il se produit - donc que
// l'affichage est bien commande par la donnee, et qu'un temoin capable de le
// casser existe.
{
  const e = await surLEcran(V, "version-badge-ment");
  check(
    /main/.test(e.texte) && !e.texte.includes("feature/un-essai"),
    `E7: LEVIER - le badge PEUT mentir : il annonce « ${e.texte} » alors qu'on sert feature/un-essai`
  );
  await e.fermer();
}

// ---- 4. ET LE SENS INVERSE : sous le levier POSE PARTOUT, E1 rougit ----
//
// Sans ce bras, « E1 est verte » ne distinguerait pas un badge fidele d'un
// badge qui affiche toujours quelque chose. On relance la premiere mesure avec
// le levier, et on exige qu'elle ne tienne PLUS. C'est la falsification de
// l'assertion centrale, dans le meme run et le meme instrument.
{
  const e = await surLEcran(V, "version-badge-ment");
  const tiendrait = e.texte.includes("feature/un-essai") && e.texte.includes("abcdef1");
  check(
    !tiendrait,
    "E8: FALSIFICATION - sous le levier, l'assertion E1 ne tient plus (elle mesure donc bien le rendu)"
  );
  await e.fermer();
}

fs.rmSync(FAUX, { recursive: true, force: true });
fs.rmSync(WS, { recursive: true, force: true });
done();
