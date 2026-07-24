// RAPPEL CONTEXTUEL : la note pertinente arrive AU MOMENT ou elle s'applique.
//
// Le lot precedent (5ffcbaa) injecte l'INDEX de la memoire au demarrage. Un
// agent sait donc qu'une note existe et peut l'ouvrir ; rien ne la lui apporte
// quand elle sert. Ce module comble ce trou, qui etait declare tel quel a la
// fin de docs/CONCEPTION-memoire-agent.md.
//
// Conception figee : docs/CONCEPTION-rappel-contextuel.md.
//
// TROIS PROPRIETES QUE CE MODULE DOIT TENIR, chacune avec son levier :
//
//   1. il RAPPELLE     - une regle qui ne vit que dans une note remonte
//                        (levier `rappel-non-injecte`)
//   2. il SAIT SE TAIRE - rien de pertinent, rien d'injecte. C'est la garantie
//                        anti-surcharge (levier `rappel-seuil-toujours-vrai`)
//   3. il REVIENT      - l'anti-repetition EXPIRE, ce n'est pas un marqueur
//                        "deja livre" (levier `rappel-marqueur-persistant`)
//
// FONCTIONS PURES. Aucune ecriture, aucun appel modele. L'etat (index en
// cache, anti-repetition) vit dans le moteur rendu par `creerMoteur`, jamais
// en variable de module : deux agents dans un meme process ne doivent pas se
// partager une memoire.
//
// LEXICAL DETERMINISTE, jamais semantique. Ce n'est pas un choix de confort :
// nos vecteurs de falsification exigent qu'un meme jeu d'entrees rende le meme
// verdict a chaque rejeu. Un moteur d'embeddings les rendrait instables, et un
// vecteur instable finit desarme.

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "../sabotage.mjs";
import { listNotes } from "./diagnose.mjs";
import { resoudreDossierMemoire } from "./injection.mjs";

const nombre = (env, defaut) => {
  const v = Number(process.env[env]);
  return Number.isFinite(v) ? v : defaut;
};

/**
 * Taille maximale d'un SEGMENT, en octets.
 *
 * C'EST LA PIECE QUI CORRIGE LE DEFAUT DE LONGUEUR (mesure Jarvis, 24/07 :
 * note la plus longue 356 837 octets contre une mediane a 2 222, rapport 161).
 * Scorer une NOTE par la fraction du poids informationnel qu'elle couvre
 * laissait un journal couvrir n'importe quelle question PAR ACCIDENT, puisqu'il
 * contient tout le vocabulaire. Le defaut n'etait pas dans la formule mais dans
 * l'UNITE : un ratio borne applique a un objet de taille NON BORNEE.
 *
 * On borne l'objet. Un journal de 356 Ko devient ~200 segments dont chacun doit
 * couvrir la question par lui-meme ; une note mediane de 2 Ko en fait un ou
 * deux et ne change pas de comportement.
 */
export const SEGMENT_MAX = nombre("ROSTER_RAPPEL_SEGMENT_MAX", 1500);

/** Barriere 1 : fraction du poids de la question couverte. Bornee [0,1]. */
export const SEUIL = nombre("ROSTER_RAPPEL_SEUIL", 0.35);

/**
 * Barriere 2 : masse IDF absolue couverte, en unites d'IDF.
 *
 * Filtre a COINCIDENCES : sans elle, une question d'un seul mot rare donnerait
 * une fraction de 1.0 a n'importe quel segment contenant ce mot par accident.
 *
 * NON PORTABLE au sens strict, et c'est assume : l'IDF croit avec la taille du
 * corpus, donc ce plancher est plus facile a franchir sur un gros corpus. C'est
 * la FRACTION qui porte la comparabilite entre agents ; celui-ci n'est qu'un
 * plancher de bruit. Valeur NON MESUREE - reglable, pas etablie.
 */
export const PLANCHER = nombre("ROSTER_RAPPEL_PLANCHER", 1.5);

