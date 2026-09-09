// VECTEUR des liens utiles d'un projet : forme, adresse, depot, icone
// (chantier C3 du 10/09, ordre 2026-09-10-0045).
//
// L'ENTREE N'EST PAS INVENTEE. Le decor ecrit de vrais project.json par le VRAI
// createur du produit (`ensureProject`, sidecar/src/projects/model.mjs), monte de
// VRAIS depots git avec de VRAIS remotes, et fait produire les depots par le VRAI
// agregateur (`buildDigest`). Un fixture ecrit a la main testerait l'idee que je
// me fais de ces sorties, pas ces sorties (memoire
// `feedback_test_inventing_its_own_input`). C'est ce qui compte particulierement
// ici : la moitie du chantier consiste a lire une forme HERITEE qui existe sur le
// disque de Matteo, et personne ne peut la deviner de memoire.
//
// LE DECOR PORTE SES PROPRES TEMOINS. Avant de juger que « le depot stocke prime
// sur le derive », on VERIFIE que les deux adresses different : si elles
// coincidaient, la propriete serait vraie sans priorite et le vecteur serait une
// tautologie verte.
//
// FALSIFICATION (regle 9), quatre leviers, un par propriete. Le moteur les lit
// dans ROSTER_SABOTAGE, la webview dans localStorage (uiSabotage) ; ce vecteur
// les lit dans ROSTER_SABOTAGE et les INJECTE au meme endroit que l'appelant reel
// - le levier vit donc la ou le vecteur execute, et non dans une branche du test
// qui se sauterait elle-meme (memoire `feedback_vector_branching_on_its_own_lever`).
//
//   ROSTER_SABOTAGE=liens-url-brute              -> A1 ROUGIT
//   ROSTER_SABOTAGE=liens-schema-non-filtre      -> A3, N5 ROUGISSENT
//   ROSTER_SABOTAGE=liens-depot-toujours-derive  -> D1 et D3 ROUGISSENT
//   ROSTER_SABOTAGE=liens-icone-toujours-neutre  -> I1, I2 ROUGISSENT
//
// Les tests nommes FALSIFICATION, eux, injectent leur levier EN DUR et restent
// verts dans les deux modes : ce sont eux qui etablissent que le levier change
// bien l'observation, et non qu'il se contente d'exister.
//
// Usage : node --test src/lib/liens-projet.test.mjs   (cable dans `pnpm test:unit`)
//         pnpm test:liens-projet:falsify              (les quatre leviers, doit rougir)

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { ensureProject, readProject } from "../../sidecar/src/projects/model.mjs";
import { buildDigest } from "../../sidecar/src/projects/aggregate.mjs";
import {
  GENRE_DEPOT,
  adresseUtilisable,
  iconeDeLHote,
  liensAEcrire,
  listeLiensAffichee,
  normaliserLiens,
  repoWebUrl,
  resoudreDepot,
} from "./liens-projet.mjs";

// ---------- DECOR : de vrais project.json, de vrais depots, le vrai agregateur ----------

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "liens-projet-ws-"));

/** Un depot git reel, avec le remote demande (ou aucun). Le remote est pose sous
 *  sa forme SSH pour exercer la branche `git@` de repoWebUrl : c'est la forme que
 *  rend `git remote get-url origin` sur un clone ssh, et elle n'est pas
 *  interchangeable avec la forme https. */
function depotReel(nom, remote) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `liens-repo-${nom}-`));
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["-C", dir, "config", "user.email", "t@t.t"]);
  execFileSync("git", ["-C", dir, "config", "user.name", "Test"]);
  fs.writeFileSync(path.join(dir, "a.txt"), "un\n");
  execFileSync("git", ["-C", dir, "add", "."]);
  execFileSync("git", ["-C", dir, "commit", "-q", "-m", "feat: premier commit"]);
  if (remote) execFileSync("git", ["-C", dir, "remote", "add", "origin", remote]);
  return dir;
}

const REPO_AVEC_REMOTE = depotReel("avec", "git@github.com:matjussu/exemple.git");
const REPO_SANS_REMOTE = depotReel("sans", null);

