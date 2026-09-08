// Types du module tableau-de-bord.mjs (voir la convention .mjs + .d.mts du repo :
// logique pure testee par node --test, consommee typee par le front).

/** "MARDI 08.09.2026" a partir d'un instant en millisecondes. */
export function formatDateLongue(ms: number): string;

/** { hh, mm } zero-paddes pour une horloge HH:MM. */
export function formatHeureMinute(ms: number): { hh: string; mm: string };

/** "PARIS · UTC+2" : fuseau reel de la machine, derive de l'instant. */
export function libelleFuseau(ms: number, ville?: string): string;
