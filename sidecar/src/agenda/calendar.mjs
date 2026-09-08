// AGENDA GOOGLE - statut de connexion, events du jour, creation d'event.
//
// Appels via l'API REST Calendar (fetch natif Node 22). Le refresh/access token ne
// sort jamais de la couche agenda : statut() ne rend que des etats, jamais un token.
//
// SEAM DE VERIFICATION : BERLIOZ_AGENDA_FIXTURE = chemin d'un JSON { events: [...] }
// servi a la place de l'API (meme forme que BERLIOZ_USAGE_FIXTURE). Permet de tester
// en navigateur l'etat CONNECTE, la lecture et la creation, hors reseau et sans
// credentials reels. Inerte en production (variable absente).
//
// FALSIFICATION (regle 9) :
//   - agenda-faux-connecte : statut() rend "connected" SANS identifiants -> le faux
//     connecte que la garantie interdit ; le test "aucun token -> absent" rougit.
//   - agenda-create-sans-effet : creerEvenement rend un succes MAIS ne persiste rien
//     -> l'event cree n'apparait pas ensuite ; le test "cree -> apparait" rougit.

import fs from "node:fs";
import { lireIdentifiants, ecrireIdentifiants, lireClientOAuth } from "./store.mjs";
import { rafraichirAccessToken } from "./oauth.mjs";
import { sabotaged } from "../sabotage.mjs";

const CAL_BASE = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

function cheminFixture() {
  return process.env.BERLIOZ_AGENDA_FIXTURE || null;
}
function lireFixture() {
  const p = cheminFixture();
  if (!p) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return { events: [] };
  }
}

/**
 * Etat de connexion, SANS reveler le token. "connected" | "absent".
 * ("needs-auth" est rendu par les operations qui echouent au rafraichissement.)
 */
export function statut(ws) {
  // FAUX CONNECTE INTERDIT (regle 9) : sans identifiants, l'etat est "absent".
  // Le levier force le mensonge pour que le test rougisse.
  if (sabotaged("agenda-faux-connecte")) return { etat: "connected" };
  if (lireFixture()) return { etat: "connected" }; // seam : etat connecte pour la verif UI
  return { etat: lireIdentifiants(ws) ? "connected" : "absent" };
}

/** access_token frais (rafraichi si expire), ou leve (code needs-auth/absent). */
async function accessToken(ws) {
  const creds = lireIdentifiants(ws);
  if (!creds) throw Object.assign(new Error("non connecte"), { code: "absent" });
  const client = lireClientOAuth();
  if (!client) throw Object.assign(new Error("client OAuth absent"), { code: "client-absent" });
  if (creds.access_token && creds.expiry && Date.now() < creds.expiry - 60_000) {
    return creds.access_token;
  }
  const t = await rafraichirAccessToken({
    tokenUri: client.token_uri,
    clientId: client.client_id,
    clientSecret: client.client_secret,
    refreshToken: creds.refresh_token,
  });
  ecrireIdentifiants(ws, {
    ...creds,
    access_token: t.access_token,
    expiry: Date.now() + (t.expires_in ?? 3600) * 1000,
  });
  return t.access_token;
}

function borneJour(now = new Date()) {
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  const d1 = new Date(now); d1.setHours(23, 59, 59, 999);
  return { timeMin: d0.toISOString(), timeMax: d1.toISOString() };
}

function normaliser(items) {
  return items.map((e) => ({
    id: e.id,
    titre: e.summary ?? "(sans titre)",
    debut: e.start?.dateTime ?? e.start?.date ?? null,
    fin: e.end?.dateTime ?? e.end?.date ?? null,
    tout_le_jour: !!(e.start?.date && !e.start?.dateTime),
  }));
}

/** Events du jour, tries. En mode fixture, rend les events de la fixture. */
export async function evenementsDuJour(ws) {
  const fx = lireFixture();
  if (fx) return normaliser(fx.events ?? []);
  const token = await accessToken(ws);
  const { timeMin, timeMax } = borneJour();
  const url = `${CAL_BASE}?${new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "20",
  })}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401) throw Object.assign(new Error("token refuse"), { code: "needs-auth" });
  const j = await res.json();
  if (!res.ok) throw new Error(`lecture agenda echouee: ${j.error?.message || res.status}`);
  return normaliser(j.items ?? []);
}

/** Cree un event (intitule + date YYYY-MM-DD + heure HH:MM, duree 1 h). */
export async function creerEvenement(ws, { intitule, date, heure }) {
  const t = String(intitule ?? "").trim();
  if (!t) return null;
  const debut = new Date(`${date}T${heure}:00`);
  if (Number.isNaN(debut.getTime())) throw new Error("date/heure invalide");
  const fin = new Date(debut.getTime() + 60 * 60 * 1000);
  const nouvel = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    summary: t,
    start: { dateTime: debut.toISOString() },
    end: { dateTime: fin.toISOString() },
  };
  // FALSIFICATION : rend un succes mais ne persiste rien.
  if (sabotaged("agenda-create-sans-effet")) return { id: nouvel.id, titre: t };

  const p = cheminFixture();
  if (p) {
    // seam : on ajoute a la fixture pour que l'event apparaisse ensuite.
    const fx = lireFixture() ?? { events: [] };
    fx.events = [...(fx.events ?? []), nouvel];
    fs.writeFileSync(p, JSON.stringify(fx, null, 2) + "\n");
    return { id: nouvel.id, titre: t };
  }
  const token = await accessToken(ws);
  const res = await fetch(CAL_BASE, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ summary: t, start: nouvel.start, end: nouvel.end }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`creation event echouee: ${j.error?.message || res.status}`);
  return { id: j.id, titre: t };
}