// PROJET 1 - forme HERITEE (map cle -> url), telle qu'elle est encore ecrite sur
// le disque de Matteo. Quatre cas, et le troisieme est celui qui compte : une cle
// inconnue doit rester visible, la filtrer ferait disparaitre une saisie.
ensureProject(WS, "herite", {
  name: "Projet Herite",
  repos: [REPO_AVEC_REMOTE],
  links: {
    site: "https://exemple.fr",
    "tableau-de-suivi": "https://suivi.exemple.fr",
    brouillon: "",
    piege: "javascript:alert(1)",
  },
});

// PROJET 2 - forme d'AUJOURD'HUI, avec un depot STOCKE qui contredit le remote.
// L'adresse stockee differe volontairement de celle que produirait le remote :
// c'est le temoin T1 ci-dessous.
ensureProject(WS, "stocke", {
  name: "Projet Stocke",
  repos: [REPO_AVEC_REMOTE],
  links: [
    { label: "Dépôt interne", url: "https://git.exemple.fr/matjussu/exemple", genre: GENRE_DEPOT },
    { label: "Site", url: "https://www.les-100.fr" },
  ],
});

// PROJET 3 - le cas memoire-m1 : un dossier lie qui n'est PAS un depot git, donc
// aucun remote a deriver, et un depot STOCKE qui est la seule facon d'avoir un
// lien. C'est le defaut d'origine du chantier.
ensureProject(WS, "sans-remote", {
  name: "Projet Sans Remote",
  repos: [REPO_SANS_REMOTE],
  links: [{ label: "Dépôt", url: "https://github.com/matjussu/sans-remote", genre: GENRE_DEPOT }],
});

// PROJET 4 - ni remote, ni depot stocke : il ne doit PAS y avoir de lien depot.
ensureProject(WS, "muet", { name: "Projet Muet", repos: [REPO_SANS_REMOTE] });

const digest = (slug) => buildDigest(WS, slug);
const REPOS_AVEC = digest("herite").repos;
const REPOS_SANS = digest("muet").repos;

/**
 * LES LEVIERS TELS QUE L'APPELANT LES PASSERAIT. Hors ROSTER_SABOTAGE, les quatre
 * sont faux et les appels ci-dessous sont exactement ceux de la production.
 */
const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const LEVIERS = {
  urlBrute: actifs.has("liens-url-brute"),
  schemaNonFiltre: actifs.has("liens-schema-non-filtre"),
  depotToujoursDerive: actifs.has("liens-depot-toujours-derive"),
  iconeToujoursNeutre: actifs.has("liens-icone-toujours-neutre"),
};

// ---------- TEMOINS DU DECOR ----------

test("T0 (temoin): le decor a bien ecrit la forme HERITEE sur le disque, pas la nouvelle", () => {
  const brut = readProject(WS, "herite").links;
  assert.ok(!Array.isArray(brut), "sans map sur le disque, N1 a N3 ne mesureraient rien");
  assert.equal(brut.site, "https://exemple.fr");
});

test("T1 (temoin): l'adresse STOCKEE du depot differe de celle que rendrait le remote", () => {
  const derive = repoWebUrl(REPOS_AVEC.find((r) => r.available)?.remote);
  const stocke = readProject(WS, "stocke").links.find((l) => l.genre === GENRE_DEPOT).url;
  assert.equal(derive, "https://github.com/matjussu/exemple");
  assert.notEqual(
    stocke,
    derive,
    "si les deux coincidaient, « le stocke prime » serait vrai sans priorite",
  );
});

test("T2 (temoin): le projet sans remote en a REELLEMENT aucun, et son depot est joignable", () => {
  const r = REPOS_SANS.find((x) => x.available);
  assert.ok(r, "le depot doit exister et etre lisible, sinon T2 est vrai par accident");
  assert.equal(r.remote, null, "sans cette absence, D3 ne mesurerait pas le cas memoire-m1");
});

// ---------- NORMALISATION DE LA FORME ----------

test("N1: la map heritee devient un tableau, et une cle CONNUE prend son libelle", () => {
  const liens = normaliserLiens(readProject(WS, "herite").links, LEVIERS);
  assert.ok(Array.isArray(liens));
  assert.deepEqual(liens[0], { label: "Site en production", url: "https://exemple.fr" });
});

