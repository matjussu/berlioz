// LE MAGASIN DES ARBITRAGES - lot 1 du chantier 4.0.
//
// UN SEUL OBJET, DEUX ETATS. Correction de conception de Matteo du 31/07 a
// 17h41 : un arbitrage et une decision de projet ne sont pas deux objets. Un
// arbitrage est une decision QUI N'EST PAS ENCORE PRISE ; une decision de
// projet est la meme UNE FOIS REPONDUE, avec le motif qui l'a produite. Un
// seul cycle de vie, un seul magasin, pas deux registres.
//
// POURQUOI CE MAGASIN N'EST PAS `decisions.jsonl`, ET CE N'EST PAS UNE
// PREFERENCE. `decisions.jsonl` vit dans le dossier d'UN projet
// (`projects/<slug>/decisions.jsonl`, cree en `projects/model.mjs`, ecrit en
// `supervisor.mjs` verbe `project.decision`). Le cas central de ce chantier -
// l'arbitrage d'un agent qui n'a pas encore de projet, celui que Matteo allume
// depuis son telephone - N'A PAS DE DOSSIER OU ETRE ECRIT. C'est une
// impossibilite d'ecriture, pas un avis d'architecture. Verifie le 02/08 :
// les deux fichiers presents sur disque (`ridlkod`, `roster-poc`) font 0 octet,
// donc il n'y a rien a migrer.
//
// LE PROJET EST UN ATTRIBUT, JAMAIS UNE CLE DE RAPPROCHEMENT. C'est ce qui
// rend un arbitrage impossible a jeter, contrairement a `order-blocked` que
// `ordersFromBus` abandonne quand l'ordre est inconnu. Corollaire tenu ici :
// AUCUNE FONCTION DE CE MODULE NE DEVINE UN PROJET. Le rattachement est un
// geste explicite, date et trace (`rattacher`). Rattacher au premier projet
// venu rangerait une question au mauvais endroit AVEC L'APPARENCE D'AVOIR BIEN
// FAIT.
//
// FORME : parallele au hub d'approbation (`services/hub/`) - un etat courant
// dans un JSON reecrit en entier, un journal append-only a cote. Meme forme,
// autre nature : une approbation AUTORISE, un arbitrage TRANCHE. Les deux ne
// se fondent jamais dans une meme liste.
//
// AUCUN SEUIL DE VIEILLISSEMENT N'EST POSE ICI, ET C'EST DELIBERE. Le passage
// `en-attente` -> `a-revalider` appartient au lot 4. Aucune mesure ne fonde un
// delai aujourd'hui : la file du hub porte 6 entrees, toutes `approved`, et ce
// sont toutes des approbations d'OUTIL (releve le 02/08 sur
// `~/AgentDesk/services/hub/queue.json` ; la spec en annoncait 2, mesure du
// 31/07, la conclusion ne change pas). Le rythme de reponse a « puis-je lancer
// cette commande » ne dit rien de celui de « quelle direction je prends ». On
// INSTRUMENTE d'abord (dates de creation et de reponse, posees des maintenant),
// on seuillera quand on aura releve.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { sabotaged } from "../sabotage.mjs";

/** Vocabulaire du cycle de vie (spec section 3). Source unique. */
export const STATUTS = {
  EN_ATTENTE: "en-attente",
  REPONDU: "repondu",
  // Poses ici parce qu'ils sont le vocabulaire de l'objet, PAS parce qu'ils
  // sont atteignables : aucune transition ne les produit avant le lot 4.
  A_REVALIDER: "a-revalider",
  SANS_OBJET: "sans-objet",
};

export class MagasinArbitrages {
  /**
   * @param {object} opts
   * @param {string} opts.dir dossier du magasin (`services/decisions`)
   * @param {() => number} [opts.now]
   */
  constructor({ dir, now = () => Date.now() }) {
    this.dir = dir;
    this.now = now;
    fs.mkdirSync(dir, { recursive: true });
  }

  // ---------- persistance ----------

