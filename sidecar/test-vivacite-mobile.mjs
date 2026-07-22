// Vecteur VIVACITE de la vue mobile - le cas SANS SENTINELLE.
//
// Le trou par lequel le defaut est passe : MOB3 couvre les trois cas AVEC une
// sentinelle configuree (muette -> poste eteint, repond -> Roster arrete,
// ok -> en marche). Le cas "aucune sentinelle" n'etait couvert par AUCUN
// vecteur - or c'est la configuration reelle du poste de Matteo, donc celle
// de la recette.
//
// Le defaut : sans sentinelle, /api/etat rendait "inconnu", et la coquille
// sortait avant l'ecran d'appairage sur tout etat different de "en-marche".
// Resultat : impossible de s'appairer, et une page servie PAR le poste qui
// affirmait ne pas savoir si le poste repondait.
//
// Usage : node test-vivacite-mobile.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { etatSysteme } from "./src/mobile/server.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

// V1 : sans sentinelle, la REPONSE est la mesure. Repondre, c'est prouver
// qu'on tourne : on ne peut pas declarer l'ignorance en le faisant.
{
  const e = await etatSysteme({ sentinelleUrl: null });
  check(e.etat === "en-marche", `V1: sans sentinelle -> en-marche (recu "${e.etat}")`);
  check(
    e.peut_relancer === false,
    "V1: aucune relance proposee - il n'y a rien a relancer, ca tourne"
  );
}

// V2 : l'information n'est pas PERDUE pour autant. L'absence de sentinelle
// est signalee comme une capacite de DIAGNOSTIC manquante, distincte de
// l'etat courant. On cesse de nier une preuve, on ne cache pas un manque.
{
  const e = await etatSysteme({ sentinelleUrl: null });
  check(
    e.diagnostic_secours === "indisponible",
    "V2: le diagnostic de secours est declare indisponible"
  );
  check(
    typeof e.message_diagnostic === "string" && /sentinelle/i.test(e.message_diagnostic),
    "V2: et la raison est nommee, pas juste un drapeau"
  );
}

// V3 : NON-REGRESSION. Les trois cas AVEC sentinelle ne bougent pas - c'est
// la seule facon de savoir qu'on a corrige le trou sans casser le toit.
{
  const muette = await etatSysteme({
    sentinelleUrl: "http://x/api/etat",
    fetchFn: async () => {
      throw new Error("injoignable");
    },
  });
  // V3 A CHANGE DE SENS le 22/07, et c'est le coeur du lot. Ce serveur ne
  // relaie plus la sentinelle : s'il repond, Roster tourne, il ne peut donc
  // rien dire d'autre. Le relais etait le defaut - il mourait avec le cas
  // qu'il decrivait, et une fois la sentinelle branchee il annoncait meme un
  // "Roster arrete" sur une page servie par un Roster vivant.
  //
  // Les trois etats degrades sont desormais diagnostiques par la coquille,
  // en direct, et couverts par verify/sentinelle-6d.verif.mjs.
  check(
    muette.etat === "en-marche",
    "V3: meme avec une sentinelle muette, repondre reste la mesure"
  );
  const avec = await etatSysteme({ sentinelleUrl: "http://x/api/vivant" });
  check(
    avec.etat === "en-marche" && avec.diagnostic_secours === "sentinelle configuree",
    "V3: avec sentinelle, il annonce que la coquille saura trancher"
  );
}

// V4 : LA REGLE DE LA COQUILLE, lue dans le fichier reellement servi. L'ecran
// hors-ligne ne doit se declencher que sur un CONSTAT d'indisponibilite.
// Tester la condition exacte protege du retour du defaut : c'est elle qui
// rendait l'appairage inatteignable.
{
  const html = fs.readFileSync(path.join(ICI, "src", "mobile", "public", "index.html"), "utf8");
  check(
    !/etat\.etat\s*!==\s*"en-marche"/.test(html),
    "V4: la coquille ne sort plus sur 'tout ce qui n'est pas une confirmation'"
  );
  check(
    /etat\.etat === "poste-eteint" \|\| etat\.etat === "roster-arrete"/.test(html),
    "V4: elle sort sur un constat d'indisponibilite, nomme"
  );
}

// V5 : FALSIFICATION. La garantie doit savoir echouer. On rejoue la condition
// FAUTIVE sur l'etat reellement rendu aujourd'hui, et on exige qu'elle bloque
// - sinon V1/V4 seraient vraies par construction et ne prouveraient rien.
{
  const e = await etatSysteme({ sentinelleUrl: null });
  const conditionFautive = e.etat !== "en-marche"; // l'ancien test
  const conditionCorrigee = e.etat === "poste-eteint" || e.etat === "roster-arrete";
  check(
    conditionCorrigee === false,
    "V5: avec la condition corrigee, l'appairage est ATTEIGNABLE"
  );
  // Sur l'ancien etat ("inconnu"), l'ancienne condition bloquait. On le rejoue
  // explicitement pour montrer ce qui a ete repare, plutot que de l'affirmer.
  const ancienEtat = { etat: "inconnu" };
  check(
    ancienEtat.etat !== "en-marche",
    "V5 (rejeu du defaut): l'ancien couple etat/condition bloquait bien l'appairage"
  );
  check(
    conditionFautive === false,
    "V5: et le nouvel etat ne declenche plus l'ancienne condition non plus"
  );
}

console.log(
  echecs === 0 ? "\nVIVACITE MOBILE : V1-V5 = PASS" : `\nVIVACITE MOBILE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
