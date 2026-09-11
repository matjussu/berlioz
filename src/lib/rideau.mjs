// LE RIDEAU DE CHARGEMENT : ce qu'il affiche, derive des SEULS faits du moteur.
//
// Refonte V7, lot 0b-2 (decision D6 de docs/CONCEPTION-refonte-front-v7.md).
// La maquette (berlioz-home.html l.1489-1497) franchit ses quatre etapes sur
// une MINUTERIE de 4 x 750 ms : elle annonce PRET a trois secondes, que le
// moteur ait demarre ou non. C'est une page de demonstration, et c'est
// exactement le mensonge que l'application s'interdit - un ecran qui dit
// "pret" parce que du temps a passe. Ici chaque etape est franchie par un FAIT :
//
//   CONNEXION  le transport vers le moteur s'est ouvert (agentHost.start()
//              resolu : `ws.onopen` en chemin WS, spawn en chemin stdio)
//   SYSTEME    `supervisor.ready` recu
//   AGENTS     l'inventaire est charge (fin de loadLists, agent.list compris) -
//              c'est l'instant ou l'application devient utilisable
//   PRET       premier VERDICT du moteur sur le quota (`quota.observed`, ou une
//              reponse de `quota.get` qui porte deja une mesure), OU delai
//              d'attente DECLARE ecoule
//
// UN FAIT POSTERIEUR PROUVE LES ANTERIEURS. `supervisor.ready` n'arrive que
// par un transport ouvert, et l'inventaire ne se charge qu'apres lui. L'ordre
// d'arrivee de deux mises a jour d'etat n'est donc jamais une raison de peindre
// une etape en attente derriere une etape franchie.
//
// L'ECHEC. Quand le moteur ne demarre pas, le rideau ne dit jamais PRET :
// l'issue est un echec, porte par l'etape qui attendait. Deux faits le
// declenchent, et un `host.down` seul n'en est PAS un :
//   - le transport RENONCE (`abandon` : agentHost.start() a rejete) ;
//   - le transport tombe APRES s'etre ouvert (`chute`).
// Au reveil de WSL, chaque tentative de connexion ratee emet un host.down
// "transport ferme" pendant que le transport continue de retenter (useRoster,
// jalon `chute`). Peindre l'echec sur le premier aurait fait tomber le rideau a
// chaque demarrage a froid - donc chaque matin, WSL etant arrete chaque nuit -
// alors que le moteur arrivait. La raison, elle, s'affiche mot pour mot sur
// l'ecran "moteur injoignable" sur lequel le rideau se leve.
// Apres PRET, une chute n'est plus l'affaire du rideau : c'est l'ecran de
// secours de la fenetre qui la prend (RosterWindow, C6).
//
// POURQUOI UN DELAI SUR LA SEULE ETAPE PRET. Les trois premieres attendent
// aussi longtemps qu'il le faut : un moteur lent n'est pas un moteur en panne,
// et une panne, le transport ou le moteur la DISENT. Au reveil de WSL, le
// transport retente pendant une trentaine de secondes avant de declarer le
// moteur injoignable (agentHost.ts, #connecterAvecBackoff) : un delai du rideau
// sur CONNEXION inventerait une panne que le transport n'a pas constatee.
// Le quota, lui, ne conditionne rien d'utilisable. Le rideau l'attend pour que
// la barre haute ne s'ouvre pas sur "non mesure" une fraction de seconde avant
// le chiffre - et il cesse de l'attendre au bout d'un delai ecrit ici, pas
// d'une impression.
//
// Module PUR, en .mjs pour etre charge par node (vecteur) ET par le navigateur.
// Il ne lit aucune horloge : le temps lui est DONNE (`delaiQuotaEchu`, et
// `pasMinuterie` sous levier), ce qui rend chaque etat reproductible a l'octet.

export const ETAPES = Object.freeze(["connexion", "systeme", "agents", "pret"]);

export const LIBELLES = Object.freeze({
  connexion: "Connexion",
  // La maquette ecrit SYSTEME sans accent. En capitales, le francais garde ses
  // accents : c'est la regle de l'Imprimerie nationale, et c'est ce que fait
  // deja "PRÊT" dans la meme barre.
  systeme: "Système",
  agents: "Agents",
  pret: "Prêt",
});

