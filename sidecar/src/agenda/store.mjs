// STOCKAGE DES IDENTIFIANTS AGENDA GOOGLE - confine, jamais journalise.
//
// Discipline reprise de usage-oauth.mjs : le refresh_token ne SORT JAMAIS de la
// couche agenda - relu a chaque appel, jamais mis dans un evenement, jamais
// transmis au front, jamais journalise. Le front ne voit que des etats
// (connected / needs-auth / absent), jamais un token.
//
// STOCKAGE : WORKSPACE/agenda/credentials.json, mode 0600. Le WORKSPACE par
// defaut (~/AgentDesk) est cote WSL (fs Linux) -> 0600 est effectif. Meme reserve
// que le token Telegram (createConnector) : sous Windows chmod 600 serait un
// no-op ; le stockage vit cote moteur WSL, pas sur un montage Windows.
//
// CLIENT OAUTH : lu du JSON hors git fourni par Matteo
// (~/.berlioz-secrets/client_oauth_berlioz.json, surchargeable par
// BERLIOZ_OAUTH_CLIENT pour les tests). client_id/secret jamais commites, jamais
// emis.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CLIENT_PATH =
  process.env.BERLIOZ_OAUTH_CLIENT ||
  path.join(os.homedir(), ".berlioz-secrets", "client_oauth_berlioz.json");

/**
 * Le client OAuth (client_id, client_secret, endpoints). Lu a chaque appel,
 * jamais mis en cache module ni emis. Rend null si le fichier manque ou est
 * incomplet (etat "client-absent" cote appelant).
 */
export function lireClientOAuth() {
  try {
    const j = JSON.parse(fs.readFileSync(CLIENT_PATH, "utf8"));
    const c = j.installed || j.web;
    if (!c?.client_id || !c?.client_secret) return null;
    return {
      client_id: c.client_id,
      client_secret: c.client_secret,
      auth_uri: c.auth_uri || "https://accounts.google.com/o/oauth2/auth",
      token_uri: c.token_uri || "https://oauth2.googleapis.com/token",
    };
  } catch {
    return null;
  }
}

function cheminIdentifiants(ws) {
  return path.join(ws, "agenda", "credentials.json");
}

/**
 * Les identifiants stockes ({ refresh_token, access_token?, expiry? }) ou null.
 * Un fichier absent/corrompu ou sans refresh_token = null (etat "absent").
 */
export function lireIdentifiants(ws) {
  try {
    const j = JSON.parse(fs.readFileSync(cheminIdentifiants(ws), "utf8"));
    return j && typeof j.refresh_token === "string" && j.refresh_token ? j : null;
  } catch {
    return null;
  }
}

/** Ecrit les identifiants, mode 0600, mkdir -p. */
export function ecrireIdentifiants(ws, creds) {
  const dir = path.join(ws, "agenda");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    cheminIdentifiants(ws),
    JSON.stringify(creds, null, 2) + "\n",
    { mode: 0o600 },
  );
}

/** Efface les identifiants (deconnexion). Absent -> sans effet. */
export function effacerIdentifiants(ws) {
  try {
    fs.rmSync(cheminIdentifiants(ws));
  } catch {
    /* deja absent */
  }
}
