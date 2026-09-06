// TEST QUOTA - endpoint usage OAuth (parseur PUR + falsification, regle 9).
//
// Deux runs, le second PROUVE le premier :
//   node sidecar/test-quota-usage.mjs                                         -> VERT
//   ROSTER_SABOTAGE=quota-liste-blanche-off node sidecar/test-quota-usage.mjs -> ROUGE
//
// Le run sans levier est le controle positif. Le run avec levier prouve que la
// LISTE BLANCHE par kind est porteuse : sous le levier, le slot Semaine cesse de
// prendre STRICTEMENT weekly_all et gobe le compartiment hors liste blanche
// (nimbus_quill a 99 %), donc les deux assertions Semaine (58 %, aucun 99 %)
// rougissent. Si le parseur ignorait le levier, elles resteraient vertes et ne
// prouveraient rien.
//
// PARSEUR PUR : aucune IO, aucun reseau, aucune lecture de jeton. La fixture est
// la reponse REELLE de l'endpoint (mesure Jarvis 06/09 18h35 : 93 / 58 / 80),
// augmentee d'un compartiment `nimbus_quill` a 99 % DANS limits[] - le vecteur
// exact de la 3e jauge fantome d'avant le 06/09.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseUsage, mesurerEtEnregistrer, vuePublique, reinitialiser } from "./src/observability/usage-oauth.mjs";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

const SABOTE = (process.env.ROSTER_SABOTAGE ?? "").includes("quota-liste-blanche-off");
console.log(`\n--- Quota usage (${SABOTE ? "SABOTE quota-liste-blanche-off" : "honnete"}) ---`);

const FIXTURE = {
  limits: [
    { kind: "session", group: "session", percent: 93, severity: "critical", resets_at: "2026-09-06T18:09:59.755157+00:00", scope: null, is_active: true },
    { kind: "weekly_all", group: "weekly", percent: 58, severity: "normal", resets_at: "2026-09-08T05:59:59.755175+00:00", scope: null, is_active: false },
    { kind: "weekly_scoped", group: "weekly", percent: 80, severity: "warning", resets_at: "2026-09-08T05:59:59.755376+00:00", scope: { model: { id: null, display_name: "Fable" }, surface: null }, is_active: false },
    // COMPARTIMENT HORS LISTE BLANCHE, a 99 %. Sans levier : ignore, invisible a
    // l'ecran. Sous levier : deborde dans le slot Semaine (falsification).
    { kind: "nimbus_quill", group: "experimental", percent: 99, severity: "critical", resets_at: null, scope: null, is_active: false },
  ],
};

const vue = parseUsage(FIXTURE, { maintenant: "2026-09-06T18:35:00.000Z" });

check(vue.retenues.length === 2, `exactement DEUX retenues a libelles fixes (${vue.retenues.length})`);

const cinq = vue.retenues.find((r) => r.horizon === "cinq-heures");
const semaine = vue.retenues.find((r) => r.horizon === "sept-jours");

check(cinq?.libelle === "Quota 5 h" && cinq?.utilisation === 93, `5 h = session a 93 % (${cinq?.utilisation})`);
check(cinq?.reinitialise_a === "2026-09-06T18:09:59.755157+00:00", "5 h porte son heure de reinitialisation (resets_at)");
check(cinq?.severite === "critical", `5 h porte sa severite (${cinq?.severite})`);
check(cinq?.mesure_a === "2026-09-06T18:35:00.000Z", "5 h porte l'heure de mesure fournie");

// LE COEUR DE LA FALSIFICATION. Semaine = weekly_all (58), PAS le compartiment
// opaque a 99. Sous levier, le slot gobe nimbus_quill -> 99 -> ces deux lignes
// rougissent : preuve que la liste blanche par kind est porteuse.
check(
  semaine?.libelle === "Quota semaine" && semaine?.utilisation === 58,
  `semaine = weekly_all a 58 % (${semaine?.utilisation}) - PAS le compartiment opaque`,
);
check(
  !vue.retenues.some((r) => r.utilisation === 99),
  "aucun compartiment hors liste blanche (nimbus_quill a 99 %) n'atteint l'ecran",
);

// SURVOL : la limite par modele (weekly_scoped) voyage sur le slot Semaine sans
// s'imposer a l'affichage. Insensible au levier (il ne touche que la SELECTION
// du slot, pas le scoped).
check(
  semaine?.scoped?.modele === "Fable" && semaine?.scoped?.utilisation === 80,
  `survol semaine : limite par modele Fable a 80 % (${semaine?.scoped?.utilisation})`,
);

// KIND MANQUANT -> utilisation NULL, jamais 0 (le libelle reste, la jauge hachure).
{
  const partiel = parseUsage({ limits: [{ kind: "session", percent: 12, resets_at: null, severity: "normal" }] });
  const sem = partiel.retenues.find((r) => r.horizon === "sept-jours");
  check(sem?.utilisation === null, `kind semaine absent -> utilisation NULL, jamais 0 (${sem?.utilisation})`);
  check(partiel.retenues.length === 2, "les deux libelles restent presents meme si un kind manque");
}

// TEMOIN DE RUPTURE : `limits` absent -> throw (l'appelant degrade vers hachures).
{
  let aJete = false;
  try {
    parseUsage({});
  } catch {
    aJete = true;
  }
  check(aJete, "reponse sans limits[] -> le parseur JETTE (temoin de rupture du contrat non documente)");
}

// -------------------------------------------------------------------------
// DÉGRADATION : la bascule vers PÉRIMÉ émet UNE fois (amendement Jarvis 06/09).
// mesurerEtEnregistrer compare la vue courante à la DERNIÈRE vue émise, pas à
// l'état de début d'appel : sinon la péremption (qui bascule ENTRE deux polls,
// par le temps) ne serait jamais émise et le front garderait un % périmé.
// Horloge injectée via `maintenant`, seam BERLIOZ_USAGE_FIXTURE pour la 1re
// mesure puis fixture retirée (endpoint tombe). Insensible au levier.
{
  reinitialiser();
  const tmp = path.join(os.tmpdir(), `quota-degrade-${process.pid}.json`);
  fs.writeFileSync(tmp, JSON.stringify(FIXTURE));
  process.env.BERLIOZ_USAGE_FIXTURE = tmp;
  let horloge = new Date("2026-09-06T18:35:00.000Z").getTime();
  const maintenant = () => new Date(horloge).toISOString();

  const c1 = await mesurerEtEnregistrer({ maintenant });
  check(c1 === true, "1re mesure réussie -> émet (change=true)");
  check(vuePublique({ maintenant: maintenant() }).perime === false, "frais -> pas périmé");

  // Endpoint tombe (fixture retirée -> lecture jette -> dégradation) ET +6 min.
  fs.rmSync(tmp, { force: true });
  horloge += 6 * 60_000;
  const c2 = await mesurerEtEnregistrer({ maintenant });
  check(c2 === true, "poll en échec APRÈS 5 min -> bascule périmé -> émet UNE fois");
  check(vuePublique({ maintenant: maintenant() }).perime === true, "au-delà de 5 min -> périmé");

  const c3 = await mesurerEtEnregistrer({ maintenant });
  check(c3 === false, "poll suivant déjà périmé -> n'émet plus (pas de spam)");

  delete process.env.BERLIOZ_USAGE_FIXTURE;
  reinitialiser();
}

console.log(failures ? `\nQUOTA : ${failures} echec(s)` : "\nQUOTA : tout est vert");
process.exit(failures ? 1 : 0);
