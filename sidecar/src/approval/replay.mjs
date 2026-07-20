// Relance d'une action approuvee APRES l'expiration du tour.
//
// Ferme la dette assumee le 20/07 au matin : quand le timeout de session
// est atteint, l'agent conclut son tour ; si l'approbation arrive ensuite,
// la decision est enregistree mais l'action n'est pas rejouee. On avait
// accepte ce trou a condition qu'il ne soit JAMAIS silencieux.
//
// TROIS REGLES, dans l'ordre d'importance :
//   1. la relance AUTOMATIQUE se DEMANDE. Son absence vaut refus - pas une
//      valeur par defaut qu'un refactor pourrait inverser sans qu'on le
//      voie. Une action sensible rejouee toute seule par accident est
//      exactement ce qu'on veut eviter.
//   2. le CONTEXTE est verifie avant tout rejeu. Une action dont le monde
//      a change depuis la demande n'est pas rejouee a l'aveugle.
//   3. rien n'est silencieux : chaque relance, chaque refus de relance
//      produit un evenement et une trace d'audit.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { sabotaged } from "../sabotage.mjs";

/**
 * Empreinte VERIFIABLE du contexte d'execution d'une action.
 *
 * Le garde-fou "le contexte a change" doit reposer sur des faits
 * mesurables, sinon il ne garde rien - meme exigence que pour le reste :
 * une garantie qu'on ne peut pas tester n'est pas une garantie.
 *
 * Ce qui est capture, et pourquoi :
 *   cwd          : rejouer une commande depuis un autre dossier ne fait pas
 *                  la meme chose
 *   branch, head : une branche ou un commit different change le sens d'un
 *                  merge ou d'un deploiement
 *   dirty        : un arbre devenu sale signale un travail en cours
 *   session_id   : l'agent a redemarre, il n'est plus dans le meme etat
 */
export function captureContext({ cwd, sessionId, maintenant = Date.now() }) {
  const ctx = {
    cwd: cwd ?? null,
    session_id: sessionId ?? null,
    at: new Date(maintenant).toISOString(),
  };
  const git = (args) => {
    try {
      return execFileSync("git", ["-C", cwd, ...args], {
        encoding: "utf8",
        timeout: 4000,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      return null;
    }
  };
  if (cwd && fs.existsSync(cwd)) {
    ctx.branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
    ctx.head = git(["rev-parse", "--short", "HEAD"]);
    const st = git(["status", "--porcelain"]);
    ctx.dirty = st === null ? null : st.length > 0;
  }
  return ctx;
}

/** Ce qui a change entre deux empreintes. Liste vide = contexte identique. */
// Au-dela de ce delai, une approbation tardive est signalee meme si tout
// le reste est identique : ce qui a change, c'est le monde autour.
// C'est le seul critere TOUJOURS mesurable - cwd, branche et session
// peuvent etre indisponibles (pas de depot git, agent arrete), le temps
// ecoule ne l'est jamais.
export const DELAI_SIGNALEMENT_MS = Number(
  process.env.ROSTER_REPLAY_STALE_MS ?? 6 * 3600_000 // 6 h
);

export function contextDiff(avant, apres, { maintenant = Date.now() } = {}) {
  const diffs = [];
  // REPLI SUR LE COMPORTEMENT SUR : un contexte non capturable ne vaut pas
  // "rien n'a change", il vaut "je ne peux pas savoir" - donc on rend la
  // main a l'humain plutot que de rejouer a l'aveugle.
  if (!avant || !apres) return ["contexte non capture : impossible de verifier"];

  // critere toujours mesurable : le temps ecoule depuis la demande
  if (avant.at) {
    const ecoule = maintenant - new Date(avant.at).getTime();
    if (ecoule > DELAI_SIGNALEMENT_MS) {
      const h = Math.floor(ecoule / 3600_000);
      diffs.push(
        `${h} h ecoulees depuis la demande (seuil ${Math.floor(DELAI_SIGNALEMENT_MS / 3600_000)} h) : le monde autour a pu changer`
      );
    }
  }
  for (const champ of ["cwd", "branch", "head", "session_id"]) {
    if (avant[champ] !== undefined && avant[champ] !== apres[champ]) {
      diffs.push(`${champ} : "${avant[champ]}" -> "${apres[champ]}"`);
    }
  }
  if (avant.dirty === false && apres.dirty === true) {
    diffs.push("l'arbre de travail est devenu sale depuis la demande");
  }
  return diffs;
}

export const REPLAY_STATES = {
  APPROUVE_APRES_EXPIRATION: "approuve-apres-expiration",
  RELANCE_OK: "relance-effectuee",
  RELANCE_REFUSEE_CONTEXTE: "relance-refusee-contexte-change",
  RELANCE_REFUSEE_NON_DEMANDEE: "relance-auto-non-demandee",
};

/**
 * Decide si une action approuvee tardivement peut etre rejouee.
 *
 * @param {object} entry demande d'approbation (porte context_at_request,
 *   auto_replay, replay_state)
 * @param {object} contexteActuel empreinte au moment de la relance
 * @param {"manuelle"|"automatique"} origine
 */
export function evaluateReplay({ entry, contexteActuel, origine }) {
  // REGLE 1 : l'automatique se DEMANDE. L'absence du drapeau vaut refus.
  if (origine === "automatique") {
    const demande = sabotaged("replay-auto-by-default")
      ? true // sabotage : l'automatisme s'obtient par omission
      : entry.auto_replay === true;
    if (!demande) {
      return {
        autorise: false,
        state: REPLAY_STATES.RELANCE_REFUSEE_NON_DEMANDEE,
        raison:
          "relance automatique non demandee pour cette action : elle doit " +
          "etre relancee manuellement, en connaissance de cause",
      };
    }
  }

  // REGLE 2 : le contexte est verifie AVANT tout rejeu.
  const diffs = sabotaged("replay-ignore-context")
    ? []
    : contextDiff(entry.context_at_request, contexteActuel, {
        maintenant: contexteActuel?.at ? new Date(contexteActuel.at).getTime() : Date.now(),
      });
  if (diffs.length) {
    return {
      autorise: false,
      state: REPLAY_STATES.RELANCE_REFUSEE_CONTEXTE,
      raison:
        "le contexte a change depuis la demande : " +
        diffs.join(" ; ") +
        ". L'action n'est PAS rejouee a l'aveugle.",
      diffs,
    };
  }

  return { autorise: true, state: REPLAY_STATES.RELANCE_OK, diffs: [] };
}
