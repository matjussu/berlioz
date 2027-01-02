// Une boite d'emails d'essai, servie par cette machine : douze messages, les sept premiers deja lus.
import { createRequire } from "node:module";

export const COMPTE = "essai@exemple.invalid";
export const MOT_DE_PASSE = "motdepasse-application-9c2e";
const deux = (n) => String(n).padStart(2, "0");

export function serveurImap() {
  const messages = Array.from({ length: 12 }, (_, i) => ({
    raw: `From: Expediteur ${i + 1} <e${i + 1}@exemple.invalid>\r\nTo: ${COMPTE}\r\nSubject: =?UTF-8?Q?Objet_num=C3=A9ro_${i + 1}?=\r\nDate: Tue, 29 Dec 2026 ${deux(8 + (i % 10))}:00:00 +0100\r\n\r\nCORPS-CONFIDENTIEL-${i + 1}\r\n`,
    flags: i < 7 ? ["\\Seen"] : [],
  }));
  const s = createRequire(import.meta.url)("hoodiecrow-imap")({ users: { [COMPTE]: { password: MOT_DE_PASSE } }, storage: { INBOX: { messages } } });
  // Le serveur travaille sur sa copie des messages : c'est elle qu'il faut regarder.
  const aLui = () => s.folderCache.INBOX.messages;
  s.recus = [];
  s.changerMotDePasse = (p) => { s.users[COMPTE].password = p; };
  s.marquerLu = () => { aLui().at(-1).flags.push("\\Seen"); };
  const chercher = s.getCommandHandler.bind(s);
  s.getCommandHandler = (c) => { s.recus.push(c.toUpperCase()); return chercher(c); };
  s.lus = () => aLui().filter((m) => m.flags.includes("\\Seen")).length;
  return s;
}
