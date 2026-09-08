// FLUX OAUTH DESKTOP GOOGLE (client "installed", loopback + PKCE).
//
// Scopes calendar.events + gmail.readonly (lots 3-4, meme client). access_type=offline
// + prompt=consent pour obtenir un refresh_token. Ce module FABRIQUE les tokens ;
// il ne les stocke pas (store.mjs) et ne les journalise jamais.
//
// RETOUR DU CODE, PASSAGE WINDOWS <-> WSL. Le navigateur qui consent est celui de
// Matteo (Windows) ; le code doit revenir au moteur (WSL). Un serveur de capture sur
// un port EPHEMERE dans WSL ne marche PAS ici : mesure du 08/09 (recette), le
// forwarding localhost WSL2 des ports frais est casse sur cette machine - seul le
// pont 8790 (deja etabli) et les ports netsh-portproxy sont joignables depuis le
// navigateur Windows (cf reference_wsl2_dynamic_port_forwarding_broken). Le retour
// passe donc par une route /oauth-callback SUR LE PONT 8790 (dev-bridge.mjs), qui
// transmet {code,state} au superviseur ; agenda.connect enregistre un capteur
// {state->resolve} (plus de serveur ephemere). Ce module ne fait que FABRIQUER
// l'URL et ECHANGER le code ; il ne tient plus de serveur.

import crypto from "node:crypto";

// Un seul consentement couvre les deux (recette groupee lot 3+4). gmail.readonly
// = LECTURE SEULE stricte cote Google (aucune ecriture/envoi/suppression possible).
const SCOPE =
  "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/gmail.readonly";

function base64url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** PKCE : verifier aleatoire + challenge S256. */
export function genererPkce() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

/**
 * URL de consentement. access_type=offline + prompt=consent : sans eux Google ne
 * renvoie pas de refresh_token aux consentements suivants.
 */
export function construireUrlConsentement({ authUri, clientId, redirectUri, challenge, state }) {
  const p = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPE,
    code_challenge: challenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${authUri}?${p.toString()}`;
}

/** Echange le code contre les tokens (authorization_code + PKCE). */
export async function echangerCode({ tokenUri, clientId, clientSecret, code, verifier, redirectUri }) {
  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`echange du code echoue: ${j.error || res.status}`);
  return j; // { access_token, refresh_token, expires_in, ... }
}

/** Rafraichit l'access_token depuis le refresh_token. */
export async function rafraichirAccessToken({ tokenUri, clientId, clientSecret, refreshToken }) {
  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json();
  if (!res.ok) {
    // invalid_grant = refresh_token revoque/expire (mode Test : ~7 j). L'appelant
    // doit re-authentifier (needs-auth), pas planter.
    const e = new Error(`rafraichissement echoue: ${j.error || res.status}`);
    e.code = "needs-auth";
    throw e;
  }
  return j; // { access_token, expires_in, ... }
}

// La capture du code ne vit plus ici : elle passe par la route /oauth-callback du
// pont (dev-bridge.mjs) qui transmet {code,state} au superviseur, ou agenda.connect
// tient le capteur {state->resolve}. Voir l'entete + reference_wsl2_dynamic_port_forwarding_broken.