/** Au-dela, on coupe - et la coupe est ANNONCEE, jamais muette. */
export const PLAFOND_RAPPEL = nombre("ROSTER_RAPPEL_MAX", 6000);

/**
 * Budget par note pour l'injection INTEGRALE.
 *
 * L'UNITE DE SCORE ET L'UNITE D'INJECTION SONT DEUX CHOSES DIFFERENTES, et les
 * confondre a produit un defaut reel, trouve par le vecteur a sec le 24/07 :
 * une question decrit souvent le SYMPTOME ("le canal ne repond plus") tandis
 * que la regle applicable vit dans la CONCLUSION de la note ("un seul poller
 * par jeton"). En n'injectant que le segment qui a matche, on livrait a l'agent
 * le passage qui ressemble a sa question et on lui retirait celui qui repond -
 * une amputation silencieuse, et une belle facon de rendre un rappel inutile
 * tout en le declarant reussi.
 *
 * Donc : le SEGMENT reste l'unite de SCORE (c'est lui qui corrige le defaut de
 * longueur), et la NOTE ENTIERE est l'unite d'INJECTION tant qu'elle tient
 * dans ce budget. Une note mediane (2 Ko sur le corpus mesure) passe donc
 * entiere ; seules les notes pathologiques tombent au meilleur passage.
 */
export const NOTE_ENTIERE_MAX = nombre("ROSTER_RAPPEL_NOTE_MAX", 4000);

/**
 * Poids d'une correspondance trouvee dans le CORPS seul.
 *
 * Nom et description comptent plein (1.0). Direction donnee par la mesure
 * Jarvis du 24/07 (N=30, etiquetage par l'auteur des notes) : descriptions
 * seules 53 % de rappel, corps ajoute 70 %. Le corps apporte, moins fort.
 * C'est un facteur de SATURATION dans [0,1] et non un bonus multiplicatif :
 * un bonus > 1 ferait sortir le score de [0,1] et ruinerait la portabilite du
 * seuil, qui est la raison d'etre de toute la formule.
 */
export const POIDS_CORPS = nombre("ROSTER_RAPPEL_POIDS_CORPS", 0.7);

/**
 * Fenetre de requete : tour courant + (K-1) tours precedents.
 *
 * Observation Jarvis (qualitative, non chiffree) : ce qui echoue meme apres
 * reecriture des descriptions, ce sont les formulations VAGUES ET COURTES -
 * "il ne repond plus, bizarre" n'accroche rien. C'est le mode d'echec le plus
 * grave pour ce lot, puisqu'un rappel qui ne part pas quand il devait partir
 * EST le manque qu'on repare.
 *
 * K et la decroissance sont des DEFAUTS NON MESURES. Rien n'etablit leur
 * valeur juste aujourd'hui. Le vecteur ne prouve qu'une propriete binaire :
 * une question vague qui ne ramene rien seule ramene la bonne note avec sa
 * fenetre.
 */
export const FENETRE_TOURS = nombre("ROSTER_RAPPEL_FENETRE_TOURS", 3);
export const DECROISSANCE = nombre("ROSTER_RAPPEL_DECROISSANCE", 0.5);

/** Anti-repetition : DEUX bornes, l'une suffit a liberer la note. */
export const ANTI_REPET_TOURS = nombre("ROSTER_RAPPEL_REPET_TOURS", 5);
export const ANTI_REPET_MS = nombre("ROSTER_RAPPEL_REPET_MS", 15 * 60 * 1000);

/**
 * Plancher d'IDF pour qu'un jeton soit DISCRIMINANT.
 *
 * ln(2) n'est pas un chiffre magique : avec l'IDF BM25 utilise plus bas, c'est
 * exactement le point ou un jeton apparait dans la MOITIE des segments. Un
 * terme present partout ne discrimine rien, et le laisser peser gonflerait la
 * masse de la question avec du vide.
 */
export const IDF_MIN = Math.log(2);

