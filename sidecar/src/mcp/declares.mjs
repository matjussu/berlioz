// LES MCP D'UN AGENT : ce qui est DECLARE, ce qui est VALIDE, ce qui MONTE.
//
// LE TROU QUE CE MODULE FERME. Un serveur MCP n'est pas une permission, il
// EXECUTE. Deux chemins mesures le 24/07 le font demarrer sans que personne
// ait rien valide :
//   - un `.mcp.json` a la racine du dossier de l'agent : la commande tourne
//     ~3 s apres le montage (test-mcp-canal-e2e.mjs) ;
//   - un sous-agent SUR DISQUE portant `mcpServers` en frontmatter : la
//     commande tourne a son INVOCATION, ~4 a 6 s apres l'appel de l'outil
//     Agent (probe-branchement-mcp.mjs, bras 5, deux runs).
// L'import copie `.claude/agents/`, donc le second chemin arrive avec le
// dossier importe. `strictMcpConfig` ferme les deux, mesure.
//
// LA LIGNE, telle que Matteo l'a posee : "rien ne s'execute sans avoir ete
// montre une fois", et PAS "rien ne tourne sans validation". L'import doit
// rester un moyen d'adopter un setup complet ; on refuse le demarrage a
// l'insu, pas l'adoption.
//
// UN SEUL GESTE POUR L'ENSEMBLE. On ne valide pas serveur par serveur : c'est
// la demande, et c'est aussi ce qui evite la fatigue de clic qui fait approuver
// sans lire.
//
// LA VALIDATION SE PERIME AVEC CE QU'ELLE DECRIVAIT. Elle porte l'empreinte de
// ce qui a ete montre. Si la declaration change - re-import, edition a la
// main - l'empreinte ne concorde plus et RIEN ne monte. Sans cela on aurait un
// etat qui survit a l'evenement qu'il decrit : un tampon d'hier couvrant une
// commande d'aujourd'hui, ce qui est exactement la porte qu'on ferme.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { sabotaged } from "../sabotage.mjs";

/** Fichier de ce module. */
export const FICHIER = "mcp.json";
/** Ancien fichier de l'import, lu une fois puis remplace. */
export const FICHIER_LEGACY = "mcp-imported.json";

/**
 * Noms que Roster se reserve. `roster-bus` porte l'identite d'expediteur sur le
 * bus (vecteur anti-usurpation C1) : un serveur importe qui prendrait ce nom
 * remplacerait le canal sans rien casser de visible.
 */
export const NOMS_RESERVES = new Set(["roster-bus"]);

export const ETAT = {
  AUCUN: "aucun", // rien de declare pour cet agent
  ATTENTE: "en-attente-de-validation", // declare, jamais montre a personne
  PERIME: "validation-perimee", // la declaration a change depuis la validation
  VALIDE: "valide", // concorde : ces serveurs peuvent monter
  ILLISIBLE: "illisible", // fichier present mais non parsable
};

const chemin = (agentDir) => path.join(agentDir, FICHIER);

function lireJson(p) {
  try {
    const brut = fs.readFileSync(p, "utf8");
    const lu = JSON.parse(brut);
    return lu && typeof lu === "object" && !Array.isArray(lu) ? lu : null;
  } catch {
    return null;
  }
}

/**
 * Empreinte d'un ensemble de serveurs. Stable par construction : les cles sont
 * triees a tous les niveaux, sinon deux ecritures du MEME contenu donneraient
 * deux empreintes et la validation se perimerait toute seule.
 *
 * REFUSE L'ENSEMBLE VIDE. Une empreinte de rien serait la meme pour tous les
 * agents et pour tous les contenus : le tampon deviendrait universel. C'est la
 * forme degeneree interdite depuis le 20/07 - une preuve portant sur zero
 * element doit echouer, pas passer.
 */
export function empreinte(declares) {
  const noms = Object.keys(declares ?? {});
  if (!noms.length) return null;
  const canon = (v) =>
    Array.isArray(v)
      ? v.map(canon)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, canon(v[k])])
          )
        : v;
  return (
    "sha256:" +
    crypto
      .createHash("sha256")
      .update(JSON.stringify(canon(declares)))
      .digest("hex")
  );
}

