// MOB-CLOTURE : tout ce que la vue mobile expose est classe LECTURE ou
// ACTION, et rien d'autre n'est joignable.
//
// SUCCEDE A MOB-LECTURE ("la vue mobile n'a aucune route d'ecriture"), rendue
// fausse par la livraison des quatre gestes a distance. Voir
// docs/SUCCESSIONS.md - la garantie n'a pas disparu, elle a ete remplacee, et
// on peut dire quand, par quoi et a quel prix.
//
// La propriete porte sur l'ENSEMBLE, pas sur les elements : un test par verbe
// ne couvrirait que les verbes du jour. Trois etages, dont aucun ne vaut
// seul :
//   1. DECLARATIF   le manifeste et les handlers coincident (les deux sens).
//   2. LITTERAL     la classe la plus permissive est confrontee a une liste
//                   ecrite ICI. Si l'attendu etait relu du manifeste, le
//                   manifeste se comparerait a lui-meme.
//   3. COMPORTEMENTAL on interroge un VRAI serveur, sur trois niveaux de
//                   jeton. Deux fichiers edites par la meme main ne prouvent
//                   rien de ce que le code FAIT.
//
// Usage : node test-mobile-cloture.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ouvrirAppairage,
  appairer,
  listerAppareils,
  accorderAgir,
  retirerAgir,
  appareilPeutAgir,
} from "./src/mobile/pairing.mjs";
import { creerServeurMobile } from "./src/mobile/server.mjs";
import { sabotaged } from "./src/sabotage.mjs";
import { EXPOSE, classer, classerEntree, couplesDeclares, couplesSansJeton, verifierCloture, NIVEAUX, JETONS } from "./src/mobile/expose.mjs";
import { trierChamps, classeDuChamp } from "./src/champs-agent.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-cloture-"));
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// ---------------------------------------------------------------------------
// ETAGE 1 - DECLARATIF : rien de joignable n'echappe au classement
// ---------------------------------------------------------------------------
{
  check(
    verifierCloture(EXPOSE.map((e) => e.handler)).length === 0,
    "C1: manifeste et handlers coincident quand ils se correspondent"
  );
  check(
    verifierCloture([...EXPOSE.map((e) => e.handler), "handlerClandestin"]).length > 0,
    "C1: un handler ABSENT du manifeste est detecte (route joignable non classee)"
  );
  check(
    verifierCloture(EXPOSE.map((e) => e.handler).filter((h) => h !== "agents")).length > 0,
    "C1: un classement SANS handler est detecte (promesse morte comptee comme couverte)"
  );

  // deny-by-default : l'inconnu ne tombe jamais du cote permissif
  const inconnu = classer("/api/inexistant", "GET");
  check(!inconnu.connu, "C1: une route inconnue n'est pas connue");
  check(
    inconnu.niveau === "action" && inconnu.jeton === "action",
    "C1: l'inconnu tombe du cote SUR (action + second niveau), jamais en lecture"
  );

  // L'ERREUR DE CLASSEMENT, et non plus seulement l'oubli.
  //
  // On fabrique ici les entrees malformees que le manifeste ne contient pas -
  // et ne doit pas contenir. Sans ça la propriete "l'illisible tombe du cote
  // sur" n'est exercee par rien : elle serait vraie par vacuite, et une preuve
  // portant sur zero element doit echouer, pas passer.
  const sansNiveau = classerEntree({ chemin: "/x", methodes: ["GET"], handler: "h" });
  check(
    sansNiveau.niveau === "action" && sansNiveau.jeton === "action",
    "C1: une entree SANS niveau ni jeton tombe du cote sur"
  );
  const fauteDeFrappe = classerEntree({
    chemin: "/x",
    methodes: ["GET"],
    niveau: "lectures", // s final : present, mais non reconnu
    jeton: "aucune",
    handler: "h",
  });
  check(
    fauteDeFrappe.niveau === "action" && fauteDeFrappe.jeton === "action",
    "C1: une valeur PRESENTE mais non reconnue ne vaut pas mieux qu'absente"
  );

  // TOUTE ENTREE PORTE UN NIVEAU ET UN JETON RECONNUS - SUR LE MANIFESTE BRUT.
  //
  // Cette assertion lisait `classer()`, donc la valeur NORMALISEE : un jeton
  // inconnu y tombe sur `action` par repli, et l'assertion ne pouvait donc
  // JAMAIS rougir. Elle disait « toute entree porte un jeton reconnu » et
  // mesurait « le normaliseur reconnait ce qu'il vient de normaliser ».
  //
  // Trouve le 03/08 en ajoutant la classe « agent » : la route est partie
  // gardee comme une action d'appareil, la branche neuve de la garde n'etait
  // jamais atteinte, et cette assertion est restee verte. On lit desormais
  // `e.jeton` et `e.niveau` tels qu'ils sont ECRITS. Le repli reste bon - il
  // penche du cote sur - mais il n'a plus le droit de cacher une faute de
  // vocabulaire.
  for (const e of EXPOSE) {
    check(
      NIVEAUX.includes(e.niveau) && JETONS.includes(e.jeton),
      `C1: "${e.methodes[0]} ${e.chemin}" porte un niveau et un jeton reconnus`
    );
  }
}

