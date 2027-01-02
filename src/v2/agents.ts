// Ce que l'accueil et la fiche lisent d'une liste d'agents. Fonctions pures.

import { rendezVous } from "./horaire.ts";
import type { EtatAgent, FicheAgent, Geste, Interruption, Jauge, Mission, TypeAgent } from "./types.ts";

/** Coupé par Claude, et il n'y a rien à faire : Berlioz le relancera, ou n'a pas encore dit s'il le fera. */
export const attendReprise = (a: Pick<FicheAgent, "etat" | "interruption">): boolean =>
  a.etat === "interrompu" && !!a.interruption && (!!a.interruption.reprise_prevue || a.interruption.expliquee === false);

/** Coupé par Claude : son programme vit encore, il peut s'éteindre comme se relancer. */
export const coupeParClaude = (a: Pick<FicheAgent, "etat" | "interruption">): boolean =>
  a.etat === "interrompu" && ["limite-usage", "fournisseur"].includes(a.interruption?.cause ?? "");

/** La seconde fiche n'est pas venue (service arrêté entre les deux) : la première vaut pour complète, si elle est toujours là. */
export const conclure = (agents: FicheAgent[], nom: string, i: Interruption): FicheAgent[] =>
  agents.map((a) => (a.nom === nom && a.interruption === i ? { ...a, interruption: { ...i, expliquee: true } } : a));

/** Il attend un geste de l'utilisateur : une réponse, ou d'être rallumé. */
export const attendGeste = (a: FicheAgent): boolean => groupeDe(a) === 0;

/** Les trois groupes de l'accueil : ce qui attend un geste de l'utilisateur, ce qui
 *  travaille, ce qui est prêt. Celui qui démarre a déjà la place qu'il aura une fois prêt. */
const GROUPE: Record<EtatAgent, number> = {
  interrompu: 0,
  "t-attend": 0,
  demarre: 2,
  travaille: 1,
  libre: 2,
  eteint: 2,
};

/** Celui que Berlioz relancera reste avec ceux qui travaillent : son tour est en cours et repartira seul. */
const groupeDe = (a: FicheAgent): number => (attendReprise(a) ? GROUPE.travaille : GROUPE[a.etat]);

export const LIBELLE_ETAT: Record<EtatAgent, string> = {
  demarre: "Starting",
  travaille: "Working",
  "t-attend": "Waiting for you",
  libre: "Ready",
  eteint: "Off",
  interrompu: "Interrupted",
};

/** Le mot de la puce : coupé par Claude ne se lit pas comme un programme mort. Une mission en clôture
 *  le dit aussi, sauf si l'agent attend un geste ou s'est arrêté. */
export function libelleEtat(a: Pick<FicheAgent, "etat" | "interruption">, enCloture = false): string {
  if (enCloture && estAllume(a) && a.etat !== "t-attend") return "Finishing";
  const cause = a.etat === "interrompu" ? a.interruption?.cause : null;
  return cause === "limite-usage" ? "Usage limit" : cause === "fournisseur" ? "Claude error" : LIBELLE_ETAT[a.etat];
}

export const LIBELLE_TYPE: Record<TypeAgent, string> = {
  principal: "Main agent",
  persistant: "Permanent agent",
  travail: "Agent",
  equipier: "Teammate",
};

const EFFORTS: Record<string, string> = {
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "very high",
  max: "maximum",
};

/** Le nom à montrer. L'identifiant sert aux verbes, aux places et aux icônes. */
export const nomDe = (a: Pick<FicheAgent, "nom" | "nom_affiche">): string => a.nom_affiche || a.nom;

/** Le nom à montrer pour un identifiant lu dans un message, une mission ou une automatisation. */
export const nomParmi = (agents: FicheAgent[], nom: string): string => {
  const a = agents.find((x) => x.nom === nom);
  return a ? nomDe(a) : nom;
};

/** Depuis quand il est dans cet état. Un agent interrompu : l'heure de l'arrêt, si elle est connue. */
export const depuisQuand = (a: FicheAgent): string | null => (a.etat === "interrompu" ? (a.interruption?.quand ?? null) : a.depuis);

