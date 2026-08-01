// Types du predicat d'etat affiche d'un ordre. Le module lui-meme est en .mjs
// pour rester chargeable par node ET par le navigateur mobile (servi tel
// quel). Meme patron que status-agent.mjs / status-agent.d.mts.
//
// La forme acceptee est volontairement LARGE (`clos` en `unknown`) : le moteur
// pose `clos` a `null` ou a un objet `{at, note, by}`, et le predicat ne
// s'interesse qu'a sa presence. Declarer ici la forme complete de l'objet
// obligerait a la maintenir en double, pour une information dont ce module ne
// fait rien.

/** Forme minimale d'un ordre, du point de vue de son etat affiche. */
export interface OrdreEtat {
  clos?: unknown;
  status?: string;
}

export declare function etatOrdre(o: OrdreEtat | null | undefined): string | undefined;
export declare function estOuvert(o: OrdreEtat | null | undefined): boolean;
export declare function estClos(o: OrdreEtat | null | undefined): boolean;