// ---------------------------------------------------------------------------
// ETAGE 2 - LITTERAL : la classe la plus permissive est FERMEE
//
// Cette liste est ecrite A LA MAIN et volontairement redondante avec le
// manifeste. C'est le seul garde-fou qui rougit quand la classe "joignable
// sans jeton" s'elargit : ni la verification de cloture ni l'exigence de
// justification ne peuvent le faire, toutes deux se satisfont d'une entree
// bien formee.
//
// Ajouter une ligne ici doit etre un geste DELIBERE, relu pour ce qu'il est :
// ouvrir une porte sans authentification.
// ---------------------------------------------------------------------------
const SANS_JETON_ATTENDU = [
  "GET /",
  "HEAD /",
  "GET /index.html",
  "HEAD /index.html",
  "GET /style.css",
  "HEAD /style.css",
  "GET /manifest.json",
  "HEAD /manifest.json",
  "POST /api/appairage",
  "GET /api/etat",
  "HEAD /api/etat",
  // Ajoute DELIBEREMENT (lot enum-status, 23/07) : le contrat de statut, servi
  // sans jeton parce qu'il est de MEME NATURE que la coquille - un vocabulaire
  // constant de noms d'etat, aucune donnee de travail, charge avant l'appairage.
  // Justification longue portee par la route (expose.mjs, pourquoi_sans_jeton).
  "GET /status-agent.mjs",
  "HEAD /status-agent.mjs",
  // Ajoutees le 02/08, et la garantie etait ROUGE en attendant. Les deux
  // contrats partages du chantier 2.3 (lots 3 et 4, PR #16 et #18) ont ete
  // servis sans jeton sans que cette liste soit allongee : `origin/main` a
  // 1b298b5 rougissait deja sur C2 et C3-sans, avant tout travail sur les
  // arbitrages - constate en rejouant ce vecteur sur main dans un arbre a part.
  // C'est le meme oubli qu'avec les icones le 01/08, et il coute la meme chose :
  // une garantie rouge ne protege plus rien, et le jour ou une VRAIE route
  // rejoint cette classe, le test tombe pareil sans que personne fasse la
  // difference.
  //
  // Sur le fond, meme nature que `/status-agent.mjs` : des predicats purs sur
  // une forme d'objet, sans aucune donnee de travail, importes par la coquille
  // AVANT tout appairage. Servir le fichier physique unique - et non une copie -
  // est ce qui rend le desaccord bureau/telephone impossible par construction.
  // Justification longue portee par chaque route (expose.mjs, pourquoi_sans_jeton).
  //
  // LITTERAL, quatre couples nommes un par un : tout elargissement futur doit
  // rougir, y compris un troisieme contrat partage.
  "GET /etat-ordre.mjs",
  "HEAD /etat-ordre.mjs",
  "GET /plan-agent.mjs",
  "HEAD /plan-agent.mjs",
  // Ajoutee DELIBEREMENT (02/08, chantier 4.0 lot 2), et cette fois EN MEME
  // TEMPS que la route - c'est le geste que les deux oublis precedents n'ont
  // pas eu. Meme nature que les trois contrats au-dessus : un predicat pur sur
  // une forme d'objet, importe par la coquille avant tout appairage.
  "GET /arbitrage.mjs",
  "HEAD /arbitrage.mjs",
  // Ajoutees DELIBEREMENT (01/08). Les deux icones PWA etaient servies sans
  // jeton depuis leur mise en place, sans que cette liste soit allongee : la
  // garantie etait donc ROUGE, et une garantie rouge ne protege plus rien -
  // le jour ou une VRAIE route rejoint cette classe, le test tombe de la meme
  // facon et personne ne fait la difference.
  //
  // Sur le fond, elles sont de MEME NATURE que la coquille : deux images
  // fixes, aucune donnee de travail, chargees par le manifeste avant tout
  // appairage. Une icone qu'il faudrait un jeton pour aller chercher ferait
  // echouer l'installation de la page sur le telephone.
  //
  // LITTERAL, quatre couples nommes un par un. Pas de motif, pas de prefixe
  // "/icone-*" : tout elargissement futur doit rougir, y compris une
  // troisieme icone. C'est le seul garde-fou de cette classe.
  "GET /icone-192.png",
  "HEAD /icone-192.png",
  "GET /icone-512.png",
  "HEAD /icone-512.png",
  // Ajoute DELIBEREMENT (lot C de la fiche mobile, 01/08) : le contrat du
  // PROJET ABSENT, servi sans jeton pour la meme raison que le contrat de
  // statut - la page l'IMPORTE, donc un refus ne priverait pas d'une section,
  // il empecherait le module de se charger et la page entiere de se rendre,
  // sur un telephone pas encore appaire.
  //
  // CE QU'IL DIVULGUE, mesure et non suppose : une constante reservee
  // (`__non-classe__`) et deux fonctions pures. Ni quels projets existent, ni
  // combien, ni lesquels sont vides - il dit comment NOMMER leur absence.
  //
  // POURQUOI IL FALLAIT UNE ROUTE plutot qu'une copie du litteral dans la
  // page : le 01/08, deux ecritures de cette valeur dans deux fichiers ont
  // fait qu'un badge ne s'est jamais affiche et qu'un identifiant interne est
  // sorti a l'ecran. Recopier ici aurait rouvert exactement cette derive - on
  // sert donc le fichier PHYSIQUE que le moteur et le bureau lisent aussi.
  "GET /non-classe.mjs",
  "HEAD /non-classe.mjs",
];
{
  const observe = couplesSansJeton().sort();
  const attendu = [...SANS_JETON_ATTENDU].sort();
  check(
    JSON.stringify(observe) === JSON.stringify(attendu),
    `C2: la classe SANS JETON contient exactement les ${attendu.length} couples attendus` +
      (JSON.stringify(observe) === JSON.stringify(attendu)
        ? ""
        : `\n     attendu : ${attendu.join(", ")}\n     observe : ${observe.join(", ")}`)
  );

  // Et chacun porte une justification ECRITE. Un manifeste transforme un
  // comportement en regle : sans justification, un oubli d'hier deviendrait
  // une decision validee, protegee par une garantie qui rougirait si on la
  // corrigeait.
  for (const e of EXPOSE.filter((x) => x.jeton === "aucun")) {
    check(
      Boolean(e.pourquoi_sans_jeton?.trim()),
      `C2: "${e.chemin}" justifie par ecrit d'etre joignable sans jeton`
    );
  }
}