/** « Resumes at 21:42 », « Resumes tomorrow at 09:00 », « Try 2 of 3 at 14:35 » : l'heure donnée par le service, ou null. */
export function phraseReprise(i: Interruption | null | undefined, maintenant: number): string | null {
  const moment = i?.reprise_prevue && rendezVous(i.reprise_prevue, maintenant).replace(/^today /, "");
  return moment ? `${i.essai && i.essais ? `Try ${i.essai} of ${i.essais}` : "Resumes"} ${moment}` : null;
}

/** Ce que Berlioz sait de l'arrêt d'un agent, en une phrase courte, à côté de son état ; null quand il
 *  n'y a rien à ajouter. Ce que Claude Code a écrit lui-même se lit dans la fiche. */
export function phraseInterruption(i: Interruption | null | undefined, maintenant: number): string | null {
  if (!i) return null;
  const reprise = phraseReprise(i, maintenant);
  if (i.cause === "limite-usage") {
    if (reprise) return `${reprise}.`;
    if (i.expliquee === false) return null;
    // Elle revient, et Berlioz ne relancera pas l'agent : ce n'est pas une reprise.
    return i.retour ? `The limit resets ${rendezVous(i.retour, maintenant).replace(/^today /, "")}.` : "No restart time known.";
  }
  if (i.cause === "fournisseur") {
    if (reprise) return `Claude unreachable. ${reprise}.`;
    if (i.expliquee === false) return null;
    return i.essais ? `Claude unreachable after ${i.essais} tries.` : i.erreur;
  }
  if (i.cause === "memoire") return "The computer ran out of memory.";
  if (i.erreur) return i.erreur;
  const moment = [i.quand && rendezVous(i.quand, maintenant), i.cause === "jamais-pret" ? "before it was ready" : i.en_tour && "halfway through"].filter(Boolean).join(", ");
  if (!moment) return i.ordinateur_redemarre ? "The computer has restarted." : null;
  return `Stopped ${moment}${i.ordinateur_redemarre ? "; the computer has restarted since" : ""}.`;
}

/** Un agent que l'utilisateur garde : éteint, il reste dans la liste. */
export const estPersistant = (a: Pick<FicheAgent, "type">): boolean => a.type === "principal" || a.type === "persistant";

export const estAllume = (a: Pick<FicheAgent, "etat">): boolean =>
  a.etat !== "eteint" && a.etat !== "interrompu";

export type LigneAccueil = { agent: FicheAgent; equipiers: FicheAgent[]; groupe: number };

/** Les lignes de l'accueil : les persistants quel que soit leur état, les agents allumés et
 *  les missions interrompues, par groupe. Dans un groupe, le principal d'abord, puis
 *  celui qui y est depuis le plus longtemps : un nouveau venu se pose à la fin, et
 *  personne ne change de place tant qu'il ne change pas de groupe. Un éteint n'attend rien
 *  et sert d'un clic : il ferme le groupe de ceux qui sont prêts.
 *
 *  Un équipier se range sous son agent, à une place fixe. S'il attend l'utilisateur, il
 *  fait monter la ligne de son agent ; s'il attend un ordre, c'est l'affaire de son
 *  agent. Un équipier dont l'agent n'est plus à l'écran garde sa propre ligne.
 *
 *  `eteintsAussi` : le même ordre pour ce qui suit les missions, pas les programmes. */
export function lignesAccueil(agents: FicheAgent[], eteintsAussi = false): LigneAccueil[] {
  const visibles = agents.filter(
    (a) => eteintsAussi || estPersistant(a) || estAllume(a) || a.etat === "interrompu",
  );
  const tetes = new Set(visibles.filter((a) => a.type !== "equipier").map((a) => a.nom));
  return visibles
    .filter((a) => tetes.has(a.nom) || !a.parent || !tetes.has(a.parent))
    .map((agent) => {
      const equipiers = tetes.has(agent.nom)
        ? visibles.filter((a) => a.type === "equipier" && a.parent === agent.nom).sort((a, b) => a.nom.localeCompare(b.nom, "en", { numeric: true }))
        : [];
      return { agent, equipiers, groupe: equipiers.some((e) => groupeDe(e) === 0) ? 0 : groupeDe(agent) };
    })
    .sort(
      (a, b) =>
        a.groupe - b.groupe ||
        Number(b.agent.type === "principal") - Number(a.agent.type === "principal") ||
        Number(a.agent.etat === "eteint") - Number(b.agent.etat === "eteint") ||
        Date.parse(depuisQuand(a.agent) ?? a.agent.depuis) - Date.parse(depuisQuand(b.agent) ?? b.agent.depuis) ||
        a.agent.nom.localeCompare(b.agent.nom),
    );
}

