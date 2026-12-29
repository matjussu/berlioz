// Ce que l'accueil et la fiche lisent d'une liste d'agents. Fonctions pures.

import { rendezVous } from "./horaire.ts";
import type { EtatAgent, FicheAgent, Geste, Interruption, Jauge, Mission, TypeAgent } from "./types.ts";

/** Coupé par sa limite d'usage, et il n'y a rien à faire : Berlioz le relancera, ou cherche encore à quelle heure. */
export const attendSaLimite = (a: Pick<FicheAgent, "etat" | "interruption">): boolean =>
  a.etat === "interrompu" && a.interruption?.cause === "limite-usage" && !!(a.interruption.reprise_prevue || a.interruption.cherche);

/** Les trois groupes de l'accueil : ce qui attend un geste de l'utilisateur, ce qui
 *  travaille, ce qui est prêt. */
const GROUPE: Record<EtatAgent, number> = {
  interrompu: 0,
  "t-attend": 0,
  demarre: 1,
  travaille: 1,
  libre: 2,
  eteint: 2,
};

/** Celui qui attend sa limite reste avec ceux qui travaillent : son tour est en cours et repartira seul. */
const groupeDe = (a: FicheAgent): number => (attendSaLimite(a) ? GROUPE.travaille : GROUPE[a.etat]);

export const LIBELLE_ETAT: Record<EtatAgent, string> = {
  demarre: "Starting",
  travaille: "Working",
  "t-attend": "Waiting for you",
  libre: "Ready",
  eteint: "Off",
  interrompu: "Interrupted",
};

/** Le mot de la puce : coupé par Claude ne se lit pas comme un programme mort. */
export function libelleEtat(a: Pick<FicheAgent, "etat" | "interruption">): string {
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

/** « Resumes at 21:42 », « Resumes tomorrow at 09:00 » : l'heure donnée par le service, ou null. */
export function phraseReprise(i: Interruption | null | undefined, maintenant: number): string | null {
  const moment = i?.reprise_prevue && rendezVous(i.reprise_prevue, maintenant).replace(/^today /, "");
  return moment ? `Resumes ${moment}` : null;
}

/** Ces arrêts ont leur phrase entière dans `erreur` : l'heure et le tour coupé n'y ajoutent rien. */
const DITS = ["limite-usage", "fournisseur", "memoire"];

/** Ce que Berlioz sait de l'arrêt d'un agent, en phrases ; null quand il ne sait rien. */
export function phraseInterruption(i: Interruption | null | undefined, maintenant: number): string | null {
  if (!i) return null;
  const reprise = phraseReprise(i, maintenant);
  if (i.erreur && DITS.includes(i.cause ?? "")) return reprise ? `${i.erreur} ${reprise}.` : i.erreur;
  const moment = [i.quand && rendezVous(i.quand, maintenant), i.cause === "jamais-pret" ? "before it was ready" : i.en_tour && "halfway through"].filter(Boolean).join(", ");
  // L'erreur d'abord : elle dit quoi faire, et la ligne de l'accueil peut couper la fin.
  const phrases = [
    i.erreur,
    moment && `Stopped ${moment}.`,
    i.ordinateur_redemarre && (i.quand ? "The computer has restarted since." : "The computer has restarted."),
  ].filter(Boolean);
  return phrases.join(" ") || null;
}

/** Un agent que l'utilisateur garde : éteint, il reste dans la liste. */
export const estPersistant = (a: Pick<FicheAgent, "type">): boolean => a.type === "principal" || a.type === "persistant";

export const estAllume = (a: FicheAgent): boolean =>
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
 *  événements : une fiche qui arrive sans elles n'efface pas les dernières connues.
 *
 *  Une limite d'usage arrive en deux fiches : l'arrêt, puis l'heure du retour une à trois
 *  secondes après. `cherche` marque la première, pour ne pas dire « il ne repartira pas »
 *  puis se corriger. */
export function poserFiche(agents: FicheAgent[], fiche: FicheAgent): FicheAgent[] {
  const i = agents.findIndex((a) => a.nom === fiche.nom);
  if (i < 0) return [...agents, { ...fiche, activite: fiche.activite ?? [] }];
  const suite = agents.slice();
  const arret = fiche.interruption;
  const neuf = arret?.cause === "limite-usage" && !arret.retour && !arret.reprise_prevue && agents[i].interruption?.quand !== arret.quand;
  suite[i] = { ...fiche, interruption: neuf ? { ...arret, cherche: true } : arret, jauge: fiche.jauge ?? agents[i].jauge ?? null, activite: fiche.activite ?? agents[i].activite };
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