const MOTS_VIDES = new Set([
  // FR
  "les", "des", "une", "aux", "pour", "avec", "dans", "sur", "par", "que",
  "qui", "quoi", "dont", "est", "sont", "etre", "avoir", "fait", "faire",
  "plus", "moins", "tout", "tous", "toute", "toutes", "cette", "ces", "son",
  "sa", "ses", "leur", "leurs", "mon", "ton", "nos", "vos", "pas", "ne",
  "mais", "donc", "car", "comme", "quand", "alors", "ainsi", "ici", "la",
  "le", "du", "au", "en", "et", "ou", "il", "elle", "on", "je", "tu", "nous",
  "vous", "ils", "elles", "ce", "se", "sans", "sous", "vers", "chez", "peut",
  "faut", "tres", "bien", "aussi", "encore", "deja", "apres", "avant",
  // EN
  "the", "and", "for", "with", "that", "this", "from", "you", "are", "was",
  "were", "have", "has", "not", "but", "can", "will", "would", "should",
  "there", "their", "what", "when", "which", "into", "your", "all", "any",
]);

/**
 * Jetons d'un texte. Les accents sont retires : le depot ecrit sans accents,
 * les notes importees en portent, et "memoire" doit rencontrer "memoire".
 */
export function tokeniser(texte) {
  if (typeof texte !== "string" || !texte) return [];
  return texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t.length >= 3 && !MOTS_VIDES.has(t));
}

/** Frontmatter plat + corps. Meme forme que diagnose.mjs (readNote). */
function lireNote(fichier) {
  const brut = fs.readFileSync(fichier, "utf8");
  const fm = {};
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(brut);
  if (m) {
    for (const ligne of m[1].split("\n")) {
      const kv = /^([a-zA-Z_][\w-]*):\s*(.+)$/.exec(ligne.trim());
      if (kv) fm[kv[1]] = kv[2].trim();
    }
  }
  return { frontmatter: fm, corps: m ? brut.slice(m[0].length) : brut };
}

/**
 * Decoupe un corps en segments a frontieres STRUCTURELLES.
 *
 * Titres markdown d'abord, puis groupes de paragraphes, avec UN paragraphe de
 * recouvrement entre morceaux consecutifs : sans lui, une regle a cheval sur
 * une frontiere serait coupee en deux moities faibles dont aucune ne
 * franchirait le seuil - la segmentation creerait alors le silence qu'elle est
 * censee eviter.
 *
 * Termine toujours : un paragraphe plus long que le plafond est coupe en dur.
 */
export function segmenter(corps, { max = SEGMENT_MAX } = {}) {
  // FALSIFICATION : le levier retire la segmentation. On revient a l'etat
  // casse du 24/07, une note entiere scoree d'un bloc, ou la note la plus
  // longue du corpus gagne par sa seule taille. Un vecteur qui resterait vert
  // sous ce levier ne mesurerait pas la correction.
  if (sabotaged("rappel-note-entiere")) {
    const t = (corps ?? "").trim();
    return t ? [t] : [];
  }
  if (typeof corps !== "string" || !corps.trim()) return [];

  // 1. blocs par titre markdown (le titre reste en tete de son bloc)
  const blocs = [];
  let courant = [];
  for (const ligne of corps.split("\n")) {
    if (/^#{1,6}\s/.test(ligne) && courant.length) {
      blocs.push(courant.join("\n"));
      courant = [ligne];
    } else {
      courant.push(ligne);
    }
  }
  if (courant.length) blocs.push(courant.join("\n"));

  // 2. chaque bloc trop gros est reparti en paragraphes, avec recouvrement
  const out = [];
  for (const bloc of blocs) {
    const t = bloc.trim();
    if (!t) continue;
    if (Buffer.byteLength(t) <= max) {
      out.push(t);
      continue;
    }
    const paras = t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    let pile = [];
    let taille = 0;
    for (const p of paras) {
      const morceaux =
        Buffer.byteLength(p) > max ? couperEnDur(p, max) : [p];
      for (const morceau of morceaux) {
        const b = Buffer.byteLength(morceau);
        if (taille + b > max && pile.length) {
          out.push(pile.join("\n\n"));
          // recouvrement : le dernier paragraphe ouvre le segment suivant
          const dernier = pile[pile.length - 1];
          pile = [dernier];
          taille = Buffer.byteLength(dernier);
        }
        pile.push(morceau);
        taille += b;
      }
    }
    if (pile.length) out.push(pile.join("\n\n"));
  }
  return out.filter((s) => s.trim().length > 0);
}