/** Les mêmes lignes, chacune à la place et dans le groupe qu'elle avait : la souris est
 *  dessus. Une ligne neuve attend à la fin. */
export function tenirOrdre(avant: LigneAccueil[], lignes: LigneAccueil[]): LigneAccueil[] {
  const tenues = avant.flatMap(({ agent, groupe }) => {
    const l = lignes.find((x) => x.agent.nom === agent.nom);
    return l ? [{ ...l, groupe }] : [];
  });
  return [...tenues, ...lignes.filter((l) => !avant.some((x) => x.agent.nom === l.agent.nom))];
}

/** Sous le nom : ce que fait l'agent. Sa mission finie, ce qu'il a fait en dernier. null : rien à en dire. */
export function phraseAgent(agent: FicheAgent, mission: Mission | null | undefined, agents: FicheAgent[] = []): string | null {
  if (agent.type === "equipier") return agent.parent && `Teammate of ${nomParmi(agents, agent.parent)}`;
  const titre = mission?.faits?.titre;
  if (!titre) return null;
  return mission.faits?.etat === "close" ? `Last job: ${titre}` : titre;
}

/** « shop-5.designer-1 » se lit « designer-1 » sous shop-5, sauf si l'utilisateur l'a nommé. */
export const nomCourt = (a: Pick<FicheAgent, "nom" | "parent"> & { nom_affiche?: string }): string => {
  const nom = a.nom_affiche || a.nom;
  return a.parent && nom === a.nom && nom.startsWith(`${a.parent}.`) ? nom.slice(a.parent.length + 1) : nom;
};

const FENETRE_MS = 10 * 60_000;

/** Ajoute un geste au sismographe d'un agent, et oublie ceux qui en sont sortis. */
export function poserGeste(agents: FicheAgent[], nom: string, geste: Geste): FicheAgent[] {
  const debut = Date.parse(geste.heure) - FENETRE_MS;
  return agents.map((a) =>
    a.nom === nom
      ? { ...a, activite: [...(a.activite ?? []).filter((g) => Date.parse(g.heure) >= debut), geste] }
      : a,
  );
}

export const dernierGeste = (agents: FicheAgent[]): number =>
  Math.max(0, ...agents.flatMap((a) => (a.activite ?? []).map((g) => Date.parse(g.heure) || 0)));

/** Pose une fiche reçue. La jauge et l'activité vivent dans leurs propres
 *  événements : une fiche qui arrive sans elles n'efface pas les dernières connues. */
export function poserFiche(agents: FicheAgent[], fiche: FicheAgent): FicheAgent[] {
  const i = agents.findIndex((a) => a.nom === fiche.nom);
  if (i < 0) return [...agents, { ...fiche, activite: fiche.activite ?? [] }];
  const suite = agents.slice();
  suite[i] = { ...fiche, jauge: fiche.jauge ?? agents[i].jauge ?? null, activite: fiche.activite ?? agents[i].activite };
  return suite;
}

export function poserJauge(agents: FicheAgent[], nom: string, jauge: Jauge): FicheAgent[] {
  return agents.map((a) => (a.nom === nom ? { ...a, jauge } : a));
}

export const equipiersDe = (agents: FicheAgent[], nom: string): FicheAgent[] =>
  agents.filter((a) => a.parent === nom && a.etat !== "eteint");

export const libelleEffort = (j: Jauge | null | undefined): string | null => (j?.effort ? (EFFORTS[j.effort] ?? j.effort) : null);

export function libelleModele(j: Jauge | null | undefined): string | null {
  if (!j?.modele) return null;
  const effort = libelleEffort(j);
  return effort ? `${j.modele} · ${effort}` : j.modele;
}
