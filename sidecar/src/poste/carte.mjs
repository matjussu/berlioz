// POSTE DE TRAVAIL - la CARTE DES CHEMINS (addendum Matteo 07/09).
//
// L'agent doit SAVOIR quel outil et quelle methode pour une tache, natif dans
// Berlioz, sans le redecouvrir a chaque session. Ex : "cherche dans mon compte
// Google" -> Gmail natif, JAMAIS le navigateur.
//
// CALCULEE, jamais redigee a la main : la disponibilite de chaque famille derive
// des registres reels de l'agent (connecteurs claude.ai attribues, capacites du
// poste, pairs du graphe). DETERMINISTE : meme demande, meme chemin.
//
// G4 : la carte ne cite JAMAIS un outil que la session ne monte pas. Une famille
// dont le moyen n'est pas branche apparait "indisponible : <raison>", jamais
// omise en silence et jamais en citant l'outil absent. Levier de falsification
// `carte-cite-outil-absent` : la carte fait comme si le connecteur etait present
// et cite l'outil -> le vecteur qui exige "sans connecteur, pas d'outil cite"
// ROUGIT. Temoin positif : ajouter le connecteur -> la ligne cite l'outil.
//
// Fonction PURE (aucune I/O) : le superviseur lui passe les registres deja lus,
// donc elle se falsifie a sec, cote prompt (agent-child) comme cote poste_capacites.

import { sabotaged } from "../sabotage.mjs";

// Familles de tache, dans l'ORDRE ou l'agent doit les considerer. Une entree par
// famille ; les paliers 2-5 (windows, navigateur) s'allument au fil des lots.
export const FAMILLES = [
  { cle: "web-public", titre: "Chercher / lire sur le web PUBLIC" },
  { cle: "mails", titre: "Les mails du compte Google de Matteo", connecteur: "gmail", outil: "Gmail natif (connecteur claude.ai)" },
  { cle: "drive", titre: "Google Drive / Docs", connecteur: "google-drive", outil: "Google Drive natif (connecteur claude.ai)" },
  { cle: "agenda", titre: "L'agenda de Matteo", connecteur: "google-agenda", outil: "Google Calendar natif (connecteur claude.ai)" },
  { cle: "notion", titre: "Notion (bases, pages)", connecteur: "notion", outil: "Notion natif (connecteur claude.ai)" },
  { cle: "page-connectee", titre: "Une page dans le Chrome CONNECTE de Matteo (sa session, sans connecteur natif)", palier: "navigateur" },
  { cle: "fichier-commande", titre: "Un fichier ou une commande sur le PC Windows", palier: "windows" },
  { cle: "app-windows", titre: "Une application Windows (lire sa fenetre, y agir)", palier: "windows" },
  { cle: "message-matteo", titre: "Joindre Matteo" },
];

/**
 * @param {object} ctx
 * @param {string} ctx.slug
 * @param {{slug:string}[]} [ctx.peers]        pairs du graphe (pour "joindre Matteo")
 * @param {string[]} [ctx.connecteurs]         ids de connecteurs attribues (connecteursDe)
 * @param {Record<string,{ok:boolean}>} [ctx.posteBackends]  etat des paliers poste
 * @param {boolean} [ctx.pourPrompt]  carte du PROMPT (montage) vs poste_capacites (live)
 * @returns {{cle:string, titre:string, disponible:boolean, texte:string}[]}
 */
