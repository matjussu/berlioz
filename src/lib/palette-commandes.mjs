// Fusion des commandes de la palette : slash commands built-in (mesurees a
// system/init) + skills, tous CLIQUABLES. Lot L1 (commandes CC natives).
//
// La palette ne listait que `slash_commands_names` : les skills (/eod-digest,
// /journal, /sync-agents, /briefing...) etaient invisibles alors qu'ils se
// dispatchent a l'identique en envoyant "/nom" (mesure Lot 0 : le harnais
// intercepte "/nom" en entree streamee ; le dispatch d'un skill est prouve
// fonctionnellement par sidecar/test-l1-live.mjs). On les fusionne dans la meme
// liste.
//
// DEDUP obligatoire (E4) : si un nom est a la fois slash command ET skill, il
// n'apparait QU'UNE fois, et le slash command GAGNE (il porte une description
// mesuree ; un skill n'a qu'un nom). Sans dedup, un nom present des deux cotes
// s'afficherait en double.
//
// Falsification (regle 9) par INJECTION (patron fil-enrichi/Lot 7 ; decision
// Matteo 25/08 : falsif portee en unitaire, pas de verify-web) : `fusionnerSkills`
// et `dedup` sont des leviers. fusionnerSkills:false -> les skills disparaissent
// (un skill attendu manque). dedup:false -> un nom commun apparait en double.

/**
 * @param {{slash_commands_names?: {name:string, description?:string|null}[], skills_available_names?: string[]}|undefined|null} tooling
 * @param {{fusionnerSkills?: boolean, dedup?: boolean}} [opts]
 * @returns {{name:string, description:string|null}[]}
 */
export function fusionnerCommandes(tooling, { fusionnerSkills = true, dedup = true } = {}) {
  const slash = (tooling?.slash_commands_names ?? []).map((c) => ({
    name: c.name,
    description: c.description ?? null,
  }));
  const skills = fusionnerSkills
    ? (tooling?.skills_available_names ?? []).map((nom) => ({ name: nom, description: null }))
    : [];
  const brut = [...slash, ...skills];
  if (!dedup) return brut;
  // Dedup par nom, PREMIERE occurrence gagnee : les slash sont places AVANT les
  // skills, donc un nom present des deux cotes garde sa description mesuree.
  const vus = new Set();
  const sortie = [];
  for (const c of brut) {
    if (!c.name || vus.has(c.name)) continue;
    vus.add(c.name);
    sortie.push(c);
  }
  return sortie;
}

/**
 * "/clear" depuis l'UI ne part PAS comme un chat.send brut : il route vers la
 * primitive clear+reboot (RPC agent.clear-reboot, Lot 0). Sinon l'agent serait
 * vide SANS etre relance (il repartirait amnesique). Point de decision unique,
 * teste, partage par la palette et la saisie manuelle.
 * @param {string} text
 * @returns {boolean}
 */
export function estCommandeClear(text) {
  return typeof text === "string" && text.trim() === "/clear";
}