test("N2: une cle INCONNUE reste visible, rendue telle quelle", () => {
  const liens = normaliserLiens(readProject(WS, "herite").links, LEVIERS);
  const l = liens.find((x) => x.label === "tableau-de-suivi");
  assert.ok(l, "filtrer sur le vocabulaire ferait DISPARAITRE une saisie");
  assert.equal(l.url, "https://suivi.exemple.fr");
});

test("N3: une cle SANS adresse garde sa ligne, avec une adresse vide", () => {
  const liens = normaliserLiens(readProject(WS, "herite").links, LEVIERS);
  const l = liens.find((x) => x.label === "brouillon");
  assert.ok(l, "une saisie sans valeur ne s'evapore pas");
  assert.equal(l.url, "");
  assert.equal(l.refus, undefined, "vide n'est pas refuse : ce sont deux etats differents");
});

test("N4: la forme d'aujourd'hui traverse sans etre touchee, genre compris", () => {
  const liens = normaliserLiens(readProject(WS, "stocke").links, LEVIERS);
  assert.deepEqual(liens, [
    { label: "Dépôt interne", url: "https://git.exemple.fr/matjussu/exemple", genre: GENRE_DEPOT },
    { label: "Site", url: "https://www.les-100.fr" },
  ]);
});

test("N5: une adresse REFUSEE garde sa ligne, sans adresse, et le dit", () => {
  const liens = normaliserLiens(readProject(WS, "herite").links, LEVIERS);
  const l = liens.find((x) => x.label === "piege");
  assert.ok(l, "supprimer la ligne ferait disparaitre une saisie sans le dire");
  assert.equal(l.url, "", "une adresse refusee ne devient jamais une ancre");
  assert.equal(l.refus, "schema");
});

test("N6: entree absente, vide ou residuelle -> tableau vide, jamais une exception", () => {
  assert.deepEqual(normaliserLiens(undefined), []);
  assert.deepEqual(normaliserLiens({}), []);
  assert.deepEqual(normaliserLiens([]), []);
  assert.deepEqual(normaliserLiens([{ label: "  ", url: "  " }]), []);
});

// ---------- ADRESSE ----------

test("A1: une saisie sans schema en recoit un (sinon la webview navigue en relatif)", () => {
  assert.equal(adresseUtilisable("www.les-100.fr", LEVIERS), "https://www.les-100.fr");
});

test("A2: une saisie avec schema n'est pas retouchee", () => {
  assert.equal(adresseUtilisable("http://exemple.fr/a?b=1", LEVIERS), "http://exemple.fr/a?b=1");
});

test("A3: un schema autre que http(s) est REFUSE", () => {
  assert.equal(adresseUtilisable("javascript:alert(1)", LEVIERS), null);
  assert.equal(adresseUtilisable("data:text/html,<script>x</script>", LEVIERS), null);
  assert.equal(adresseUtilisable("file:///etc/passwd", LEVIERS), null);
});

test("A4: une saisie vide est ACCEPTEE et rendue vide (elle n'est pas refusee)", () => {
  assert.equal(adresseUtilisable("", LEVIERS), "");
  assert.equal(adresseUtilisable("   ", LEVIERS), "");
  assert.equal(adresseUtilisable(undefined, LEVIERS), "");
});

test("FALSIFICATION liens-url-brute : la saisie part sans schema et devient inutilisable", () => {
  const honnete = adresseUtilisable("www.les-100.fr");
  const sabote = adresseUtilisable("www.les-100.fr", { urlBrute: true });
  assert.equal(honnete, "https://www.les-100.fr");
  assert.equal(sabote, null, "sous levier, A1 doit tomber");
  assert.notEqual(honnete, sabote, "le levier doit changer la sortie");
});

test("FALSIFICATION liens-schema-non-filtre : javascript: redevient une ancre", () => {
  const honnete = adresseUtilisable("javascript:alert(1)");
  const sabote = adresseUtilisable("javascript:alert(1)", { schemaNonFiltre: true });
  assert.equal(honnete, null);
  assert.equal(sabote, "javascript:alert(1)", "sous levier, A3 doit tomber");
  assert.notEqual(honnete, sabote, "le levier doit changer la sortie");
});