// DELAI D'ATTENTE DU PREMIER VERDICT DE QUOTA, EN MILLISECONDES.
//
// Ce que ce nombre repose sur, et ce qu'il ne repose PAS sur :
//  - le superviseur lance sa premiere mesure des son demarrage
//    (supervisor.mjs, `void declencherMesureQuota()`, juste apres l'armement du
//    poll de 60 s) ;
//  - cette premiere mesure EMET `quota.observed` meme quand elle echoue :
//    `aChange` compare a la derniere vue emise, qui est nulle au depart
//    (usage-oauth.mjs), donc un 429 rend une vue "non mesure" tout de suite, il
//    ne fait pas attendre le poll suivant. Lecture du code, CONFIRMEE sur le vrai
//    pont par verify/rideau.verif.mjs, qui mesure l'ecart entre
//    `supervisor.ready` et le premier `quota.observed` dans le meme run ;
//  - le pont rejoue la derniere vue a chaque connexion (dev-bridge.mjs, lot
//    0b-1) : une fenetre qui arrive apres la mesure la recoit aussitot ;
//  - sur l'endpoint REEL, mesure du 11/09 (lot 0b-1, BACKLOG 0-trigies) : echec
//    429 a 190 ms, succes en ~300 ms quand l'allowance est libre. Le seul cas
//    long est un appel qui PEND, borne a 10 s par usage-oauth.mjs.
// Le premier verdict arrive donc normalement en quelques centaines de
// millisecondes. 2 000 ms en laissent entre six et dix fois plus, et plafonnent
// le cas pathologique a deux secondes de rideau au lieu de dix. C'est un CHOIX
// fonde sur ces mesures, pas une mesure : il n'a pas ete eprouve en WebView2
// native sur un demarrage a froid de WSL.
export const ATTENTE_QUOTA_MS = 2000;

// LA MINUTERIE DE LA MAQUETTE (berlioz-home.html l.1492, `at=[750,750,750,750]`).
// Elle ne sert QUE sous le levier `rideau-moteur-muet`, qui la remet en place
// pour prouver que le vecteur sait voir un rideau qui avance tout seul.
export const PAS_MINUTERIE_MAQUETTE_MS = 750;

/**
 * Ce que le rideau affiche, a partir de ce qui a ete OBSERVE.
 *
 * @param {import("./rideau.d.mts").JalonsRideau} j
 * @param {import("./rideau.d.mts").TempsRideau} t
 * @param {{ sabote?: boolean }} [o]  levier `rideau-moteur-muet`, INJECTE par
 *        l'appelant (uiSabotage est localStorage-only, donc inerte sous node)
 * @returns {import("./rideau.d.mts").EtatRideau}
 */
export function etatRideau(j, t, { sabote = false } = {}) {
  let franchies;
  let tombe = false;
  if (sabote) {
    // LE DEFAUT DE LA MAQUETTE, REMIS A LA DEMANDE : le rideau cesse
    // d'ecouter le moteur. Les faits ne comptent plus, la chute non plus ; seul
    // le nombre de pas ecoules franchit les etapes.
    const pas = Math.max(0, Math.floor(t?.pasMinuterie ?? 0));
    franchies = ETAPES.map((_, i) => pas > i);
  } else {
    const pret = !!j.inventaire && (!!j.quota || !!t?.delaiQuotaEchu);
    const signaux = [!!j.transport, !!j.systeme, !!j.inventaire, pret];
    // Une etape est franchie par son propre fait OU par un fait posterieur.
    franchies = signaux.map((_, i) => signaux.slice(i).some(Boolean));
    // Le transport a renonce, ou il est tombe apres s'etre ouvert. Un hostDown
    // seul NOMME une panne, il ne la DECIDE pas (voir l'en-tete).
    tombe = !franchies[ETAPES.length - 1] && (!!j.abandon || !!j.chute);
  }
  const premiere = franchies.indexOf(false);
  const etapes = ETAPES.map((cle, i) => ({
    cle,
    libelle: LIBELLES[cle],
    statut: franchies[i]
      ? "franchie"
      : i === premiere
        ? tombe
          ? "echec"
          : "en-cours"
        : "attente",
  }));
  const issue = franchies[ETAPES.length - 1] ? "pret" : tombe ? "echec" : "attente";
  return {
    etapes,
    issue,
    // PRET sans verdict de quota : la barre haute ouvrira sur "non mesure", et
    // c'est vrai. L'attribut sert au vecteur et a la phrase lue par un lecteur
    // d'ecran ; il ne cache rien a l'oeil, la jauge le dit elle-meme.
    pretParDelai: !sabote && issue === "pret" && !j.quota,
    raison: issue === "echec" ? (j.hostDown ?? null) : null,
  };
}
