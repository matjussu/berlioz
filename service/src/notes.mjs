// Les notes de l'accueil, gardees dans `notes.json`. Chaque requete rend la liste a jour.
import { randomUUID } from "node:crypto";
import { ecrireJson, heure, lireJson } from "./fichiers.mjs";
import { ErreurRequete, texte } from "./protocole.mjs";

export function gestesNotes(lieux, emettre, abimes) {
  const lire = () => {
    let notes;
    try {
      notes = lireJson(lieux.notes, []);
      if (!Array.isArray(notes)) throw new Error("it isn't a list of notes");
    } catch (e) {
      abimes.signaler("notes", "notes", lieux.notes, e.message);
      throw new ErreurRequete("Notes aren't available: their file is damaged.");
    }
    abimes.oublier(lieux.notes);
    return notes;
  };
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