/** Un nom utilisable comme serveur MCP pour cet agent ? */
export function nomRefuse(nom) {
  if (typeof nom !== "string" || !nom.trim()) return "nom vide";
  if (NOMS_RESERVES.has(nom))
    return `"${nom}" est reserve par Roster : ce canal porte l'identite d'expediteur sur le bus`;
  // Les outils s'appellent mcp__<serveur>__<outil> : un nom qui porte le
  // separateur rendrait l'origine d'un outil ambigue.
  if (nom.includes("__")) return `"${nom}" contient "__", separateur des noms d'outils MCP`;
  if (/\s/.test(nom)) return `"${nom}" contient une espace`;
  return null;
}

/** Lecture brute du magasin, avec reprise unique de l'ancien fichier. */
export function lire(agentDir) {
  const p = chemin(agentDir);
  if (fs.existsSync(p)) {
    const lu = lireJson(p);
    if (!lu) return { etat: ETAT.ILLISIBLE, declares: {}, valides: [], chemin: p };
    return {
      declares: lu.declares ?? {},
      valides: Array.isArray(lu.valides) ? lu.valides : [],
      empreinte_validee: lu.empreinte_validee ?? null,
      valide_le: lu.valide_le ?? null,
      chemin: p,
    };
  }

  // REPRISE DE L'ANCIEN FICHIER. `mcp-imported.json` portait `activated:false`
  // et n'etait lu par personne - le drapeau ne servait a rien. On le reprend
  // une fois pour ne pas perdre les dossiers deja importes, avec `valides`
  // VIDE : `activated:false` disait deja "non active", on ne fabrique pas une
  // validation qui n'a jamais eu lieu.
  const legacy = lireJson(path.join(agentDir, FICHIER_LEGACY));
  if (legacy?.mcpServers)
    return {
      declares: legacy.mcpServers,
      valides: [],
      empreinte_validee: null,
      valide_le: null,
      chemin: p,
      repris_de: FICHIER_LEGACY,
    };

  return { declares: {}, valides: [], empreinte_validee: null, valide_le: null, chemin: p };
}

function ecrire(agentDir, contenu) {
  const p = chemin(agentDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(contenu, null, 2) + "\n");
  // L'ancien fichier disparait une fois repris : le laisser ferait deux
  // sources pour une meme chose, dont une seule serait lue.
  const legacy = path.join(agentDir, FICHIER_LEGACY);
  if (fs.existsSync(legacy)) fs.rmSync(legacy, { force: true });
  return p;
}

/**
 * Pose la DECLARATION d'un agent (import, ou plus tard une saisie).
 *
 * REMET LA VALIDATION A ZERO, toujours. Une declaration qui change est une
 * chose nouvelle a montrer : garder le tampon serait laisser une validation
 * survivre a ce qu'elle decrivait.
 */
export function declarer(agentDir, declares) {
  const noms = Object.keys(declares ?? {});
  const refuses = noms.map((n) => ({ nom: n, raison: nomRefuse(n) })).filter((r) => r.raison);
  const retenus = Object.fromEntries(
    noms.filter((n) => !nomRefuse(n)).map((n) => [n, declares[n]])
  );
  ecrire(agentDir, {
    declares: retenus,
    valides: [],
    empreinte_validee: null,
    valide_le: null,
  });
  return { declares: retenus, refuses, empreinte: empreinte(retenus) };
}

/**
 * LE GESTE : valide TOUT l'ensemble declare, en une fois.
 *
 * @param {string} agentDir
 * @param {object} p
 * @param {string} p.empreinte_vue empreinte de ce qui a ete MONTRE a l'humain
 * @param {string} [p.maintenant] horodatage (injecte pour les vecteurs)
 */