/** Dernier recours : un paragraphe unique plus long que le plafond. */
function couperEnDur(texte, max) {
  const out = [];
  const lignes = texte.split("\n");
  let pile = [];
  let taille = 0;
  for (const l of lignes) {
    const b = Buffer.byteLength(l) + 1;
    if (taille + b > max && pile.length) {
      out.push(pile.join("\n"));
      pile = [];
      taille = 0;
    }
    if (b > max) {
      // une ligne seule depasse : coupe brutale, mais bornee et terminante
      for (let i = 0; i < l.length; i += max) out.push(l.slice(i, i + max));
      continue;
    }
    pile.push(l);
    taille += b;
  }
  if (pile.length) out.push(pile.join("\n"));
  return out.length ? out : [texte.slice(0, max)];
}

/**
 * Index de rappel d'un dossier memoire.
 *
 * `MEMORY.md` est EXCLU du corpus : il est deja injecte en entier au demarrage
 * par blocMemoire. Le rappeler serait du doublon pur, et il ferait du bruit
 * dans l'IDF puisqu'il resume toutes les autres notes.
 */
export function construireIndex(memoryDir, { segmentMax = SEGMENT_MAX } = {}) {
  const fichiers = listNotes(memoryDir).filter(
    (f) => path.basename(f) !== "MEMORY.md"
  );
  const notes = [];
  const segments = [];
  let cle = "";

  for (const fichier of fichiers) {
    let st;
    try {
      st = fs.statSync(fichier);
    } catch {
      continue;
    }
    cle += `${fichier}:${st.mtimeMs}:${st.size};`;
    let note;
    try {
      note = lireNote(fichier);
    } catch {
      continue;
    }
    const nom = note.frontmatter.name ?? path.basename(fichier, ".md");
    const description = note.frontmatter.description ?? "";
    const morceaux = segmenter(note.corps, { max: segmentMax });
    if (!morceaux.length) continue;

    // Jetons de NOM + DESCRIPTION : ils appartiennent a la NOTE, donc chacun
    // de ses segments en herite. La description qualifie la note entiere.
    const jetonsMeta = new Set([...tokeniser(nom), ...tokeniser(description)]);
    const idNote = notes.length;
    const corps = note.corps.trim();
    notes.push({
      fichier,
      nom,
      description,
      relatif: path.relative(memoryDir, fichier),
      nbSegments: morceaux.length,
      corps,
      octetsCorps: Buffer.byteLength(corps),
    });
    morceaux.forEach((texte, i) => {
      segments.push({
        idNote,
        index: i,
        texte,
        octets: Buffer.byteLength(texte),
        jetonsCorps: new Set(tokeniser(texte)),
        jetonsMeta,
      });
    });
  }

  // IDF au sens BM25, calcule sur les SEGMENTS : l'unite du document doit
  // etre celle de la recherche, sinon le poids des termes ne parle pas de
  // ce qu'on compare.
  const N = segments.length;
  const df = new Map();
  for (const s of segments) {
    for (const t of new Set([...s.jetonsCorps, ...s.jetonsMeta])) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }
  const idf = new Map();
  for (const [t, n] of df) {
    idf.set(t, Math.log(1 + (N - n + 0.5) / (n + 0.5)));
  }

  return { dossier: memoryDir, notes, segments, idf, N, cle };
}

/**
 * Requete d'un tour : le tour courant PLUS les precedents, poids decroissant.
 *
 * Un jeton vu dans plusieurs tours prend son poids le PLUS FRAIS (le max) et
 * n'est pas cumule : sinon repeter un mot trois fois suffirait a le rendre
 * decisif, ce qui mesurerait l'insistance et non la pertinence.
 */
