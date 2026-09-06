// EMPREINTE DE CONTENU - une seule fonction, partagee par read, write et le
// watcher (lot 2a). sha256 hex du buffer BRUT, SANS slice : c'est une identite
// de contenu (comparee pour detecter un conflit ou l'origine d'un changement),
// pas un identifiant court. Une seule fonction pour qu'un hash LU et un hash
// COMPARE ne divergent jamais - deux formules donneraient un faux conflit ou une
// fausse origine au premier ecart.
//
// Entree : un Buffer (lecture/ecriture disque) OU une chaine (utf8). Les
// appelants passent TOUJOURS un Buffer pour que les octets compares soient les
// memes des deux cotes (Buffer.from(text,"utf8") a l'ecriture, fs.readFileSync a
// la lecture) - sinon l'encodage pourrait diverger.
import { createHash } from "node:crypto";

export function empreinte(buf) {
  return createHash("sha256").update(buf).digest("hex");
}