// ---------------------------------------------------------------------------
// ETAGE 3 - COMPORTEMENTAL : on interroge un vrai serveur
//
// TROIS niveaux de jeton, et ce n'est pas du zele.
//
// Mesure du 22/07 : la garde d'appairage s'execute AVANT la verification
// d'existence, donc `GET /inexistant` sans jeton repond 401 et non 404. Une
// sonde sans jeton verrait 401 partout et conclurait "clos" sur un serveur
// qui exposerait n'importe quoi. Le meme masquage se rejoue un cran plus haut
// avec le second niveau : sonder avec un jeton de LECTURE ne dit rien de ce
// qui n'est joignable qu'avec un jeton d'ACTION - c'est-a-dire exactement la
// surface que ce lot ajoute.
//
// Regle generale : quand une garde s'execute avant ce qu'on veut mesurer,
// elle uniformise la reponse et rend la mesure impossible. Il faut la
// franchir legitimement pour mesurer derriere, ou on ne mesure que la garde.
// ---------------------------------------------------------------------------
const METHODES = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const CHEMINS_SONDES = [
  ...new Set([
    ...EXPOSE.map((e) => e.chemin),
    "/inexistant",
    "/api/inexistant",
    "/api/agent/supprimer",
    "/../../etc/passwd",
  ]),
];

