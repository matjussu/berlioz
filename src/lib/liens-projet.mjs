// LIENS UTILES D'UN PROJET : forme, adresse, depot, icone. Module PUR, en .mjs
// pour etre chargeable par node (tests, moteur) autant que par la webview - meme
// patron que assets-vue.mjs, status-agent.mjs et non-classe.mjs.
//
// CE QU'IL REGLE, ET POURQUOI IL EXISTE (chantier C3 du 10/09, ordre
// 2026-09-10-0045). Avant lui, trois calculs vivaient chacun a deux endroits :
// le vocabulaire des libelles etait recopie dans le bureau (ProjectDashboard) et
// dans le telephone (mobile/public/index.html), et le lien du depot etait derive
// separement par chacun. Une regle qui vit deux fois diverge au premier ajout, et
// les deux copies restent vertes chacune de son cote.
//
// LA FORME A CHANGE, ET C'EST LE MOTEUR QUI L'ABSORBE. `project.json` portait
// `links` comme une MAP cle -> url (model.mjs:82). Elle ne savait pas exprimer
// trois choses que ce chantier demande : un ordre choisi, deux liens de meme
// libelle, et surtout une SUPPRESSION (model.mjs fusionnait, donc aucune valeur
// passee ne retirait une cle). La forme portee est donc un TABLEAU
// [{label, url, genre?}]. `normaliserLiens` lit les DEUX formes et rend toujours
// le tableau ; il est appele par `aggregate.mjs` avant transport, donc les deux
// surfaces recoivent la meme forme et aucune n'a a savoir qu'une forme ancienne
// existe. C'est aussi pour ca que le vocabulaire des libelles n'a plus besoin
// d'etre servi au telephone : il est resolu AVANT le transport.
//
// LES LEVIERS SONT INJECTES, jamais lus ici (regle 9, et surtout
// `feedback_vector_branching_on_its_own_lever`). Le moteur lit `sabotaged()`
// (process.env), la webview lit `uiSabotaged()` (localStorage) : ce module ne
// peut connaitre ni l'un ni l'autre sans devenir intestable dans l'autre monde.
// L'appelant lit son levier et le passe. Meme patron que assets-vue.mjs.

/** Le genre d'un lien qui EST le depot du projet. Voir `resoudreDepot`. */
export const GENRE_DEPOT = "depot";

/**
 * VOCABULAIRE DES LIENS CONNUS - source unique, desormais appliquee par le
 * moteur.
 *
 * Il ne nomme que les cles de l'ANCIENNE forme (la map), qui n'avait pas de
 * libelle libre : la cle FAISAIT office de libelle. Un lien saisi aujourd'hui
 * porte son libelle en clair et ne passe pas par ici.
 *
 * Une cle inconnue est rendue TELLE QUELLE, jamais jetee : la filtrer ferait
 * disparaitre une donnee deja saisie, ce qui est pire que de l'afficher sans
 * libelle. Meme doctrine que « Non classe » - ce qu'on ne sait pas ranger reste
 * visible.
 */
export const LIENS_CONNUS = {
  prod: "Site en production",
  site: "Site en production",
  backend: "Backend",
  api: "API",
  docs: "Documentation",
};

/** Libelle d'une cle de l'ancienne map. Une cle inconnue se rend elle-meme. */
export function libelleLien(cle) {
  return LIENS_CONNUS[String(cle ?? "").toLowerCase()] ?? String(cle ?? "");
}

/**
 * URL navigable d'un remote git (ssh ou https), ou null si non reconnu.
 *
 * Vivait dans ProjectDashboard.tsx (le bureau derivait le depot lui-meme). Le
 * moteur en a besoin depuis que la resolution du depot lui appartient, et deux
 * copies de cette regexp auraient diverge.
 */