export function construireRequete(tours, idf, opts = {}) {
  const fenetre = sabotaged("rappel-requete-dernier-message-seul")
    ? 1
    : opts.fenetre ?? FENETRE_TOURS;
  const decroissance = opts.decroissance ?? DECROISSANCE;
  const recents = (Array.isArray(tours) ? tours : [tours])
    .filter((t) => typeof t === "string" && t.trim())
    .slice(-Math.max(1, fenetre));

  const poids = new Map();
  recents.forEach((texte, i) => {
    // age 0 = tour courant (dernier de la liste)
    const age = recents.length - 1 - i;
    const facteur = Math.pow(decroissance, age);
    for (const t of new Set(tokeniser(texte))) {
      const base = idf.get(t);
      if (base === undefined || base < IDF_MIN) continue; // non discriminant
      const p = base * facteur;
      if (p > (poids.get(t) ?? 0)) poids.set(t, p);
    }
  });

  let masse = 0;
  for (const p of poids.values()) masse += p;
  return { poids, masse, tours: recents.length };
}

/**
 * Selection des segments a rappeler.
 *
 * Rend TOUJOURS une trace, y compris quand rien n'est retenu. "Rien n'a ete
 * injecte" doit se distinguer en trois causes : rien de pertinent, deja servi
 * recemment, ou moteur mort. Les confondre est ce qui nous a coute des heures
 * (lecon du lot temoin, 5ffcbaa).
 */
