// LA PARTITION DE L'ETAT OBSERVE EST-ELLE EXHAUSTIVE, ET LA REMISE A ZERO
// PORTE-T-ELLE CE QU'ELLE DECLARE.
//
// POURQUOI CE VECTEUR EXISTE. Le 24/07, `startAgent` a appris a remettre
// `mcp_reel` a zero au redemarrage d'un agent, avec un motif ecrit juste
// au-dessus qui portait une CATEGORIE : « conserver l'etat mesure sur la
// precedente afficherait une valeur qui survit a l'evenement qui l'a produite ».
// Le code l'a applique a UN SEUL membre. `plan` tombait dans la meme categorie
// et survivait - un agent eteint puis rallume gardait le plan de sa session
// precedente, rendu comme s'il etait courant.
//
// Ce n'etait pas un commentaire faux. C'etait un commentaire VRAI et
// SOUS-APPLIQUE, ce qui ne plante jamais : il attend d'etre cite pour couvrir
// un cas qu'il ne couvre pas.
//
// UNE DEUXIEME LIGNE ISOLEE AURAIT REPRODUIT LE TROU AU TROISIEME CHAMP. Ce
// vecteur est ce qui rend la question visible : tout champ d'`emptyState` doit
// etre classe dans exactement UN des trois seaux, et le troisieme - « non
// examine » - est celui qui empeche de ranger au juge.
//
// A SEC : aucune session SDK, aucun quota. Tout est en memoire.
//
// Usage : node test-etat-session.mjs

import assert from "node:assert/strict";
import {
  emptyState,
  applyMessage,
  reinitialiserMesuresDeSession,
  MESURES_DE_SESSION,
  HORS_SESSION_EXAMINES,
  NON_EXAMINES,
} from "./src/observability/state.mjs";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

const champs = Object.keys(emptyState("temoin"));
const classes = [
  ...Object.keys(MESURES_DE_SESSION),
  ...Object.keys(HORS_SESSION_EXAMINES),
  ...NON_EXAMINES,
];

// ---------------------------------------------------------------------------
// P1 - EXHAUSTIVITE. C'est l'assertion qui attrapera le prochain champ ajoute.
// ---------------------------------------------------------------------------
const nonClasses = champs.filter((c) => !classes.includes(c));
check(
  nonClasses.length === 0,
  `P1: tout champ de l'etat est classe (non classes: ${nonClasses.join(",") || "aucun"})`
);

// ---------------------------------------------------------------------------
// P2 - PAS DE DOUBLE APPARTENANCE. Un champ dans deux seaux rendrait la
// partition decorative : on pourrait lire la reponse qui arrange.
// ---------------------------------------------------------------------------
const doublons = classes.filter((c, i) => classes.indexOf(c) !== i);
check(doublons.length === 0, `P2: aucun champ dans deux seaux (${doublons.join(",") || "aucun"})`);

// ---------------------------------------------------------------------------
// P3 - PAS DE CHAMP FANTOME. Une entree qui ne correspond a rien laisserait
// croire qu'on a examine quelque chose qui n'existe pas.
// ---------------------------------------------------------------------------
const fantomes = classes.filter((c) => !champs.includes(c));
check(fantomes.length === 0, `P3: aucun champ classe n'est absent de l'etat (${fantomes.join(",") || "aucun"})`);

// ---------------------------------------------------------------------------
// P4 - LA REMISE A ZERO PORTE CE QU'ELLE DECLARE, sur un etat REELLEMENT
// garni par le moteur - pas par une affectation du test.
//
// On passe les messages SDK que le produit passe : un `system/init` puis un
// `TodoWrite`. Si le test posait `st.plan = {...}` a la main, il verifierait
// son propre decor et pas le chemin de production.
// ---------------------------------------------------------------------------
const st = emptyState("temoin");
applyMessage(st, {
  type: "system",
  subtype: "init",
  session_id: "s1",
  model: "claude-test",
  tools: ["Read"],
});
applyMessage(st, {
  type: "assistant",
  message: {
    content: [
      {
        type: "tool_use",
        id: "t1",
        name: "TodoWrite",
        input: {
          todos: [
            { content: "un", status: "completed", activeForm: "Fait un" },
            { content: "deux", status: "in_progress", activeForm: "Fait deux" },
          ],
        },
      },
    ],
  },
});
st.mcp_reel = { etat: "mesure", serveurs: [], raison: null, mesure_a: "now" };

// CONTROLE D'INSTRUMENT : le decor a-t-il produit ce qu'on croit ? Sans lui,
// une remise a zero « reussie » sur un plan deja nul ne prouverait rien - la
// forme degeneree qu'on s'interdit partout.
check(
  st.plan !== null && st.mcp_reel !== null,
  `P4a (instrument): l'etat est REELLEMENT garni avant la remise a zero (plan=${JSON.stringify(st.plan?.total)}, mcp=${st.mcp_reel !== null})`
);

const avantModel = st.model;
reinitialiserMesuresDeSession(st);

for (const champ of Object.keys(MESURES_DE_SESSION)) {
  check(
    st[champ] === emptyState("temoin")[champ],
    `P4: ${champ} est remis a zero au redemarrage (${JSON.stringify(st[champ])})`
  );
}

// ---------------------------------------------------------------------------
// P5 - ET RIEN D'AUTRE. Une remise a zero trop large effacerait des mesures
// qu'on n'a pas decide d'effacer - le meme defaut dans l'autre sens.
// ---------------------------------------------------------------------------
check(
  st.model === avantModel && st.model !== null,
  `P5: un champ NON declare n'est pas efface (model=${JSON.stringify(st.model)})`
);
check(
  st.tools_available.length === 1,
  `P5b: ... y compris les listes (tools_available=${st.tools_available.length})`
);

assert.ok(true);
console.log(failures ? `\n${failures} echec(s)` : "\nTOUT VERT");
process.exit(failures ? 1 : 0);