let dernierConfort = null;
const SECRET_AGENT = "secret-du-harnais-de-cloture";
const srv = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => [{ slug: "p", name: "P" }],
  digest: () => ({ orders: [], blockers: [] }),
  etatAgents: () => [{ slug: "a" }],
  apercuAsset: () => ({ mode: "text", text: "apercu" }),
  eteindreAgent: (slug, { origine }) => ({ eteint: slug, origine }),
  rallumerAgent: (slug, { origine }) => ({ rallume: slug, origine }),
  reglerConfortAgent: (slug, champs, { origine }) => {
    const { retenus, refuses } = trierChamps(champs, "confort");
    dernierConfort = { slug, retenus, refuses, origine };
    return { agent: slug, retenus, refuses, origine };
  },
  deciderApprobation: ({ approval_id, decision }, { origine }) => ({
    approval_id,
    decision,
    origine,
  }),
  // REPONDRE A UN ARBITRAGE (lot 3 du chantier 4.0), injecte des sa
  // declaration - C3-cablage l'a reclame a la seconde ou le manifeste l'a porte,
  // et c'est le comportement voulu : une route declaree que rien ne sert est une
  // promesse morte.
  repondreArbitrage: ({ id, reponse }, { origine }) => ({ id, reponse, origine }),
  // L'IDENTITE D'UN AGENT NON HEBERGE (03/08). Doublure minimale : elle rend un
  // slug pour LE secret du harnais et null pour tout le reste - c'est tout ce
  // dont la cloture a besoin, elle juge le routage et pas la cryptographie.
  verifierIdentiteAgent: ({ secret }) => (secret === SECRET_AGENT ? "agent-de-vecteur" : null),
  poserArbitrage: ({ agent, question }) => ({ pose: true, agent, question: question ?? null }),
  // LES RETOURS NON RATTACHES (lot 5), injectes des leur declaration. La garde
  // ne les a vus qu'a la SECONDE tentative : le premier jet du handler ecrivait
  // « non branches » au pluriel, et l'assertion reconnait le littéral « non
  // branche sur ce serveur ». Une route declaree et non branchee etait donc
  // passee. Le littéral est un contrat entre le serveur et cette garde.
  listerRejets: () => ({ rejets: [], count: 0, par_motif: {}, hint: null }),

  // LES DEUX GESTES DE LA FICHE (lot D, 01/08), injectes des leur declaration.
  // L'assertion C3-cablage les a reclames a la seconde ou le manifeste a
  // grandi : une route declaree et non branchee rend 501, et un 501 ne se
  // distingue pas d'un geste casse quand on regarde de loin. Ce harnais dit
  // desormais « je vois » avant qu'on lui demande de juger.
  cloreOrdre: (order_id, note, { origine }) => ({ order_id, note, origine, clos: true }),
  rouvrirOrdre: (order_id, { origine }) => ({ order_id, origine, rouvert: true }),

  // ---------------------------------------------------------------------
  // LES TROIS DEPENDANCES QUI MANQUAIENT (01/08).
  //
  // Elles n'etaient pas injectees, donc `exige()` rendait 501 "geste non
  // branche" et les assertions C3-action tombaient. Le produit, lui, les
  // cable bien : mesure hors harnais le 01/08 sur un vrai superviseur, les
  // trois routes repondent (403 motive, 501 du handler, 400 parametre). Le
  // defaut etait dans l'instrument.
  //
  // UN INSTRUMENT AVEUGLE NE DIT PAS "JE NE VOIS PAS", il dit "ca ne repond
  // pas" - et c'est ce qui a failli faire ouvrir une chasse a un defaut
  // inexistant sur la seule surface dont Matteo dispose pendant 18 jours.
  //
  // LEVIER PAR DEPENDANCE, pas un seul global : trois proprietes, trois
  // leviers. Retirer une injection au hasard prouverait que le harnais reagit
  // a quelque chose ; trois leviers prouvent qu'il voit CHACUNE des trois.
  ...(sabotaged("harnais-sans-reclamer")
    ? {}
    : { reclamerAgir: ({ code }) => ({ ok: false, raison: `code refuse: ${code}` }) }),
  ...(sabotaged("harnais-sans-relance")
    ? {}
    : { relancerCanal: (canal, { origine }) => ({ ok: true, canal, origine }) }),
  ...(sabotaged("harnais-sans-sentinelle")
    ? {}
    : { lienSentinelle: () => "http://127.0.0.1:9/sentinelle?s=decor" }),

  // TROIS DE PLUS, trouvees par l'assertion C3-cablage a sa premiere execution
  // et pas par une relecture : le planning, le vocabulaire du confort et
  // l'etat des canaux etaient eux aussi non branches dans ce harnais. Elles ne
  // figuraient dans aucun rapport parce qu'aucune assertion ne les cherchait -
  // leurs routes sont a jeton de LECTURE, et la boucle de lecture se satisfait
  // d'un 501 (elle exclut 401 et 403, pas 501).
  //
  // C'est la demonstration de ce que la garantie de cablage apporte : elle a
  // trouve en un run ce que deux instructions successives n'avaient pas vu.
  listerOrdres: () => [],
  listerConfort: async () => ({ modeles: { mesure: true, liste: [] }, efforts: [], champs: [] }),
  listerCanaux: () => [],
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;

