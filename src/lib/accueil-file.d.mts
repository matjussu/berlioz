// Type de la file d'acceptation de la home. Module en .mjs pour rester
// chargeable par node (temoin accueil-file.test.mjs) ET par le navigateur.
// Meme patron que arbitrage.d.mts.
import type { ApprovalEntry } from "./agentHost";

/**
 * Les demandes d'approbation a plat. Vide -> la home rend <Vide/> (registre des
 * agents au repos), jamais les cartes de decision. Voir accueil-file.mjs pour la
 * dormance mesuree (aucun producteur live d'approbation en prod).
 */
export declare function fileDApprobation(
  approvals: Record<string, ApprovalEntry[]> | null | undefined,
): ApprovalEntry[];
