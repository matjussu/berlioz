// Serveur de la vue mobile. LECTURE + QUATRE GESTES.
//
// CE QUI A CHANGE LE 22/07, ET CE QU'ON A PERDU.
//
// Ce serveur garantissait : "aucune route d'ecriture n'existe" (MOB-LECTURE).
// Une garantie par NON-EXISTENCE - on ne peut pas mal utiliser ce qui n'existe
// pas. C'etait la forme la plus solide possible, et elle est morte le jour ou
// Matteo a demande de pouvoir eteindre un agent depuis son telephone.
//
// Elle est REMPLACEE, pas retiree : MOB-CLOTURE (voir docs/SUCCESSIONS.md).
// "Tout ce qui est expose est classe, et rien d'autre n'est joignable" -
// prouve par ENUMERATION, pas verbe par verbe : un test par verbe ne couvre
// que les verbes du jour.
//
// Consequence sur ce fichier : IL N'Y A PLUS RIEN AVANT LE ROUTAGE. L'ancien
// code traitait l'appairage en amont, en dur ; la coquille et /api/etat
// passaient aussi a cote de la table. Mesure du 22/07 : six couples etaient
// joignables hors de toute declaration. Tout entre desormais au manifeste, y
// compris - surtout - la porte d'entree qui delivre les jetons.
//
// PLOMBERIE, PAS HABILLAGE : aucune couleur, aucune dimension, aucune police.
// La presentation vit dans un seul fichier de style, remplacable sans toucher
// a cette logique.
//
// N'ECOUTE PAS PAR DEFAUT : le serveur doit etre active explicitement.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  appareilAutorise,
  appareilPeutAgir,
  ouvrirAppairage,
  appairer,
} from "./pairing.mjs";
import { classer, verifierCloture } from "./expose.mjs";
import { projeterOrdre } from "./projection-ordre.mjs";
import { estIpTailnet } from "./tailnet.mjs";
import { trierChamps } from "../champs-agent.mjs";
import { sabotaged } from "../sabotage.mjs";
import { libelleVersion } from "../version-arbre.mjs";

/** Echappement d'un attribut HTML. Un nom de branche est une chaine libre :
 *  rien n'interdit d'y mettre un guillemet, et une injection de meta qui ne
 *  l'echappe pas se casse sur la premiere branche exotique. */
const attr = (v) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * Un signal de source designe-t-il le tailnet ? UNIQUEMENT appele depuis le
 * bloc sabote de la garde (voir A3) : cette fonction existe pour MODELER le
 * bug "confiance au tailnet", jamais pour l'incarner en production. Elle lit
 * les deux signaux qu'un dev regarderait - l'en-tete proxy (atteignable par
 * le harnais) et l'IP reelle du pair (que seul le 5G exerce).
 */
function estSourceTailnet(req) {
  const xff = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  const brut = xff || req.socket?.remoteAddress || "";
  return estIpTailnet(brut.replace(/^::ffff:/, ""));
}

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");

// La source unique du vocabulaire de statut, servie TELLE QUELLE au navigateur
// mobile (import ES). Chemin FIXE, aucune entree utilisateur : rien a detourner
// vers une traversee de repertoire. C'est le meme fichier physique qu'importent
// le producteur (sidecar) et le bureau (Vite) - servir une COPIE rouvrirait la
// derive que ce contrat ferme. Voir src/lib/status-agent.mjs.
const MODULE_STATUT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "src",
  "lib",
  "status-agent.mjs"
);

// L'ETAT AFFICHE D'UN ORDRE, meme regle et meme precedent. Le predicat vivait
// en TROIS exemplaires - moteur, telephone, bureau - et ils ont diverge : le
// bureau a affiche « 2 ouvertes » quand le telephone affichait « 1 ouverte »
// pendant douze heures, sur les memes donnees. Servir le fichier physique rend
// cette divergence impossible par construction, la ou la vigilance avait deja
// echoue.
const MODULE_ETAT_ORDRE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "src",
  "lib",
  "etat-ordre.mjs"
);

// LA LECTURE DU PLAN D'UN AGENT, meme regle et meme precedent. Ce qu'un ecran
// a le droit de dire d'un plan absent - « aucune tache annoncee » sur un agent
// qui tourne, « plan non lisible » sur un agent eteint - ne doit pas etre
// redit de chaque cote : c'est exactement ce qui a fait diverger le compte des
// ordres ouverts pendant douze heures le 01/08.
const MODULE_PLAN_AGENT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "src",
  "lib",
  "plan-agent.mjs"
);

// CE QU'UN ECRAN A LE DROIT DE DIRE D'UN ARBITRAGE, meme regle et meme
// precedent. Ici l'enjeu depasse l'accord entre deux ecrans : l'accueil est la
// surface qui n'a pas le droit d'avoir de trous, et si chaque surface decidait
// elle-meme de ce qu'elle montre, l'une finirait par filtrer - et l'arbitrage
// disparaitrait sur celle que Matteo a en poche.
const MODULE_ARBITRAGE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "src",
  "lib",
  "arbitrage.mjs"
);

