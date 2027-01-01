// Quel dessin pour quel nom : une connexion, un skill, un fichier lu au démarrage. On ne regarde que
// les mots du nom, et seulement des mots que tout le monde connaît. Fonctions pures.

import type { Marque } from "./marques.ts";

export type Trait =
  | "agenda" | "code" | "commit" | "couches" | "dossier" | "eclair" | "envoi" | "essai" | "etiquette"
  | "fichier" | "livre" | "mail" | "micro" | "personne" | "prise" | "relecture" | "tableau";

/** « claude.ai Notion », « google-drive » : en minuscules, un espace entre les mots. Ce que Claude met
 *  devant ses propres connexions n'en dit rien. */
const mots = (nom: string) => nom.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/^claude ai (?=.)/, "");

const choisir = <D,>(nom: string, table: [RegExp, D][], defaut: D): D => table.find(([forme]) => forme.test(mots(nom)))?.[1] ?? defaut;

const CONNEXIONS: [RegExp, Marque | Trait][] = [
  [/\b(google ?drive|gdrive)\b/, "googledrive"],
  ...(["github", "moodle", "notion", "obsidian", "railway", "supabase", "telegram", "vercel", "whatsapp", "google", "anthropic", "claude"] as const).map((m): [RegExp, Marque] => [new RegExp(`\\b${m}\\b`), m]),
  [/\b(g?mails?|e?mails?|inbox)\b/, "mail"],
  [/\b(calendars?|agenda)\b/, "agenda"],
  [/\b(pdf|docs?|documents?|files?|filesystem)\b/, "fichier"],
  [/\b(dictation|voice|speech|audio|whisper)\b/, "micro"],
];

const SKILLS: [RegExp, Trait][] = [
  [/\b(release|changelog|version|tags?)\b/, "etiquette"],
  [/\b(commits?|git|merge)\b/, "commit"],
  [/\b(deploy|ship|publish|upload)\b/, "envoi"],
  [/\b(proofread(ing)?|spell(ing|check)?|grammar)\b/, "relecture"],
  [/\b(tests?|testing|tdd|verify)\b/, "essai"],
  [/\b(review|code|debug(ging)?|refactor(ing)?)\b/, "code"],
  [/\b(journal|diary|notes?)\b/, "livre"],
  [/\b(spreadsheets?|xlsx|csv|tables?)\b/, "tableau"],
  [/\b(word|docs?|docx|pdf|documents?|documentation)\b/, "fichier"],
  [/\b(e?mails?)\b/, "mail"],
  [/\b(calendar|agenda|planning)\b/, "agenda"],
];

const FICHIERS: Record<string, Trait> = { User: "personne", Project: "dossier", Local: "dossier", AutoMem: "couches" };

export const dessinConnexion = (nom: string) => choisir<Marque | Trait>(nom, CONNEXIONS, "prise");
export const dessinSkill = (nom: string) => choisir<Trait>(nom, SKILLS, "eclair");
export const dessinFichier = (type: string | null | undefined): Trait => FICHIERS[type ?? ""] ?? "fichier";