  get fichierFile() {
    return path.join(this.dir, "file.json");
  }

  get fichierJournal() {
    return path.join(this.dir, "journal.jsonl");
  }

  lireFile() {
    if (!fs.existsSync(this.fichierFile)) return {};
    return JSON.parse(fs.readFileSync(this.fichierFile, "utf8"));
  }

  ecrireFile(file) {
    fs.writeFileSync(this.fichierFile, JSON.stringify(file, null, 2) + "\n");
  }

  /**
   * Journal append-only. Il n'est pas decoratif : c'est le compteur INDEPENDANT
   * du chemin de lecture, et c'est lui qui rend le compte de `compte()`
   * incapable de mentir. Deriver les deux nombres de la meme source rendrait la
   * comparaison tautologique - elle serait verte y compris quand tout se perd.
   */
  noter(entree) {
    fs.appendFileSync(
      this.fichierJournal,
      JSON.stringify({ ts: new Date(this.now()).toISOString(), ...entree }) + "\n"
    );
  }

  lireJournal() {
    if (!fs.existsSync(this.fichierJournal)) return [];
    return fs
      .readFileSync(this.fichierJournal, "utf8")
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l));
  }

  // ---------- creation ----------

  /**
   * Pose un arbitrage. `agent` est impose par l'appelant de confiance (le
   * superviseur le tient du canal IPC), jamais lu d'une charge utile.
   *
   * `projet` et `ordre` sont FACULTATIFS, et le cas ou ils sont tous les deux
   * absents est le cas NORMAL, pas le cas limite : un agent commence sans
   * projet, jusqu'au moment ou Matteo lui dit sur quoi on travaille
   * (reformulation de Matteo du 31/07 a 17h45).
   *
   * `recommandation` est OBLIGATOIRE. Ce n'est pas du confort : une question
   * sans recommandation transfere a Matteo le travail d'INSTRUCTION au lieu de
   * la decision.
   */
  poser({
    agent,
    question,
    recommandation,
    contexte = null,
    options = null,
    bloquant = false,
    projet = null,
    ordre = null,
  }) {
    if (!agent || !String(agent).trim()) throw new Error("agent demandeur requis");
    if (!question || !String(question).trim()) throw new Error("question requise");
    if (!recommandation || !String(recommandation).trim())
      throw new Error(
        "recommandation requise : une question sans recommandation transfere le travail d'instruction"
      );

    // SABOTAGE - c'est le defaut qu'on repare, rendu reproductible a volonte :
    // on remet une cle de rapprochement obligatoire a l'EMISSION. L'arbitrage
    // de l'agent sans projet disparait alors, et le vecteur doit rougir.
    if (sabotaged("arbitrage-projet-obligatoire") && !projet)
      throw new Error("projet requis");

    const id = crypto.randomUUID();
    const entree = {
      id,
      agent,
      question: String(question),
      contexte,
      options: options ?? null,
      recommandation: String(recommandation),
      bloquant: Boolean(bloquant),
      // Attributs, jamais des cles. Ecrits meme absents pour que la relecture
      // rende un objet de forme constante : un champ qui apparait et disparait
      // selon le cas se lit comme une donnee manquante et non comme un vide su.
      projet: projet ?? null,
      ordre: ordre ?? null,
      statut: STATUTS.EN_ATTENTE,
      reponse: null,
      cree_le: new Date(this.now()).toISOString(),
      repondu_le: null,
      rattachements: [],
    };
    const file = this.lireFile();
    file[id] = entree;
    this.ecrireFile(file);
    this.noter({ evenement: "pose", id, agent, projet: entree.projet, ordre: entree.ordre });
    return entree;
  }

  // ---------- lecture ----------

  /**
   * Tous les arbitrages, ou ceux d'un statut. AUCUN FILTRE DE RATTACHEMENT :
   * c'est la lecture qui ne filtre pas, celle sur laquelle l'accueil se
   * branchera au lot 2. Les vues qui filtrent (planning, page projet) filtrent
   * CHEZ ELLES, et peuvent manquer des choses par construction - ce qui n'est
   * acceptable que parce que celle-ci ne le peut pas.
   */
  liste({ statut = null } = {}) {
    let entrees = Object.values(this.lireFile());

    // SABOTAGE - le second visage du meme defaut, cote LECTURE cette fois :
    // l'objet est bien ecrit, mais le chemin de lecture le laisse tomber parce
    // qu'il n'a pas de projet. Le compte de `compte()` doit alors diverger.
    if (sabotaged("arbitrage-lecture-par-projet"))
      entrees = entrees.filter((e) => e.projet);

    if (statut) entrees = entrees.filter((e) => e.statut === statut);
    return entrees.sort((a, b) => a.cree_le.localeCompare(b.cree_le));
  }

  lire(id) {
    return this.lireFile()[id] ?? null;
  }

  /**
   * LE COMPTE QUI NE PEUT PAS MENTIR.
   *
   * `poses` vient du journal append-only, `rendus` du chemin de lecture. Les
   * deux nombres n'ont pas la meme source, donc leur egalite est une
   * INFORMATION : si la lecture laisse tomber un objet, elle se voit. Un compte
   * derive de la seule lecture dirait « rien ne se perd » exactement comme il
   * dirait « je ne compte rien ».
   */
  compte() {
    const poses = this.lireJournal().filter((l) => l.evenement === "pose").length;
    const rendus = this.liste().length;
    return { poses, rendus, coherent: poses === rendus };
  }

  // ---------- liaison tardive du projet ----------

  /**
   * Attache un projet APRES COUP, avec sa trace. Jamais par inference : le
   * projet arrive ici parce que quelqu'un l'a dit - l'agent quand il l'apprend,
   * ou Matteo en repondant - et `par` dit lequel.
   */
  rattacher({ id, projet, ordre = null, par }) {
    if (!par || !String(par).trim()) throw new Error("auteur du rattachement requis");
    const file = this.lireFile();
    const entree = file[id];
    if (!entree) throw new Error(`arbitrage inconnu: ${id}`);
    if (!projet && !ordre) throw new Error("rien a rattacher");
    const avant = { projet: entree.projet, ordre: entree.ordre };
    if (projet) entree.projet = projet;
    if (ordre) entree.ordre = ordre;
    entree.rattachements.push({
      le: new Date(this.now()).toISOString(),
      par,
      avant,
      apres: { projet: entree.projet, ordre: entree.ordre },
    });
    file[id] = entree;
    this.ecrireFile(file);
    this.noter({ evenement: "rattache", id, par, projet: entree.projet, ordre: entree.ordre });
    return entree;
  }

  // ---------- reponse ----------

  /**
   * Repondre fait passer l'arbitrage a son second etat. Le geste SAIT ECHOUER :
   * repondre a un arbitrage deja repondu le dit, plutot que d'ecraser en
   * silence une reponse deja donnee.
   *
   * SANS APPELANT AVANT LE LOT 3, et c'est dit plutot que cache : les deux
   * surfaces qui portent ce geste (bureau et telephone) sont livrees la-bas,
   * de meme que la consignation du repondu en decision de projet. Ce qui vit
   * ici est le cycle de vie de l'objet, exerce par son vecteur.
   */
  repondre({ id, reponse, par }) {
    if (!par || !String(par).trim()) throw new Error("auteur de la reponse requis");
    if (reponse === undefined || reponse === null || !String(reponse).trim())
      throw new Error("reponse vide");
    const file = this.lireFile();
    const entree = file[id];
    if (!entree) throw new Error(`arbitrage inconnu: ${id}`);
    if (entree.statut !== STATUTS.EN_ATTENTE)
      throw new Error(`arbitrage deja ${entree.statut}: ${id}`);
    entree.statut = STATUTS.REPONDU;
    entree.reponse = { texte: String(reponse), par };
    entree.repondu_le = new Date(this.now()).toISOString();
    file[id] = entree;
    this.ecrireFile(file);
    this.noter({ evenement: "repondu", id, par });
    return entree;
  }
}
