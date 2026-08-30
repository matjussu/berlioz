// Moteur des rituels.
//
// MODE NOMINAL : DECLENCHEMENT MANUEL (correction de scope Jarvis 20/07,
// apres precision de Matteo). Le coeur du lot est "produire un digest a la
// demande, couvrant la periode depuis le dernier digest DIFFUSE". La
// programmation horaire existe mais est une OPTION, desactivee par defaut :
// rien ne part tout seul.
//
// Origine de la correction, instructive : la preference "declenchement
// manuel, pas de cron" est documentee depuis avril dans le CLAUDE.md de
// Jarvis et dans une decision tracee. Une spec avait ete ecrite en
// contradiction avec une decision vieille de trois mois qu'elle avait sous
// les yeux. Relire sa propre memoire fait partie de la specification.
//
// Le brief du matin n'est PAS attendu : il reste possible mais desactive.
//
// NE REIMPLEMENTE AUCUNE AGREGATION : le contenu vient de buildDigest() du
// tableau de bord. Deux sources de verite sur le meme sujet finiraient par
// diverger, et c'est precisement ce que l'etancheite projet cherchait a
// eviter.
//
// DEUX EXIGENCES DISTINCTES, souvent confondues (remontee Jarvis 20/07) :
//   - ne pas faire de RAFALE : app eteinte trois jours -> UN seul brief,
//     pas trois ;
//   - ne pas PERDRE de contenu : ce brief unique doit couvrir les TROIS
//     jours.
// D'ou la regle du marqueur : il n'avance qu'apres une diffusion REUSSIE,
// jamais a l'heure programmee. Un rituel manque qui avancerait le marqueur
// dans le vide ferait disparaitre la periode en silence - la pire des
// combinaisons, puisque personne ne saurait ce qui a ete saute.

import fs from "node:fs";
import path from "node:path";
import { renderBrief, renderDigest } from "./render.mjs";
import { sabotaged } from "../sabotage.mjs";

export const KINDS = ["brief", "digest"];

export function ritualsFile(workspaceDir) {
  return path.join(workspaceDir, "services", "rituals", "rituals.json");
}

function ensureDir(workspaceDir) {
  const dir = path.join(workspaceDir, "services", "rituals");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function readRituals(workspaceDir) {
  const f = ritualsFile(workspaceDir);
  if (!fs.existsSync(f)) return { rituals: [] };
  return JSON.parse(fs.readFileSync(f, "utf8"));
}

// Exporte : le store est UNIFIE (decision Matteo 30/08). Les automatisations
// (kind "mission") vivent dans le meme rituals.json que les brief/digest et
// ecrivent par cette meme fonction - une seule source de verite du disque.
export function writeRituals(workspaceDir, data) {
  ensureDir(workspaceDir);
  fs.writeFileSync(ritualsFile(workspaceDir), JSON.stringify(data, null, 2) + "\n");
}

/**
 * @param {object} r {slug, libelle, kind, at ("HH:MM" ou null = manuel),
 *   project, destination: {connector, conversation_id} | null, actif}
 */
export function createRitual(workspaceDir, r) {
  if (!KINDS.includes(r.kind)) throw new Error(`kind de rituel inconnu: ${r.kind}`);
  // Un rituel PROGRAMME doit etre demande explicitement : `at` non fourni
  // signifie manuel, et `actif` ne suffit pas a le rendre automatique.
  const programme = Boolean(r.at);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(r.slug ?? "")) throw new Error(`slug invalide: ${r.slug}`);
  const data = readRituals(workspaceDir);
  if (data.rituals.some((x) => x.slug === r.slug))
    throw new Error(`rituel deja existant: ${r.slug}`);
  data.rituals.push({
    slug: r.slug,
    libelle: r.libelle ?? r.slug,
    kind: r.kind,
    at: r.at ?? null, // null = MANUEL (mode nominal)
    project: r.project,
    destination: r.destination ?? null, // null = UI seulement
    // un rituel programme est INACTIF par defaut : l'automatisme se demande,
    // il ne s'obtient pas par omission.
    // sabotage rituel-actif-par-omission : casse exactement cette garantie
    // (R7 moteur et U2 ecran doivent rougir sous ce levier).
    actif: sabotaged("rituel-actif-par-omission")
      ? r.actif !== false
      : programme
        ? r.actif === true
        : r.actif !== false,
    // marqueur : n'avance qu'apres diffusion REUSSIE
    last_success_at: null,
    seen_order_ids: [],
  });
  writeRituals(workspaceDir, data);
  return data.rituals[data.rituals.length - 1];
}

function get(workspaceDir, slug) {
  const data = readRituals(workspaceDir);
  const r = data.rituals.find((x) => x.slug === slug);
  if (!r) throw new Error(`rituel inconnu: ${slug}`);
  return { data, r };
}

