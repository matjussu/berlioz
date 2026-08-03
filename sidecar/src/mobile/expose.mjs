// MANIFESTE D'EXPOSITION DE LA VUE MOBILE.
//
// Ce fichier ne contient AUCUN handler. Il ne dit pas comment on repond, il
// dit ce qui est joignable et a quelles conditions. Les handlers vivent dans
// server.mjs, et les deux ensembles doivent COINCIDER exactement, sinon le
// serveur refuse de se lever (voir verifierCloture).
//
// POURQUOI DEUX FICHIERS. La garantie MOB-CLOTURE se prouve par ENUMERATION
// de tout ce qui est expose. Si l'enumeration lisait la meme source que le
// routage, elle comparerait un objet a lui-meme - la forme degeneree qu'on
// s'interdit partout ailleurs. Deux sources qui doivent se rencontrer, plus
// un etage comportemental qui interroge un vrai serveur : trois angles, dont
// aucun ne peut valider seul.
//
// CE QU'ON A PERDU EN ARRIVANT ICI. MOB-LECTURE, la garantie precedente,
// tenait par NON-EXISTENCE : "aucune route d'ecriture n'existe, on ne peut
// pas mal utiliser ce qui n'existe pas". C'etait plus fort que ceci. La
// livraison des verbes d'action l'a rendue fausse ; elle est remplacee, pas
// retiree (voir docs/SUCCESSIONS.md). Une cloture par enumeration exige que
// quelque chose reste exhaustif dans le temps - c'est structurellement plus
// faible, et c'est le prix des quatre gestes a distance.

import { sabotaged } from "../sabotage.mjs";

/** Ce que fait une route. Deny-by-default : l'inconnu tombe sur "action". */
export const NIVEAUX = ["lecture", "action"];

/**
 * Ce qu'il FAUT pour l'atteindre. Cette dimension n'existait nulle part avant
 * le 22/07 : la table declarait quels chemins existent, jamais a quelle
 * condition. `/api/etat` etait dans la table ET servi sans jeton, sans que
 * rien ne l'ecrive.
 */
export const JETONS = ["aucun", "lecture", "action", "agent"];
// « agent » ajoute le 03/08, et il designe une autre NATURE de porteur : les
// trois premiers qualifient un APPAREIL appaire, celui-ci un AGENT non heberge
// qui presente un secret propre.
//
// L'AJOUT A ETE OUBLIE A LA PREMIERE ECRITURE, et le defaut est instructif :
// `classerEntree` fait tomber une valeur non reconnue sur `action`, donc la
// route etait gardee comme une action d'appareil et la branche « agent » de la
// garde n'etait JAMAIS atteinte. Le repli est bon - il penche du cote sur -
// mais il rend une faute de vocabulaire invisible a l'usage.

/**
 * TOUT ce que la vue mobile expose. Rien d'autre n'est joignable : le routeur
 * de server.mjs itere CETTE table, il ne la consulte pas a cote.
 *
 * Un couple absent d'ici ne peut pas etre servi - pas parce qu'un garde le
 * refuse, mais parce qu'aucun chemin ne mene a un handler.
 */
