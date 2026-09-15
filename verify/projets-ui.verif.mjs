// Vecteur PROJETS PAR LES VRAIS GESTES - creation, ADOPTION, assets,
// decisions, et l'etiquette "importee" qui ne se perd pas.
//
// Registre 21/07 : "Creation d'un projet : AUCUN geste dans l'interface"
// (4e cas du motif moteur-complet-injoignable). Ce vecteur ferme la ligne
// par l'ecran : tout part du clic, tout se verifie sur le DISQUE du moteur.
//
// L'ADOPTION est prouvee sur un VRAI depot git : cree en decor avec un
// commit anterieur, lie au projet par le formulaire, et l'activite git
// apparait au tableau de bord sans autre geste.
//
// L'exigence de rejeu (Jarvis, go du 22/07) est mesuree : l'etiquette
// "importee" survit au redemarrage du moteur + suppression du cache digest
// + regeneration - c'est la que les etiquettes meurent en silence.
//
// REECRIT LE 03/08, ET IL ETAIT ROUGE SUR UN ECRAN QUI N'EXISTE PLUS.
//
// Il remplissait `input[aria-label='Slug du projet']`, `Nom du projet` et un
// `textarea[aria-label='Dépôts liés']`. Mesure du 03/08, `git log -S` sur tout
// le depot : ces champs ont bien existe, dans `ProjectSetup.tsx` (ajoutes par
// `22a2ddb`), et `4408b51` a SUPPRIME le composant entier - « les champs de
// chemin disparaissent ». Le vecteur decrivait donc fidelement un ecran mort
// depuis, et personne ne l'avait suivi.
//
// (Le diagnostic qui circulait - « cet attribut n'a jamais existe » - etait
// faux, et il l'etait parce qu'il avait ete etabli en cherchant dans
// `Projets.tsx`, qui n'a jamais porte le formulaire. Une absence constatee
// dans le mauvais fichier n'est pas une absence.)
//
// CE QUE LE VECTEUR NE PEUT PLUS COUVRIR, ET IL FAUT LE LIRE AVEC. Creer un
// projet ne se fait plus par un formulaire qui appelle `project.create` : le
// bouton ouvre l'INTENDANCE, qui confie le travail a un agent
// (`intendance.creer` -> `lancerIntendance`). Deux raisons de ne pas piloter
// ce chemin ici, et aucune n'est un manque de courage :
//   - il consomme du QUOTA et dure le tour d'un agent, alors que ce vecteur
//     annonce zero session SDK ;
//   - le choix du dossier lie passe par `@tauri-apps/plugin-dialog`, une
//     boite NATIVE qui n'existe pas dans un navigateur sans Tauri.
// La creation par l'intendant reste donc NON COUVERTE PAR L'ECRAN. Ce qui la
// couvre a sec : `sidecar/test-intendance.mjs`.
//
// CE QU'IL COUVRE A LA PLACE, et qui aurait attrape la derive : P1a verifie
// que la porte ouvre le formulaire REEL, avec ses champs d'aujourd'hui, et que
// les champs morts ne sont PAS revenus. Le projet dont le tableau de bord est
// ensuite eprouve est pose par le VERBE MOTEUR, en decor assume - ce qui est
// mesure a partir de la est l'ecran du tableau de bord, pas la creation.
//
// IL NE TUE PLUS LE PORT DE LA PRODUCTION. Il faisait `fuser -k 8790/tcp`,
// comme 30 autres, parce que le front portait `ws://localhost:8790` en dur.
// Trois de ces coupures rapprochees le 03/08 au matin ont fait renoncer la
// sentinelle : 13 minutes d'ecran noir sur le telephone de Matteo. Le port est
// desormais surchargeable (`VITE_BRIDGE_PORT`), et ce vecteur prend un port
// libre. Les 30 autres restent a convertir - BACKLOG 6.17.
//
// Usage : node verify/projets-ui.verif.mjs
// Falsification : ROSTER_SABOTAGE=import-etiquette-perdue
//   -> les controles de provenance rougissent (disque ET ecran).
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
  freePort,
} from "../../.claude/verify-kit/harness.mjs";
import { ongletHaut, ouvrirProjet, ouvrirCreationProjet } from "./portes.mjs";

