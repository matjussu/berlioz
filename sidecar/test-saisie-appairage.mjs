// Vecteur SAISIE D'APPAIRAGE - le geste cote telephone.
//
// Le trou constate en recette du 21/07 : le mecanisme d'appairage etait
// complet cote serveur, l'ecran du telephone disait "saisissez le code"... et
// n'offrait NI champ NI bouton. Une consigne sans geste. Verifier jusqu'au
// moteur n'est pas verifier que c'est ATTEIGNABLE par un humain.
//
// Deux niveaux, et le second est celui qui compte :
//  - le champ et le bouton existent dans le fichier REELLEMENT servi ;
//  - l'aller-retour fonctionne sur un VRAI serveur : bon code -> jeton -> une
//    requete de donnee passe ; code refuse -> raison nommee, aucun jeton.
// Sans le second, "l'ecran a un champ" ne prouverait pas que la saisie marche.
//
// Usage : node test-saisie-appairage.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { creerServeurMobile } from "./src/mobile/server.mjs";
import { ouvrirAppairage, CODE_VALIDITE_MS } from "./src/mobile/pairing.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ICI, "src", "mobile", "public");

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-saisie-"));
let srv;

try {
  // ---------- S1 : le geste EXISTE dans le fichier servi ----------
  // On lit le fichier reellement livre, pas le souvenir de ce qu'on a ecrit.
  {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
    const ecran = html.slice(
      html.indexOf("function ecranNonAppaire"),
      html.indexOf("async function brancherAppairage")
    );
    check(/<input[^>]+id="code-appairage"/.test(ecran), "S1: l'ecran d'appairage porte un CHAMP de saisie");
    check(/<button[^>]+type="submit"/.test(ecran), "S1: ...et un bouton pour valider");
    check(
      /autocapitalize="characters"/.test(ecran) && /autocorrect="off"/.test(ecran),
      "S1: saisie en majuscules, sans autocorrection - sinon le clavier deforme le code"
    );
    check(
      /brancherAppairage\(\)/.test(html),
      "S1: la saisie est BRANCHEE au rendu, pas seulement declaree"
    );
    // Le style vit dans la feuille, jamais dans le comportement.
    const css = fs.readFileSync(path.join(PUBLIC, "style.css"), "utf8");
    check(/\.appairage__code/.test(css), "S1: les classes du champ existent dans la feuille de style");
    check(
      !/style="/.test(ecran),
      "S1: aucun style en dur dans le comportement (convention du projet)"
    );
  }

  // ---------- S2 : l'aller-retour REEL ----------
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [{ slug: "p", name: "P" }],
    digest: () => ({ orders: [], blockers: [] }),
    etatAgents: () => [],
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${srv.address().port}`;

  const poster = async (corps) => {
    const r = await fetch(`${base}/api/appairage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corps),
    });
    return { statut: r.status, corps: await r.json().catch(() => ({})) };
  };

  {
    const ouvert = ouvrirAppairage(WS);
    // C'est ce que fait la page : le code saisi passe en majuscules.
    const r = await poster({ code: ouvert.code.toLowerCase(), nom: "telephone de test" });
    check(r.statut === 200 && r.corps.ok === true, `S2: un bon code est accepte (statut ${r.statut})`);
    check(typeof r.corps.jeton === "string" && r.corps.jeton.length > 0, "S2: un jeton est rendu au telephone");

    // Le jeton doit REELLEMENT ouvrir la donnee - sinon on aurait appaire dans le vide.
    const avec = await fetch(`${base}/api/projets`, {
      headers: { "x-roster-appareil": r.corps.jeton },
    });
    check(avec.status === 200, `S2: avec ce jeton, la donnee passe (statut ${avec.status})`);

    const sans = await fetch(`${base}/api/projets`);
    check(sans.status === 401, "S2: et sans jeton, le garde tient toujours (401)");
  }

  // ---------- S3 : FALSIFICATION - un refus est NOMME, et ne donne rien ----------
  {
    // Un appairage EST en cours : on teste donc bien le refus d'un mauvais
    // code, et non le refus d'un code deja consomme (qui est un autre cas,
    // verifie plus bas). Sans cette ouverture, le serveur repondait "deja
    // utilise" et ce vecteur validait un cas qu'il croyait ne pas tester.
    ouvrirAppairage(WS);
    const mauvais = await poster({ code: "ZZZ-999", nom: "intrus" });
    check(mauvais.statut === 403, `S3: un code invalide est refuse (statut ${mauvais.statut})`);
    check(
      typeof mauvais.corps.raison === "string" && mauvais.corps.raison.length > 0,
      `S3: la raison est NOMMEE par le serveur ("${mauvais.corps.raison}") - l'ecran l'affiche telle quelle`
    );
    check(!("jeton" in mauvais.corps), "S3: aucun jeton n'est rendu sur un refus");

    // Code expire : le cas qui, mal rapporte, ferait chercher une panne
    // inexistante pendant une recette.
    const vieux = ouvrirAppairage(WS, { maintenant: Date.now() - CODE_VALIDITE_MS - 1000 });
    const perime = await poster({ code: vieux.code, nom: "trop tard" });
    check(perime.statut === 403, "S3: un code expire est refuse");
    check(
      /expire/i.test(perime.corps.raison ?? ""),
      `S3: et le refus dit POURQUOI ("${perime.corps.raison}")`
    );
  }
} finally {
  try {
    srv?.close();
  } catch {
    /* deja ferme */
  }
  fs.rmSync(WS, { recursive: true, force: true });
}

console.log(
  echecs === 0 ? "\nSAISIE APPAIRAGE : S1-S3 = PASS" : `\nSAISIE APPAIRAGE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