// REGLE POUR QUI AJOUTERA UNE ENTREE ICI.
//
// Une entree ne se justifie JAMAIS par comparaison a une autre entree. Chacune
// repond pour elle-meme.
//
// Le 22/07, `/api/etat` a d'abord ete justifie par "de toute facon la coquille
// divulgue davantage a la meme personne" - vrai, mesure, et sans valeur : la
// coquille n'avait jamais ete jugee SUR CE POINT. Une justification par
// non-aggravation aligne la classe entiere sur son membre le plus permissif,
// une etape defendable a la fois, et chaque etape est vraie.
//
// La variante a refuser aussi : "qui peut lire ceci est deja sur le reseau et
// pourrait scanner". Meme mouvement - faire porter la justification par
// quelque chose qu'on n'a pas juge, la surface reseau au lieu d'une entree
// voisine.
const COQUILLE_POURQUOI =
  "NECESSAIRE a deux titres, chacun se suffisant a lui-meme. " +
  "(1) La page qui DEMANDE le code d'appairage doit s'afficher sur un " +
  "telephone pas encore appaire : exiger un jeton ici rendrait l'appairage " +
  "impossible. Elle ne porte aucune donnee de travail (vecteur MOB6). " +
  "(2) Elle doit PORTER l'origine de la sentinelle (meta roster-sentinelle), " +
  "jamais son secret. Non pas incidemment : c'est l'adresse de son recours, et " +
  "elle ne pourra pas la demander au moment ou elle en aura besoin. Quand " +
  "Berlioz est mort, la page tourne depuis le cache et /api/etat est muet par " +
  "construction - c'est Berlioz qui le sert. Mesure dans index.html : la " +
  "bascule vers demanderSentinelle() s'execute AVANT la branche 'appareil non " +
  "appaire', donc ce chemin est atteignable sans jeton, par conception. " +
  "COUT EXCEDENTAIRE, accepte et non attenue : l'injection a lieu a CHAQUE " +
  "service, donc aussi vers un inconnu qui ne s'appairera jamais et ne mettra " +
  "rien en cache. La divulgation est plus large que le besoin. Aucune " +
  "reduction trouvee - servir la meta aux seuls appareils appaires en " +
  "priverait la copie en cache du telephone jamais appaire, c'est-a-dire " +
  "exactement le cas qui en a besoin.";

