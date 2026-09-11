export declare const MAX_OUTILS: number;

export type LignePourquoi =
  | { cle: "commande"; commande: string; dossier: string | null }
  | { cle: "dossier"; dossier: string }
  | { cle: "plan"; etape: number; total: number; en_cours: string | null }
  | { cle: "outils"; noms: string[] }
  | { cle: "risque"; risque: "high" | "medium" | "low"; motif: string | null }
  | { cle: "expiration"; a: string }
  | { cle: "relais"; canal: string | null; ok: boolean; erreur: string | null };

export type IssueAccord = "autorise" | "refuse" | "expire";

export declare function derniersOutils(
  tooling: { tools_used?: { name: string; count: number; last_at: string | null }[] } | null | undefined,
  n?: number,
): string[];

export declare function lignesPourquoi(
  demande: object | null | undefined,
  observe: object | null | undefined,
  o?: { sabote?: boolean },
): LignePourquoi[];

export declare const LIBELLES_ISSUE: Readonly<Record<IssueAccord, string>>;

export declare function issueAccord(
  ev: { event?: string; params?: { approval_id?: string; decision?: string } } | null | undefined,
  o?: { sabote?: boolean },
): { id: string; issue: IssueAccord } | null;

export declare function arrivees(vus: Set<string> | null, ids: string[]): string[];
