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

export async function etatSysteme({ sentinelleUrl = null } = {}) {
  // LA REPONSE EST LA MESURE, et c'est la SEULE chose que ce serveur peut
  // honnetement dire de la vivacite de Roster. Si cette fonction s'execute,
  // c'est que le serveur mobile tourne - donc que Roster tourne. Il n'y a
  // pas de cas ou elle pourrait repondre "Roster est arrete" : ce jour-la,
  // elle ne repond pas du tout.
  //
  // C'EST LA LECON DU 22/07, et elle a coute deux tentatives. Le code
  // interrogeait ici la sentinelle et relayait sa reponse ; le diagnostic
  // "Roster arrete" passait donc par un composant porte par Roster, mort
  // dans le seul cas qu'il devait couvrir. Pire, en branchant enfin la
  // sentinelle, ce relais s'est mis a afficher "Roster est arrete" sur une
  // page servie par un Roster bien vivant - la sentinelle ignorant un
  // Roster lance a la main. Le sauveur ne peut pas etre celui qui est
  // tombe, et il ne doit pas non plus parler a sa place quand il est
  // debout.
  //
  // Le diagnostic de secours vit donc cote COQUILLE, qui interroge la
  // sentinelle en direct quand ce serveur se tait (voir index.html).
  return {
    etat: "en-marche",
    depuis: null,
    peut_relancer: false,
    diagnostic_secours: sentinelleUrl ? "sentinelle configuree" : "indisponible",
    message_diagnostic: sentinelleUrl
      ? "La coquille interrogera la sentinelle en direct si ce serveur cesse de repondre."
      : "Aucune sentinelle configuree : si Roster s'arrete, cette page ne pourra pas distinguer un poste eteint d'un Roster arrete.",
  };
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
        let contenu = fs.readFileSync(path.join(PUBLIC_DIR, nom));
        // OU JOINDRE LA SENTINELLE : inscrit dans la page AU MOMENT DE LA
        // SERVIR. La coquille doit pouvoir l'interroger quand Roster est
        // mort, donc elle ne peut pas demander l'adresse a ce moment-la -
        // il faut qu'elle la porte deja. Un port en dur marcherait sur ce
        // poste et rendrait le vecteur de test impossible a isoler ; on
        // transmet donc l'origine reellement configuree.
        if (nom.endsWith(".html") && origineDe(sentinelleUrl)) {
          const ANCRE = "<title>Roster</title>";
          const brut = String(contenu);
          // Un remplacement qui ne trouve pas son ancre ne fait RIEN, en
          // silence : la page partirait sans son adresse et retomberait sur
          // le port conventionnel sans que personne le sache. Premier jet de
          // ce code : l'ancre etait "</head>", que ce document n'a pas. On
          // refuse desormais de servir une injection ratee sans le dire.
          if (!brut.includes(ANCRE)) {
            return json(res, 500, {
              erreur: "coquille : ancre d'injection introuvable",
              detail: `attendu ${ANCRE} dans ${nom}`,
            });
          }
          contenu = Buffer.from(
            brut.replace(
              ANCRE,
              `${ANCRE}\n<meta name="roster-sentinelle" content="${origineDe(sentinelleUrl)}">`
            )
          );
        }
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

    if (url.pathname === "/api/projets")
      // Minimisation : la liste ne sert qu'a NOMMER et OUVRIR. Les chemins
      // de depots locaux (repos) et le reste du project.json n'ont rien a
      // faire sur un telephone, meme appaire.
      return json(
        res,
        200,
        (listerProjets() ?? []).map((p) => ({ slug: p.slug, name: p.name }))
      );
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