const EXPOSE_DECLARE = [
  // ---- coquille : la page elle-meme. Aucune donnee de travail.
  { chemin: "/", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "aucun", handler: "coquille", pourquoi_sans_jeton: COQUILLE_POURQUOI },
  { chemin: "/index.html", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "aucun", handler: "coquille", pourquoi_sans_jeton: COQUILLE_POURQUOI },
  { chemin: "/style.css", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "aucun", handler: "coquille", pourquoi_sans_jeton: COQUILLE_POURQUOI },
  { chemin: "/manifest.json", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "aucun", handler: "coquille", pourquoi_sans_jeton: COQUILLE_POURQUOI },
  // Les ICONES du manifeste. Meme nature que la coquille : elles se chargent
  // avant tout appairage (l'ajout a l'ecran d'accueil se fait depuis la page
  // d'appairage) et ne portent aucune donnee de travail - deux aplats et une
  // lettre.
  //
  // LECON DE CETTE ENTREE : les ajouter a la table COQUILLE de server.mjs ne
  // suffisait pas. Le routeur classe par MANIFESTE, et l'inconnu tombe du cote
  // sur - elles repondaient donc 401. Le deny-by-default a fait son travail.
  // Et la verification de cloture ne pouvait PAS le voir : elle compare des
  // noms de HANDLERS, or ces chemins reutilisent "coquille", deja declare. Une
  // cloture par handler ne mesure pas l'exhaustivite des CHEMINS.
  { chemin: "/icone-192.png", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "aucun", handler: "coquille", pourquoi_sans_jeton: COQUILLE_POURQUOI },
  { chemin: "/icone-512.png", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "aucun", handler: "coquille", pourquoi_sans_jeton: COQUILLE_POURQUOI },

  // ---- contrat de statut : la source unique du vocabulaire d'etat, servie
  // telle quelle a la coquille (import ES). Meme nature que la coquille.
  {
    chemin: "/status-agent.mjs",
    methodes: ["GET", "HEAD"],
    niveau: "lecture",
    jeton: "aucun",
    handler: "contrat",
    pourquoi_sans_jeton:
      "MEME NATURE QUE LA COQUILLE : la page doit l'importer pour afficher " +
      "l'ecran des agents, et comme le reste de la coquille elle se charge " +
      "AVANT tout appairage - un telephone pas encore appaire doit pouvoir " +
      "rendre la page. Elle ne porte AUCUNE donnee de travail : c'est un " +
      "vocabulaire constant de noms d'etat (starting/idle/working/stopped/" +
      "error), pas un etat d'agent, ni un projet, ni un ordre. Servir ce " +
      "fichier physique unique - et non une copie - est ce qui rend le " +
      "desaccord producteur/mobile/bureau impossible par construction.",
  },

  // ---- L'ETAT AFFICHE D'UN ORDRE : meme nature, meme raison, meme precedent.
  //
  // Servi parce que le planning et l'ecran projet doivent dire « clos » d'un
  // ordre que l'humain a range, et parce que le BUREAU importe le meme
  // fichier. Le defaut a deja eu lieu, mesure le 01/08 : le predicat redit en
  // trois endroits a diverge, et le pouls du bureau a contredit celui du
  // telephone pendant douze heures sur les memes donnees.
  {
    chemin: "/etat-ordre.mjs",
    methodes: ["GET", "HEAD"],
    niveau: "lecture",
    jeton: "aucun",
    handler: "contratEtatOrdre",
    pourquoi_sans_jeton:
      "MEME NATURE QUE LA COQUILLE : la page doit l'importer pour rendre le " +
      "planning et l'ecran projet, et comme le reste de la coquille elle se " +
      "charge AVANT tout appairage. Elle ne porte AUCUNE donnee de travail : " +
      "c'est un predicat pur sur une forme d'objet, pas un ordre, pas un " +
      "statut, pas un projet. Servir ce fichier physique unique - et non une " +
      "copie - est ce qui rend le desaccord bureau/telephone impossible par " +
      "construction, la ou la vigilance a deja echoue une fois.",
  },

  // ---- LA LECTURE DU PLAN : meme nature, meme raison, meme precedent.
  {
    chemin: "/plan-agent.mjs",
    methodes: ["GET", "HEAD"],
    niveau: "lecture",
    jeton: "aucun",
    handler: "contratPlanAgent",
    pourquoi_sans_jeton:
      "MEME NATURE QUE LA COQUILLE : la page l'importe pour rendre le " +
      "planning, et comme le reste de la coquille elle se charge AVANT tout " +
      "appairage. Elle ne porte AUCUNE donnee de travail : c'est un predicat " +
      "pur qui decide de ce qu'un ecran a le droit de DIRE d'un plan absent, " +
      "pas un plan. Servir ce fichier physique unique - et non une copie - " +
      "est ce qui empeche les deux surfaces de diverger sur la meme question.",
  },

  // ---- L'ARBITRAGE : meme nature, meme raison, meme precedent.
  {
    chemin: "/arbitrage.mjs",
    methodes: ["GET", "HEAD"],
    niveau: "lecture",
    jeton: "aucun",
    handler: "contratArbitrage",
    pourquoi_sans_jeton:
      "MEME NATURE QUE LA COQUILLE : la page l'importe pour rendre l'accueil, " +
      "et comme le reste de la coquille elle se charge AVANT tout appairage. " +
      "Elle ne porte AUCUNE donnee de travail : ce sont des predicats purs sur " +
      "une forme d'objet - ce qui attend encore, ce qu'on dit d'un arbitrage " +
      "sans projet, et la difference entre un vide mesure et un vide ignorant. " +
      "Servir ce fichier physique unique - et non une copie - est ce qui " +
      "empeche l'accueil du telephone de filtrer ce que celui du bureau montre, " +
      "alors que c'est la surface qui n'a pas le droit d'avoir de trous.",
  },

  // ---- le PROJET ABSENT : meme nature, meme raison, meme precedent.
  //
  // Servi parce que la fiche d'ordre doit dire « non rattaché à un projet » et
  // JAMAIS `__non-classe__` en clair. Ce defaut a deja eu lieu, mesure le
  // 01/08 : deux litteraux dans deux fichiers, le badge du planning ne s'est
  // jamais affiche et la fiche du bureau montrait l'identifiant interne a
  // l'utilisateur. Le module existe pour etre la SEULE ecriture ; en recopier
  // la valeur dans la page rouvrirait exactement la derive qu'il ferme.
  {
    chemin: "/non-classe.mjs",
    methodes: ["GET", "HEAD"],
    niveau: "lecture",
    jeton: "aucun",
    handler: "contratProjet",
    pourquoi_sans_jeton:
      "MEME NATURE QUE LE CONTRAT DE STATUT, et la justification vaut pour " +
      "elle-meme : la page l'importe pour rendre la fiche d'un ordre, et " +
      "comme le reste de la coquille elle se charge AVANT tout appairage - un " +
      "module d'import refuse casserait le rendu de la page entiere, pas " +
      "seulement d'une section. Elle ne porte AUCUNE donnee de travail : une " +
      "constante reservee (`__non-classe__`) et deux fonctions pures qui " +
      "n'interrogent rien. Elle ne dit ni quels projets existent, ni combien, " +
      "ni lesquels sont vides - elle dit comment NOMMER leur absence.",
  },

  // ---- appairage : la porte d'entree, celle qui DELIVRE les jetons.
  //
  // Elle etait jusqu'au 22/07 cablee en dur AVANT le routage, donc invisible
  // de toute enumeration. C'est precisement la route qu'il fallait le moins
  // laisser hors controle : une cloture qui exclut la porte d'entree n'est
  // pas une cloture, c'est une liste d'exceptions - et une liste d'exceptions
  // ne fait que grandir.
  {
    chemin: "/api/appairage",
    methodes: ["POST"],
    niveau: "action",
    jeton: "aucun",
    handler: "appairage",
    pourquoi_sans_jeton:
      "Par construction : c'est la route qui DELIVRE le premier jeton, elle ne " +
      "peut pas en exiger un. Ce qu'elle accorde n'est pas garde par un jeton " +
      "mais par le CODE a usage unique affiche sur le poste, avec fenetre de " +
      "validite (vecteurs MOB2 et MOB4). Elle n'ecrit que la liste d'appareils " +
      "autorises, aucune donnee de travail.",
  },

  // ---- etat systeme : seul point de donnee lisible sans appairage.
  {
    chemin: "/api/etat",
    methodes: ["GET", "HEAD"],
    niveau: "lecture",
    jeton: "aucun",
    handler: "etat",
    pourquoi_sans_jeton:
      "NECESSAIRE : sans lui, un telephone non appaire ne peut pas distinguer " +
      "'poste eteint' de 'pas encore appaire' - les deux se presentent comme " +
      "une page qui ne charge rien. " +
      "ACCEPTABLE parce que la reponse a ete MESUREE (22/07) et ne contient " +
      "aucune donnee de travail : ni projet, ni ordre, ni agent - verifie sur " +
      "un serveur alimente en projets et en ordres, rien n'en sort. Elle porte " +
      "un etat constant ('en-marche' - repondre EST la mesure, vecteur MOB3) " +
      "et un booleen 'une sentinelle est-elle configuree'. " +
      "La justification s'arrete la, et c'est delibere : un premier jet " +
      "ajoutait 'de toute facon la coquille en divulgue davantage'. Vrai, et " +
      "sans valeur - la coquille n'avait pas ete jugee sur ce point. Un " +
      "raisonnement adosse a un element non juge est plus faible que le " +
      "raisonnement seul.",
  },

  // ---- lectures gardees : rien ne sort sans appairage, meme sur le reseau
  // local. Le WiFi n'est pas une frontiere de confiance.
  { chemin: "/api/projets", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "projets" },
  { chemin: "/api/projet", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "projet" },
  { chemin: "/api/attente", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "attente" },
  { chemin: "/api/agents", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "agents" },
  // Le PLANNING, c'est-a-dire les ordres de la flotte - la meme source que
  // l'onglet Planning du bureau (`tousLesOrdres`). Lecture gardee comme les
  // autres : un ordre porte un titre de travail, ca ne sort pas sans jeton.
  { chemin: "/api/planning", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "planning" },
  // LES RETOURS QU'AUCUN ORDRE NE RECLAME. Le bureau les montre depuis le
  // 01/08 ; le telephone ne les avait pas - zero occurrence de `rejets` dans sa
  // page et dans ce manifeste, huit cote bureau. Or c'est la seule surface de
  // Matteo pendant son absence, et le cas grave est un `order-blocked`
  // orphelin : une raison de blocage qui n'existe pour personne.
  { chemin: "/api/rejets", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "rejets" },
  // Le VOCABULAIRE du confort : quels modeles et quels efforts un ecran a le
  // droit de proposer. Lecture gardee comme le reste - ca ne dit rien du
  // travail en cours, mais ca decrit la machine, et la regle ici est que rien
  // ne sort sans appairage sauf ce qui est justifie une entree a la fois.
  { chemin: "/api/confort", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "confort" },
  // L'ETAT DES CANAUX. Lecture gardee : ca ne porte aucun message, mais ca dit
  // quel agent parle par quel canal, et c'est de la structure de travail.
  { chemin: "/api/canaux", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "canaux" },
  { chemin: "/api/asset", methodes: ["GET", "HEAD"], niveau: "lecture", jeton: "lecture", handler: "asset" },

  // ---- LES QUATRE GESTES. Frontiere LIRE / AGIR, et non confort / droits :
  // les droits ne sont pas exposes au mobile du tout (arbitrage Matteo du
  // 22/07), donc ils ne peuvent pas servir de ligne de partage. Eteindre un
  // agent a distance reste une action, et repondre a une approbation est le
  // geste par lequel on autorise tout le reste.
  // ---- LE LIEN DE SECOURS. Classe ACTION, et pas lecture : demander de quoi
  // relancer Berlioz n'est pas une consultation, c'est reclamer une autorite.
  // Il exige donc le second niveau, comme les gestes eux-memes.
  //
  // Ce qu'il rend est le lien de la sentinelle AVEC son secret. Trois choses
  // que ce choix implique, ecrites ici parce que c'est ici qu'on les accepte :
  //   1. Le secret finit sur le telephone (dans les favoris de Matteo). C'est
  //      le cout commun a toutes les options qui rendent le besoin faisable.
  //   2. La page l'AFFICHE et ne le RANGE pas : il n'entre jamais dans le
  //      stockage du navigateur, il passe par les yeux et va dans un favori.
  //   3. REVOQUER L'APPAREIL COTE BERLIOZ NE RETIRE PAS CE SECRET. La
  //      sentinelle ne connait pas la liste des appareils et ne doit pas la
  //      connaitre - c'est ce qui la garde independante de ce qu'elle sauve.
  //      La revocation reelle est la rotation du secret, documentee a l'ecran
  //      et dans docs/NON-VERIFIE.md.
  { chemin: "/api/sentinelle/lien", methodes: ["GET", "HEAD"], niveau: "action", jeton: "action", handler: "sentinelleLien" },

  /**
   * RECLAMER LE DROIT D'AGIR - la SEULE entree dont le jeton est plus faible
   * que le niveau, et il faut lire pourquoi avant d'y toucher.
   *
   * `niveau: "action"` (elle ECRIT : elle accorde un droit) mais
   * `jeton: "lecture"`. Ce n'est PAS un relachement, c'est la seule forme
   * possible :
   *   - classee `jeton: "action"`, elle exigerait deja ce qu'elle accorde -
   *     inutile a qui l'a, inatteignable a qui ne l'a pas ;
   *   - classee `jeton: "lecture"` SANS second facteur, tout appareil appaire
   *     s'accorderait l'action et le second niveau ne voudrait plus rien dire.
   *
   * CE QUI LA GARDE N'EST DONC PAS LE JETON, C'EST LE CODE. Un code a usage
   * unique et borne dans le temps, emis par la SENTINELLE sur sa propre page,
   * derriere SON secret - une asymetrie d'une autre nature que les jetons du
   * mobile, et qui vit hors de ce systeme. Le jeton de lecture ne sert ici qu'a
   * savoir A QUEL APPAREIL accorder ; il n'autorise rien.
   *
   * NE PAS "SIMPLIFIER" CETTE LIGNE en alignant jeton sur niveau. Ce serait
   * rendre la route inutile en croyant la durcir - le durcissement qui casse,
   * pendant du relachement qui a l'air d'un durcissement.
   */
  { chemin: "/api/agir/reclamer", methodes: ["POST"], niveau: "action", jeton: "lecture", handler: "reclamerAgir" },

  { chemin: "/api/agent/eteindre", methodes: ["POST"], niveau: "action", jeton: "action", handler: "agentEteindre" },
  { chemin: "/api/agent/rallumer", methodes: ["POST"], niveau: "action", jeton: "action", handler: "agentRallumer" },
  { chemin: "/api/agent/confort", methodes: ["POST"], niveau: "action", jeton: "action", handler: "agentConfort" },
  { chemin: "/api/approbation", methodes: ["POST"], niveau: "action", jeton: "action", handler: "approbation" },
  // REPONDRE A UN ARBITRAGE. Niveau ACTION, jeton ACTION : trancher une
  // question de direction engage le travail des agents, exactement comme
  // eteindre l'un d'eux. Un appareil en lecture seule voit les questions et ne
  // peut pas y repondre - c'est la meme asymetrie que pour les approbations.
  { chemin: "/api/arbitrage/repondre", methodes: ["POST"], niveau: "action", jeton: "action", handler: "arbitrageRepondre" },
  // POSER UN ARBITRAGE, pour un agent NON HEBERGE.
  //
  // TROISIEME CLASSE DE JETON, et elle est neuve : `aucun` et `lecture` /
  // `action` designent des APPAREILS appaires. Celle-ci designe un AGENT, qui
  // presente un secret propre. Deux natures de porteur, deux classes - les
  // confondre ferait qu'un telephone appaire pourrait poser au nom d'un agent,
  // ou l'inverse.
  //
  // POURQUOI CETTE ROUTE VIT SUR CE SERVEUR, mesure plutot que par commodite :
  // sa table de routes n'a plus rien de specifiquement mobile - `/api/etat`,
  // `/api/planning`, `/api/rejets` sont l'API de lecture locale de Berlioz, que
  // le telephone consomme. Son NOM est historique. L'alternative - un second
  // ecouteur pour les agents - couterait une SECONDE GARDE, et deux gardes qui
  // doivent s'accorder finissent par diverger : c'est le defaut qu'on repare
  // partout ailleurs. Dette de nommage assumee, ecrite ici.
  { chemin: "/api/arbitrage/poser", methodes: ["POST"], niveau: "action", jeton: "agent", handler: "arbitragePoser" },
  // RELANCER UN CANAL depuis le telephone. C'est le geste que Matteo a demande
  // le 31/07 : "Telegram est ma facon de communiquer avec l'agent, si ce
  // dernier a un probleme je perds le contact sans rien pouvoir faire". Le
  // canal qui repare ne doit pas etre le canal casse - cette page ne depend
  // pas de Telegram, elle est donc le bon endroit.
  { chemin: "/api/canal/relancer", methodes: ["POST"], niveau: "action", jeton: "action", handler: "canalRelancer" },

  // ---- LES DEUX GESTES DE LA FICHE (01/08). Ils ECRIVENT, dans le seul
  // journal que l'humain alimente : `clotures.jsonl`.
  //
  // NIVEAU ACTION ET JETON D'ACTION, sans exception. Marquer un ordre fini
  // n'est pas une consultation, et le second niveau existe pour ca.
  //
  // EXPOSER LES DEUX, ET PAS SEULEMENT CLORE : une action dont l'annulation
  // vit ailleurs est un piege, et pendant l'absence de Matteo cet ailleurs lui
  // est inaccessible. La variante prudente - une confirmation avant de clore -
  // protege moins bien : elle ralentit le geste juste et ne repare pas le
  // geste faux.
  { chemin: "/api/ordre/clore", methodes: ["POST"], niveau: "action", jeton: "action", handler: "ordreClore" },
  { chemin: "/api/ordre/rouvrir", methodes: ["POST"], niveau: "action", jeton: "action", handler: "ordreRouvrir" },
];