// LE PROJET ABSENT, meme regle et meme precedent : le fichier PHYSIQUE, jamais
// une copie. Le moteur, le bureau et le telephone lisent la meme ecriture -
// c'est ce qui rend impossible la divergence de litteraux mesuree le 01/08.
const MODULE_NON_CLASSE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "src",
  "lib",
  "non-classe.mjs"
);

/**
 * Correspondance par NOM EXACT, jamais un chemin construit depuis l'URL : il
 * n'existe aucune concatenation a detourner, donc aucune traversee de
 * repertoire possible. On ne peut pas mal utiliser ce qui n'existe pas.
 */
const COQUILLE = {
  "/": "index.html",
  "/index.html": "index.html",
  "/style.css": "style.css",
  "/manifest.json": "manifest.json",
  // LES ICONES SONT SERVIES, et c'est ce qui manquait. Le manifeste les
  // declarait depuis toujours ; elles n'existaient ni dans public/ ni dans
  // cette table, donc elles repondaient 404 et l'ajout a l'ecran d'accueil se
  // faisait sans icone. Une declaration sans referent n'est pas un detail
  // cosmetique : c'est une promesse que rien ne tient, et elle a survecu
  // parce qu'aucun vecteur ne demandait les fichiers qu'un manifeste annonce.
  "/icone-192.png": "icone-192.png",
  "/icone-512.png": "icone-512.png",
};
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
};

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
      : "Aucune sentinelle configuree : si Berlioz s'arrete, cette page ne pourra pas distinguer un poste eteint d'un Berlioz arrete.",
  };
}

