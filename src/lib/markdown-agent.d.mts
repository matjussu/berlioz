// Types du rendu Markdown de la reponse d'agent (lot B). Module en .mjs pour
// rester chargeable par node (vecteur unitaire) ET par le navigateur.

export type NoeudInline =
  | { type: "texte"; valeur: string }
  | { type: "gras"; contenu: NoeudInline[] }
  | { type: "italique"; contenu: NoeudInline[] }
  | { type: "code"; valeur: string }
  /** `href` null => schema refuse : le lien se rend en texte simple. */
  | { type: "lien"; contenu: NoeudInline[]; href: string | null };

export type Bloc =
  | { type: "titre"; niveau: number; contenu: NoeudInline[] }
  | { type: "paragraphe"; contenu: NoeudInline[] }
  | { type: "liste"; ordonnee: boolean; items: NoeudInline[][] }
  | { type: "bloc-code"; langue: string | null; code: string }
  | { type: "separateur" };

export interface OptionsMarkdown {
  /** Levier `markdown-lien-schema-non-filtre` : ne filtre plus le schema d'URL. */
  schemaNonFiltre?: boolean;
}

export function assainirHref(brut: string, o?: OptionsMarkdown): string | null;
export function analyserInline(texte: string, o?: OptionsMarkdown): NoeudInline[];
export function analyserMarkdown(texte: string, o?: OptionsMarkdown): Bloc[];
