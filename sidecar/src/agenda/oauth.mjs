// FLUX OAUTH DESKTOP GOOGLE (client "installed", loopback + PKCE).
//
// Scopes calendar.events + gmail.readonly (lots 3-4, meme client). access_type=offline
// + prompt=consent pour obtenir un refresh_token. Ce module FABRIQUE les tokens ;
// il ne les stocke pas (store.mjs) et ne les journalise jamais.
//
// LOOPBACK, PASSAGE WINDOWS <-> WSL. Le navigateur qui consent est celui de Matteo
// (Windows) ; le serveur loopback qui capte le code tourne dans le moteur (WSL).
// Le bind est laisse a l'OS (port 0, dual-stack) pour etre joignable via le relais
// localhost de WSL2 - cf reference_windows_localhost_ipv6_bind : un bind IPv4-seul
// ne repond pas a un client sur ::1. C'est LE point a valider en recette reelle.

import crypto from "node:crypto";
import http from "node:http";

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

/**
 * Serveur loopback ephemere. Rend { port, attendreCode, fermer }. attendreCode se
 * resout avec { code, state } a la redirection Google, ou rejette (timeout /
 * consentement refuse). Le port est choisi par l'OS (0), bind dual-stack.
 */
export async function demarrerLoopback({ timeoutMs = 180_000 } = {}) {
  const serveur = http.createServer();
  const attendreCode = new Promise((resolve, reject) => {
    const minuteur = setTimeout(() => {
      serveur.close();
      reject(new Error("consentement expire (pas de redirection)"));
    }, timeoutMs);
    serveur.on("request", (req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      const code = u.searchParams.get("code");
      const state = u.searchParams.get("state");
      const erreur = u.searchParams.get("error");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        "<!doctype html><meta charset=utf-8><body style='font-family:system-ui;padding:2rem'>" +
          "Berlioz : consentement recu. Fermez cet onglet et revenez a l'application.</body>",
      );
      clearTimeout(minuteur);
      serveur.close();
      if (erreur) reject(new Error(`consentement refuse: ${erreur}`));
      else if (code) resolve({ code, state });
      else reject(new Error("redirection sans code"));
    });
    serveur.on("error", (e) => {
      clearTimeout(minuteur);
      reject(e);
    });
  });
  const port = await new Promise((resolve) =>
    serveur.listen(0, () => resolve(serveur.address().port)),
  );
  return { port, attendreCode, fermer: () => serveur.close() };
}