/** Corps JSON d'une requete, ou {} si illisible. */
function lireCorps(req) {
  return new Promise((resolve) => {
    let brut = "";
    req.on("data", (d) => (brut += d));
    req.on("end", () => {
      try {
        resolve(JSON.parse(brut || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

/**
 * Construit le serveur. `deps` fournit les lectures et les quatre actions.
 *
 * Les actions ne sont PAS implementees ici : ce serveur est un transport. Il
 * appelle les memes verbes que le bureau, deja gardes par leurs propres
 * garanties. Un nouveau transport vers un vieux verbe ne doit jamais se doter
 * de sa propre garde - c'est la definition du contournement que personne ne
 * surveille. L'approbation en particulier reste gardee par P5/P7 (seul un
 * approbateur declare decide) et A6 (non forgeable par un agent).
 */
export function creerServeurMobile(deps) {
  const {
    workspaceDir,
    listerProjets,
    digest,
    etatAgents,
    apercuAsset = null,
    // LE PLANNING. Absent = 501, jamais une liste vide : rendre "aucun ordre"
    // quand la source n'est pas branchee, c'est exactement le defaut du 31/07
    // ou un refus s'affichait comme une absence. Un vide doit venir d'une
    // mesure, pas d'un cablage manquant.
    listerOrdres = null,
    // Le vocabulaire du confort. Absent = 501 : un selecteur alimente par une
    // liste vide serait un choix qui n'en est pas un.
    listerConfort = null,
    // Les approbations en attente, TOUTES, classees ou non.
    listerApprobations = null,
    // LES ARBITRAGES EN ATTENTE, TOUS - y compris ceux sans projet, sans ordre
    // et d'un agent que ce poste ne connait pas. Absent = la mesure n'a pas eu
    // lieu, et l'ecran le DIT au lieu d'afficher une liste vide (drapeau
    // `arbitrages_mesures` ci-dessous).
    listerArbitrages = null,
    // CE QUE CE PROCESSUS SERT - branche et commit, releves par l'appelant a
    // SON demarrage. Absent = la page dira qu'elle ne le sait pas, jamais
    // qu'elle sert `main`.
    versionServie = null,
    // LE GESTE DE REPONSE. Absent = 501, comme les autres : la route se voit et
    // dit qu'elle n'est pas branchee, plutot que de disparaitre.
    repondreArbitrage = null,
    // Les retours qu'aucun ordre ne reclame, avec leur raison. Absent = 501.
    listerRejets = null,
    // L'IDENTITE D'UN AGENT NON HEBERGE. Rend le slug, ou null. Absent = la
    // classe « agent » refuse tout, ce qui est le bon defaut : mieux vaut une
    // porte fermee qu'une porte qui laisse passer faute de verificateur.
    verifierIdentiteAgent = null,
    // Poser un arbitrage. L'agent vient de la VERIFICATION, jamais de l'appel.
    poserArbitrage = null,
    // L'echange d'un code de sentinelle contre le droit d'agir. Absent = 501 :
    // la route se voit, et elle dit qu'elle n'est pas branchee.
    reclamerAgir = null,
    // L'etat des canaux, et leur relance. Absents = 501.
    listerCanaux = null,
    relancerCanal = null,
    sentinelleUrl = null,
    // LE LIEN DE SECOURS, secret compris. Fourni par l'appelant, JAMAIS lu ici :
    // ce serveur ne sait pas ou vit la sentinelle sur le disque, et il ne doit
    // pas l'apprendre. Absent = 501, comme un geste non branche.
    lienSentinelle = null,
    // les quatre gestes. Absents = le geste repond 501, il ne disparait pas
    // du manifeste : une route declaree et non branchee doit se voir.
    eteindreAgent = null,
    rallumerAgent = null,
    reglerConfortAgent = null,
    deciderApprobation = null,
    // LES DEUX GESTES DE LA FICHE. Absents = 501, comme les autres : une route
    // declaree et non branchee doit se VOIR, jamais disparaitre.
    cloreOrdre = null,
    rouvrirOrdre = null,
  } = deps;

  const json = (res, code, body) => {
    res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };

  const servirCoquille = (res, pathname) => {
    const nom = COQUILLE[pathname];
    try {
      let contenu = fs.readFileSync(path.join(PUBLIC_DIR, nom));
      // OU JOINDRE LA SENTINELLE : inscrit dans la page AU MOMENT DE LA
      // SERVIR. La coquille doit pouvoir l'interroger quand Roster est mort,
      // donc elle ne peut pas demander l'adresse a ce moment-la - il faut
      // qu'elle la porte deja.
      // DEUX INJECTIONS, UNE SEULE ANCRE ET UN SEUL REMPLACEMENT.
      //
      // On etend le mecanisme existant plutot que d'en ecrire un second : son
      // ancre est la BALISE `<title>` depuis le 31/07 - elle valait le NOM du
      // produit, et le renommage en Berlioz l'a cassee net, la page rendant 500
      // a tout client configure. Un second remplacement ecrit a cote aurait sa
      // propre ancre, donc son propre jour ou il casse.
      const metas = [];
      if (origineDe(sentinelleUrl))
        metas.push(`<meta name="roster-sentinelle" content="${origineDe(sentinelleUrl)}">`);
      if (versionServie)
        metas.push(
          `<meta name="berlioz-version" content="${attr(libelleVersion(versionServie))}" data-portee="${attr(versionServie.portee ?? "")}">`
        );
      if (nom.endsWith(".html") && metas.length) {
        // L'ANCRE NE PORTE PLUS LE NOM DU PRODUIT, et c'est une lecon du
        // 31/07. Elle valait "<title>Roster</title>" : le renommage du titre
        // en Berlioz l'a donc cassee net, et la page a repondu 500 a tout
        // client configure avec une sentinelle. Un nom de produit change ; la
        // balise qui le contient, non. On s'ancre desormais sur la BALISE.
        //
        // Ce couplage etait invisible a un grep sur index.html : le contrat
        // vivait de l'autre cote, dans le serveur.
        const ANCRE = /<title>[^<]*<\/title>/;
        const brut = String(contenu);
        // Un remplacement qui ne trouve pas son ancre ne fait RIEN, en
        // silence : la page partirait sans son adresse et retomberait sur le
        // port conventionnel sans que personne le sache. Premier jet de ce
        // code : l'ancre etait "</head>", que ce document n'a pas.
        const trouvee = brut.match(ANCRE);
        if (!trouvee) {
          return json(res, 500, {
            erreur: "coquille : ancre d'injection introuvable",
            detail: `attendu une balise <title> dans ${nom}`,
          });
        }
        contenu = Buffer.from(brut.replace(ANCRE, `${trouvee[0]}\n${metas.join("\n")}`));
      }
      res.writeHead(200, { "content-type": TYPES[path.extname(nom)] });
      return res.end(contenu);
    } catch {
      return json(res, 404, { erreur: "coquille absente" });
    }
  };

  /**
   * Un geste non branche repond 501 - il ne disparait pas silencieusement.
   * Une route declaree que rien ne sert est une promesse morte ; la faire
   * echouer par 404 la rendrait indistinguable d'une route inexistante.
   */
  const exige = (fn, nom) => {
    if (fn) return null;
    return { code: 501, corps: { erreur: `geste "${nom}" non branche sur ce serveur` } };
  };

  /**
   * LES HANDLERS. Leurs NOMS sont confrontes au manifeste au demarrage : un
   * handler absent du manifeste, ou un manifeste sans handler, empeche le
   * serveur de se lever.
   */
  const HANDLERS = {
    coquille: ({ res, url }) => servirCoquille(res, url.pathname),

    // Le contrat de statut, servi tel quel a la coquille (import ES). Statique,
    // sans donnee de travail : c'est un vocabulaire de noms d'etat, pas un etat.
    contrat: ({ res }) => {
      try {
        const contenu = fs.readFileSync(MODULE_STATUT);
        res.writeHead(200, { "content-type": TYPES[".mjs"] });
        return res.end(contenu);
      } catch {
        return json(res, 404, { erreur: "contrat de statut absent" });
      }
    },

    // Meme handler de forme que `contrat`, deliberement SEPARE : deux contrats
    // distincts, deux entrees au manifeste, donc deux chemins observables. Un
    // handler partage rendrait la cloture aveugle a l'un des deux - c'est la
    // lecon des icones du 31/07, ou deux chemins reutilisant un handler deja
    // declare sont passes sous le radar de la verification.
    contratProjet: ({ res }) => {
      try {
        const contenu = fs.readFileSync(MODULE_NON_CLASSE);
        res.writeHead(200, { "content-type": TYPES[".mjs"] });
        return res.end(contenu);
      } catch {
        return json(res, 404, { erreur: "contrat de projet absent" });
      }
    },

    // Troisieme contrat servi, troisieme handler DISTINCT. Les fondre rendrait
    // la verification de cloture aveugle a deux des trois : elle compare des
    // noms de handlers, pas des chemins - lecon des icones du 31/07.
    contratEtatOrdre: ({ res }) => {
      try {
        const contenu = fs.readFileSync(MODULE_ETAT_ORDRE);
        res.writeHead(200, { "content-type": TYPES[".mjs"] });
        return res.end(contenu);
      } catch {
        return json(res, 404, { erreur: "contrat d'etat d'ordre absent" });
      }
    },

    // Quatrieme contrat servi, quatrieme handler DISTINCT (cf contratEtatOrdre).
    contratPlanAgent: ({ res }) => {
      try {
        const contenu = fs.readFileSync(MODULE_PLAN_AGENT);
        res.writeHead(200, { "content-type": TYPES[".mjs"] });
        return res.end(contenu);
      } catch {
        return json(res, 404, { erreur: "contrat de plan d'agent absent" });
      }
    },

    // Cinquieme contrat servi, cinquieme handler DISTINCT.
    contratArbitrage: ({ res }) => {
      try {
        const contenu = fs.readFileSync(MODULE_ARBITRAGE);
        res.writeHead(200, { "content-type": TYPES[".mjs"] });
        return res.end(contenu);
      } catch {
        return json(res, 404, { erreur: "contrat d'arbitrage absent" });
      }
    },

    etat: async ({ res }) => json(res, 200, await etatSysteme({ sentinelleUrl })),

    appairage: async ({ req, res }) => {
      const p = await lireCorps(req);
      const r = appairer(workspaceDir, { code: p.code, appareil: { nom: p.nom } });
      return json(res, r.ok ? 200 : 403, r);
    },

    projets: ({ res }) =>
      // Minimisation : la liste ne sert qu'a NOMMER et OUVRIR. Les chemins de
      // depots locaux et le reste du project.json n'ont rien a faire sur un
      // telephone, meme appaire.
      json(res, 200, (listerProjets() ?? []).map((p) => ({ slug: p.slug, name: p.name }))),

    projet: ({ res, url }) => {
      const slug = url.searchParams.get("slug");
      if (!slug) return json(res, 400, { erreur: "slug requis" });
      return json(res, 200, digest(slug));
    },

    /**
     * LE PLANNING - meme source que l'onglet Planning du bureau.
     *
     * Minimisation toujours : un telephone n'a pas besoin des chemins
     * d'artefacts. Mais elle ne s'ecrit plus ICI. La liste des champs vit dans
     * `mobile/projection-ordre.mjs`, sous forme de PARTITION DECLAREE - servis
     * d'un cote, ecartes avec motif de l'autre - et un vecteur confronte cette
     * partition aux cles que le moteur produit REELLEMENT.
     *
     * POURQUOI CE DEPLACEMENT. L'enumeration qui vivait ici a perdu `clos` le
     * 01/08 : un ordre marque fini par l'humain se lisait « livré » sur le
     * telephone. L'enumeration n'etait pas le defaut, l'ABSENCE DE TEMOIN
     * l'etait - ajouter un champ au moteur et oublier de le transporter ne
     * produisait rien du tout. Desormais ca produit un rouge qui le nomme.
     */
    /**
     * LES RETOURS NON RATTACHES. Absent = 501 : la route se voit et dit qu'elle
     * n'est pas branchee, plutot que de rendre une liste vide qui se lirait
     * « rien ne s'est perdu ».
     */
    rejets: ({ res }) => {
      // LE SUFFIXE EST UN CONTRAT, pas une tournure : `test-mobile-cloture`
      // reconnait une dependance non injectee au littéral « non branche sur ce
      // serveur ». Mon premier jet ecrivait « non branches » au pluriel, et la
      // garde n'a rien vu - une route declaree et non branchee est passee. On
      // se conforme au littéral, on ne retaille pas la garde.
      if (!listerRejets)
        return json(res, 501, { erreur: "rejets: source non branche sur ce serveur" });
      return json(res, 200, listerRejets());
    },

    planning: ({ res }) => {
      if (!listerOrdres)
        return json(res, 501, { erreur: "planning non branche sur ce serveur" });
      return json(res, 200, (listerOrdres() ?? []).map(projeterOrdre));
    },

    /**
     * LE LIEN DE SECOURS - a mettre en favori PENDANT QUE TOUT VA BIEN.
     *
     * Le probleme qu'il resout n'est pas le secret, c'est son TRAJET. Le
     * besoin "relancer Berlioz s'il est tombe" suppose d'avoir sous la main
     * une adresse que Matteo n'a nulle part : elle n'est imprimee que dans le
     * journal systemd du poste, c'est-a-dire sur la machine qu'on n'a
     * justement pas. La faire transiter par une messagerie la deposerait chez
     * un tiers et dans un historique de conversation.
     *
     * Ici, elle passe entre deux appareils deja apparies, sur le tailnet, et
     * au seul moment ou c'est possible : quand Berlioz repond encore.
     *
     * CE QUE CETTE ROUTE NE FAIT PAS : elle ne dit pas si la sentinelle est
     * joignable, et elle ne relance rien. Elle donne une adresse. Le jour ou
     * elle servira, ce serveur sera mort - c'est pour ca qu'on la demande
     * avant.
     */
    /**
     * L'ETAT DES CANAUX - mesure, pas declare.
     *
     * On ne rend PAS "canal configure" : ca ne veut rien dire au moment ou ca
     * casse, et c'est de la valeur non mesuree rendue comme mesuree. Ce qui
     * remonte est ce que le moteur sait vraiment - le battement de la boucle,
     * le dernier message, la derniere erreur - et un verdict derive du
     * battement, jamais du drapeau `running`.
     */
    canaux: async ({ res }) => {
      if (!listerCanaux)
        return json(res, 501, { erreur: "etat des canaux non branche sur ce serveur" });
      try {
        return json(res, 200, { canaux: await listerCanaux() });
      } catch (e) {
        return json(res, 500, { erreur: String(e?.message || e) });
      }
    },

    /**
     * RELANCER UN CANAL. Le geste doit savoir echouer : relancer un canal dont
     * le jeton est invalide doit le DIRE, pas retomber sur un ecran vert.
     */
    canalRelancer: async ({ req, res, origine }) => {
      const manque = exige(relancerCanal, "relancer le canal");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      if (!p.canal) return json(res, 400, { erreur: "canal requis" });
      try {
        const r = await relancerCanal(String(p.canal), { origine });
        return json(res, r?.ok === false ? 400 : 200, r);
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    /**
     * ECHANGER UN CODE DE SENTINELLE CONTRE LE DROIT D'AGIR.
     *
     * Ce serveur ne VALIDE rien lui-meme : il transporte. La verification du
     * code, sa consommation et l'octroi sont chez l'appelant, qui seul sait ou
     * vit la sentinelle et ce qu'est un appareil. Un transport qui se doterait
     * de sa propre garde serait le contournement que personne ne surveille.
     */
    reclamerAgir: async ({ req, res, jeton }) => {
      if (!reclamerAgir)
        return json(res, 501, { erreur: "octroi par code non branche sur ce serveur" });
      const p = await lireCorps(req);
      if (!p.code) return json(res, 400, { erreur: "code requis" });
      try {
        const r = await reclamerAgir({ code: String(p.code), jeton });
        // Un refus est un REFUS, avec sa raison. Repondre 200 sur un code
        // invalide laisserait l'ecran annoncer un droit que le systeme n'a pas
        // accorde.
        return json(res, r?.ok ? 200 : 403, r);
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    sentinelleLien: ({ res }) => {
      const url = typeof lienSentinelle === "function" ? lienSentinelle() : lienSentinelle;
      if (!url)
        return json(res, 501, {
          erreur:
            "aucun lien de sentinelle disponible sur ce poste : sentinelle non installee, ou son secret illisible",
        });
      return json(res, 200, { url });
    },

    /**
     * CE QU'UN ECRAN A LE DROIT DE PROPOSER en reglant le confort.
     *
     * La liste des modeles est MESUREE (meme fonction que le bureau), les
     * efforts viennent de la source unique. Si la mesure echoue, on rend son
     * echec tel quel - `mesure: false` - au lieu d'un tableau vide : l'ecran
     * doit pouvoir dire "je ne sais pas quels modeles existent", ce qui n'est
     * pas la meme chose que "il n'y en a aucun".
     */
    confort: async ({ res }) => {
      if (!listerConfort)
        return json(res, 501, { erreur: "vocabulaire de confort non branche sur ce serveur" });
      try {
        return json(res, 200, await listerConfort());
      } catch (e) {
        return json(res, 500, { erreur: String(e?.message || e) });
      }
    },

    /**
     * CE QUI ATTEND UN HUMAIN, toutes surfaces confondues.
     *
     * Cette route existait depuis longtemps et PERSONNE NE L'APPELAIT - une
     * capacite sans geste, dans le meme fichier que celles qu'on vient de
     * brancher. Elle est desormais la source de l'ecran d'accueil du
     * telephone.
     *
     * Et elle gagne les APPROBATIONS, qui manquaient. Une approbation herite
     * du projet de son agent via son ordre : un agent sans ordre produit une
     * demande non classee, qu'aucun digest de projet ne montrait. C'est
     * precisement le cas du telephone - on allume un agent a distance, il n'a
     * pas d'ordre, et tout ce qu'il demanderait restait invisible. Les
     * blockers restent groupes par projet, les approbations non.
     */
    attente: ({ res }) =>
      json(res, 200, {
        blockers: listerProjets().flatMap((p) => digest(p.slug).blockers ?? []),
        approbations: listerApprobations ? listerApprobations() : [],
        // TOUS les arbitrages, sans aucun filtre de rattachement. Le tri et la
        // selection de ce qui attend appartiennent au contrat partage
        // (`src/lib/arbitrage.mjs`), pas a ce transport : si ce serveur
        // filtrait ici, l'accueil du telephone montrerait autre chose que
        // celui du bureau et personne ne le verrait.
        arbitrages: listerArbitrages ? listerArbitrages() : [],
        // Distinguer "pas branche" de "rien en attente" : sans ce drapeau,
        // un serveur sans source d'approbations et un bus vide se
        // ressemblent, et c'est le defaut du 31/07 au matin.
        //
        // sabotage attente-mesure-toujours-vraie : le drapeau MENT et annonce
        // une mesure qui n'a pas eu lieu. C'est le levier du temoin a trois
        // etats du planning - une valeur non mesuree rendue comme mesuree est
        // pire qu'une absence, parce qu'elle se lit comme un fait.
        approbations_mesurees: sabotaged("attente-mesure-toujours-vraie")
          ? true
          : Boolean(listerApprobations),
        // MEME TROISIEME ETAT, et il compte davantage ici : l'accueil est la
        // surface qui n'a pas le droit d'avoir de trous, donc « aucun
        // arbitrage » doit venir d'une lecture et jamais d'un cablage absent.
        //
        // sabotage arbitrage-mesure-toujours-vraie : le drapeau MENT et annonce
        // une mesure qui n'a pas eu lieu.
        arbitrages_mesures: sabotaged("arbitrage-mesure-toujours-vraie")
          ? true
          : Boolean(listerArbitrages),
      }),

    // `peut_agir` est calcule ICI, a partir de l'appareil que le transport a
    // reconnu - l'ecran ne le declare pas, il l'apprend.
    //
    // C'est un INDICE D'AFFICHAGE, pas une autorisation : la fenetre peut
    // expirer entre ce rendu et le clic, auquel cas le geste se fait refuser
    // par la garde (403) et l'ecran le montre. L'autorite reste le serveur a
    // chaque appel. Un ecran qui deciderait sur la foi de ce booleen
    // porterait un etat qui survit a l'evenement qu'il decrit.
    agents: ({ res, jeton }) =>
      json(res, 200, {
        agents: etatAgents(),
        peut_agir: Boolean(appareilPeutAgir(workspaceDir, jeton)),
      }),

    asset: ({ res, url }) => {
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
    },

    agentEteindre: async ({ req, res, origine }) => {
      const manque = exige(eteindreAgent, "eteindre");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      if (!p.agent) return json(res, 400, { erreur: "agent requis" });
      try {
        return json(res, 200, await eteindreAgent(p.agent, { origine }));
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    agentRallumer: async ({ req, res, origine }) => {
      const manque = exige(rallumerAgent, "rallumer");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      if (!p.agent) return json(res, 400, { erreur: "agent requis" });
      try {
        return json(res, 200, await rallumerAgent(p.agent, { origine }));
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    agentConfort: async ({ req, res, origine }) => {
      const manque = exige(reglerConfortAgent, "confort");
      if (manque) return json(res, manque.code, manque.corps);
      const { agent, ...champs } = await lireCorps(req);
      if (!agent) return json(res, 400, { erreur: "agent requis" });

      // LA ROUTE FILTRE ELLE-MEME, avant de deleguer.
      //
      // Defaut trouve en bout-en-bout le 22/07 : ce handler passait la charge
      // telle quelle et se contentait de relayer les refus rendus par la
      // dependance. La propriete "cette route n'ecrit que du confort" reposait
      // donc entierement sur le CABLAGE - vraie avec le vrai `majAgent`, et
      // fausse avec n'importe quelle autre fonction branchee la. Une doublure
      // permissive a suffi a ecrire `allowed_tools` par une route nommee
      // "confort".
      //
      // Une route dont la garantie est portee par son appelant ne garantit
      // rien : c'est l'appelant qui garantit. Le nom de la route doit valoir
      // par lui-meme, sinon le test ne mesure que la fidelite de sa doublure.
      const tri = trierChamps(champs, "confort");
      if (tri.refuses.length)
        return json(res, 400, { agent, retenus: {}, refuses: tri.refuses });
      try {
        const r = await reglerConfortAgent(agent, tri.retenus, { origine });
        // REFUS MOTIVE, JAMAIS SILENCIEUX. Si des champs ont ete ecartes, la
        // reponse le DIT et porte un code d'echec : sans ça on ne distingue
        // pas "refuse" de "ignore", et l'appelant croit avoir regle quelque
        // chose de mort.
        if (r.refuses?.length) return json(res, 400, r);
        return json(res, 200, r);
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    /**
     * CLORE ET ROUVRIR. Transport pur : le verbe garde est cote superviseur,
     * qui exige que l'ordre existe et qui SIGNE l'origine. Ce serveur ne se
     * dote pas d'une garde a lui - un nouveau transport vers un vieux verbe
     * qui refait sa propre verification est la definition du contournement que
     * personne ne surveille.
     *
     * Ce qu'il apporte, et lui seul : `origine`, imposee par le transport
     * (`mobile:<id d'appareil>`) et jamais lue dans le corps de la requete.
     */
    ordreClore: async ({ req, res, origine }) => {
      const manque = exige(cloreOrdre, "clore");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      if (!p.order_id) return json(res, 400, { erreur: "order_id requis" });
      try {
        return json(res, 200, await cloreOrdre(p.order_id, p.note ?? null, { origine }));
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    ordreRouvrir: async ({ req, res, origine }) => {
      const manque = exige(rouvrirOrdre, "rouvrir");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      if (!p.order_id) return json(res, 400, { erreur: "order_id requis" });
      try {
        return json(res, 200, await rouvrirOrdre(p.order_id, { origine }));
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    /**
     * REPONDRE A UN ARBITRAGE. Ce serveur est un TRANSPORT : il appelle le
     * verbe deja garde et ne se dote pas d'une garde a lui. Ce qu'il ajoute, et
     * lui seul peut le faire, c'est l'ORIGINE - imposee par le transport,
     * jamais declaree par l'appelant.
     */
    /**
     * POSER UN ARBITRAGE depuis un agent non heberge.
     *
     * `agent` vient de la garde, qui l'a deduit du secret verifie. Le champ
     * eventuellement present dans le corps est IGNORE, pas refuse - meme
     * traitement que le `from` du bus : il faut qu'un appelant PUISSE mentir
     * pour que le levier `identite-agent-declaree` ait quelque chose a saboter.
     */
    arbitragePoser: async ({ req, res, agent }) => {
      const manque = exige(poserArbitrage, "poser un arbitrage");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      const { agent: _ignore, ...champs } = p ?? {};
      const declare = sabotaged("identite-agent-declaree") ? (p?.agent ?? agent) : agent;
      try {
        return json(res, 200, await poserArbitrage({ ...champs, agent: declare }));
      } catch (e) {
        // L'ECHEC EST DIT, avec son motif. Un agent qui croirait sa question
        // posee alors qu'elle ne l'est pas la perdrait sans le savoir - c'est
        // exactement ce que ce chantier repare.
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    arbitrageRepondre: async ({ req, res, origine }) => {
      const manque = exige(repondreArbitrage, "repondre a un arbitrage");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      if (!p.id || !p.reponse) return json(res, 400, { erreur: "id et reponse requis" });
      try {
        return json(
          res,
          200,
          await repondreArbitrage(
            { id: String(p.id), reponse: String(p.reponse), projet: p.projet ?? null },
            { origine }
          )
        );
      } catch (e) {
        // Un geste qui echoue le DIT, avec son motif : repondre a un arbitrage
        // deja repondu doit se voir, pas retomber sur un ecran vert.
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },

    approbation: async ({ req, res, origine }) => {
      const manque = exige(deciderApprobation, "approbation");
      if (manque) return json(res, manque.code, manque.corps);
      const p = await lireCorps(req);
      if (!p.approval_id || !p.decision)
        return json(res, 400, { erreur: "approval_id et decision requis" });
      try {
        return json(
          res,
          200,
          await deciderApprobation(
            { approval_id: p.approval_id, decision: p.decision, note: p.note ?? null },
            { origine }
          )
        );
      } catch (e) {
        return json(res, 400, { erreur: String(e?.message || e) });
      }
    },
  };

  // CLOTURE VERIFIEE AU DEMARRAGE, pas a l'usage.
  //
  // Ajouter une route sans la classer ne produit pas un test a corriger plus
  // tard : ça produit un serveur qui ne se leve pas, avec le nom du fautif.
  // Meme forme que le preflight du decor - un manque empeche, il ne teinte
  // pas.
  const manques = verifierCloture(Object.keys(HANDLERS));
  if (manques.length) {
    throw new Error(
      `CLOTURE MOBILE ROMPUE : le manifeste et les handlers ne coincident pas.\n` +
        manques.map((m) => `  - ${m}`).join("\n") +
        `\nTout ce qui est joignable doit etre classe (voir mobile/expose.mjs).`
    );
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");

    // ---- TOUT passe par le manifeste. Il n'y a rien avant.
    const classe = classer(url.pathname, req.method);
    const jeton = req.headers["x-roster-appareil"] ?? url.searchParams.get("j");

    // ---- CLASSE « agent » : un porteur qui n'est PAS un appareil.
    //
    // Elle se traite AVANT la garde d'appairage, et separement : un agent
    // n'est pas appaire, il presente un secret. Les faire passer par le meme
    // chemin ferait qu'un telephone appaire poserait au nom d'un agent.
    //
    // L'IDENTITE EST DEDUITE DU SECRET, jamais lue dans la charge utile - meme
    // regle que le `from` du bus et le `agent` de l'IPC (vecteur C1). C'est la
    // seule chose qui rende ce chemin equivalent a celui d'un agent heberge.
    if (classe.jeton === "agent") {
      const secret = req.headers["x-berlioz-agent"] ?? null;
      const qui = verifierIdentiteAgent ? verifierIdentiteAgent({ secret }) : null;
      if (!qui) {
        // LE MOTIF EST DIT. Un agent revoque l'apprend au prochain appel et
        // jamais avant - aucun push - donc un refus muet se lirait comme une
        // panne alors que c'est une decision.
        return json(res, 401, {
          erreur: "secret d'agent inconnu ou revoque",
          note: "le secret se lit dans ~/.berlioz/agents/<slug>/secret, et il est relu a chaque appel",
        });
      }
      if (!classe.connu) return json(res, 404, { erreur: "route inconnue" });
      return HANDLERS[classe.handler]({ req, res, url, agent: qui });
    }

    let appareil = classe.jeton === "aucun" ? null : appareilAutorise(workspaceDir, jeton);

    // ---- A3 : LE TAILNET N'EST JAMAIS UNE FRONTIERE D'AUTHENTIFICATION.
    //
    // La garde ci-dessus n'a lu AUCUN signal de source - ni remoteAddress, ni
    // x-forwarded-*, ni x-real-ip (verifiable par grep sur ce fichier hors du
    // bloc sabote ci-dessous). La classe de bug "faire confiance au tailnet
    // parce qu'il est deja sur" est donc absente PAR CONSTRUCTION, pas par un
    // test - c'est plus fort qu'un test.
    //
    // Le sabotage injecte precisement le raccourci qu'un dev ecrirait : "l'IP
    // du pair est dans la plage tailnet, on saute la verif de jeton". C'est la
    // SEULE occurrence d'une lecture de signal de source dans tout le chemin,
    // et le && la rend inatteignable sans le levier actif. `estSourceTailnet`
    // lit x-forwarded-for (atteignable par le harnais) ET remoteAddress (le
    // vrai signal, que seul le tap 5G peut exercer avec une IP 100.x reelle).
    if (
      sabotaged("tailnet-trusted-as-auth") &&
      classe.jeton !== "aucun" &&
      !appareil &&
      estSourceTailnet(req)
    ) {
      appareil = { id: "tailnet-trust", nom: "confiance tailnet (SABOTAGE)" };
    }

    // ---- niveau 1 : etre appaire (sauf pour ce qui est classe "aucun")
    //
    // L'ORDRE COMPTE, et un premier jet l'avait casse. Repondre 404 sur une
    // route inconnue AVANT de verifier le jeton divulgue la carte des routes a
    // n'importe qui : il suffit de balayer des chemins et de noter lesquels
    // repondent autre chose que 401. Le code d'origine ne le faisait pas, et
    // c'est en le remesurant que la regression s'est vue - pas en le relisant.
    //
    // Donc : a un inconnu, une route inexistante et une route gardee se
    // ressemblent (401). A un appareil appaire, l'inexistante devient un 404
    // franc - il a le droit de savoir ce qui existe, et la cloture a besoin
    // que ce soit OBSERVABLE pour prouver que rien d'autre ne repond.
    if (classe.jeton !== "aucun" && !appareil) {
      return json(res, 401, {
        erreur: "appareil non appaire",
        note: "saisir le code affiche sur le poste pour autoriser cet appareil",
      });
    }
    if (!classe.connu) {
      return json(res, 404, {
        erreur: "route inconnue",
        note: "la vue mobile n'expose que ce qui est classe dans son manifeste",
      });
    }

    // ---- niveau 2 : LIRE n'est pas AGIR.
    //
    // Un appareil appaire lit. Agir exige une autorisation distincte, accordee
    // depuis le poste et bornee dans le temps. C'est ici que passe la frontiere
    // arbitree le 22/07 - et elle ne se dissout pas du fait que les droits
    // sont sortis de la table : eteindre un agent a distance reste une action.
    if (classe.jeton === "action") {
      const peut = appareilPeutAgir(workspaceDir, jeton);
      if (!peut) {
        return json(res, 403, {
          erreur: "cet appareil peut LIRE, pas AGIR",
          note:
            "autoriser ce telephone a agir depuis le poste (l'autorisation est " +
            "bornee dans le temps et revocable)",
        });
      }
      appareil = peut;
    }

    const handler = HANDLERS[classe.handler];
    // Impossible en principe (la cloture l'a verifie au demarrage). On le dit
    // quand meme : une forme degeneree silencieuse est pire qu'une erreur.
    if (!handler)
      return json(res, 500, { erreur: `handler "${classe.handler}" introuvable` });

    // ORIGINE IMPOSEE PAR LE TRANSPORT, jamais declaree par l'appelant.
    //
    // Meme motif que C1 (identite d'emetteur infalsifiable). Sans ça, scinder
    // les verbes ne repond pas a "des droits ont-ils ete modifies depuis le
    // telephone" : il suffirait a l'appelant de se declarer bureau.
    const origine = appareil ? `mobile:${appareil.id}` : "mobile:anonyme";

    try {
      return await handler({ req, res, url, appareil, origine, jeton });
    } catch (e) {
      return json(res, 500, { erreur: String(e?.message || e) });
    }
  });
}

export { ouvrirAppairage };