// ---------- DEPOT ----------

test("D1: le depot STOCKE prime sur le remote git", () => {
  const liens = normaliserLiens(readProject(WS, "stocke").links, LEVIERS);
  assert.deepEqual(resoudreDepot({ liens, repos: REPOS_AVEC }, LEVIERS), {
    url: "https://git.exemple.fr/matjussu/exemple",
    source: "stocke",
  });
});

test("D2: sans lien stocke, le depot est DERIVE du remote reel (forme ssh comprise)", () => {
  const liens = normaliserLiens(readProject(WS, "herite").links, LEVIERS);
  assert.deepEqual(resoudreDepot({ liens, repos: REPOS_AVEC }, LEVIERS), {
    url: "https://github.com/matjussu/exemple",
    source: "derive",
  });
});

test("D3: un projet SANS remote a quand meme son depot des qu'il est stocke", () => {
  const liens = normaliserLiens(readProject(WS, "sans-remote").links, LEVIERS);
  assert.deepEqual(resoudreDepot({ liens, repos: REPOS_SANS }, LEVIERS), {
    url: "https://github.com/matjussu/sans-remote",
    source: "stocke",
  });
});

test("D4: ni remote ni lien stocke -> aucun depot, pas un lien mort", () => {
  const liens = normaliserLiens(readProject(WS, "muet").links, LEVIERS);
  assert.equal(resoudreDepot({ liens, repos: REPOS_SANS }, LEVIERS), null);
});

test("D5: un lien de genre depot SANS adresse ne prend pas la place de la derivation", () => {
  const liens = [{ label: "Dépôt", url: "", genre: GENRE_DEPOT }];
  assert.deepEqual(resoudreDepot({ liens, repos: REPOS_AVEC }, LEVIERS), {
    url: "https://github.com/matjussu/exemple",
    source: "derive",
  });
});

test("D6: entree absente -> null, jamais une exception", () => {
  assert.equal(resoudreDepot(), null);
  assert.equal(resoudreDepot({}, LEVIERS), null);
});

test("FALSIFICATION liens-depot-toujours-derive : les DEUX moities du defaut reviennent", () => {
  const stocke = normaliserLiens(readProject(WS, "stocke").links);
  const sansRemote = normaliserLiens(readProject(WS, "sans-remote").links);
  const levier = { depotToujoursDerive: true };

  // Moitie 1 : le stocke ne prime plus, le remote reprend la main (D1 tombe).
  assert.equal(resoudreDepot({ liens: stocke, repos: REPOS_AVEC }, levier).source, "derive");
  assert.notEqual(
    resoudreDepot({ liens: stocke, repos: REPOS_AVEC }, levier).url,
    resoudreDepot({ liens: stocke, repos: REPOS_AVEC }).url,
    "le levier doit changer la sortie",
  );
  // Moitie 2 : le projet sans remote redevient muet (D3 tombe). C'est cette
  // moitie-la qui etait le defaut visible par Matteo : aucun bouton depot.
  assert.equal(resoudreDepot({ liens: sansRemote, repos: REPOS_SANS }, levier), null);
  assert.ok(resoudreDepot({ liens: sansRemote, repos: REPOS_SANS }) !== null);
});

// ---------- ICONE ----------

test("I1: github.com rend le glyphe github", () => {
  assert.equal(iconeDeLHote("https://github.com/matjussu/berlioz", LEVIERS), "github");
});

test("I2: un SOUS-DOMAINE est reconnu (mon-app.vercel.app -> vercel)", () => {
  assert.equal(iconeDeLHote("https://ridkod.vercel.app", LEVIERS), "vercel");
  assert.equal(iconeDeLHote("https://api.up.railway.app/x", LEVIERS), "railway");
});

test("I3: un hote INCONNU reste neutre (le sens inverse, sans lequel I1 passerait sur tout)", () => {
  assert.equal(iconeDeLHote("https://www.les-100.fr", LEVIERS), "non-attribue");
  assert.equal(iconeDeLHote("", LEVIERS), "non-attribue");
  assert.equal(iconeDeLHote("pas une url", LEVIERS), "non-attribue");
});