export function selectionner(index, requeteOuListe, opts = {}) {
  // LA FENETRE EST UNE CHANCE DE PLUS, JAMAIS UNE DILUTION.
  //
  // Defaut mesure en session reelle le 24/07 : au tour 2, sur un CHANGEMENT DE
  // SUJET, la note pertinente n'etait plus rappelee. Cause : les jetons du
  // tour 1 entraient dans la MASSE de la requete (le denominateur), donc la
  // note du tour 2 couvrait une fraction plus faible et tombait sous le seuil.
  // La fenetre, ajoutee pour rattraper les formulations vagues, faisait perdre
  // les changements de sujet - elle deplacait le silence au lieu de le
  // reduire.
  //
  // Correction : on evalue DEUX requetes, le tour courant SEUL et la fenetre
  // complete, et on garde le MEILLEUR score par segment. Un tour precis se
  // juge sur lui-meme ; un tour vague est rattrape par sa fenetre. Aucune des
  // deux situations ne peut plus penaliser l'autre.
  const requetes = (Array.isArray(requeteOuListe) ? requeteOuListe : [requeteOuListe]).filter(
    (r) => r && r.masse > 0
  );
  const requete = requetes[0] ?? { poids: new Map(), masse: 0 };
  const tour = opts.tour ?? 0;
  const maintenant = opts.maintenant ?? Date.now();
  const servis = opts.servis ?? new Map();
  const seuil = opts.seuil ?? SEUIL;
  const plancher = opts.plancher ?? PLANCHER;
  const plafond = opts.plafond ?? PLAFOND_RAPPEL;
  const noteMax = opts.noteMax ?? NOTE_ENTIERE_MAX;

  const trace = {
    segments_evalues: index.segments.length,
    notes: index.notes.length,
    jetons_requete: requete.poids.size,
    masse_requete: arrondi(requete.masse),
    // Les DEUX requetes evaluees (tour seul, fenetre). Les tracer separement
    // permet de voir laquelle a fait remonter une note - sans quoi un reglage
    // de fenetre se deboguerait a l'aveugle.
    requetes_evaluees: (Array.isArray(requeteOuListe) ? requeteOuListe : [requeteOuListe])
      .filter(Boolean)
      .map((r) => ({ jetons: r.poids.size, masse: arrondi(r.masse) })),
    seuil,
    plancher,
    retenus: [],
    meilleur_rejete: null,
    supprimes_anti_repetition: [],
    octets_injectes: 0,
    coupe: false,
    non_injectes: [],
  };

  // Une requete sans jeton discriminant ne peut RIEN etablir. On sort avant de
  // diviser par zero : un score 0/0 serait une forme degeneree qui vaudrait
  // "tout est pertinent" ou "rien ne l'est" selon l'arrondi.
  if (!requetes.length || !index.segments.length) {
    trace.raison = !index.segments.length
      ? "corpus vide : aucun segment a evaluer"
      : "aucun jeton discriminant dans la requete";
    return { retenus: [], trace };
  }

  const toujoursVrai = sabotaged("rappel-seuil-toujours-vrai");
  const marqueurPersistant = sabotaged("rappel-marqueur-persistant");

  const candidats = [];
  for (const s of index.segments) {
    // MEILLEURE des requetes evaluees (tour seul / fenetre). Voir plus haut :
    // la fenetre ajoute une chance, elle n'en retire jamais une.
    let couvert = 0;
    let score = 0;
    let termes = [];
    for (const req of requetes) {
      let c = 0;
      const t2 = [];
      for (const [t, p] of req.poids) {
        // Nom et description comptent plein, le corps sature a POIDS_CORPS.
        // Facteur dans [0,1] : le score reste borne, donc le seuil reste
        // comparable d'un agent a l'autre.
        const presence = s.jetonsMeta.has(t)
          ? 1
          : s.jetonsCorps.has(t)
            ? POIDS_CORPS
            : 0;
        if (!presence) continue;
        c += p * presence;
        t2.push(t);
      }
      const sc = c / req.masse;
      if (sc > score) {
        score = sc;
        couvert = c;
        termes = t2;
      }
    }
    const passe = toujoursVrai || (score >= seuil && couvert >= plancher);
    if (!passe) {
      if (!trace.meilleur_rejete || score > trace.meilleur_rejete.score) {
        trace.meilleur_rejete = {
          note: index.notes[s.idNote]?.nom ?? "?",
          score: arrondi(score),
          masse: arrondi(couvert),
        };
      }
      continue;
    }
    candidats.push({ segment: s, score, masse: couvert, termes });
  }

  // Tri stable et TOTALEMENT deterministe : a score egal, on departage par
  // note puis par index de segment. Sans cle de rupture, l'ordre dependrait
  // de l'ordre de lecture du disque et les vecteurs deviendraient flottants.
  candidats.sort(
    (a, b) =>
      b.score - a.score ||
      a.segment.idNote - b.segment.idNote ||
      a.segment.index - b.segment.index
  );

  const retenus = [];
  const notesRetenues = new Set();
  let octets = 0;
  for (const c of candidats) {
    // UN SEUL SEGMENT PAR NOTE, le meilleur (les candidats sont deja tries).
    // C'est la conception ("le score d'une note est celui de son meilleur
    // segment") et c'est aussi une barriere anti-surcharge a part entiere :
    // sans elle une note longue contribuerait vingt passages et remplirait le
    // plafond a elle seule - le defaut de longueur reviendrait par la porte de
    // l'injection apres avoir ete chasse par celle du score.
    if (notesRetenues.has(c.segment.idNote)) continue;
    const note = index.notes[c.segment.idNote];
    // Note entiere tant qu'elle tient dans son budget, sinon le meilleur
    // passage. Voir NOTE_ENTIERE_MAX : scorer par segment et injecter par
    // segment amputait la regle quand la question portait sur le symptome.
    const integrale = (note?.octetsCorps ?? Infinity) <= noteMax;
    const texte = integrale ? note.corps : c.segment.texte;
    const taille = Buffer.byteLength(texte);

    // CLE D'ANTI-REPETITION = L'UNITE REELLEMENT INJECTEE, et pas le segment
    // qui a gagne le score. Defaut trouve par le vecteur a sec le 24/07 :
    // avec une cle par segment, une note injectee INTEGRALEMENT revenait au
    // tour suivant par un AUTRE de ses segments - l'anti-repetition etait
    // contournee par sa propre cle, en silence, tout en se declarant active.
    // Pour une note trop longue pour tenir entiere, les passages sont des
    // contenus DIFFERENTS : la cle reste par segment, sinon on interdirait un
    // rappel legitime.
    const cle = integrale ? `N${c.segment.idNote}` : `N${c.segment.idNote}#${c.segment.index}`;
    const vu = servis.get(cle);
    if (vu) {
      // ANTI-REPETITION A EXPIRATION. Les deux bornes doivent tenir pour que
      // la note reste retenue ; l'une qui lache suffit a la liberer.
      //
      // Le levier remet le motif de bug qui nous poursuit : un marqueur "deja
      // livre" qui SURVIT a son evenement. Il a deja coute deux lots (curseur
      // d'ack, marqueur de rituel).
      const encoreFrais = marqueurPersistant
        ? true
        : tour - vu.tour < ANTI_REPET_TOURS && maintenant - vu.ts < ANTI_REPET_MS;
      if (encoreFrais) {
        trace.supprimes_anti_repetition.push({
          note: index.notes[c.segment.idNote]?.nom ?? "?",
          score: arrondi(c.score),
          revient_au_tour: vu.tour + ANTI_REPET_TOURS,
        });
        continue;
      }
    }
    if (octets + taille > plafond && retenus.length) {
      trace.coupe = true;
      trace.non_injectes.push(note?.nom ?? "?");
      continue;
    }
    octets += taille;
    notesRetenues.add(c.segment.idNote);
    retenus.push({ ...c, note, texte, integrale, octets: taille, cle });
    trace.retenus.push({
      note: note?.nom ?? "?",
      integrale,
      segment: integrale ? null : c.segment.index,
      sur: note?.nbSegments ?? 1,
      octets: taille,
      score: arrondi(c.score),
      masse: arrondi(c.masse),
      termes: c.termes.slice(0, 8),
    });
  }

  trace.octets_injectes = octets;
  if (!retenus.length && !trace.raison) {
    trace.raison = trace.supprimes_anti_repetition.length
      ? "pertinent mais deja servi recemment (anti-repetition)"
      : "aucun segment n'a franchi les deux barrieres";
  }
  return { retenus, trace };
}

