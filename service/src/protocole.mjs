// L'enveloppe du protocole fenetre / service (contrat, section 12). Module pur.

export class ErreurRequete extends Error {}

// La panne d'une source lue par Berlioz. `message` : ce qui s'est passe, en une phrase. `conseil` : quoi faire, dit
// seulement la ou aucun bouton ne le fait. `detail` : pour le journal. `arret` : ne plus reessayer seul.
export const panne = (message, { code = "autre", conseil = "", detail = "", arret = false } = {}) =>
  Object.assign(new ErreurRequete(message), { panne: code, conseil, detail, arret });

// Un message d'erreur est lu par l'utilisateur, en anglais : ce qui ne va pas, puis quoi faire. Une
// demande mal formee ne vient pas de lui, mais d'une fenetre d'une autre version.
export const PERDU = "Berlioz didn't understand this window. Reload it, then try again.";
const MANQUE = {
  nom: "Choose an agent or a project first.", agent: "Choose an agent first.", dossier: "Choose a folder first.",
  texte: "Write the text first.", phrase: "Write what you want done, and when.", adresse: "Paste the calendar address first.",
  hote: "Enter the mail server, for example imap.gmail.com.", identifiant: "Enter your user name. It is usually your email address.",
  mot_de_passe: "Enter the app password.",
};

export function lireRequete(texte) {
  let m;
  try {
    m = JSON.parse(texte);
  } catch {
    throw new ErreurRequete(PERDU);
  }
  if (!m || typeof m !== "object" || Array.isArray(m)) throw new ErreurRequete(PERDU);
  const { id = null, method, params = {} } = m;
  if (typeof method !== "string" || !method) throw Object.assign(new ErreurRequete(PERDU), { id });
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    throw Object.assign(new ErreurRequete(PERDU), { id });
  }
  return { id, method, params };
}

export const reussite = (id, result) => JSON.stringify({ id, ok: true, result: result ?? null });
export const echec = (id, error) => JSON.stringify({ id: id ?? null, ok: false, error: String(error?.message ?? error) });
export const evenement = (event, params) => JSON.stringify({ event, params });

export function texte(params, cle) {
  const v = params[cle];
  if (typeof v !== "string" || !v) throw new ErreurRequete(MANQUE[cle] ?? PERDU);
  return v;
}

export function taille(params, cle) {
  const v = params[cle];
  if (!Number.isInteger(v) || v < 2 || v > 1000) throw new ErreurRequete("This terminal is too small or too large to show. Resize the window.");
  return v;
}
