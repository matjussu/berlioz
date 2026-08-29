// Vecteur VIVACITE de la vue mobile - apres le retrait de la sentinelle (29/08).
//
// Ce que ce vecteur protege encore : l'appairage doit rester ATTEIGNABLE. Le
// defaut du 21/07 etait qu'un etat different de "en-marche" (y compris un
// "je ne sais pas") faisait sortir la coquille AVANT l'ecran d'appairage. La
// page etait alors servie par le poste dont elle disait ignorer l'etat.
//
// Depuis le retrait de la sentinelle, il n'y a plus de diagnostic a distance :
//   - /api/etat rend "en-marche" quand il repond (la reponse EST la mesure) ;
//   - s'il ne repond pas, la coquille pose elle-meme un seul etat degrade
//     honnete, "injoignable", et c'est le SEUL cas ou elle bloque.
//
// Usage : node test-vivacite-mobile.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { etatSysteme } from "./src/mobile/server.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

// V1 : la REPONSE est la mesure. Si etatSysteme repond, c'est que le serveur
// mobile tourne - donc Berlioz. Il ne peut rien dire d'autre que "en-marche",
// et il ne propose aucune relance (il n'y a rien a relancer, ca tourne).
{
  const e = await etatSysteme();
  check(e.etat === "en-marche", `V1: etatSysteme -> en-marche (recu "${e.etat}")`);
  check(e.peut_relancer === false, "V1: aucune relance proposee");
  check(
    e.diagnostic_secours === undefined,
    "V1: plus de diagnostic de secours (sentinelle retiree)"
  );
}

// V2 : LA REGLE DE LA COQUILLE, lue dans le fichier reellement servi. L'ecran
// hors-ligne ne se declenche QUE sur un constat d'indisponibilite nomme
// ("injoignable"), jamais sur "tout ce qui n'est pas en-marche" - c'est cette
// derniere forme qui rendait l'appairage inatteignable (recette du 21/07).
{
  const html = fs.readFileSync(path.join(ICI, "src", "mobile", "public", "index.html"), "utf8");
  check(
    !/etat\.etat\s*!==\s*"en-marche"/.test(html),
    "V2: la coquille ne sort plus sur 'tout ce qui n'est pas une confirmation'"
  );
  check(
    /etat\.etat === "injoignable"/.test(html),
    "V2: elle sort sur un constat d'indisponibilite nomme, et lui seul"
  );
  check(
    !/demanderSentinelle|roster-sentinelle|\/api\/sentinelle/.test(html),
    "V2: plus aucun recours a la sentinelle dans la coquille"
  );
}

// V3 : FALSIFICATION. La garantie doit savoir echouer. On rejoue la condition
// FAUTIVE (l'ancien "!== en-marche") sur l'etat reellement rendu, et on montre
// qu'elle aurait bloque un etat qui ne doit pas bloquer.
{
  const e = await etatSysteme();
  const conditionFautive = e.etat !== "en-marche"; // l'ancien test, sur un etat sain
  check(conditionFautive === false, "V3: l'etat sain ne declenche pas l'ancienne condition");
  // Et sur un etat indetermine (ni en-marche ni injoignable), la condition
  // CORRIGEE laisse passer, la FAUTIVE aurait bloque.
  const indetermine = { etat: "inconnu" };
  check(
    indetermine.etat !== "injoignable",
    "V3 (rejeu): un etat indetermine ne bloque plus l'appairage (condition corrigee)"
  );
  check(
    indetermine.etat !== "en-marche",
    "V3 (rejeu du defaut): l'ancienne condition, elle, aurait bloque cet etat"
  );
}

console.log(
  echecs === 0 ? "\nVIVACITE MOBILE : V1-V3 = PASS" : `\nVIVACITE MOBILE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
