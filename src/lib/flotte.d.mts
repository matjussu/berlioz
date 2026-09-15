export declare const FENETRE_MIN: number;

export type EtatLigne = "en-cours" | "attente" | "arrete" | "endormi" | "erreur" | "repos" | "demarrage" | "en-file";
export type Traceur = "onde" | "pouls";

export declare const TRACEURS: Readonly<Partial<Record<EtatLigne, Traceur>>>;
export declare const ETATS_PAUSE: readonly EtatLigne[];

export declare function etatLigne(
  agent: object | null | undefined,
  o?: { demandes?: number; sabote?: boolean; sante?: string | null },
): EtatLigne | null;

export declare function traceur(etat: EtatLigne | null): Traceur | null;

export declare function droiteLigne(
  agent: object | null | undefined,
  observe: object | null | undefined,
  etat: EtatLigne | null,
): { jetons: number | null; depuis: string | null; pause: boolean };

export declare function porteLigne(etat: EtatLigne | null): { verbe: "Reprendre" | "Relancer"; fort: boolean } | null;

export declare function transitionLigne(avant: EtatLigne | null, apres: EtatLigne | null): "debranche" | "rebranche" | null;

export declare function traitsSismo(
  activite: { mesure?: boolean; entrees?: { at: string; sens: string }[] } | null | undefined,
  fin: number,
  fenetreMin?: number,
): { x: number; sens: string }[] | null;
