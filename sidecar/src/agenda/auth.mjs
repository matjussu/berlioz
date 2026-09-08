// AUTH GOOGLE PARTAGEE (lot 4) - obtention d'un access_token frais, pour Calendar
// ET Gmail. Extrait de calendar.mjs quand Gmail est venu se greffer sur le MEME
// client OAuth (le dossier agenda/ porte l'infra OAuth Google du lot 3, desormais
// partagee entre calendar et gmail). Le refresh/access token ne sort jamais de
// cette couche : personne d'autre que calendar.mjs / gmail.mjs n'appelle ceci.

import { lireIdentifiants, ecrireIdentifiants, lireClientOAuth } from "./store.mjs";
import { rafraichirAccessToken } from "./oauth.mjs";

/**
 * access_token frais (rafraichi si expire), ou leve (code absent / client-absent /
 * needs-auth). Met en cache l'access_token + expiry dans le store.
 */
export async function obtenirAccessToken(ws) {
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
