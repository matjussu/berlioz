// Les notes de l'accueil, gardees dans `notes.json`. Chaque requete rend la liste a jour.
import { randomUUID } from "node:crypto";
import { ecrireJson, heure, lireJson } from "./fichiers.mjs";
import { ErreurRequete, texte } from "./protocole.mjs";

export function gestesNotes(lieux, emettre) {
  const lire = () => lireJson(lieux.notes, []);
  const garder = (notes) => {
    ecrireJson(lieux.notes, notes);
    emettre("notes.change", { notes });
    return notes;
  };
  const trouver = (notes, id) => {
    if (!notes.some((n) => n.id === id)) throw new ErreurRequete("This note no longer exists.");
    return notes;
  };
  return {
    "notes.lister": lire,
    "notes.ajouter": (p) => {
      const t = texte(p, "texte").trim();
      if (!t) throw new ErreurRequete("Write something in the note first.");
      return garder([...lire(), { id: randomUUID(), texte: t, fait: false, creee: heure() }]);
    },
    // Cocher une note deja faite la decoche.
    "notes.cocher": (p) => garder(trouver(lire(), p.id).map((n) => (n.id === p.id ? { ...n, fait: !n.fait } : n))),
    "notes.retirer": (p) => garder(trouver(lire(), p.id).filter((n) => n.id !== p.id)),
  };
}