// -- trois jetons
const c1 = ouvrirAppairage(WS);
const lecteur = appairer(WS, { code: c1.code, appareil: { nom: "lecteur" } }).jeton;
const c2 = ouvrirAppairage(WS);
const acteur = appairer(WS, { code: c2.code, appareil: { nom: "acteur" } }).jeton;
accorderAgir(WS, listerAppareils(WS).find((a) => a.nom === "acteur").id);

/** joignable = du code a repondu. 404/405 = rien ici. */
async function sonder(jeton) {
  const joignables = [];
  for (const chemin of CHEMINS_SONDES) {
    for (const m of METHODES) {
      const r = await fetch(base + chemin, {
        method: m,
        headers: jeton ? { "x-roster-appareil": jeton } : {},
        ...(["POST", "PUT", "PATCH"].includes(m) ? { body: "{}" } : {}),
      });
      if (![404, 405].includes(r.status)) joignables.push({ chemin, m, status: r.status });
    }
  }
  return joignables;
}

{
  // --- sans jeton : SEULE la classe "aucun" repond autre chose que 401
  const sans = await sonder(null);
  const servis = sans.filter((x) => x.status < 400).map((x) => `${x.m} ${x.chemin}`);
  check(
    JSON.stringify(servis.sort()) ===
      JSON.stringify(SANS_JETON_ATTENDU.filter((c) => !c.startsWith("POST")).sort()),
    `C3-sans: sans jeton, seule la coquille et l'etat sont servis (${servis.length})`
  );
  // l'appairage est joignable et REFUSE un mauvais code : joignable != servi.
  const app = sans.find((x) => x.chemin === "/api/appairage" && x.m === "POST");
  check(
    app && app.status === 403,
    "C3-sans: POST /api/appairage est JOIGNABLE et refuse un mauvais code (403)"
  );
  // la garde masque l'existence : c'est une propriete, on l'affirme.
  const inex = sans.find((x) => x.chemin === "/inexistant" && x.m === "GET");
  check(
    inex && inex.status === 401,
    "C3-sans: un chemin inexistant repond 401 comme un chemin garde (la garde ne divulgue pas la carte)"
  );

  // --- jeton LECTURE : les lectures s'ouvrent, les actions restent fermees
  const lect = await sonder(lecteur);
  const actions = EXPOSE.filter((e) => e.jeton === "action");
  for (const e of actions) {
    const obs = lect.find((x) => x.chemin === e.chemin && x.m === e.methodes[0]);
    check(
      obs && obs.status === 403,
      `C3-lecture: "${e.methodes[0]} ${e.chemin}" refuse un jeton de LECTURE (403, pas 200)`
    );
  }
  const lectures = EXPOSE.filter((e) => e.jeton === "lecture");
  for (const e of lectures) {
    // LA METHODE VIENT DE LA ROUTE, pas d'une supposition (corrige le 01/08).
    // Cette ligne cherchait un GET pour toute route a jeton de lecture.
    // `/api/agir/reclamer` est declaree POST seulement - c'est la SEULE entree
    // dont le jeton est plus faible que son niveau, expose.mjs:224. Le GET
    // rendait 405, il etait filtre par `sonder`, et `obs` valait undefined :
    // le test cherchait la route par une methode qu'elle n'a pas, et rougissait
    // sur du code correct.
    //
    // On corrige la CORRESPONDANCE, pas la sonde : elargir `sonder` a toutes
    // les methodes aurait fait disparaitre le rouge sans rendre le test plus
    // juste, et aurait masque la prochaine route mal appariee.
    const obs = lect.find((x) => x.chemin === e.chemin && x.m === e.methodes[0]);
    // AUTORISE, pas "servi avec succes". Premier jet de cette assertion :
    // `status < 400`. Elle rougissait sur /api/projet et /api/asset, qui
    // repondent 400 "slug requis" - le handler s'est bien execute et a exige
    // son parametre. Confondre "le garde a laisse passer" avec "la reponse est
    // un succes" fait echouer le test sur du code correct, et surtout mesure
    // la mauvaise propriete : ce qu'on veut ici, c'est que la garde s'ouvre.
    check(
      obs && ![401, 403].includes(obs.status),
      `C3-lecture: "${e.chemin}" est AUTORISE a un jeton de lecture (${obs?.status})`
    );
  }

  // --- jeton ACTION : la surface complete, et rien de plus
  const act = await sonder(acteur);
  const joignablesAction = [...new Set(act.map((x) => `${x.m} ${x.chemin}`))];
  const declares = new Set(couplesDeclares());
  const horsManifeste = joignablesAction.filter((k) => {
    if (declares.has(k)) return false;
    // un 401/403/404 n'est pas une exposition ; seul ce qui REPOND compte
    const o = act.find((x) => `${x.m} ${x.chemin}` === k);
    return o.status < 400;
  });
  check(
    horsManifeste.length === 0,
    `C3-action: RIEN hors manifeste ne repond, meme au jeton le plus puissant (${horsManifeste.join(", ") || "aucun"})`
  );

  // les quatre gestes repondent vraiment
  for (const e of actions) {
    // MEME CORRECTION QU'AU-DESSUS, et le meme defaut : cette ligne cherchait
    // un POST pour toute route a jeton d'action. `/api/sentinelle/lien` est
    // declaree GET et HEAD (expose.mjs:200), donc `obs` valait undefined et
    // l'assertion tombait sur du code correct - le POST rendait 405, filtre
    // par `sonder`.
    //
    // Deux occurrences du meme motif dans le meme fichier : une methode
    // SUPPOSEE au lieu d'etre LUE sur la route. Elles n'ont pas ete trouvees
    // ensemble parce que chacune ne mord que sur l'unique route qui deroge -
    // c'est ce qui les avait laissees vivre.
    const obs = act.find((x) => x.chemin === e.chemin && x.m === e.methodes[0]);
    check(obs && obs.status < 500, `C3-action: "${e.methodes[0]} ${e.chemin}" repond au jeton d'action`);
  }

  // -------------------------------------------------------------------------
  // C3-CABLAGE - LA GARANTIE QUI REND LES AUTRES DURABLES
  //
  // Le defaut du 01/08 n'etait pas les trois handlers non injectes : c'etait
  // le MECANISME qui fait qu'on les oublie. Ce serveur de test recoit une
  // liste de dependances ecrite a la main, donc toute route ajoutee demain
  // arrive non branchee EN SILENCE - exactement comme les trois d'aujourd'hui,
  // et comme les deux icones avant elles.
  //
  // On n'asserte pas la liste des dependances : leurs noms ne sont pas
  // derivables du manifeste, et une seconde liste ecrite a la main serait la
  // meme dette deplacee d'un cran. On asserte l'EFFET, en utilisant le signal
  // que le produit emet deja : `exige()` rend un 501 dont le corps dit
  // `geste "..." non branche sur ce serveur`. Aucune route declaree ne doit
  // rendre cette phrase dans ce harnais.
  //
  // Ce que ca attrape et que rien d'autre n'attrapait : une route ajoutee au
  // manifeste sans dependance dans ce fichier. Elle rougit ici, tout de suite,
  // au lieu d'attendre qu'un humain se demande pourquoi une assertion tombe.
  // Preuve a sa premiere execution : elle a trouve /api/planning, /api/confort
  // et /api/canaux, que deux instructions successives avaient manquees.
  //
  // SA PORTEE EXACTE, parce qu'elle a une bordure et qu'il vaut mieux l'ecrire
  // que la decouvrir : elle ne voit que les routes dont l'absence de
  // dependance passe par `exige()`. `/api/sentinelle/lien` garde la sienne
  // lui-meme et rend un 501 DIFFERENT ("sentinelle non installee"), parce que
  // pour cette route l'absence est un etat de production legitime et non une
  // erreur de cablage. Les deux 501 ne veulent pas dire la meme chose et ne
  // doivent pas etre confondus. Cette route est donc couverte par C3-action,
  // pas ici - verifie : le levier harnais-sans-sentinelle fait rougir C3-action
  // et laisse celle-ci verte.
  {
    const nonBranchees = [];
    for (const e of EXPOSE) {
      const m = e.methodes[0];
      // LA CLASSE « agent » PRESENTE SON SECRET, sinon elle repond 401 avant
      // d'atteindre son handler et ECHAPPE A CE CONTROLE. C'est arrive le 03/08
      // a la seconde ou la classe est nee : la route etait declaree, non
      // branchee, et cette assertion ne la voyait plus. Une classe neuve qui
      // sort du champ d'une garde la retrecit sans que personne le decide.
      const enTetes =
        e.jeton === "agent"
          ? { "x-berlioz-agent": SECRET_AGENT }
          : { "x-roster-appareil": acteur };
      const r = await fetch(base + e.chemin, {
        method: m,
        headers: enTetes,
        ...(["POST", "PUT", "PATCH"].includes(m) ? { body: "{}" } : {}),
      });
      if (r.status !== 501) continue;
      const corps = await r.text();
      if (corps.includes("non branche sur ce serveur")) nonBranchees.push(`${m} ${e.chemin}`);
    }
    check(
      nonBranchees.length === 0,
      `C3-cablage: toute route declaree a sa dependance injectee dans ce harnais (${nonBranchees.join(", ") || "aucune manquante"})`
    );
  }

  // traversee de repertoire : aucune prise
  const trav = act.find((x) => x.chemin === "/../../etc/passwd");
  check(!trav || trav.status >= 400, "C3-action: aucune traversee de repertoire");
}