export function valider(agentDir, { empreinte_vue, maintenant = new Date().toISOString() }) {
  const etat = lire(agentDir);
  if (etat.etat === ETAT.ILLISIBLE)
    return { ok: false, raison: `${etat.chemin} est illisible : rien n'a ete valide` };

  const noms = Object.keys(etat.declares ?? {});
  // Valider un ensemble VIDE n'est pas une validation : ce serait un tampon
  // qui ne couvre rien et qui, pose une fois, aurait l'air d'un succes.
  if (!noms.length)
    return { ok: false, raison: "aucun serveur declare pour cet agent : il n'y a rien a valider" };

  const refuses = noms.map((n) => ({ nom: n, raison: nomRefuse(n) })).filter((r) => r.raison);
  if (refuses.length)
    return {
      ok: false,
      raison: `noms refuses : ${refuses.map((r) => r.raison).join(" ; ")}`,
      refuses,
    };

  const actuelle = empreinte(etat.declares);
  // ON VALIDE CE QUI A ETE MONTRE, PAS CE QUI EST AU DISQUE - MAIS SEULEMENT
  // SI L'APPELANT CITE CE QU'IL A MONTRE.
  //
  // La condition porte sur la PRESENCE de `empreinte_vue`. Un appelant qui
  // n'en fournit pas tamponne donc ce qui est au disque, sans que rien n'ait
  // ete montre a personne (mesure du 31/07, `probe-mcp-validation.mjs` passe 6
  // : `valider(dir, { empreinte_vue: null })` rend `ok: true`).
  //
  // La version precedente de ce commentaire affirmait la protection sans la
  // condition. C'etait faux, et c'est le genre d'affirmation qui ne plante
  // jamais : elle attend d'etre citee. La protection existe, elle est portee
  // par l'appelant, elle n'est pas imposee ici.
  //
  // COMPORTEMENT NON TRANCHE, et il attend un arbitrage (31/07) : faut-il
  // refuser une validation qui ne cite aucune empreinte ? Le risque reste
  // theorique tant que l'unique appelant la cite toujours - c'est le cas de
  // l'ecran des serveurs MCP (src/components/roster/McpAgent.tsx), et son
  // vecteur le prouve par le levier `mcp-valide-sans-empreinte`.
  if (empreinte_vue && empreinte_vue !== actuelle)
    return {
      ok: false,
      raison:
        "la declaration a change depuis ce qui a ete montre : rien n'est valide. " +
        `montre ${empreinte_vue}, au disque ${actuelle}`,
      empreinte_attendue: actuelle,
    };

  ecrire(agentDir, {
    declares: etat.declares,
    valides: noms,
    empreinte_validee: actuelle,
    valide_le: maintenant,
  });
  return { ok: true, valides: noms, empreinte: actuelle, valide_le: maintenant };
}

/**
 * CE QUI MONTE REELLEMENT dans la session. Seul point de decision.
 *
 * Rend TOUJOURS une raison quand rien ne monte : un agent dont les MCP ne
 * montent pas doit pouvoir dire pourquoi, sinon on croit a une panne de
 * serveur la ou il y a un tampon manquant.
 */
export function serveursAMonter(agentDir) {
  const etat = lire(agentDir);
  if (etat.etat === ETAT.ILLISIBLE)
    return { serveurs: {}, etat: ETAT.ILLISIBLE, raison: `${etat.chemin} est illisible` };

  const noms = Object.keys(etat.declares ?? {});
  if (!noms.length) return { serveurs: {}, etat: ETAT.AUCUN, raison: null };

  // SABOTAGE : la garantie ne fait plus rien. Les serveurs declares montent
  // sans avoir ete montres a personne - le trou d'origine, remis en place.
  if (sabotaged("mcp-agent-monte-sans-validation"))
    return { serveurs: etat.declares, etat: ETAT.VALIDE, raison: null, sabote: true };

  if (!etat.valides.length)
    return {
      serveurs: {},
      etat: ETAT.ATTENTE,
      raison: `${noms.length} serveur(s) declare(s), jamais valides : rien ne monte`,
    };

  const actuelle = empreinte(etat.declares);
  const concorde = etat.empreinte_validee === actuelle;

  // SABOTAGE : l'empreinte n'est plus comparee. Une validation d'hier couvre
  // une declaration d'aujourd'hui - l'etat survit a l'evenement qu'il decrit.
  if (!concorde && !sabotaged("mcp-validation-perimee-acceptee"))
    return {
      serveurs: {},
      etat: ETAT.PERIME,
      raison:
        "la declaration a change depuis la validation : rien ne monte tant qu'elle " +
        "n'a pas ete montree a nouveau",
    };

  // SABOTAGE : la garantie ne fait plus rien dans l'autre sens - on annonce
  // VALIDE et on ne monte rien. L'agent est declare branche et ne l'est pas ;
  // c'est le levier de l'OMISSION, pendant de celui du laxisme ci-dessus.
  if (sabotaged("mcp-agent-non-monte"))
    return { serveurs: {}, etat: ETAT.VALIDE, raison: null, sabote: true };

  const retenus = Object.fromEntries(
    noms.filter((n) => etat.valides.includes(n) && !nomRefuse(n)).map((n) => [n, etat.declares[n]])
  );
  return { serveurs: retenus, etat: ETAT.VALIDE, raison: null };
}

/** Les noms que le pont doit DECLARER pour cet agent (cf supervisor). */
export function nomsAMonter(agentDir) {
  return Object.keys(serveursAMonter(agentDir).serveurs);
}
