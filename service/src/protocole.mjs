// L'enveloppe du protocole fenetre / service (contrat, section 12). Module pur.

export class ErreurRequete extends Error {}

export function lireRequete(texte) {
  let m;
  try {
    m = JSON.parse(texte);
  } catch {
    throw new ErreurRequete("message illisible : JSON attendu");
  }
  if (!m || typeof m !== "object" || Array.isArray(m)) throw new ErreurRequete("message illisible : objet attendu");
  const { id = null, method, params = {} } = m;
  if (typeof method !== "string" || !method) throw Object.assign(new ErreurRequete("method manquante"), { id });
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    throw Object.assign(new ErreurRequete("params doit etre un objet"), { id });
  }
  return { id, method, params };
}

export const reussite = (id, result) => JSON.stringify({ id, ok: true, result: result ?? null });
export const echec = (id, error) => JSON.stringify({ id: id ?? null, ok: false, error: String(error?.message ?? error) });
export const evenement = (event, params) => JSON.stringify({ event, params });

export function texte(params, cle) {
  const v = params[cle];
  if (typeof v !== "string" || !v) throw new ErreurRequete(`${cle} : texte attendu`);
  return v;
}

export function taille(params, cle) {
  const v = params[cle];
  if (!Number.isInteger(v) || v < 2 || v > 1000) throw new ErreurRequete(`${cle} : entier entre 2 et 1000 attendu`);
  return v;
}