// ---------------------------------------------------------------------------
// C4 - ORIGINE IMPOSEE PAR LE TRANSPORT
// ---------------------------------------------------------------------------
{
  const idActeur = listerAppareils(WS).find((a) => a.nom === "acteur").id;
  const r = await fetch(`${base}/api/agent/eteindre`, {
    method: "POST",
    headers: { "x-roster-appareil": acteur },
    // l'appelant TENTE de se declarer bureau
    body: JSON.stringify({ agent: "a", origine: "bureau" }),
  }).then((x) => x.json());
  check(
    r.origine === `mobile:${idActeur}`,
    `C4: l'origine est imposee par le transport, pas declaree (${r.origine})`
  );
  check(
    r.origine !== "bureau",
    "C4: un appelant ne peut pas se faire passer pour le bureau"
  );
}

// ---------------------------------------------------------------------------
// C5 - CHAMP INCONNU REFUSE, ET LE REFUS SE VOIT
// ---------------------------------------------------------------------------
{
  check(classeDuChamp("allowed_tools") === "droits", "C5: allowed_tools est un DROIT");
  check(classeDuChamp("model") === "confort", "C5: model est du confort");
  check(
    classeDuChamp("champ_invente_demain") === "droits",
    "C5: un champ inconnu vaut DROITS par defaut (deny-by-default)"
  );

  // LE DEFAUT DU 22/07, verrouille ici.
  //
  // Le deny-by-default classe l'inconnu en "droits". Un premier jet en
  // deduisait qu'il pouvait donc etre ecrit par le verbe de DROITS - et le
  // bureau se retrouvait a graver n'importe quel champ dans agent.json, alors
  // que l'ancien code l'ignorait. Le defaut sur en ROUTAGE etait devenu un
  // laissez-passer en ECRITURE. On verifie les deux verbes, pas seulement
  // celui du telephone.
  for (const verbe of ["confort", "droits"]) {
    const { retenus, refuses } = trierChamps({ champ_invente_demain: 1 }, verbe);
    check(
      Object.keys(retenus).length === 0,
      `C5: le verbe "${verbe}" n'ecrit AUCUN champ inconnu`
    );
    check(
      refuses[0]?.connu === false && Boolean(refuses[0]?.raison),
      `C5: le verbe "${verbe}" refuse l'inconnu avec motif`
    );
  }

  const r = await fetch(`${base}/api/agent/confort`, {
    method: "POST",
    headers: { "x-roster-appareil": acteur },
    body: JSON.stringify({ agent: "a", model: "opus", allowed_tools: ["Bash"], zzz: 1 }),
  });
  const corps = await r.json();
  check(r.status === 400, "C5: une charge portant un droit ou un inconnu ECHOUE (400)");
  check(
    corps.refuses?.some((x) => x.champ === "allowed_tools"),
    "C5: allowed_tools est refuse NOMMEMENT depuis le mobile"
  );
  check(
    corps.refuses?.some((x) => x.champ === "zzz" && x.connu === false),
    "C5: le champ inconnu est refuse et signale comme inconnu"
  );
  check(
    corps.refuses?.every((x) => Boolean(x.raison?.trim())),
    "C5: chaque refus porte une RAISON - on distingue refuse de ignore"
  );
  // TOUT OU RIEN, et la dependance n'est meme pas appelee.
  //
  // La route filtre ELLE-MEME depuis le 22/07 : un bout-en-bout a montre que
  // la propriete "cette route n'ecrit que du confort" reposait entierement sur
  // le cablage - une doublure permissive suffisait a ecrire `allowed_tools`
  // par une route nommee "confort". Une route dont la garantie est portee par
  // son appelant ne garantit rien.
  //
  // Consequence : une charge mixte est refusee EN ENTIER. Ecrire la moitie
  // d'une demande en taisant le reste est precisement ce qu'on reproche au
  // silence sur champ inconnu.
  check(
    dernierConfort === null,
    "C5: sur charge mixte, la dependance n'est meme pas appelee (refus tout ou rien)"
  );
  const propre = await fetch(`${base}/api/agent/confort`, {
    method: "POST",
    headers: { "x-roster-appareil": acteur },
    body: JSON.stringify({ agent: "a", model: "opus" }),
  });
  check(propre.status === 200, "C5: une charge de confort pur est acceptee");
  check(
    dernierConfort?.retenus?.model === "opus" && !("allowed_tools" in (dernierConfort?.retenus ?? {})),
    "C5: seul le confort atteint l'ecriture"
  );
}