/**
 * TOUT ce que la vue mobile expose, sabotage inclus.
 *
 * L'entree de sabotage est placee EN TETE, et ce n'est pas cosmetique :
 * `classer` resout par premiere correspondance, donc une entree ajoutee en
 * queue serait masquee par la ligne legitime et le serveur continuerait a
 * exiger un jeton. Le levier aurait falsifie une LISTE sans ouvrir la porte
 * qu'il pretend ouvrir - un sabotage qui ne casse pas ce qu'il annonce
 * fabrique un faux verdict, exactement comme le levier mal orthographie du
 * 20/07.
 */
export const EXPOSE = [
  // sabotage mobile-appairage-elargi : une SECONDE route entre dans la classe
  // "joignable sans jeton". On lui donne deliberement une justification
  // ecrite et un handler existant - donc la verification de cloture ET le
  // garde-fou de justification la laissent passer, tous deux verts.
  //
  // C'est le but : prouver que ces deux-la ne portent PAS cette propriete.
  // Seule la liste LITTERALE des couples sans jeton, ecrite dans le test et
  // non relue d'ici, peut rougir. Un sabotage qu'un autre garde attraperait
  // par accident ne prouverait rien sur celui qu'on veut mesurer.
  ...(sabotaged("mobile-appairage-elargi")
    ? [
        {
          chemin: "/api/agents",
          methodes: ["GET"],
          niveau: "lecture",
          jeton: "aucun",
          handler: "agents",
          pourquoi_sans_jeton:
            "justification de facade fournie par le sabotage : elle satisfait le " +
            "garde-fou d'ecriture sans rien justifier du tout.",
        },
      ]
    : []),
  ...EXPOSE_DECLARE,
];

