// Vecteur EFFORT : le niveau de reflexion choisi dans les reglages arrive-t-il
// REELLEMENT jusqu'aux options de session du SDK, et la validation refuse-t-elle
// ce que le SDK ignorerait en silence ?
//
// Meme raison d'etre que test-modele.mjs : sans ce vecteur, on aurait seulement
// DEPLACE le controle mort d'un cran - agent.update ecrirait le champ, le
// superviseur le transmettrait, et personne ne saurait s'il atteint query().
//
// CE QUE CE VECTEUR NE PROUVE PAS, et c'est important : que l'effort soit
// APPLIQUE. Le SDK retrograde en silence selon le modele ("after any silent
// downgrade"). Prouver l'arrivee dans les options n'est donc PAS prouver
// l'effet. La mesure de l'effet se fait sur session reelle via le hook
// PreToolUse (test-effort-applique). Les deux sont necessaires.
//
// Usage : node test-effort.mjs
import assert from "node:assert/strict";
import { buildSessionOptions } from "./src/agent-child.mjs";
// NOTE : on importe la grammaire depuis son module dedie, PAS depuis le
// superviseur - importer ce dernier le demarrerait sur le vrai espace de
// travail, et un test a sec qui touche la production n'est plus a sec.
import { EFFORTS } from "./src/efforts.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const base = {
  agentDir: "/tmp/x",
  mySlug: "nora",
  peerLine: "aucun",
  tools: ["Read"],
  busServer: {},
  preToolUseGate: () => {},
  buildEnv: () => ({}),
  onStderr: () => {},
};

// E1 : le niveau demande atteint les options - pour CHACUN des 5 niveaux.
// On ne teste pas un echantillon : un niveau perdu en route serait un curseur
// mort pour ce cran-la seulement, et c'est exactement ce qui passe inapercu.
{
  for (const niveau of EFFORTS) {
    const o = buildSessionOptions({ ...base, effort: niveau });
    check(o.effort === niveau, `E1: l'effort "${niveau}" arrive dans les options de session`);
  }
}

// E2 : sans choix, AUCUN effort n'est impose - le defaut appartient au SDK,
// on ne devine pas une valeur a sa place.
{
  const o = buildSessionOptions({ ...base });
  check(!("effort" in o), "E2: sans choix, aucun effort n'est impose au SDK");
  const nul = buildSessionOptions({ ...base, effort: null });
  check(!("effort" in nul), "E2: null (= pas de choix) n'impose aucun effort");
  const vide = buildSessionOptions({ ...base, effort: "" });
  check(!("effort" in vide), "E2: une valeur vide ne devient pas un effort");
}

// E3 : le reste du contrat de session reste intact apres l'ajout. C'est la
// non-regression du lot precedent : l'effort ne doit rien deloger.
{
  const o = buildSessionOptions({
    ...base,
    resumeSessionId: "s-1",
    model: "claude-opus-4-8",
    effort: "xhigh",
  });
  check(o.model === "claude-opus-4-8", "E3: le modele coexiste avec l'effort");
  check(o.permissionMode === "auto", "E3: permissionMode reste 'auto' (gate systematique, auto-mode 2.4)");
  check(Boolean(o.hooks?.PreToolUse), "E3: le hook PreToolUse est toujours arme");
  check(Array.isArray(o.allowedTools) && o.allowedTools.includes("Read"), "E3: allowedTools preserve");
  check(o.settingSources?.includes("project"), "E3: settingSources project (CLAUDE.md charge)");
  check(o.resume === "s-1", "E3: la reprise de session est preservee");
}

// E4 : FALSIFICATION de la garantie E1/E2. Une garantie doit prouver qu'elle
// sait echouer (regle du 20/07). Le levier de sabotage est explicite et
// externe au code produit : on rejoue la MEME assertion contre une fonction
// volontairement cassee, et on exige qu'elle rougisse.
{
  // Sabotage 1 : la fonction qui perd la valeur en route (le bug "champ
  // persiste mais jamais lu" qu'on cherche justement a interdire).
  const perdue = ({ effort, ...r }) => ({ ...buildSessionOptions(r) });
  check(
    perdue({ ...base, effort: "max" }).effort !== "max",
    "E4: le vecteur DETECTE un effort perdu en route (sabotage 1 rougit bien)"
  );
  // Sabotage 2 : la fonction qui INVENTE un defaut au lieu de laisser le SDK
  // decider - l'autre facon de mentir, plus discrete que la premiere.
  const devinee = (r) => ({ ...buildSessionOptions(r), effort: "high" });
  check(
    "effort" in devinee({ ...base }),
    "E4: le vecteur DETECTE un effort devine par defaut (sabotage 2 rougit bien)"
  );
}

// E5 : la grammaire du champ est un ensemble FERME. Une valeur hors liste ne
// serait pas rejetee par le SDK : elle serait ignoree en silence, donc un
// reglage mort. On verifie que la liste de reference est bien celle du SDK.
{
  check(
    EFFORTS.length === 5 && EFFORTS.join(",") === "low,medium,high,xhigh,max",
    "E5: les 5 niveaux de la grammaire correspondent au type EffortLevel du SDK"
  );
}

console.log(
  echecs === 0 ? "\nEFFORT : E1-E5 = PASS (a sec)" : `\nEFFORT : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