/** Occurrences programmees manquees depuis le dernier succes. */
export function missedOccurrences(ritual, maintenant) {
  if (!ritual.at) return []; // manuel : rien a rattraper
  const [hh, mm] = ritual.at.split(":").map(Number);
  const depuis = ritual.last_success_at
    ? new Date(ritual.last_success_at).getTime()
    : null;
  if (!depuis) return [];
  const out = [];
  const curseur = new Date(depuis);
  curseur.setSeconds(0, 0);
  for (let i = 0; i < 400; i++) {
    curseur.setDate(curseur.getDate() + (i === 0 ? 0 : 1));
    const occ = new Date(curseur);
    occ.setHours(hh, mm, 0, 0);
    if (occ.getTime() <= depuis) continue;
    if (occ.getTime() > maintenant) break;
    out.push(occ.toISOString());
  }
  return out;
}

/**
 * Execute un rituel. `diffuse` est fourni par le supervisor et publie sur
 * le bus ; il doit renvoyer {ok}. Le marqueur n'avance QUE si ok.
 */
export async function runRitual(
  workspaceDir,
  slug,
  {
    buildDigest,
    diffuse,
    collectBilans, // (agents[]) => [{agent, texte}] - mode complet seulement
    maintenant = Date.now(),
    manuel = false,
    mode = "rapide", // CHOISI AU DECLENCHEMENT, jamais dans la config
  }
) {
  if (!["rapide", "complet"].includes(mode))
    throw new Error(`mode inconnu: ${mode} (attendu rapide ou complet)`);
  const { data, r } = get(workspaceDir, slug);
  if (!r.actif && !manuel) return { skipped: "rituel inactif" };

  const manquees = missedOccurrences(r, maintenant);
  // RATTRAPAGE : au plus UNE execution, mais son CONTENU couvre toute la
  // periode - le digest est calcule a l'instant present et le marqueur
  // n'a pas bouge, donc rien de la periode n'est omis.
  const enRetard =
    manquees.length > 0
      ? { prevu: manquees[0], occurrences_manquees: manquees.length }
      : null;

  const digest = buildDigest(r.project);
  const depuis = { at: r.last_success_at, seen_order_ids: r.seen_order_ids ?? [] };

  // MODE RAPIDE : donnees seules, instantane, ZERO session consommee.
  // MODE COMPLET : donnees + bilans demandes aux agents, un tour par agent.
  // Le choix se fait au declenchement et non dans la config : c'est une
  // decision de l'instant ("j'ai besoin du jugement des agents maintenant"),
  // pas un reglage qu'on oublie et qui coute du quota a chaque execution.
  let bilans = null;
  if (mode === "complet" && r.kind === "digest") {
    const agents = [...new Set((digest.orders ?? []).map((o) => o.to))].filter(Boolean);
    bilans = agents.length && collectBilans ? await collectBilans(agents) : [];
  }

  const rendu =
    r.kind === "brief"
      ? renderBrief({ digest, depuis, maintenant, enRetard })
      : renderDigest({ digest, depuis, maintenant, enRetard, bilans });

  const res = r.destination
    ? await diffuse({ ritual: r, text: rendu.text })
    : { ok: true, ui_only: true };

  // sabotage ritual-advance-anyway : avance le marqueur meme si la
  // diffusion a echoue -> la periode disparait en silence.
  const avancer = sabotaged("ritual-advance-anyway") ? true : res.ok === true;

  if (avancer) {
    r.last_success_at = new Date(maintenant).toISOString();
    r.seen_order_ids = (digest.orders ?? []).map((o) => o.order_id);
    writeRituals(workspaceDir, data);
  }

  return {
    slug,
    kind: r.kind,
    mode,
    bilans_count: rendu.bilans_count ?? 0,
    text: rendu.text,
    vide: rendu.vide,
    sections: rendu.sections,
    en_retard: enRetard,
    diffuse: Boolean(r.destination),
    diffusion_ok: res.ok === true,
    marqueur_avance: avancer,
  };
}

/** Rituels dont l'heure est passee et qui n'ont pas encore reussi aujourd'hui. */
export function dueRituals(workspaceDir, maintenant = Date.now()) {
  const { rituals } = readRituals(workspaceDir);
  return rituals
    .filter((r) => r.actif && r.at)
    .filter((r) => {
      if (!r.last_success_at) {
        const [hh, mm] = r.at.split(":").map(Number);
        const occ = new Date(maintenant);
        occ.setHours(hh, mm, 0, 0);
        return occ.getTime() <= maintenant;
      }
      return missedOccurrences(r, maintenant).length > 0;
    })
    .map((r) => r.slug);
}