test("I4: le suffixe est teste sur la FIN de l'hote, pas par inclusion", () => {
  // « github.com.exemple.fr » n'est pas GitHub. Un `includes` l'aurait dit, et
  // aurait colle un logo de marque sur un domaine tiers.
  assert.equal(iconeDeLHote("https://github.com.exemple.fr/x", LEVIERS), "non-attribue");
});

test("I5 (couverture): chaque id que ce module peut rendre est DESSINE par IconeProvider", () => {
  // Le compte a cote du temoin (memoire `feedback_coverage_count_next_to_the_witness`) :
  // I1 et I2 prouvent que le routage marche, pas qu'il route vers un dessin qui
  // existe. Un hote ajoute ici sans glyphe la-bas tomberait silencieusement sur
  // le neutre - exactement le defaut mesure le 10/09 sur github, absent du
  // fichier d'icones alors qu'il est le lien principal de ce bloc.
  //
  // CE QUE CE CONTROLE NE PROUVE PAS : que le glyphe est le bon dessin. Il lit la
  // SOURCE du composant (un .tsx, que node ne sait pas importer) et n'y verifie
  // que la presence de la cle.
  const ICI = path.dirname(fileURLToPath(import.meta.url));
  const source = fs.readFileSync(
    path.join(ICI, "../components/roster/icones-provider.tsx"),
    "utf8",
  );
  const rendus = new Set(
    [
      "https://github.com/x",
      "https://x.vercel.app",
      "https://vercel.com/x",
      "https://x.railway.app",
      "https://x.supabase.co",
      "https://supabase.com/x",
      "https://x.notion.so",
      "https://x.notion.site",
      "https://inconnu.example",
    ].map((u) => iconeDeLHote(u)),
  );
  assert.ok(rendus.size > 1, "un contrôle qui ne verifie qu'un seul id ne compte rien");
  for (const id of rendus) {
    assert.match(
      source,
      new RegExp(`^\\s*"?${id}"?:`, "m"),
      `l'id « ${id} » est route mais n'a aucun glyphe dans icones-provider.tsx`,
    );
  }
});

test("FALSIFICATION liens-icone-toujours-neutre : tous les hotes retombent sur le neutre", () => {
  const honnete = iconeDeLHote("https://github.com/matjussu/berlioz");
  const sabote = iconeDeLHote("https://github.com/matjussu/berlioz", { iconeToujoursNeutre: true });
  assert.equal(honnete, "github");
  assert.equal(sabote, "non-attribue", "sous levier, I1 et I2 doivent tomber");
  assert.notEqual(honnete, sabote, "le levier doit changer la sortie");
});

// ---------- ORDRE D'AFFICHAGE ----------

test("L1: le depot passe devant les liens saisis", () => {
  const liens = normaliserLiens(readProject(WS, "herite").links, LEVIERS);
  const depot = resoudreDepot({ liens, repos: REPOS_AVEC }, LEVIERS);
  const affichee = listeLiensAffichee(liens, depot);
  assert.equal(affichee[0].label, "Dépôt");
  assert.equal(affichee[0].url, "https://github.com/matjussu/exemple");
  assert.equal(affichee[0].source, "derive");
});

test("L2: un depot STOCKE n'apparait pas deux fois", () => {
  const liens = normaliserLiens(readProject(WS, "stocke").links, LEVIERS);
  const affichee = listeLiensAffichee(liens, resoudreDepot({ liens, repos: REPOS_AVEC }, LEVIERS));
  assert.equal(affichee.filter((l) => l.genre === GENRE_DEPOT).length, 1);
  assert.deepEqual(affichee.map((l) => l.label), ["Dépôt", "Site"]);
});

test("L3: sans depot, la liste est celle des liens saisis, dans leur ordre", () => {
  const liens = normaliserLiens(readProject(WS, "stocke").links, LEVIERS).filter(
    (l) => l.genre !== GENRE_DEPOT,
  );
  assert.deepEqual(listeLiensAffichee(liens, null), liens);
});