export function carteDesChemins({ slug, peers = [], connecteurs = [], posteBackends = {}, pourPrompt = false } = {}) {
  const aConnecteur = (id) => {
    // G4 casse : on pretend que le connecteur est present -> l'outil est cite a tort.
    if (sabotaged("carte-cite-outil-absent")) return true;
    return Array.isArray(connecteurs) && connecteurs.includes(id);
  };
  const palierOk = (cle) => !!(posteBackends?.[cle] && posteBackends[cle].ok);
  const tg = (peers || []).find((p) => typeof p?.slug === "string" && p.slug.startsWith("tg:"));

  // G13 (lot6 Point 3, 07/09) : la carte du PROMPT (montage de session) porte un etat
  // LIVE des paliers (extension branchee, pont installe) qui est FIGE a l'instant du
  // montage. Un agent qui repond de MEMOIRE sur la foi de cette carte figee se trompe -
  // incident du 07/09 : session continue a travers un redemarrage moteur, l'agent a
  // affirme le palier navigateur NON branche sur la foi de la carte de midi alors qu'il
  // l'etait (erreur PESSIMISTE ; l'erreur OPTIMISTE symetrique est aussi possible). Donc
  // en mode prompt, les lignes de paliers DEFERENT explicitement a poste_capacites pour
  // le live, dans les DEUX sens, au lieu d'affirmer une disponibilite figee cachable.
  // Le nom de l'outil (monte) reste cite (G4 tient : il EST monte), seul l'etat live est
  // renvoye au live. Levier `carte-prompt-live-fige` : en mode prompt, on RETOMBE sur
  // l'affirmation figee (comportement d'avant) -> le vecteur qui exige "en prompt, la
  // ligne de palier renvoie a poste_capacites et ne fige pas le live" ROUGIT.
  const enPrompt = pourPrompt && !sabotaged("carte-prompt-live-fige");
  const deferLive = (chemin) =>
    `${chemin} DISPONIBILITE LIVE : appelle poste_capacites MAINTENANT pour savoir si c'est branche - ne te fie pas a un etat memorise (extension/pont peuvent avoir change depuis, meme apres un redemarrage moteur), un souvenir de session est faux dans les deux sens.`;

  return FAMILLES.map((f) => {
    let dispo = true;
    let texte;
    switch (f.cle) {
      case "web-public":
        texte = "WebSearch pour CHERCHER, WebFetch pour un resume dirige, poste_web_lire pour lire une URL connue en markdown.";
        break;
      case "mails":
      case "drive":
      case "agenda":
      case "notion":
        if (aConnecteur(f.connecteur)) {
          texte = `${f.outil}. N'utilise PAS le navigateur pour ca.`;
        } else {
          dispo = false;
          texte = "indisponible : connecteur non attribue a cet agent";
        }
        break;
      case "page-connectee":
        if (enPrompt) texte = deferLive("poste_nav_ouvrir puis poste_nav_lire (instantane d'accessibilite, PAS la capture) pour lire et agir dans le Chrome connecte de Matteo, reserve au web SANS connecteur natif.");
        else if (palierOk("navigateur")) texte = "poste_nav_ouvrir puis poste_nav_lire (instantane d'accessibilite, PAS la capture) pour lire et agir dans le Chrome connecte de Matteo. Reserve au web SANS connecteur natif ; verifie que l'extension est branchee via poste_capacites.";
        else { dispo = false; texte = "indisponible : palier navigateur non branche (Lot 3, extension a installer)"; }
        break;
      case "fichier-commande":
        if (enPrompt) texte = deferLive("poste_shell (commande ou lecture de fichier) AVANT tout clic.");
        else if (palierOk("windows")) texte = "poste_shell (commande ou lecture de fichier) AVANT tout clic.";
        else { dispo = false; texte = "indisponible : pont Windows non branche (Lot 2)"; }
        break;
      case "app-windows":
        if (enPrompt) texte = deferLive("poste_fenetres pour le hwnd, puis poste_arbre (accessibilite) pour la structure ; pour LIRE le corps d'un document, poste_fenetre_texte ; pour AGIR, saisie CIBLEE sur le controle ; capture en DERNIER recours.");
        else if (palierOk("windows")) texte = "poste_fenetres pour le hwnd, puis poste_arbre (accessibilite) pour la structure ; pour LIRE le corps d'un document, poste_fenetre_texte ; pour AGIR, saisie CIBLEE sur le controle ; capture en DERNIER recours.";
        else { dispo = false; texte = "indisponible : pont Windows non branche (Lot 2)"; }
        break;
      case "message-matteo":
        texte = tg
          ? `bus_publish vers ${tg.slug} pour un message ; arbitrage_poser pour une decision qui n'est pas a toi (elle parvient a Matteo directement).`
          : "arbitrage_poser pour une decision qui n'est pas a toi (parvient a Matteo directement) ; pour un simple message, passe par ton orchestrateur via bus_publish.";
        break;
      default:
        texte = "indisponible : famille inconnue";
        dispo = false;
    }
    return { cle: f.cle, titre: f.titre, disponible: dispo, texte };
  });
}

/** Rend la carte en texte pour le prompt systeme ou pour poste_capacites.
 *  `sectionRecettes` (Lot 5, optionnel) est deja filtree (actives + outils montes,
 *  G9) et formatee par le superviseur/agent-child via recettesPourCarte +
 *  formaterSectionRecettes ; elle commence par sa propre ligne vide. */
export function formaterCarte(lignes, sectionRecettes = "") {
  const base = [
    "CARTE DES CHEMINS - pour telle tache, tel outil (natif dans Berlioz, dans cet ordre) :",
    ...lignes.map((l) => `- ${l.titre} -> ${l.texte}`),
  ].join("\n");
  return base + (sectionRecettes || "");
}
