// Les deux noms d'un agent. `nom` : l'identifiant, fabrique par Berlioz, qui sert aux dossiers, aux commandes et
// aux messages entre agents. `nom_affiche` : celui que l'utilisateur lit, et qu'il ecrit comme il veut.
import { ErreurRequete, PERDU } from "./protocole.mjs";

// L'agent principal s'affiche « main », mais ne peut pas s'appeler ainsi entre agents : pour Claude Code, « main » est
// la conversation qui parle. Mesure le 29/12/2026 (2.1.358), un agent de travail ecrit a « main » : « You are the
// main conversation, "main" addresses you », et rien ne part.
export const PRINCIPAL = { nom: "main-agent", nom_affiche: "main" };
export const RESERVES = [PRINCIPAL.nom, PRINCIPAL.nom_affiche];
const MAX = 40;

export const enNom = (t) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");

// Vide quand le nom n'a ni lettre latine ni chiffre (« 日本 ») : a qui appelle de choisir une autre racine.
export const identifiant = (affiche) => enNom(affiche ?? "").slice(0, MAX).replace(/-+$/, "");

// Le nom affiche tel qu'il sera garde, ou `null` s'il n'y en a pas. Les signes qui inversent le sens de lecture
// partent : ils feraient lire autre chose que ce qui est ecrit.
export function lireNomAffiche(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") throw new ErreurRequete(PERDU);
  const t = v.normalize("NFC").replace(/[\p{Cc}\u2028\u2029]+/gu, " ").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  if ([...t].length > MAX) throw new ErreurRequete(`This name is too long. Keep it under ${MAX + 1} characters.`);
  return t || null;
}

export const memeNom = (a, b) => a.toLowerCase() === b.toLowerCase();
