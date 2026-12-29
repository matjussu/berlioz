// Ce que la fenêtre lit de la définition d'un agent (contrat, `capot.lire`). Fonctions pures.

import type { Capot } from "./types.ts";

type Fichier = Capot["fichiers"][number];

const NOMS: Record<string, string> = {
  User: "Your general rules",
  Project: "Rules of the folder",
  Local: "Local rules of the folder",
  AutoMem: "Memory",
};

export const nomFichier = (f: Fichier): string => NOMS[f.type ?? ""] ?? f.chemin.split("/").pop() ?? f.chemin;

export const taille = (octets: number): string =>
  octets < 1024 ? `${octets} bytes` : `${(octets / 1024).toFixed(octets < 10_240 ? 1 : 0)} KB`;

/** Une option et sa valeur par ligne. La consigne a déjà son bloc : ici, un renvoi. */
export function motsDeCommande(commande: string[], consigne: string | null): string[] {
  const lignes: string[] = [];
  for (const mot of commande) {
    const texte = mot === consigne ? "(the instructions, above)" : mot;
    const derniere = lignes[lignes.length - 1];
    if (derniere?.startsWith("--") && !derniere.includes(" ") && !mot.startsWith("--")) lignes[lignes.length - 1] = `${derniere} ${texte}`;
    else lignes.push(texte);
  }
  return lignes;
}