test("L4: l'ordre des liens saisis est CELUI DU DISQUE, pas un tri", () => {
  // Sans ce controle, un tri alphabetique passerait L2 et L3 sans qu'on le voie,
  // et l'ordre choisi par Matteo dans le formulaire serait perdu au rechargement.
  ensureProject(WS, "ordre", {
    name: "Ordre",
    links: [
      { label: "zzz dernier", url: "https://z.exemple.fr" },
      { label: "aaa premier", url: "https://a.exemple.fr" },
    ],
  });
  const liens = normaliserLiens(readProject(WS, "ordre").links, LEVIERS);
  assert.deepEqual(liens.map((l) => l.label), ["zzz dernier", "aaa premier"]);
});

// ---------- ECRITURE (le miroir de l'affichage) ----------

test("E1: un depot DERIVE et inchange n'est PAS stocke (sinon il fige un calcul juste)", () => {
  const depot = { url: "https://github.com/matjussu/exemple", source: "derive" };
  const ecrit = liensAEcrire(
    [
      { label: "Dépôt", url: "https://github.com/matjussu/exemple", genre: GENRE_DEPOT },
      { label: "Site", url: "https://www.les-100.fr" },
    ],
    depot,
  );
  assert.deepEqual(ecrit, [{ label: "Site", url: "https://www.les-100.fr" }]);
});

test("E2: un depot derive que Matteo MODIFIE est stocke", () => {
  const depot = { url: "https://github.com/matjussu/exemple", source: "derive" };
  const ecrit = liensAEcrire(
    [{ label: "Dépôt", url: "https://git.exemple.fr/x", genre: GENRE_DEPOT }],
    depot,
  );
  assert.deepEqual(ecrit, [
    { label: "Dépôt", url: "https://git.exemple.fr/x", genre: GENRE_DEPOT },
  ]);
});

test("E3: un depot deja STOCKE le reste, meme inchange", () => {
  const depot = { url: "https://git.exemple.fr/x", source: "stocke" };
  const ecrit = liensAEcrire(
    [{ label: "Dépôt", url: "https://git.exemple.fr/x", genre: GENRE_DEPOT }],
    depot,
  );
  assert.equal(ecrit.length, 1, "sinon le depot saisi disparaitrait au premier enregistrement");
});

test("E4: sur un projet SANS remote, le depot saisi est stocke (le defaut d'origine)", () => {
  const ecrit = liensAEcrire(
    [{ label: "Dépôt", url: "https://github.com/matjussu/sans-remote", genre: GENRE_DEPOT }],
    null,
  );
  assert.equal(ecrit.length, 1);
  assert.equal(ecrit[0].genre, GENRE_DEPOT);
});

test("E5: une ligne du depot VIDEE retire le lien stocke (la derivation reprend la main)", () => {
  const ecrit = liensAEcrire(
    [{ label: "Dépôt", url: "", genre: GENRE_DEPOT }, { label: "Site", url: "https://a.fr" }],
    { url: "https://git.exemple.fr/x", source: "stocke" },
  );
  assert.deepEqual(ecrit, [{ label: "Site", url: "https://a.fr" }]);
});

test("E6: une ligne entierement blanche est un geste abandonne, pas une saisie", () => {
  assert.deepEqual(liensAEcrire([{ label: "  ", url: "  " }], null), []);
  assert.deepEqual(liensAEcrire(undefined, null), []);
});

test("E7 (aller-retour): ecrire puis reafficher rend la MEME liste", () => {
  // La propriete qui garde les deux fonctions miroirs. Sans elle, un lien
  // pourrait bouger tout seul entre deux ouvertures de la page, et chacune des
  // deux fonctions serait verte de son cote.
  const depot = { url: "https://github.com/matjussu/exemple", source: "derive" };
  const montre = listeLiensAffichee(
    [{ label: "Site", url: "https://www.les-100.fr" }],
    depot,
  );
  const ecrit = liensAEcrire(montre, depot);
  const remontre = listeLiensAffichee(normaliserLiens(ecrit, LEVIERS), depot);
  assert.deepEqual(remontre, montre);
});

process.on("exit", () => {
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(REPO_AVEC_REMOTE, { recursive: true, force: true });
  fs.rmSync(REPO_SANS_REMOTE, { recursive: true, force: true });
});
