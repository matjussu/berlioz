// Types du rideau de chargement (lot 0b-2). Module en .mjs pour rester
// chargeable par node (vecteur) ET par le navigateur. Meme patron que
// colonnes-planning.d.mts.

export type CleEtape = "connexion" | "systeme" | "agents" | "pret";
export type StatutEtape = "attente" | "en-cours" | "franchie" | "echec";
export type IssueRideau = "attente" | "pret" | "echec";

/**
 * Les FAITS observes depuis l'ouverture de la fenetre. Des faits passes, pas
 * des etats presents : un transport ouvert une fois l'a ete, meme s'il tombe
 * ensuite. L'etat present du moteur, c'est `hostDown`.
 */
export interface JalonsRideau {
  /** Le transport vers le moteur s'est ouvert (agentHost.start() resolu). */
  transport: boolean;
  /** `supervisor.ready` recu. */
  systeme: boolean;
  /** L'inventaire est charge (fin de loadLists, agent.list compris). */
  inventaire: boolean;
  /** Le moteur a rendu un verdict sur le quota : premier `quota.observed`
   *  (mesure ou aveu d'echec), ou `quota.get` deja porteur d'une mesure. */
  quota: boolean;
  /** Le transport a RENONCE : `agentHost.start()` a rejete. */
  abandon: boolean;
  /** Un `host.down` est arrive APRES l'ouverture du transport. */
  chute: boolean;
  /** Raison du dernier `host.down`, mot pour mot, ou `null`. Elle NOMME
   *  l'echec, elle ne le DECIDE pas : une tentative ratee pendant le reveil
   *  de WSL en emet une, et ce n'est pas une panne. */
  hostDown: string | null;
}

/** Le temps, DONNE au module : il ne lit aucune horloge. */
export interface TempsRideau {
  /** Le delai declare d'attente du quota (ATTENTE_QUOTA_MS) est ecoule. */
  delaiQuotaEchu: boolean;
  /** LEVIER SEULEMENT : pas de la minuterie de la maquette deja ecoules. */
  pasMinuterie?: number;
}

export interface EtapeRideau {
  cle: CleEtape;
  libelle: string;
  statut: StatutEtape;
}

export interface EtatRideau {
  /** Toujours les quatre etapes, dans l'ordre de ETAPES. */
  etapes: EtapeRideau[];
  issue: IssueRideau;
  /** PRET atteint par le delai declare, sans verdict de quota. */
  pretParDelai: boolean;
  /** La raison du moteur, mot pour mot, quand l'issue est un echec. */
  raison: string | null;
}

export const ETAPES: readonly CleEtape[];
export const LIBELLES: Readonly<Record<CleEtape, string>>;
export const ATTENTE_QUOTA_MS: number;
export const PAS_MINUTERIE_MAQUETTE_MS: number;

export function etatRideau(
  j: JalonsRideau,
  t: TempsRideau,
  o?: { sabote?: boolean },
): EtatRideau;
