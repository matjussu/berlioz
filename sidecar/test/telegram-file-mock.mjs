// Transport FICHIER mocke : injecte par les vecteurs via ROSTER_TG_FILE_TRANSPORT.
// Symetrique du transport Bot API mocke (telegram-mock.mjs). Rend les octets
// d'une fixture JPEG deterministe committee, AUCUN octet ne sort vers Telegram.
// Sert l'affichage photo (data URI) sans reseau ni cle.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, "fixtures", "photo.jpg");

export function makeFileTransport() {
  return async (filePath, _opts = {}) => {
    // ECHEC DE TELECHARGEMENT INJECTABLE (lot D). Un file_id porteur du marqueur
    // "-echec" fait echouer le telechargement : cote photo -> media "image
    // indisponible", cote audio d'un vocal -> transcription impossible (l'audio
    // passe par ce meme transport avant le STT). Le vecteur teste ainsi l'erreur
    // VISIBLE (regle 9) sur le VRAI pipeline. Inerte sans le marqueur.
    if (String(filePath).includes("-echec")) throw new Error("telechargement refuse (mock)");
    return new Uint8Array(fs.readFileSync(FIXTURE));
  };
}
