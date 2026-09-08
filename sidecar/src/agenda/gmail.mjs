// GMAIL - lecture SEULE des derniers mails (lot 4, dernier lot du dashboard).
//
// Greffe sur l'OAuth du lot 3 : MEME client, MEME refresh_token, scope etendu a
// gmail.readonly. LECTURE SEULE STRICTE - uniquement des GET, aucune ecriture,
// envoi ou suppression (gmail.readonly l'interdit aussi cote Google). Le token ne
// sort jamais d'ici (obtenirAccessToken confine dans auth.mjs).
//
// SEAM : BERLIOZ_GMAIL_FIXTURE = JSON { mails: [{ expediteur, sujet, heure, nonLu }] }
// servi hors reseau (meme patron que BERLIOZ_AGENDA_FIXTURE). Inerte en prod.
//
// FALSIFICATION (regle 9) :
//   - gmail-lecture-vide : derniersMails rend [] alors que la boite a des mails ->
//     l'ecran ment (vide sur boite pleine) ; le test "les mails sont lus" rougit.
//   - gmail-faux-charge : derniersMails FABRIQUE des mails au lieu de lire la
//     source -> les mails affiches ne sont pas les vrais ; le test "un mail attendu
//     est la" rougit.

import fs from "node:fs";
import { obtenirAccessToken } from "./auth.mjs";
import { sabotaged } from "../sabotage.mjs";

const GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

function lireFixture() {
  const p = process.env.BERLIOZ_GMAIL_FIXTURE;
  if (!p) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return { mails: [] };
  }
}

/** "Ella Martin <ella@x.com>" -> "Ella Martin" ; "a@b.com" -> "a@b.com". */
function nettoyerExpediteur(from) {
  const m = /^\s*"?([^"<]+?)"?\s*</.exec(from);
  return ((m ? m[1] : from) || from).trim();
}

/** "Mon, 08 Sep 2026 14:32:00 +0200" -> "14:32" ; illisible -> "". */
function heureCourte(dateHeader) {
  const d = new Date(dateHeader);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function empaqueter(mails) {
  return { mails, nonLus: mails.filter((m) => m.nonLu).length };
}

/**
 * Derniers mails de la boite (INBOX), non-lus mis en avant. Rend
 * { mails: [{ id, expediteur, sujet, heure, nonLu }], nonLus }. LECTURE SEULE.
 */
export async function derniersMails(ws, { max = 8 } = {}) {
  // FALSIFICATION : l'ecran ment (vide sur boite pleine).
  if (sabotaged("gmail-lecture-vide")) return empaqueter([]);
  // FALSIFICATION : mails FABRIQUES, pas lus de la source reelle.
  if (sabotaged("gmail-faux-charge")) {
    return empaqueter([
      { id: "faux", expediteur: "FABRIQUE", sujet: "mail invente hors source", heure: "00:00", nonLu: true },
    ]);
  }

  const fx = lireFixture();
  if (fx) {
    const mails = (fx.mails ?? []).map((m, i) => ({
      id: m.id ?? `fx-${i}`,
      expediteur: m.expediteur ?? "(inconnu)",
      sujet: m.sujet ?? "(sans objet)",
      heure: m.heure ?? "",
      nonLu: !!m.nonLu,
    }));
    return empaqueter(mails);
  }

  const token = await obtenirAccessToken(ws);
  const entete = { Authorization: `Bearer ${token}` };
  // 1. Liste des derniers messages INBOX (ids seulement).
  const listRes = await fetch(`${GMAIL_BASE}/messages?maxResults=${max}&labelIds=INBOX`, {
    headers: entete,
    signal: AbortSignal.timeout(15_000),
  });
  if (listRes.status === 401) throw Object.assign(new Error("token refuse"), { code: "needs-auth" });
  const listJ = await listRes.json();
  if (!listRes.ok) throw new Error(`liste gmail echouee: ${listJ.error?.message || listRes.status}`);
  const ids = (listJ.messages ?? []).map((m) => m.id);

  // 2. Metadata de chaque message (From, Subject, Date + labelIds pour UNREAD).
  const mails = [];
  for (const id of ids) {
    const r = await fetch(
      `${GMAIL_BASE}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
      { headers: entete, signal: AbortSignal.timeout(15_000) },
    );
    if (!r.ok) continue;
    const m = await r.json();
    const h = Object.fromEntries(
      (m.payload?.headers ?? []).map((x) => [x.name.toLowerCase(), x.value]),
    );
    mails.push({
      id: m.id,
      expediteur: nettoyerExpediteur(h.from ?? "(inconnu)"),
      sujet: h.subject ?? "(sans objet)",
      heure: heureCourte(h.date ?? ""),
      nonLu: (m.labelIds ?? []).includes("UNREAD"),
    });
  }
  return empaqueter(mails);
}
