// La place des cartes du graphe : `graphe.json`, une position { x, y } par nom d'agent. Un agent
// eteint garde la sienne pour son retour.
import { ecrireJson, lireJson } from "./fichiers.mjs";
import { ErreurRequete, texte } from "./protocole.mjs";

export function gestesGraphe(lieux, emettre) {
  const lire = () => lireJson(lieux.graphe, {});
  return {
    "graphe.lire": lire,
    "graphe.placer": (p) => {
      const nom = texte(p, "nom");
      if (![p.x, p.y].every(Number.isFinite)) throw new ErreurRequete("x, y : deux nombres attendus");
      const positions = { ...lire(), [nom]: { x: p.x, y: p.y } };
      ecrireJson(lieux.graphe, positions);
      emettre("graphe.change", { positions });
    },
  };
}
