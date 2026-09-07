// POSTE DE TRAVAIL - capacites par palier.
//
// Fonction PURE : elle formate l'etat des backends fourni par le superviseur en
// une liste lisible par l'agent, un palier par ligne, avec "disponible ou non ET
// pourquoi" (modele "MCP de l'agent : raison"). C'est la surface de G1 cote
// lecture : un palier absent DIT pourquoi, jamais un silence.
//
// L'etat reel des backends vit cote superviseur (backend-web pour le web, pont
// Python pour Windows au Lot 2, extension pour le navigateur au Lot 3) ; ici on
// ne fait que le mettre en forme, pour rester falsifiable a sec sans I/O.

export const PALIERS = [
  { cle: "web", nom: "Palier 1 - web public (natif)", lot: 1 },
  { cle: "windows", nom: "Paliers 4-5 - bureau Windows", lot: 2 },
  { cle: "navigateur", nom: "Paliers 2-3 - Chrome connecte", lot: 3 },
];

const RAISONS_INDISPO = {
  windows: "pont Python non implemente (Lot 2)",
  navigateur: "extension Chrome non installee, gate Matteo (Lot 3)",
};

/**
 * @param {Record<string,{ok:boolean, raison?:string}>} backends etat par cle de palier
 * @returns {{palier:string, cle:string, lot:number, disponible:boolean, raison:string}[]}
 */
export function capacitesPoste(backends = {}) {
  return PALIERS.map((p) => {
    const b = backends[p.cle] ?? {};
    const dispo = !!b.ok;
    const raison = dispo
      ? (b.raison ?? "disponible")
      : (b.raison ?? RAISONS_INDISPO[p.cle] ?? "indisponible");
    return { palier: p.nom, cle: p.cle, lot: p.lot, disponible: dispo, raison };
  });
}
