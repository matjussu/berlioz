// L'ADRESSE DISTANTE REPOND-ELLE ? - on la COMPOSE, on ne la deduit pas.
//
// LE TROU QUE CE MODULE FERME. `detecterTailnet()` mesure honnetement deux
// choses : Tailscale tourne, et ce noeud porte telle IP. Elle ne mesure PAS
// qu'une requete arrive. Un ecran qui ecrirait "joignable a cette adresse" sur
// la seule foi de `up: true` rededuirait d'un drapeau ce qu'il pretend
// mesurer - un drapeau plus honnete que le precedent, mais un drapeau.
//
// La mesure, ici, c'est de composer l'adresse et de rapporter ce qui revient.
//
// POURQUOI UNE REPONSE 401 EST LA MEILLEURE PREUVE, et pas un pis-aller. Le
// serveur mobile repond 401 a toute requete sans jeton, y compris sur une
// route inconnue (server.mjs, l'ordre y est delibere). Recevoir 401 prouve
// donc DEUX choses d'un coup : le socket a repondu SUR CETTE ADRESSE-LA, et la
// garde d'authentification etait vivante au moment ou on a frappe. Un 200
// aurait prouve moins : il aurait voulu dire qu'on est entre.
//
// ------------------------------------------------------------------------
// TROIS ETATS, ET LE TROISIEME EST LE PLUS IMPORTANT
//
// `repond` / `ne-repond-pas` / `non-mesure`. Un delai depasse n'est PAS un
// verdict negatif : ce peut etre un demarrage en cours, une machine chargee,
// un reseau lent. Le rendre comme "ne repond pas" fabriquerait une certitude a
// partir d'une absence - le defaut qu'on repare, retourne.
//
// La ligne est tiree sur ce que l'erreur ETABLIT :
//   - ECONNREFUSED : la pile a repondu, et elle a dit non. Rien n'ecoute a
//     cette adresse. C'est un vrai negatif, il est nomme comme tel.
//   - delai depasse, hote/reseau injoignable, tout le reste : on ne sait pas.
//     `non-mesure`, avec la raison exacte.
//
// ------------------------------------------------------------------------
// CE QUE CETTE MESURE NE DIT PAS - DEUX LIGNES, PAS UNE
//
// 1. Elle etablit "ce poste repond sur cette adresse", pas "le telephone de
//    Matteo peut l'atteindre" : l'etat du tailnet cote telephone, ses ACL et
//    le reseau qu'il traverse ne se mesurent pas d'ici.
//
// 2. Et un cran plus dur, qui affaiblit la mesure elle-meme (releve par Jarvis
//    le 31/07) : une requete que le poste s'adresse a LUI-MEME sur sa propre
//    IP tailnet ne traverse pas le meme chemin qu'une requete venue d'un
//    tiers. Elle peut boucler dans la pile locale sans jamais sortir, donc
//    reussir alors qu'un pare-feu entrant ou une ACL Tailscale bloquerait un
//    vrai client. Cette boucle prouve que le serveur ecoute et que l'adresse
//    se compose ; elle ne prouve pas que la porte est ouverte de l'exterieur.
//
// C'est la ligne la plus facile a oublier, parce que la boucle a l'air d'etre
// une mesure de bout en bout. Les mots de l'ecran doivent la porter : "cette
// adresse repond depuis ce poste" est vrai, "ton telephone peut s'y
// connecter" ne l'est pas et ne peut pas l'etre sans le telephone.

import http from "node:http";
import { sabotaged } from "../sabotage.mjs";

/** Ce qu'on frappe : une route gardee, donc 401 attendu sans jeton. */
export const CHEMIN_SONDE = "/api/agents";

export const JOIGNABLE = {
  REPOND: "repond",
  MUET: "ne-repond-pas",
  NON_MESURE: "non-mesure",
};

/** Erreurs qui ETABLISSENT que rien n'ecoute. Tout le reste est une ignorance. */
const REFUS_FRANC = new Set(["ECONNREFUSED", "ECONNRESET"]);

/**
 * Compose l'adresse distante et rapporte ce qui revient.
 *
 * @param {object} p
 * @param {string|null} p.ipv4 IP tailnet MESUREE de ce noeud
 * @param {number|null} p.port port EFFECTIF du socket (jamais celui demande)
 * @param {number} [p.timeoutMs] court : cette sonde ne doit jamais suspendre un ecran
 * @param {string} [p.maintenant] horodatage (injecte pour les vecteurs)
 */
export async function sonderJoignable({
  ipv4,
  port,
  timeoutMs = 2500,
  maintenant = new Date().toISOString(),
}) {
  const base = { code: null, url: null, mesure_a: maintenant };

  // SABOTAGE : on annonce que ca repond SANS composer. C'est exactement la
  // faute que ce module existe pour ne pas commettre - rededuire d'un drapeau.
  //
  // IL EST PLACE AVANT LE GARDE, ET CE N'EST PAS UN DETAIL. Premiere version :
  // il vivait apres, donc le retour anticipe "rien n'ecoute" le court-circuitait
  // - et le levier restait VERT dans le seul cas ou le vecteur le regardait.
  // Un levier qui reste vert n'est pas un levier rate, c'est un vecteur qui ne
  // prouvait rien (lecon du 24/07).
  //
  // C'est aussi la forme FIDELE du defaut modelise. Le bug qu'on imite est
  // "on deduit de `up: true` au lieu de composer" : une telle implementation
  // annoncerait joignable meme sans ecoute, puisque Tailscale, lui, tourne
  // toujours. Le placer avant le garde ne gonfle pas le levier, ca le rend
  // ressemblant.
  if (sabotaged("tailnet-joignable-suppose"))
    return {
      ...base,
      url: ipv4 && port ? `http://${ipv4}:${port}${CHEMIN_SONDE}` : null,
      etat: JOIGNABLE.REPOND,
      code: 401,
      raison: null,
      sabote: true,
    };

  if (!ipv4 || !port)
    return {
      ...base,
      etat: JOIGNABLE.NON_MESURE,
      raison: !ipv4
        ? "aucune IPv4 tailnet mesuree : il n'y a pas d'adresse distante a composer"
        : "aucune ecoute mobile active : il n'y a rien a joindre",
    };

  const url = `http://${ipv4}:${port}${CHEMIN_SONDE}`;

  return new Promise((resolve) => {
    let repondu = false;
    const fini = (r) => {
      if (repondu) return;
      repondu = true;
      if (!req.destroyed) req.destroy();
      resolve(r);
    };
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      // UNE REPONSE SUFFIT. On ne juge pas le code : 401 est l'attendu, mais
      // n'importe quelle reponse HTTP prouve deja que le socket a repondu sur
      // cette adresse. Exiger 401 ferait rougir la joignabilite pour une raison
      // d'authentification - deux proprietes dans une seule assertion.
      const code = res.statusCode ?? null;
      res.resume();
      fini({ ...base, url, etat: JOIGNABLE.REPOND, code, raison: null });
    });
    req.on("timeout", () =>
      fini({
        ...base,
        url,
        etat: JOIGNABLE.NON_MESURE,
        raison: `aucune reponse en ${timeoutMs} ms : on ne sait pas si l'adresse repond`,
      }),
    );
    req.on("error", (e) => {
      const franc = REFUS_FRANC.has(e?.code);
      fini({
        ...base,
        url,
        etat: franc ? JOIGNABLE.MUET : JOIGNABLE.NON_MESURE,
        raison: franc
          ? `${e.code} : rien n'ecoute a cette adresse`
          : `${e?.code ?? "erreur"} : ${e?.message ?? e}`,
      });
    });
  });
}