// ---------------------------------------------------------------------------
// C6 - SECOND NIVEAU : deux declencheurs de liberation
// ---------------------------------------------------------------------------
{
  const id = listerAppareils(WS).find((a) => a.nom === "acteur").id;
  check(Boolean(appareilPeutAgir(WS, acteur)), "C6: l'appareil autorise peut agir");
  check(appareilPeutAgir(WS, lecteur) === null, "C6: un jeton de lecture ne peut PAS agir");

  // expiration
  accorderAgir(WS, id, { duree: 1000 });
  check(
    appareilPeutAgir(WS, acteur, { maintenant: Date.now() + 5000 }) === null,
    "C6: le droit d'agir EXPIRE tout seul"
  );
  // revocation
  accorderAgir(WS, id);
  retirerAgir(WS, id);
  check(appareilPeutAgir(WS, acteur) === null, "C6: le droit d'agir se RETIRE depuis le poste");
  check(
    Boolean(appareilPeutAgir(WS, acteur) === null) && Boolean(listerAppareils(WS).find((a) => a.id === id)),
    "C6: retirer le droit d'AGIR ne desappaire pas - l'appareil continue de LIRE"
  );
}

await new Promise((r) => srv.close(r));
fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nMOB-CLOTURE : PASS (declaratif + litteral + comportemental sur 3 niveaux)"
    : `\nMOB-CLOTURE : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