export function repoWebUrl(remote) {
  if (!remote) return null;
  const ssh = String(remote).match(/^git@([^:]+):(.+?)(?:\.git)?$/);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  if (/^https?:\/\//.test(remote)) return String(remote).replace(/\.git$/, "");
  return null;
}

/**
 * L'ADRESSE UTILISABLE d'une saisie, ou null si elle est REFUSEE.
 *
 * Trois sorties, et elles sont distinctes exprès :
 *   ""     -> saisie vide. ACCEPTEE : les deux surfaces la rendent visible sans
 *             ancre depuis le 01/08 (« sans adresse »), et le vecteur X3 du
 *             telephone l'exige. Une cle sans valeur reste une saisie.
 *   string -> l'adresse, avec son schema. « les-100.fr » devient
 *             « https://les-100.fr » : sans schema, le navigateur traiterait la
 *             valeur comme un chemin RELATIF et la webview naviguerait dans
 *             l'application au lieu du site.
 *   null   -> REFUSEE.
 *
 * POURQUOI UN FILTRE DE SCHEMA, alors que l'ordre ne demandait qu'une validation
 * minimale. Ces liens ne sont pas tous tapes par Matteo : l'INTENDANT en ecrit
 * aussi (`projet_creer`), et il les tire d'un dossier de projet qu'il vient de
 * LIRE - un README, un package.json. Une chaine `javascript:` posee dans un
 * fichier tiers deviendrait alors une ancre cliquable dans la webview, qui a
 * acces a l'application. Le chemin va donc de contenu non controle a du code
 * execute, et il ne demande a personne d'etre malveillant pour s'ouvrir. Seuls
 * http et https passent.
 *
 * LEVIERS. `urlBrute` : la saisie part telle quelle, sans schema ajoute (le
 * defaut d'un champ cable a la va-vite) ; « les-100.fr » devient alors une
 * adresse invalide et le vecteur du prefixe ROUGIT. `schemaNonFiltre` : tout
 * schema passe, et le vecteur qui exige le refus de `javascript:` ROUGIT. Les
 * deux sont separes parce qu'ils cassent deux proprietes differentes ; un levier
 * unique aurait rendu les deux vecteurs indistinguables.
 */
export function adresseUtilisable(saisie, leviers = {}) {
  const brut = String(saisie ?? "").trim();
  if (!brut) return "";
  const aUnSchema = /^[a-z][a-z0-9+.-]*:/i.test(brut);
  const candidate = leviers.urlBrute || aUnSchema ? brut : `https://${brut}`;
  let u;
  try {
    u = new URL(candidate);
  } catch {
    return null;
  }
  if (!leviers.schemaNonFiltre && u.protocol !== "http:" && u.protocol !== "https:") return null;
  return candidate;
}

/**
 * LES LIENS D'UN PROJET, DANS LA FORME PORTEE, quelle que soit la forme ecrite.
 *
 * Accepte le tableau [{label, url, genre?}] (forme d'aujourd'hui) et la map
 * cle -> url (forme heritee, encore sur le disque). C'est le SEUL endroit du
 * produit qui connait la map ; `aggregate.mjs` l'appelle avant de transporter,
 * donc bureau et telephone ne voient jamais que le tableau.
 *
 * UNE ADRESSE REFUSEE N'EFFACE PAS SON LIEN : l'entree reste, avec une adresse
 * vide et `refus: "schema"`. Supprimer la ligne ferait disparaitre une saisie
 * sans le dire, et l'ecran ne pourrait meme pas signaler qu'il manque quelque
 * chose - le defaut serait muet des deux cotes. Meme doctrine que la cle
 * inconnue qu'on garde visible.
 */
export function normaliserLiens(brut, leviers = {}) {
  const entrees = Array.isArray(brut)
    ? brut.map((l) => ({
        label: String(l?.label ?? "").trim(),
        urlSaisie: l?.url,
        genre: l?.genre,
      }))
    : Object.entries(brut ?? {}).map(([cle, url]) => ({
        label: libelleLien(cle),
        urlSaisie: url,
        genre: undefined,
      }));

  return entrees
    // Une entree sans AUCUN des deux champs n'est pas une saisie, c'est un
    // residu : elle ne se rend nulle part et ne se modifie pas.
    .filter((e) => e.label !== "" || String(e.urlSaisie ?? "").trim() !== "")
    .map((e) => {
      const url = adresseUtilisable(e.urlSaisie, leviers);
      const lien = { label: e.label, url: url ?? "" };
      if (e.genre) lien.genre = e.genre;
      if (url === null) lien.refus = "schema";
      return lien;
    });
}

/**
 * LE DEPOT DU PROJET : le lien STOCKE prime, la derivation du remote git sert de
 * defaut.
 *
 * L'INVERSION QUE CE CHANTIER ASSUME. Jusqu'au 10/09, le depot etait derive et
 * JAMAIS stocke, et c'etait ecrit comme une regle : un champ saisissable aurait
 * doublonne un calcul juste. Le prix de cette purete etait mesurable - un projet
 * sans remote git n'avait AUCUN bouton depot (memoire-m1), et personne ne pouvait
 * en donner un. On garde donc la derivation comme DEFAUT (elle suit le remote
 * quand il bouge, comme `racine` suit `repos[0]`, model.mjs:42-52) et on ne
 * stocke que ce qu'elle ne sait pas produire.
 *
 * Rend `{ url, source: "stocke" | "derive" }` ou null. `source` n'est pas
 * decoratif : c'est ce qui permet a l'ecran d'edition de dire « pre-rempli du
 * remote » plutot que de faire passer un calcul pour une saisie.
 *
 * LEVIER `liens-depot-toujours-derive` : la resolution redevient ce qu'elle etait
 * avant ce chantier, la derivation seule. Deux vecteurs doivent alors ROUGIR -
 * celui qui exige qu'un depot stocke l'emporte sur le remote, et celui qui exige
 * qu'un projet SANS remote ait quand meme son lien. Ce sont les deux moities du
 * defaut d'origine, et un levier qui n'en rougirait qu'une n'aurait mesure que
 * la moitie qui arrangeait.
 */
export function resoudreDepot({ liens, repos } = {}, leviers = {}) {
  const derive = repoWebUrl(
    (Array.isArray(repos) ? repos : []).find((r) => r?.available)?.remote
  );
  if (leviers.depotToujoursDerive) return derive ? { url: derive, source: "derive" } : null;
  const stocke = (Array.isArray(liens) ? liens : []).find(
    (l) => l?.genre === GENRE_DEPOT && String(l?.url ?? "").trim() !== ""
  );
  if (stocke) return { url: stocke.url, source: "stocke" };
  return derive ? { url: derive, source: "derive" } : null;
}

/**
 * L'ICONE D'UN LIEN, deduite de son HOTE.
 *
 * Rend un id que `IconeProvider` (components/roster/icones-provider.tsx) sait
 * deja dessiner : ce module ne porte aucun trace, il ne fait que router. Un hote
 * inconnu tombe sur « non-attribue », le glyphe neutre existant - une carte sans
 * icone se lirait comme un defaut d'affichage alors que la seule chose qui
 * manque est un dessin.
 *
 * Le sous-domaine compte : `mon-app.vercel.app` doit rendre vercel. Le test se
 * fait donc sur la FIN de l'hote, jamais sur `includes` - « github.com.exemple.fr »
 * n'est pas GitHub, et un `includes` l'aurait dit.
 *
 * LEVIER `liens-icone-toujours-neutre` : tout rend le glyphe neutre. Le vecteur
 * qui exige une icone par hote ROUGIT. Il faut aussi mesurer le sens INVERSE (un
 * hote inconnu DOIT rester neutre), sinon une fonction qui rendrait « github »
 * pour tout passerait le premier vecteur.
 */
const HOTES = [
  ["github.com", "github"],
  ["vercel.app", "vercel"],
  ["vercel.com", "vercel"],
  ["railway.app", "railway"],
  ["supabase.co", "supabase"],
  ["supabase.com", "supabase"],
  ["notion.so", "notion"],
  ["notion.site", "notion"],
];

export function iconeDeLHote(url, leviers = {}) {
  if (leviers.iconeToujoursNeutre) return "non-attribue";
  const brut = String(url ?? "").trim();
  if (!brut) return "non-attribue";
  let hote;
  try {
    hote = new URL(/^[a-z][a-z0-9+.-]*:/i.test(brut) ? brut : `https://${brut}`).hostname.toLowerCase();
  } catch {
    return "non-attribue";
  }
  for (const [suffixe, id] of HOTES) {
    if (hote === suffixe || hote.endsWith(`.${suffixe}`)) return id;
  }
  return "non-attribue";
}

/**
 * L'ORDRE D'AFFICHAGE du bloc « liens utiles » : le depot d'abord, les liens
 * saisis ensuite, dans l'ordre ou Matteo les a mis.
 *
 * LE DEPOT N'APPARAIT QU'UNE FOIS. S'il est stocke, il vit DANS `liens` avec son
 * genre ; le rendre a la fois comme depot resolu et comme lien saisi le
 * montrerait en double, et l'ecran laisserait croire a deux adresses. Les entrees
 * de genre depot sont donc retirees de la suite, quel que soit leur nombre : une
 * saisie manuelle peut en avoir pose deux, et n'en garder qu'une silencieusement
 * serait un choix invisible.
 *
 * Fonction PURE et partagee parce que le bureau et le telephone doivent lire le
 * meme ordre. C'est le point ou les deux surfaces divergeaient avant ce
 * chantier : chacune composait sa liste, et le depot n'etait sur aucune des deux.
 */
export function listeLiensAffichee(liens, depot) {
  const autres = (Array.isArray(liens) ? liens : []).filter((l) => l?.genre !== GENRE_DEPOT);
  if (!depot?.url) return autres;
  return [{ label: "Dépôt", url: depot.url, genre: GENRE_DEPOT, source: depot.source }, ...autres];
}

/**
 * CE QU'IL FAUT ECRIRE quand Matteo valide le formulaire - le miroir exact de
 * `listeLiensAffichee`, et il doit rester son miroir : l'un compose ce qu'on
 * montre a partir de ce qui est stocke, l'autre recompose ce qu'on stocke a
 * partir de ce qui est montre. Deux regles ecrites separement auraient diverge au
 * premier aller-retour, et le symptome aurait ete un lien qui bouge tout seul
 * entre deux ouvertures de la page.
 *
 * LA REGLE QUI COMPTE : UN DEPOT DERIVE NE SE STOCKE PAS. Le formulaire pre-remplit
 * la ligne du depot avec l'adresse resolue, derivation comprise ; si Matteo ne la
 * touche pas, l'ecrire figerait dans project.json une valeur qui se calcule
 * juste, et ce champ mentirait le jour ou le remote bouge (meme doctrine que
 * `racine`, model.mjs:42-52). On ne stocke donc que ce que la derivation ne sait
 * pas produire : une adresse differente, ou une adresse sur un projet qui n'a pas
 * de remote.
 *
 * Les lignes entierement vides sont retirees : une ligne qu'on a ajoutee puis
 * laissee blanche est un geste abandonne, pas une saisie.
 */
export function liensAEcrire(lignes, depot) {
  return (Array.isArray(lignes) ? lignes : [])
    .map((l) => ({
      label: String(l?.label ?? "").trim(),
      url: String(l?.url ?? "").trim(),
      ...(l?.genre ? { genre: l.genre } : {}),
    }))
    .filter((l) => l.label !== "" || l.url !== "")
    .filter((l) => {
      if (l.genre !== GENRE_DEPOT) return true;
      if (l.url === "") return false;
      // Inchangee ET derivee : la derivation la fournit deja, on ne la fige pas.
      return !(depot?.source === "derive" && l.url === depot.url);
    });
}