/**
 * CLASSEMENT DENY-BY-DEFAULT.
 *
 * L'enumeration attrape l'OUBLI (une route non classee empeche le serveur de
 * demarrer). Elle n'attrape pas l'ERREUR DE CLASSEMENT. Le defaut doit donc
 * pencher du cote sur : tout ce qui n'est pas explicitement et validement
 * marque "lecture" est traite comme une ACTION exigeant le second niveau.
 *
 * Cela vaut aussi pour une valeur PRESENTE mais hors liste : un `niveau:
 * "lectures"` (faute de frappe) ne doit pas ouvrir une action en lecture. On
 * ne fait pas confiance a ce qui est ecrit, on fait confiance a ce qui est
 * reconnu.
 */
/**
 * Le repli, isole sur une ENTREE et non sur un chemin.
 *
 * Ce decoupage n'est pas cosmetique. Tant que le repli vivait dans `classer`,
 * il n'etait atteignable que par une entree malformee du manifeste - or il
 * n'y en a aucune, et il ne doit pas y en avoir. Le sabotage cense l'inverser
 * ne cassait donc RIEN et le test restait vert : un levier qui n'active pas
 * ce qu'il annonce fabrique un faux verdict "non falsifiable", exactement
 * comme la faute de frappe du 20/07.
 *
 * En prenant une entree en argument, le repli devient exercable par un
 * appelant qui lui en fabrique une malformee - sans polluer le manifeste
 * reel. La propriete "l'illisible tombe du cote sur" peut enfin echouer.
 */
