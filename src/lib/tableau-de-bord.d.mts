// Types du module tableau-de-bord.mjs (voir la convention .mjs + .d.mts du repo :
// logique pure testee par node --test, consommee typee par le front).

/** "MARDI 08.09.2026" a partir d'un instant en millisecondes. */
export function formatDateLongue(ms: number): string;

/** { hh, mm } zero-paddes pour une horloge HH:MM. */
export function formatHeureMinute(ms: number): { hh: string; mm: string };

/** Le fuseau IANA du poste ("Europe/Paris"), ou undefined. */
export function fuseauDuPoste(): string | undefined;

/** La ville d'un fuseau IANA, en capitales, ou null s'il n'en porte pas. */
export function villeDuFuseau(fuseau: string | undefined): string | null;

/** Le decalage d'un fuseau a un instant : "+2", "-3", "+5:30", "+0". */
export function decalageDuFuseau(ms: number, fuseau: string | undefined): string;

/** "PARIS · UTC+2" : ville et decalage du fuseau reel du poste (ou de `fuseau`). */
export function libelleFuseau(ms: number, fuseau?: string): string;

export type StatutCreneau = "journee" | "a-venir" | "en-cours" | "passe" | "indetermine";

/** Ou en est un evenement de l'agenda a l'instant `ms`. */
export function statutCreneau(
  e: { debut: string | null; fin: string | null; tout_le_jour: boolean },
  ms: number,
): StatutCreneau;

/** "10:00-11:00", "10:00", "Journée", ou "" si le debut est illisible. */
export function plageCreneau(e: { debut: string | null; fin: string | null; tout_le_jour: boolean }): string;
