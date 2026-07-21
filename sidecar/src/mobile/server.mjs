// Serveur de la vue mobile. CONSULTATION SEULE.
//
// AUCUNE ROUTE D'ECRITURE N'EXISTE. Ce n'est pas un drapeau desactive :
// la table de routes ne contient que des lectures, et aucune methode autre
// que GET n'est cablee. Meme durcissement que la suppression du jardinage
// et que l'execution arbitraire de la sentinelle - on ne peut pas mal
// utiliser ce qui n'existe pas.
//
// PLOMBERIE, PAS HABILLAGE : ce fichier ne contient AUCUNE couleur, aucune
// dimension, aucune police. La presentation vit dans un seul fichier de
// style, remplacable sans toucher a la logique - le design de Matteo doit
// pouvoir tout refaire sans se battre contre ce code.
//
// N'ECOUTE PAS PAR DEFAUT : le serveur doit etre active explicitement.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appareilAutorise, ouvrirAppairage, appairer } from "./pairing.mjs";
import { sabotaged } from "../sabotage.mjs";

/**
 * COQUILLE STATIQUE (html/css/manifest). Servie AVANT l'appairage parce
 * qu'elle ne porte aucune donnee : c'est la page qui demande le code, elle
 * doit donc s'afficher sur un telephone pas encore appaire. Les donnees,
 * elles, restent gardees en dessous.
 *
 * Correspondance par NOM EXACT, jamais un chemin construit depuis l'URL :
 * il n'existe aucune concatenation a detourner, donc aucune traversee de
 * repertoire possible. On ne peut pas mal utiliser ce qui n'existe pas.
 */
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const COQUILLE = {
  "/": "index.html",
  "/index.html": "index.html",
  "/style.css": "style.css",
  "/manifest.json": "manifest.json",
};
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

/**
 * ROUTES : lecture uniquement. Ajouter une ecriture ici serait un choix
 * visible en revue, pas un effet de bord.
 */
export const ROUTES_LECTURE = [
  "/api/projets",
  "/api/projet",
  "/api/attente",
  "/api/agents",
  "/api/etat",
  // apercu d'un asset : lecture, gardee par la meme liste blanche que le
  // bureau (seul un asset reellement attache au projet est lisible).
  "/api/asset",
];

/** Methodes acceptees. POST n'existe QUE pour l'appairage initial. */
export const METHODES_LECTURE = sabotaged("mobile-open-writes")
  ? ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] // sabotage : ouvre l'ecriture
  : ["GET", "HEAD"];

/**
 * TROIS etats, pas deux - la distinction change ce que Matteo peut FAIRE
 * depuis son telephone, pas seulement ce qu'il lit :
 *   poste-eteint     : meme la sentinelle ne repond pas. Rien a faire a
 *                      distance, il faut allumer le poste.
 *   roster-arrete    : la sentinelle repond, Roster non. Un bouton
 *                      "relancer" a du sens ici, et seulement ici.
 *   en-marche        : tout tourne.
 */
/** Origine d'une URL de sentinelle (jamais son secret), ou null. */
function origineDe(u) {
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
}