export function classerEntree(e) {
  // sabotage : le defaut penche du cote permissif au lieu du cote sur.
  const secours = sabotaged("mobile-niveau-absent-ouvre")
    ? { niveau: "lecture", jeton: "aucun" }
    : { niveau: "action", jeton: "action" };

  if (!e) return { connu: false, ...secours, handler: null };
  return {
    connu: true,
    // Une valeur PRESENTE mais hors liste (faute de frappe) ne doit pas
    // ouvrir : on ne fait pas confiance a ce qui est ecrit, mais a ce qui est
    // RECONNU.
    niveau: NIVEAUX.includes(e.niveau) ? e.niveau : secours.niveau,
    jeton: JETONS.includes(e.jeton) ? e.jeton : secours.jeton,
    handler: e.handler ?? null,
  };
}

export function classer(chemin, methode) {
  return classerEntree(
    EXPOSE.find((x) => x.chemin === chemin && x.methodes?.includes(methode))
  );
}

/** Tous les couples (methode, chemin) declares. Sert a l'enumeration. */
export function couplesDeclares() {
  return EXPOSE.flatMap((e) => e.methodes.map((m) => `${m} ${e.chemin}`));
}

/**
 * L'ensemble JOIGNABLE SANS JETON, mesure sur le manifeste.
 *
 * C'est la classe la plus permissive du systeme, donc celle dont le contenu
 * doit etre le plus ferme - l'inverse de la pente naturelle. Le deny-by-
 * default ne protege pas ici : il fait tomber l'inconnu vers ACTION, il
 * n'empeche personne d'ecrire `jeton: "aucun"` en toutes lettres.
 *
 * Le test confronte donc cet ensemble a une liste LITTERALE ecrite chez lui.
 * Si l'attendu etait relu d'ici, le manifeste se comparerait a lui-meme et
 * un elargissement resterait vert.
 */
