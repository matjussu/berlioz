// DETECTION TAILSCALE - module PUR.
//
// Ne decide rien, n'ecoute rien : il MESURE l'etat du tailnet et le rapporte
// honnetement. Trois echecs distincts et NOMMES, jamais fondus dans un
// booleen unique - confondre "pas installe" et "pas connecte" est la meme
// faute que le champ inconnu ignore en silence : l'appelant croit savoir
// pourquoi ça ne marche pas, et il se trompe.
//
// Il NE FABRIQUE JAMAIS d'adresse. Une IP inventee "pour faire comme si"
// enverrait Matteo composer une adresse morte - exactement ce que la lecon de
// la sentinelle interdit : mieux vaut un "indisponible" honnete qu'une valeur
// qui ne repond pas.
//
// Le runner est INJECTE (`run`) pour que le harnais puisse simuler binaire
// absent / daemon down / IP ambigue sans installer ni arreter Tailscale. En
// production, `run` par defaut execute la vraie CLI.

import { execFileSync } from "node:child_process";
import { sabotaged } from "../sabotage.mjs";

const GUIDE_INSTALL =
  "Tailscale n'est pas installe. Sur le poste : " +
  "curl -fsSL https://tailscale.com/install.sh | sh";
const GUIDE_UP =
  "Tailscale est installe mais pas connecte. Sur le poste : sudo tailscale up";

/** Plage tailnet (CGNAT 100.64.0.0/10). Une IPv4 tailnet commence dans 100.64-127. */
export function estIpTailnet(ip) {
  const m = /^100\.(\d+)\.\d+\.\d+$/.exec(String(ip ?? "").trim());
  if (!m) return false;
  const second = Number(m[1]);
  return second >= 64 && second <= 127;
}

/** Runner par defaut : la vraie CLI. Throw si le binaire est absent (ENOENT). */
function runReel(args) {
  return execFileSync("tailscale", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 5000,
  });
}

/**
 * Mesure l'etat du tailnet.
 *
 * @param {object} [opts]
 * @param {(args:string[])=>string} [opts.run] runner injectable (throw si binaire absent)
 * @returns {{present:boolean, up:boolean, ipv4:string|null, raison:string|null, guide:string|null}}
 */
export function detecterTailnet({ run = runReel } = {}) {
  // sabotage : feint la presence. Tailscale absent est rapporte "connecte",
  // avec une IP fabriquee - le guide ne se declenche pas, Matteo compose une
  // adresse morte. Casse A1.
  if (sabotaged("tailscale-detect-always-up")) {
    return { present: true, up: true, ipv4: "100.100.100.100", raison: "sabotage", guide: null };
  }

  let brut;
  try {
    brut = run(["status", "--json"]);
  } catch (e) {
    // ENOENT = binaire absent. Toute autre erreur d'exec = on ne sait pas,
    // et "on ne sait pas" n'est pas "connecte".
    const absent = e?.code === "ENOENT" || /ENOENT|not found|introuvable/i.test(String(e?.message));
    return {
      present: !absent,
      up: false,
      ipv4: null,
      raison: absent ? "binaire absent" : `tailscale status a echoue : ${e?.message ?? e}`,
      guide: absent ? GUIDE_INSTALL : GUIDE_UP,
    };
  }

  let statut;
  try {
    statut = JSON.parse(brut);
  } catch {
    return { present: true, up: false, ipv4: null, raison: "status illisible (JSON invalide)", guide: GUIDE_UP };
  }

  // BackendState : "Running" quand le lien est monte. Tout le reste (Stopped,
  // NeedsLogin, NoState...) = present mais pas up.
  if (statut?.BackendState !== "Running") {
    return {
      present: true,
      up: false,
      ipv4: null,
      raison: `tailnet pas actif (etat : ${statut?.BackendState ?? "inconnu"})`,
      guide: GUIDE_UP,
    };
  }

  // Les IP du noeud LUI-MEME (jamais celles des pairs). On ne garde que l'IPv4
  // tailnet, et on refuse l'ambiguite plutot que de deviner.
  const toutes = Array.isArray(statut?.Self?.TailscaleIPs) ? statut.Self.TailscaleIPs : [];
  const v4 = toutes.filter(estIpTailnet);
  if (v4.length === 0)
    return { present: true, up: true, ipv4: null, raison: "up mais aucune IPv4 tailnet", guide: null };
  if (v4.length > 1)
    return {
      present: true,
      up: true,
      ipv4: null,
      raison: `up mais plusieurs IPv4 tailnet (${v4.join(", ")}) - adresse ambigue`,
      guide: null,
    };

  return { present: true, up: true, ipv4: v4[0], raison: null, guide: null };
}

/**
 * A2 - URL MESUREE. Construite depuis l'adresse REELLE du socket
 * (`host_effectif`/`port_effectif`), jamais depuis ce qui a ete DEMANDE.
 *
 * Le trou "URL affichee qui ne repond pas" est ferme par CONSTRUCTION : l'URL
 * et l'adresse d'ecoute sont le meme objet. Pas par vigilance.
 *
 * Le sabotage `tailscale-url-guessed` la construit depuis la demande : elle
 * peut alors montrer un port 0 (ephemere non resolu) ou une IP demandee que
 * le socket n'a jamais prise - une adresse qui n'ecoute pas.
 */
export function urlDistante({ host, port, host_effectif, port_effectif }) {
  const h = sabotaged("tailscale-url-guessed") ? host : host_effectif;
  const p = sabotaged("tailscale-url-guessed") ? port : port_effectif;
  return h && p ? `http://${h}:${p}/` : null;
}