const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-projets-ui-"));
// Le depot de decor vit sous le VRAI HOME. Il y etait pour etre SAISI en
// forme tilde - c'est la saisie humaine qui avait casse la recette du 22/07,
// lien mort en silence. Ce cas n'est plus eprouve ici : plus aucun champ de
// chemin n'existe a l'ecran depuis `4408b51`, le dossier se choisit par une
// boite native. Le depot reste sous le HOME pour ne pas changer le decor sous
// les assertions qui suivent. Dossier jetable, nettoye au finally.
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".roster-verif-repo-"));
const SLUG = "mon-projet";
const DIR = path.join(WS, "projects", SLUG);

// Captures d'un run sabote : hors depot, jamais a la place des nominales.
const CAPTURES = process.env.ROSTER_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "roster-projets-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(CAPTURES, { recursive: true });

// Decor : un VRAI depot d'avant Roster, avec un commit reconnaissable.
execSync(
  `git init -q && git -c user.email=t@t -c user.name=Test add -A && ` +
    `git -c user.email=t@t -c user.name=Test commit -q --allow-empty -m "premier commit avant roster"`,
  { cwd: REPO }
);

// Un fichier d'avant Roster a importer, et un livrable natif.
const VIEUX = path.join(REPO, "maquette-2025.txt");
fs.writeFileSync(VIEUX, "maquette d'avant Roster\n");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "roster-projets-natif-"));
// LES DEUX DOCUMENTS VIVENT DANS LE DEPOT LIE, et c'est ce qui a change le
// 27/08 : les assets ne sont plus ATTACHES un par un, ils sont DECOUVERTS en
// scannant la racine. Un fichier pose ailleurs (l'ancien TMP) ne serait jamais
// vu - non pas parce que l'ecran le cache, mais parce que rien ne va le
// chercher. Le decor suit donc le producteur reel.
const NATIF = path.join(REPO, "rapport-du-jour.txt");
fs.writeFileSync(NATIF, "livrable natif\n");