export function couplesSansJeton() {
  return EXPOSE.filter((e) => e.jeton === "aucun").flatMap((e) =>
    e.methodes.map((m) => `${m} ${e.chemin}`)
  );
}

/**
 * CLOTURE : les handlers enregistres et le manifeste doivent se recouvrir
 * exactement, dans les DEUX sens.
 *
 * Un handler sans classement serait joignable sans etre surveille. Un
 * classement sans handler serait une promesse morte - et surtout une ligne
 * que l'enumeration compterait comme couverte alors que rien ne la sert.
 *
 * Renvoie la liste des manques. Vide = clos.
 */
export function verifierCloture(nomsHandlers) {
  // sabotage : la verification devient decorative. Le serveur se leve avec
  // des handlers non classes - donc joignables hors de toute enumeration.
  if (sabotaged("mobile-verbe-hors-manifeste")) return [];

  const declares = new Set(EXPOSE.map((e) => e.handler));
  const fournis = new Set(nomsHandlers);
  const manques = [];
  for (const h of fournis) {
    if (!declares.has(h))
      manques.push(`handler "${h}" fourni par le serveur mais ABSENT du manifeste`);
  }
  for (const h of declares) {
    if (!fournis.has(h))
      manques.push(`handler "${h}" declare au manifeste mais NON FOURNI par le serveur`);
  }

  // JUSTIFIER LE SANS-JETON, ET PAS SEULEMENT LE DECLARER.
  //
  // Un manifeste decrit ce qui EST ; en classant un comportement, on le
  // transforme en regle. Un oubli d'hier deviendrait donc une decision
  // validee, conforme, et protegee par une garantie qui rougirait si on la
  // corrigeait - la cloture graverait l'existant au lieu de le questionner,
  // proprement, avec un test vert a l'appui. C'est la limite structurelle de
  // tout mecanisme d'enumeration : il verifie la coherence, il ne juge pas le
  // contenu.
  //
  // On ne peut pas mecaniser le jugement. On peut exiger qu'il ait ete
  // ECRIT, une entree a la fois, et refuser de demarrer sinon. La cardinalite
  // fixee (cote test) empeche la classe de grandir demain ; ceci force a
  // repondre pour chacun de ceux d'aujourd'hui.
  for (const e of EXPOSE) {
    if (e.jeton !== "aucun") continue;
    if (!e.pourquoi_sans_jeton?.trim()) {
      manques.push(
        `"${e.methodes.join("/")} ${e.chemin}" est joignable SANS JETON sans ` +
          `justification ecrite (champ pourquoi_sans_jeton). La classe la plus ` +
          `permissive est celle dont le contenu doit etre le plus ferme.`
      );
    }
  }
  return manques;
}
