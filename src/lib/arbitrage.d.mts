// Types de la lecture des arbitrages. Module en .mjs pour rester chargeable par
// node ET par le navigateur mobile (servi tel quel). Meme patron que
// status-agent.mjs, etat-ordre.mjs et plan-agent.mjs.

/**
 * La forme REELLE de ce que le magasin produit (`sidecar/src/decisions/magasin.mjs`).
 *
 * `projet` et `ordre` sont NULLABLES et le resteront : ce sont des attributs
 * facultatifs, jamais des cles de rapprochement. Les declarer `string` ferait
 * ecrire du code qui suppose un rattachement, c'est-a-dire exactement le defaut
 * que ce chantier repare.
 */
export interface Arbitrage {
  id: string;
  agent: string;
  question: string;
  contexte: string | null;
  options: string[] | null;
  recommandation: string;
  bloquant: boolean;
  projet: string | null;
  ordre: string | null;
  statut: string;
  reponse: { texte: string; par: string } | null;
  cree_le: string;
  repondu_le: string | null;
  rattachements: Array<{
    le: string;
    par: string;
    avant: { projet: string | null; ordre: string | null };
    apres: { projet: string | null; ordre: string | null };
  }>;
}

/** Ce qu'un ecran a le droit de dire. `non-mesure` ne dit PAS qu'il n'y en a pas. */
export interface LectureArbitrages {
  genre: "plein" | "vide" | "non-mesure";
  items: Arbitrage[];
  phrase: string;
}

export declare const EN_ATTENTE: string;
export declare function estEnAttente(a: { statut?: string } | null | undefined): boolean;
export declare function enAttente(liste: Arbitrage[] | null | undefined): Arbitrage[];
export declare function libelleRattachement(
  a: { projet?: string | null; ordre?: string | null } | null | undefined,
): string;
export declare function compteEnAttente(liste: Arbitrage[] | null | undefined): number;
export declare function lectureArbitrages(
  liste: Arbitrage[] | null | undefined,
  mesure: boolean,
): LectureArbitrages;