const arrondi = (n) => Math.round(n * 1000) / 1000;

/**
 * Bloc a poser en `additionalContext`, ou null.
 *
 * SON LIBELLE EST UNE PIECE MESUREE, PAS UNE PROSE. Meme avertissement que
 * memory/injection.mjs:141-153, et pour la meme mesure : un bloc qui laisse
 * entendre que le vrai contenu est ailleurs pousse l'agent a se declarer
 * ignorant de ce qu'il a sous les yeux. Mesure du lot temoin (24/07) : avec un
 * resume sous les yeux, l'agent n'ouvre PAS la note, 15 fois sur 20. Concevoir
 * en supposant qu'il ira lire serait concevoir CONTRE une mesure.
 *
 * D'ou la distinction, vraie dans les deux cas :
 *  - note tenant en UN segment : aucune incompletude n'est mentionnee, il n'y
 *    en a pas ;
 *  - note segmentee : on DIT que c'est un extrait et on nomme la note, parce
 *    que l'omission est REELLE et qu'un cas particulier peut vivre ailleurs.
 * Annoncer une incompletude vraie est l'inverse du defaut du temoin, qui
 * annoncait une incompletude fausse.
 */
export function blocRappel(retenus, trace, opts = {}) {
  // FALSIFICATION : le levier calcule tout et ne pose RIEN. Une regle qui ne
  // vit que dans une note doit alors devenir inapplicable pour l'agent.
  if (sabotaged("rappel-non-injecte")) return null;
  if (!retenus.length) return null;

  const lignes = [
    "RAPPEL DE MEMOIRE - ce que tu SAIS et qui s'applique a ce tour.",
    "Le texte ci-dessous est dans ton contexte : tu le connais deja, tu n'as",
    "aucun fichier a ouvrir pour t'en servir ni pour y repondre. Applique-le.",
  ];

  for (const r of retenus) {
    const note = r.note ?? {};
    lignes.push("");
    lignes.push(
      r.integrale
        ? `--- "${note.nom}" (note "${note.relatif}", INTEGRALE) ---`
        : `--- "${note.nom}" - PASSAGE ${r.segment.index + 1} sur ${note.nbSegments} de la note "${note.relatif}" ---`
    );
    lignes.push(r.texte);
    // Une incompletude n'est annoncee que lorsqu'elle est REELLE. Le defaut
    // mesure du lot temoin etait d'en annoncer une FAUSSE : l'agent concluait
    // que le vrai contenu etait ailleurs et se declarait ignorant de ce qu'il
    // avait sous les yeux. Dire une incompletude vraie est l'inverse de cette
    // erreur, pas sa repetition.
    if (!r.integrale) {
      lignes.push(
        `(Ce passage est celui qui s'applique. La note "${note.relatif}"` +
          ` fait autorite s'il te faut un cas particulier absent ci-dessus.)`
      );
    }
  }

  // FALSIFICATION : le levier rend la coupe MUETTE. Une troncature qui ne se
  // dit pas fait croire l'agent complet alors qu'il ne l'est pas - exactement
  // ce que le bloc d'index refuse deja (injection.mjs:124-131).
  if (trace?.coupe && !sabotaged("rappel-coupe-muette")) {
    lignes.push("");
    lignes.push(
      `ATTENTION : ${trace.non_injectes.length} autre(s) passage(s) pertinent(s)` +
        ` ne sont PAS ci-dessus (plafond de ${opts.plafond ?? PLAFOND_RAPPEL} octets) :` +
        ` ${trace.non_injectes.join(", ")}. Ouvre "${opts.rel ?? "memory"}/" pour les lire.`
    );
  }
  return lignes.join("\n");
}