const lireDecisions = () => {
  const p = path.join(DIR, "decisions.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};

// UN PORT LIBRE, JAMAIS CELUI DE LA PRODUCTION. La ligne d'avant etait
// `fuser -k 8790/tcp` : elle tuait le Berlioz servi au telephone a chaque
// lancement de ce vecteur. On demande un port au systeme a la place.
const PORT_PONT = await freePort(18790);

function spawnBridge() {
  return spawn("node", ["sidecar/src/dev-bridge.mjs"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_BRIDGE_PORT: String(PORT_PONT) },
  });
}

/** Un appel au moteur, par le meme pont que l'ecran. Sert a POSER LE DECOR. */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${PORT_PONT}`);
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
      ws.send(JSON.stringify({ id: 1, method, params }) + "\n");
    });
  } finally {
    ws.close();
  }
}
function attendreDemarrage(b) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    b.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
}

let bridge = spawnBridge();
let srv = null;
let s = null;
try {
  await attendreDemarrage(bridge);
  srv = await startPreview({
    // Le bundle servi ici pointe le pont de CE vecteur, pas celui de la
    // production. Sans cette variable, le front garde `8790` en dur et la
    // seule facon de le satisfaire serait de liberer le port de Berlioz.
    command: `VITE_BRIDGE_PORT=${PORT_PONT} ./node_modules/.bin/vite --port {port} --strictPort`,
  });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- P0 : la porte existe SANS aucun projet ----------
  // La liste des projets et sa porte de creation vivent dans l'onglet PROJETS
  // depuis la refonte du 26/07 : elles etaient dans la colonne laterale, au
  // milieu des agents, avec lesquels elles n'avaient aucun rapport. Depuis le
  // 15/09 (retrait de la colonne laterale de Projets.tsx), la seule porte de
  // creation est la carte « + Importer ou créer » de la vitrine : P0 l'exige
  // DANS sa surface, et plus dans le texte de toute la page.
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="projets"]') !== null,
    { timeout: 30_000 },
  );
  const porteVide = await s.page.evaluate(() =>
    [...document.querySelectorAll('[data-surface="accueil-projets"] button')].some((b) =>
      b.innerText.toLowerCase().includes("importer ou créer"),
    ),
  );
  check(porteVide, "P0: la porte de creation existe avec ZERO projet (la ligne du registre)");

  // ---------- P1a : la porte ouvre le formulaire REEL ----------
  //
  // C'EST L'ASSERTION QUI AURAIT ATTRAPE LA DERIVE. L'ancienne version
  // remplissait trois champs sans jamais verifier qu'ils existaient : quand
  // `4408b51` a supprime `ProjectSetup.tsx`, le vecteur est devenu rouge en
  // accusant l'application, alors que c'est lui qui decrivait un ecran mort.
  // Un `fill` sur un selecteur absent leve, et une levee n'attribue rien.
  await ouvrirCreationProjet(s.page);
  // On attend la SURFACE, pas un texte. L'attente d'avant (« la page contient
  // "nouveau projet" ») etait deja vraie AVANT le clic : c'etait le libelle du
  // bouton de la colonne qu'on venait de cliquer, celui-la meme que P0 lisait.
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="intendance"]') !== null,
    null,
    { timeout: 10_000 },
  );
  // L'intendance ouvre sur DEUX gestes - importer un dossier, ou creer. Les
  // champs de creation ne sont rendus que dans la seconde branche : mesurer
  // sans avoir choisi le geste lisait l'ecran d'import et concluait « les
  // champs n'existent pas ». C'est ce qu'a fait le premier jet de ce
  // controle, et il accusait l'application.
  await s.page.click("[data-geste='creation']");
  await s.page.waitForFunction(
    () => document.querySelector('[aria-label="Nom du projet"]') !== null,
    { timeout: 10_000 }
  );
  const formulaire = await s.page.evaluate(() => {
    const lab = (l) => Boolean(document.querySelector(`[aria-label="${l}"]`));
    return {
      nom: lab("Nom du projet"),
      but: lab("But du projet"),
      dossier: lab("Choisir un dossier lié"),
      // Les champs de l'ecran MORT. Ils ne doivent pas revenir sans que ce
      // vecteur le sache.
      slug: lab("Slug du projet"),
      depots: Boolean(document.querySelector('textarea[aria-label="Dépôts liés"]')),
    };
  });
  check(
    formulaire.nom && formulaire.but,
    `P1a: le formulaire reel porte ses deux champs (nom ${formulaire.nom}, but ${formulaire.but})`
  );
  check(
    formulaire.dossier,
    "P1a: le dossier lie se choisit par une boite NATIVE, pas par une saisie de chemin"
  );
  check(
    !formulaire.slug && !formulaire.depots,
    `P1a: les champs de l'ecran supprime par 4408b51 ne sont pas revenus ` +
      `(slug ${formulaire.slug}, depots ${formulaire.depots})`
  );

  // ---------- P1b : le projet est POSE PAR LE MOTEUR, decor assume ----------
  //
  // Le reste du vecteur eprouve le TABLEAU DE BORD, pas la creation. Passer
  // par le verbe evite d'embarquer une session d'agent (quota, duree
  // indeterminee) dans un vecteur qui annonce zero session SDK. Ce qui est
  // perdu par rapport a l'ancienne version, dit plutot que taise : la saisie
  // d'un chemin en forme TILDE et son developpement ne sont plus eprouves,
  // parce que plus aucun champ de chemin n'existe a l'ecran.
  //
  // TOUT LE DECOR EST POSE ICI, EN UNE FOIS, ET CE N'EST PAS UN GOUT DE
  // RANGEMENT. Le pont de dev est MONO-CLIENT - « le dernier client connecte
  // recoit tout » (`dev-bridge.mjs`). Chaque appel moteur ouvre donc une
  // seconde connexion qui PREND LA PLACE de la page : celle-ci cesse de
  // recevoir les evenements et ne se rafraichit plus. Mesure du 03/08 : en
  // posant un asset au milieu du parcours, l'attente de son apparition a
  // l'ecran a expire au bout de 30 s alors que le fichier etait bien sur le
  // disque - le vecteur accusait l'affichage d'un defaut qu'il venait de
  // provoquer lui-meme.
  //
  // On pose donc tout AVANT, et le rechargement qui suit rend la page derniere
  // connectee. Les gestes qui restent pilotes a l'ecran (les decisions) le
  // sont apres, sans aucun appel moteur entre eux.
  await rpc("project.create", { slug: SLUG, name: "Mon Projet", repos: [REPO] });
  // Aucune attache : `project.asset.attach` A ETE RETIRE avec le chantier
  // reflet-du-dossier (27/08, supervisor.mjs:5020). Ce vecteur l'appelait
  // encore et MOURAIT dessus ("methode inconnue") - mesure du 10/09 : il rendait
  // 4 verdicts sur 22, les 18 suivants n'etaient pas rouges, ils n'etaient PAS
  // ATTEINTS. Un vecteur qui s'arrete au tiers ne garde pas les deux tiers
  // restants, et son "VERDICT INCOMPLET" pouvait passer pour un incident de
  // machine. Les documents sont desormais poses sur le DISQUE (ci-dessus) et
  // decouverts par le scan, comme en production.

  const pj = JSON.parse(fs.readFileSync(path.join(DIR, "project.json"), "utf8"));
  check(pj.slug === SLUG, "P1b: le projet pose en decor EXISTE sur le disque");
  check(
    Array.isArray(pj.repos) && pj.repos[0] === REPO,
    `P1b: le depot d'avant Roster est LIE au projet (${pj.repos?.[0]})`
  );

  // On repart de l'accueil : l'intendance est ouverte par-dessus, et le
  // rechargement est le moyen le plus sur de la refermer sans dependre d'un
  // libelle de bouton qui bougera lui aussi un jour.
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("mon projet"),
    { timeout: 30_000 }
  );
  await ouvrirProjet(s.page, SLUG);
  // Attente TRANSFORMEE en verdict : un timeout doit rougir CE controle,
  // pas crasher le vecteur (remarque de review du 22/07).
  const gitVisible = await s.page
    .waitForFunction(() => document.body.innerText.toLowerCase().includes("premier commit avant roster"), {
      timeout: 30_000,
    })
    .then(() => true)
    .catch(() => false);
  check(
    gitVisible,
    "P1c: l'activite git d'AVANT Roster est lisible au tableau de bord sans autre geste"
  );

  // ---------- P1d : LA BARRE DE SPECS (retouches R2 du 15/09) ----------
  // Recette de Matteo (ordre 2026-09-15-1108) : garder Statut, Cree et Derniere
  // activite ; retirer Agents, Ouvertes, Livrees cette sem., Clos et Branche ;
  // ajouter le nombre de commits. Le compte ATTENDU vient du DEPOT (git
  // rev-list), ni de l'ecran ni du digest : un ecran qui recopie un digest faux
  // s'accorderait avec lui. Ce depot a moins de 10 commits, donc ce verdict tient
  // le RENDU ; le discriminant total / liste tronquee est tenu par test-projet
  // (D18, 12 commits). Temoin : la specbar est lue (Statut y est), donc les
  // absences mesurees sont des absences.
  const specbar = await s.page.evaluate(() => {
    const surface = document.querySelector('[data-surface="tableau-bord-projet"]');
    const bar = surface?.querySelector(".rk-specbar");
    return {
      libelles: [...(bar?.querySelectorAll(".rk-spec .rk-libelle") ?? [])].map((e) => e.textContent.trim()),
      commits: bar?.querySelector('[data-spec="commits"] b')?.textContent.trim() ?? null,
      compteurs: surface?.querySelectorAll("[data-compteur]").length ?? -1,
    };
  });
  const attenduCommits = Number(execSync(`git -C "${REPO}" rev-list --count HEAD`, { encoding: "utf8" }).trim());
  check(
    specbar.libelles.includes("Statut") && specbar.libelles.includes("Commits"),
    `P1d (temoin): la specbar est lue, Statut et Commits y sont (${specbar.libelles.join(", ")})`
  );
  const specsRetirees = ["Agents", "Ouvertes", "Livrées cette sem.", "Clos", "Branche"].filter((l) =>
    specbar.libelles.includes(l)
  );
  check(
    specsRetirees.length === 0 && specbar.compteurs === 0,
    `P1d: Agents, Ouvertes, Livrées cette sem., Clos et Branche ont quitte la specbar (restantes : ${specsRetirees.join(", ") || "aucune"}, compteurs=${specbar.compteurs})`
  );
  check(
    specbar.commits === String(attenduCommits),
    `P1d: la spec Commits porte le total du DEPOT (ecran=${specbar.commits}, git rev-list=${attenduCommits})`
  );

  // ---------- P2 : les documents du dossier, et ce que l'ECRAN en fait ----------
  //
  // CE QUE CE BLOC MESURAIT AVANT, ET POURQUOI IL NE LE MESURE PLUS. Il jugeait
  // l'etiquette de PROVENANCE d'un asset ("importee" vs natif) et le fait que
  // l'ecran groupe l'avant-Roster a part. Cette notion N'EXISTE PLUS : le
  // chantier reflet-du-dossier (27/08) a retire l'attache et avec elle la
  // provenance - `scan.mjs` et `model.mjs` n'en portent aucune trace, et
  // `AssetCard.tsx` le dit en toutes lettres ("il n'a plus d'agent ni de
  // provenance"). Ces quatre assertions ne pouvaient donc plus passer : elles ne
  // gardaient pas une propriete, elles decrivaient une fonctionnalite supprimee.
  //
  // On ne les remplace pas par du vide. Ce qui reste vrai et precieux est
  // conserve : les documents du dossier sont RESTITUES a l'ecran (c'est la ou
  // vivait le defaut du 22/07, un ecrivain sans lecteur), et la FORME de cette
  // restitution est desormais jugee ci-dessous.
  const rendus = await s.page
    .waitForFunction(
      () => {
        const t = document.body.innerText.toLowerCase();
        return t.includes("maquette-2025.txt") && t.includes("rapport-du-jour.txt");
      },
      { timeout: 30_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(rendus, "P2: les documents du dossier lie sont DECOUVERTS et rendus a l'ecran");
  await settle(s.page, { extraMs: 400 });

  // ---------- P2bis : UNE SEULE LISTE, sans en-tetes de familles ----------
  //
  // Retrait du groupement (recette Matteo, ordre 2026-09-10-1254). C'est une
  // garantie STRUCTURELLE cote module - `grouperAssets` et `FAMILLES` n'existent
  // plus, il n'y a rien a saboter - et une garantie structurelle doit dire par
  // quel AUTRE moyen elle est verifiee. C'est ici : a l'ecran, sur le DOM rendu.
  //
  // Deux controles, parce qu'ils tombent differemment. Le compte de grilles
  // attrape un retour du groupement (une grille par famille) ; le vocabulaire
  // attrape des en-tetes qu'on reintroduirait SANS multiplier les grilles. L'un
  // sans l'autre laisserait la moitie du chemin ouverte.
  const formeAssets = await s.page.evaluate(() => {
    const surface = document.querySelector('[data-surface="assets"]');
    if (!surface) return null;
    return {
      grilles: surface.querySelectorAll("[data-assets-grille]").length,
      texte: surface.innerText,
    };
  });
  check(
    formeAssets?.grilles === 1,
    `P2bis: la section Assets rend UNE seule grille (${formeAssets?.grilles ?? "surface introuvable"})`
  );
  // TEMOIN POSITIF DE L'INSTRUMENT, avant la conclusion negative qui suit.
  // "aucun en-tete de famille" et "je ne lis rien du tout" rendent le meme
  // verdict : sans ce controle, une surface vide ou un selecteur casse
  // signeraient une liste plate. On exige donc que le lecteur voie bien le
  // CONTENU de la section - un nom de document qu'on sait rendu.
  check(
    (formeAssets?.texte ?? "").includes("maquette-2025.txt"),
    `P2bis: temoin - le lecteur voit bien le contenu de la section (${(formeAssets?.texte ?? "").length} caractere(s)), donc l'absence mesuree ci-dessous en est une`
  );
  // Les titres de familles d'avant le 10/09. On les nomme pour ce qu'ils sont :
  // un vocabulaire retire. Aucun ne doit reapparaitre comme en-tete.
  const FAMILLES_RETIREES = ["Images", "Textes", "PDF", "Bureautique", "Données", "Autres"];
  const revenus = FAMILLES_RETIREES.filter((t) =>
    new RegExp(`^\\s*${t}\\s*\\d*\\s*$`, "m").test(formeAssets?.texte ?? "")
  );
  check(
    revenus.length === 0,
    revenus.length === 0
      ? "P2bis: aucun en-tete de famille dans la section Assets - la liste est plate"
      : `P2bis: des en-tetes de familles sont revenus (${revenus.join(", ")}) : la page est de nouveau coupee en blocs`
  );
  // CAPTURE DE LA SECTION, pour l'oracle vision. La baseline
  // `tableau-bord-projet.png` ne la couvre PAS : elle est prise en
  // `fullPage: false` a 1440x900 et la section Assets est sous la ligne de
  // flottaison (mesure du 10/09 - cette baseline reste verte apres le retrait
  // du groupement, ce qui se lirait a tort comme "rien n'a bouge"). C'est donc
  // ici, et par une capture d'ELEMENT, que la forme se regarde.
  const surfaceAssets = await s.page.$('[data-surface="assets"]');
  if (surfaceAssets) await surfaceAssets.screenshot({ path: path.join(CAPTURES, "assets-liste-plate.png") });

  // ---------- P3 : decisions, LISIBLES, jamais fondues ----------
  //
  // LA DECISION IMPORTEE EST POSEE PAR LE VERBE depuis le 15/09. Ce vecteur
  // cochait la case « importée (avant Berlioz) » du formulaire ; la case est
  // retiree (recette de Matteo, ordre 2026-09-15-1108) et le formulaire n'ecrit
  // plus de provenance. Le verbe l'accepte toujours : c'est par lui que
  // l'etiquette entre dans ce decor, et ce qui reste juge ICI est son RENDU.
  await rpc("project.decision", {
    slug: SLUG,
    title: "framework choisi avant Roster",
    by: "import",
    provenance: "importee",
  });
  check(
    lireDecisions()[0]?.provenance === "importee",
    "P3 (decor): la decision importee porte l'etiquette sur le DISQUE"
  );
  // LA PAGE EST RECHARGEE APRES L'APPEL. Le pont est mono-client : un appel pose
  // par une seconde socket pendant que la page ecoute fait de celle-ci la
  // derniere connectee, et le dev-bridge previent lui-meme que les autres
  // « perdent les reponses » (ALERTE mono-client). Mesure du 15/09 : sans ce
  // rechargement, les deux verdicts de visibilite plus bas ont rougi alors que le
  // disque portait bien les deux decisions. Meme patron que `poser()` dans
  // liens-projet-geste.verif.mjs.
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("mon projet"), null, {
    timeout: 30_000,
  });
  await ouvrirProjet(s.page, SLUG);
  await s.page
    .waitForFunction(() => document.body.innerText.toLowerCase().includes("framework choisi avant roster"), null, {
      timeout: 30_000,
    })
    .catch(() => {});
  // LE FORMULAIRE N'OFFRE PLUS LA CASE, ET SON BOUTON S'APPELLE « AJOUTER ».
  // Chaque absence a son temoin dans le meme lecteur : le champ de titre est la
  // (la case manque a un formulaire present), et « Ajouter » est la (« Consigner »
  // manque a une rangee de boutons presente).
  const formDecision = await s.page.evaluate(() => {
    const libelles = [...document.querySelectorAll('[data-surface="tableau-bord-projet"] button')].map(
      (b) => b.textContent?.trim()
    );
    return {
      titre: document.querySelector("input[aria-label='Titre de la décision']") !== null,
      caseImportee:
        document.querySelector('input[aria-label="Décision importée d\'avant Berlioz"]') !== null ||
        document.querySelector('[data-surface="tableau-bord-projet"] input[type="checkbox"]') !== null,
      ajouter: libelles.includes("Ajouter"),
      consigner: libelles.includes("Consigner"),
    };
  });
  check(
    formDecision.titre && !formDecision.caseImportee,
    `P3: le formulaire de decision n'offre plus la case « importée » (titre=${formDecision.titre}, case=${formDecision.caseImportee})`
  );
  check(
    formDecision.ajouter && !formDecision.consigner,
    `P3: son bouton s'appelle « Ajouter » (ajouter=${formDecision.ajouter}, consigner=${formDecision.consigner})`
  );
  await s.page.fill("input[aria-label='Titre de la décision']", "decision native du jour");
  await s.page.fill("input[aria-label='Justification de la décision']", "parce que mesure");
  await s.page.click("button:text-is('Ajouter')");
  const t4 = Date.now();
  while (lireDecisions().length < 2 && Date.now() - t4 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(
    lireDecisions().length === 2 && (lireDecisions()[1]?.provenance ?? null) === null,
    `P3: la decision AJOUTEE a l'ecran part SANS provenance, donc native (${JSON.stringify(lireDecisions()[1] ?? null)})`
  );
  await settle(s.page, { extraMs: 400 });
  const ecranDecisions = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    ecranDecisions.includes("framework choisi avant roster") &&
      ecranDecisions.includes("importée · avant berlioz"),
    "P3: la decision importee est VISIBLE, badge porte - plus d'ecrivain sans lecteur"
  );
  check(
    ecranDecisions.includes("decision native du jour"),
    "P3: la decision native est visible, sans badge"
  );
  // Non-fusion : la section Activite recente (decisions d'approbation du
  // hub) ne contient PAS les decisions de projet.
  const activite = await s.page.evaluate(() => {
    const el = [...document.querySelectorAll("div")].find((d) =>
      d.textContent?.startsWith("Activité récente")
    );
    return el?.textContent ?? "";
  });
  check(
    !activite.includes("framework choisi avant Roster"),
    "P3: les decisions de PROJET ne se fondent pas dans les decisions d'approbation"
  );
  await s.page.screenshot({ path: path.join(CAPTURES, "projet-adopte.png") });

  // ---------- P4 : L'ETIQUETTE SURVIT AU REJEU ----------
  // Redemarrage du moteur + cache digest supprime + rechargement de page :
  // le digest est REGENERE depuis les fichiers, et l'etiquette doit
  // revenir a l'ecran.
  //
  // ASSERTION SCINDEE le 10/09. Elle exigeait DEUX etiquettes a la fois : celle
  // d'un ASSET ("avant berlioz (importé)") et celle d'une DECISION ("importée ·
  // avant berlioz"). La premiere porte sur la provenance d'asset, retiree le
  // 27/08 avec l'attache - elle ne pouvait plus etre vraie. Reunies par un `&&`,
  // la moitie morte faisait tomber la moitie VIVANTE : la survie de l'etiquette
  // de decision au rejeu n'etait plus gardee par rien, alors qu'elle tient
  // toujours. On ne garde donc que ce qui existe, et on le nomme pour ce qu'il
  // est.
  bridge.kill();
  await new Promise((r) => bridge.on("exit", r));
  fs.rmSync(path.join(DIR, "digest.json"), { force: true });
  bridge = spawnBridge();
  await attendreDemarrage(bridge);
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  // Apres rechargement on revient sur l'ACCUEIL : la liste des projets vit
  // dans son onglet depuis la refonte du 26/07.
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("mon projet"), {
    timeout: 30_000,
  });
  await ouvrirProjet(s.page, SLUG);
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("décisions de projet"),
    { timeout: 30_000 }
  );
  await settle(s.page, { extraMs: 400 });
  const apresRejeu = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    apresRejeu.includes("importée · avant berlioz"),
    "P4: l'etiquette d'une DECISION importee SURVIT au redemarrage + regeneration du digest, jusqu'a l'ecran"
  );

  check(s.consoleErrors.length === 0, `P5: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(REPO, { recursive: true, force: true });
  fs.rmSync(TMP, { recursive: true, force: true });
}

done();
