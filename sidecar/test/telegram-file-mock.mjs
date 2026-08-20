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
  return async (_filePath, _opts = {}) => new Uint8Array(fs.readFileSync(FIXTURE));
}