/**
 * Moteur d'un agent : index en cache et anti-repetition.
 *
 * L'index est reconstruit des que la liste de fichiers ou un mtime change : un
 * agent ecrit dans sa propre memoire pendant sa session, et un index fige lui
 * cacherait la note qu'il vient d'ecrire.
 */
export function creerMoteur(agentDir, opts = {}) {
  const servis = new Map();
  const historique = [];
  let tour = 0;
  let index = null;

  const dossier = () => resoudreDossierMemoire(agentDir);

  function fraichir() {
    const dir = dossier();
    if (!dir) {
      index = null;
      return null;
    }
    const neuf = construireIndex(dir, opts);
    if (!index || index.cle !== neuf.cle || index.dossier !== neuf.dossier) {
      index = neuf;
    }
    return index;
  }

  return {
    /** Un tour : rend le bloc a poser (ou null) et la trace a emettre. */
    pourTour(texte, { maintenant = Date.now() } = {}) {
      tour += 1;
      if (typeof texte === "string" && texte.trim()) historique.push(texte);
      const idx = fraichir();
      if (!idx) {
        return {
          bloc: null,
          trace: { tour, raison: "aucun dossier de memoire pour cet agent", retenus: [] },
        };
      }
      // DEUX requetes : le tour courant SEUL, et la fenetre glissante. La
      // seconde rattrape les formulations vagues, la premiere protege les
      // changements de sujet. Le moteur garde le meilleur des deux.
      const requeteTour = construireRequete([texte ?? ""], idx.idf, opts);
      const requeteFenetre = construireRequete(historique, idx.idf, opts);
      const { retenus, trace } = selectionner(idx, [requeteTour, requeteFenetre], {
        ...opts,
        tour,
        maintenant,
        servis,
      });
      // La cle vient de la selection, jamais recalculee ici : deux formules de
      // cle qui divergeraient rendraient l'anti-repetition inoperante sans
      // qu'aucun test ne le voie.
      for (const r of retenus) servis.set(r.cle, { tour, ts: maintenant });
      const rel = path.relative(agentDir, idx.dossier) || "memory";
      return { bloc: blocRappel(retenus, trace, { ...opts, rel }), trace: { tour, ...trace } };
    },
    /** Pour les vecteurs : etat interne observable, jamais utilise en prod. */
    _etat: () => ({ tour, servis: new Map(servis), index }),
  };
}