export async function etatSysteme({ sentinelleUrl, fetchFn = fetch, timeoutMs = 2500 }) {
  if (!sentinelleUrl) {
    // LA REPONSE EST LA MESURE. Si cette fonction s'execute, c'est que le
    // serveur mobile tourne - donc que Roster tourne. Declarer ici "je ne
    // sais pas si le poste repond" reviendrait a nier une preuve qu'on
    // detient au moment meme ou on la produit.
    //
    // La sentinelle ne repond pas a cette question-la. Elle repond a l'autre :
    // "le poste est-il allume alors que Roster ne repond PAS ?" - c'est-a-dire
    // le cas ou ce code ne peut pas s'executer. C'est un secours pour le cas
    // d'echec, jamais la source primaire de vivacite.
    //
    // Son absence se signale donc SEPAREMENT, comme une capacite de
    // diagnostic manquante, et non comme une ignorance sur l'etat courant.
    // (Defaut constate en recette du 21/07 : ce "inconnu" bloquait l'ecran
    // d'appairage, et la page affirmait ignorer si le poste repondait alors
    // qu'elle etait servie par lui.)
    return {
      etat: "en-marche",
      depuis: null,
      peut_relancer: false,
      diagnostic_secours: "indisponible",
      message_diagnostic:
        "Aucune sentinelle configuree : si Roster s'arrete, cette page ne pourra pas distinguer un poste eteint d'un Roster arrete.",
    };
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetchFn(sentinelleUrl, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error(`sentinelle ${res.status}`);
    const s = await res.json();
    if (s.roster === "en-marche") {
      return { etat: "en-marche", depuis: s.depuis ?? null, peut_relancer: false };
    }
    return {
      etat: "roster-arrete",
      message: "Roster est arrete, mais le poste repond. La relance se fait depuis la sentinelle.",
      peut_relancer: true,
      // OU se trouve le vrai bouton de relance. La vue mobile n'a AUCUN
      // pouvoir d'action en V1 : elle ne peut donc que RENVOYER vers la
      // sentinelle, qui elle seule relance (et demandera son secret).
      // On expose l'origine, jamais le secret.
      sentinelle_url: origineDe(sentinelleUrl),
      abandonne: Boolean(s.abandonne),
      dernier_arret: s.dernier_arret ?? null,
    };
  } catch {
    // La sentinelle ne repond pas : le poste est eteint ou injoignable.
    // On le DIT - jamais un ecran vide ni un chargement infini.
    return {
      etat: "poste-eteint",
      message:
        "Agents hors ligne : le poste est eteint ou injoignable. " +
        "Rien ne peut etre relance a distance tant qu'il ne repond pas.",
      peut_relancer: false,
    };
  }
}

/**
 * Construit le serveur. `deps` fournit les lectures : aucune n'ecrit.
 * @param {object} deps {workspaceDir, listerProjets, digest, etatAgents, sentinelleUrl}
 */
export function creerServeurMobile(deps) {
  const {
    workspaceDir,
    listerProjets,
    digest,
    etatAgents,
    apercuAsset = null,
    sentinelleUrl = null,
    fetchFn,
  } = deps;

  const json = (res, code, body) => {
    res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");

    // ---- appairage : seul POST accepte, et il n'ecrit QUE la liste
    // d'appareils autorises. Il ne touche a aucune donnee de travail.
    if (url.pathname === "/api/appairage" && req.method === "POST") {
      let body = "";
      req.on("data", (d) => (body += d));
      return req.on("end", () => {
        let p = {};
        try {
          p = JSON.parse(body || "{}");
        } catch {
          /* corps invalide */
        }
        const r = appairer(workspaceDir, { code: p.code, appareil: { nom: p.nom } });
        return json(res, r.ok ? 200 : 403, r);
      });
    }

    // ---- toute autre methode que GET/HEAD est refusee AVANT tout routage
    if (!METHODES_LECTURE.includes(req.method)) {
      return json(res, 405, {
        erreur: `methode ${req.method} refusee`,
        note:
          "la vue mobile est en CONSULTATION SEULE : aucune route d'ecriture " +
          "n'existe. Editer se fait depuis le bureau.",
        methodes: METHODES_LECTURE,
      });
    }

    // ---- coquille statique : la page elle-meme, sans aucune donnee
    if (COQUILLE[url.pathname]) {
      const nom = COQUILLE[url.pathname];
      try {
        const contenu = fs.readFileSync(path.join(PUBLIC_DIR, nom));
        res.writeHead(200, { "content-type": TYPES[path.extname(nom)] });
        return res.end(contenu);
      } catch {
        return json(res, 404, { erreur: "coquille absente" });
      }
    }

    // ---- l'etat systeme est le SEUL point lisible sans appairage :
    // sans lui, un telephone non appaire ne pourrait pas distinguer
    // "poste eteint" de "pas encore appaire".
    if (url.pathname === "/api/etat") {
      return json(res, 200, await etatSysteme({ sentinelleUrl, fetchFn }));
    }

    // ---- AUCUNE DONNEE sans appairage, meme sur le reseau local :
    // le WiFi n'est pas une frontiere de confiance.
    const jeton = req.headers["x-roster-appareil"] ?? url.searchParams.get("j");
    const appareil = appareilAutorise(workspaceDir, jeton);
    if (!appareil) {
      return json(res, 401, {
        erreur: "appareil non appaire",
        note: "saisir le code affiche sur le poste pour autoriser cet appareil",
      });
    }

    if (!ROUTES_LECTURE.includes(url.pathname)) {
      return json(res, 404, { erreur: "route inconnue", routes: ROUTES_LECTURE });
    }

    if (url.pathname === "/api/projets") return json(res, 200, listerProjets());
    if (url.pathname === "/api/projet") {
      const slug = url.searchParams.get("slug");
      if (!slug) return json(res, 400, { erreur: "slug requis" });
      return json(res, 200, digest(slug));
    }
    if (url.pathname === "/api/attente") {
      // "ce qui t'attend", tous projets confondus
      const tout = listerProjets().flatMap((p) => (digest(p.slug).blockers ?? []));
      return json(res, 200, { blockers: tout });
    }
    if (url.pathname === "/api/agents") return json(res, 200, etatAgents());
    if (url.pathname === "/api/asset") {
      const slug = url.searchParams.get("slug");
      const chemin = url.searchParams.get("chemin");
      if (!slug || !chemin) return json(res, 400, { erreur: "slug et chemin requis" });
      if (!apercuAsset) return json(res, 501, { erreur: "apercu non configure" });
      try {
        return json(res, 200, apercuAsset(slug, chemin));
      } catch (e) {
        // refus de la liste blanche : on le dit, on ne sert rien.
        return json(res, 403, { erreur: String(e?.message || e) });
      }
    }
    return json(res, 404, { erreur: "route inconnue" });
  });
}

export { ouvrirAppairage };
