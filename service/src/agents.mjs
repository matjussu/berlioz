// Les agents : leur fiche, leur etat, leur terminal. Ne connait d'un harnais que ses gestes.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { estPersistant } from "./courrier.mjs";
import { enTour, estAllume, estLa, estSuspendu, suivant, vieNeuve } from "./etats.mjs";
import { ecrireFichier, ecrireJson, heure, jour, lireJson } from "./fichiers.mjs";
import { PRINCIPAL, RESERVES, enNom, identifiant, lireNomAffiche, memeNom } from "./noms.mjs";
import { dossierProjet } from "./projets.mjs";
import { ErreurRequete, PERDU } from "./protocole.mjs";
import { clesInconnues, direInconnue, lireFichier, lireReglages, lireRefus } from "./reglages.mjs";

const TYPES = ["principal", "persistant", "travail", "equipier"];
const DERIVES = ["reponse", "interruption"]; // devines, notes seulement s'ils changent quelque chose
const PRET_MS = 15_000;
const DEMARRAGE_MS = 5000;
const COLLAGE_MS = 5000;
const ENTRE_RELANCES_MIN = 10;
const RELANCE_MS = ENTRE_RELANCES_MIN * 60_000;
// Apres une limite d'usage : une marge apres l'heure de retour, puis un agent a la fois.
const MARGE_MS = 60_000;
const ECART_MS = 20_000;
// Apres une panne de Claude : trois essais, comptes en minutes depuis la coupure, puis Berlioz renonce.
const ESSAIS_MIN = [5, 15, 45];
const SANS_REPRISE = { reprise_prevue: null, essai: null, essais: null };
const ACTIVITE_MS = 10 * 60_000;
const JOURNAL_TERMINAL_MS = 5000;
const JOURNAL_TERMINAL_MAX = 200_000;
const reel = (d) => { try { return fs.realpathSync(d); } catch { return null; } };
function creerDossier(dossier) {
  fs.mkdirSync(path.dirname(dossier), { recursive: true, mode: 0o700 });
  try { fs.mkdirSync(dossier, { mode: 0o700 }); } catch (e) {
    if (e.code !== "EEXIST") throw e;
    throw new ErreurRequete(`There is already a folder at ${dossier}. Choose that folder to use what it holds, or give this agent another name.`);
  }
}
function dossierReel(chemin) {
  const vrai = path.isAbsolute(chemin) ? reel(chemin) : null;
  if (!vrai || !fs.statSync(vrai).isDirectory()) throw new ErreurRequete("Berlioz can't find this folder. Choose another one.");
  return vrai;
}
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

const eteint = (a) => `${a.fiche.nom_affiche} is off.`;

export class Agents {
  #agents = new Map(); // nom -> { fiche, vie, terminal, lancement, dernier, ... }
  #gele = false;
  #derniereReprise = 0;
  #clesDites = new Set();
  #memoire = { avant: null, vu: tuesFauteDeMemoire() };
  // Posees par le service (regles.mjs) ; sans elles, un agent n'a ni mission ni courrier controle.
  regles = null;

  // `sabotage` : leviers de falsification de la recette (reprise-neuve, mort-muette). `minute-breve` n'en est pas un :
  // la recette ne peut pas attendre trois quarts d'heure.
  constructor({ lieux, harnais, emettre, noter = () => {}, abimes = null, sabotage = "" }) {
    Object.assign(this, { lieux, harnais, emettre, noter, sabotage, minute: sabotage === "minute-breve" ? 2000 : 60_000 });
    for (const nom of fs.readdirSync(lieux.agents)) {
      let fiche = null;
      try {
        fiche = lireJson(lieux.agent(nom).fiche);
        if (fiche && typeof fiche.nom !== "string") throw new Error("it isn't an agent");
      } catch (e) {
        fiche = null;
        abimes?.signaler("agent", nom, lieux.agent(nom).fiche, e.message);
      }
      if (!fiche || fiche.retire) continue;
      this.#ajouter(fiche);
    }
    this.#relireActivite();
  }

  #ajouter(fiche) {
    fiche.nom_affiche ??= fiche.nom;
    fiche.interruption ??= null;
    if (fiche.interruption) fiche.interruption.expliquee ??= true; // ecrite avant ce champ
    const a = {
      fiche, vie: vieNeuve(fiche.etat, fiche.question ?? null), terminal: null, lancement: null,
      programme: null, coupe: false, relance: null, dernier: 0, activite: [], taille: {}, extinction: null, demandee: false,
      // La panne de Claude en cours. `quand` : la coupure ; `depuis` : d'ou se comptent les essais, « Turn on » le remet
      // a zero. { quand, depuis, faites, prevue, passagere, relance, prise, renonce }, ou null.
      panne: null,
    };
    this.#agents.set(fiche.nom, a);
    if (estSuspendu(fiche)) this.#relireRelances(a);
    a.desabonner = this.harnais[fiche.harnais]?.signaux(fiche, (s) => this.#signal(a, s)) ?? null;
    return a;
  }

  #trouver(nom) {
    const a = this.#agents.get(nom);
    if (!a) throw new ErreurRequete(`Berlioz has no agent called ${nom}. Choose one from the list.`);
    return a;
  }

  #harnais(a) {
    const h = this.harnais[a.fiche.harnais];
    if (!h) throw new ErreurRequete(`Berlioz can't run ${a.fiche.nom_affiche}: this version doesn't know ${a.fiche.harnais}. Update Berlioz.`);
    return h;
  }

  // ---- lecture ----

  fiche(nom) { return { ...this.#trouver(nom).fiche }; }

  fiches() { return [...this.#agents.values()].map((a) => a.fiche); }

  lister() {
    return [...this.#agents.values()].map((a) => ({
      ...a.fiche,
      jauge: this.harnais[a.fiche.harnais]?.jauge(a.fiche) ?? null,
      activite: recente(a),
    }));
  }

  // ---- vie d'un agent ----

  ouvrir({ type, projet = null, parent = null, role = null, nom_affiche = null, dossier: voulu = null }) {
    if (!TYPES.includes(type)) throw new ErreurRequete(PERDU);
    let affiche = lireNomAffiche(nom_affiche);
    let place;
    let neuf = null; // le dossier que Berlioz cree pour cet agent, quand l'utilisateur n'en choisit pas
    const chez = (dossier, nom) => (dossier ? this.#dossierLibre(dossier) : (neuf = path.join(this.lieux.persistants, nom)));
    if (type === "principal") {
      if ([...this.#agents.values()].some((a) => a.fiche.type === "principal")) {
        throw new ErreurRequete("There is already a main agent, and Berlioz has only one. Use that one.");
      }
      const { nom, dossier } = lireReglages(this.lieux).principal ?? {};
      affiche ??= lireNomAffiche(nom) ?? PRINCIPAL.nom_affiche;
      const choisi = identifiant(affiche);
      const id = !choisi || RESERVES.includes(choisi) ? PRINCIPAL.nom : choisi;
      place = { nom: id, dossier: chez(voulu || dossier, id), projet: null, parent: null };
      if (this.#pris(place.nom)) throw new ErreurRequete(`Another agent is already called ${place.nom}. Choose another name for the main agent in the settings.`);
    } else if (type === "persistant") {
      if (!affiche) throw new ErreurRequete("Give this agent a name first.");
      const choisi = identifiant(affiche);
      const nom = choisi ? this.#identifier(choisi) : this.#numeroter("agent");
      // Au nom demande, pas a l'identifiant numerote : « Scout » retire puis refait retrouve son ancien dossier par le
      // refus, au lieu d'en recevoir un vide.
      place = { nom, dossier: chez(voulu, choisi || nom), projet: null, parent: null };
    } else if (type === "equipier") {
      if (!parent) throw new ErreurRequete("Choose the agent this teammate will help.");
      const p = this.#trouver(parent).fiche;
      if (p.type !== "travail") throw new ErreurRequete(`${p.nom_affiche} can't have teammates. Choose an agent that works on a mission.`);
      const r = enNom(role || "teammate");
      if (!r) throw new ErreurRequete("Berlioz can't make a name from this role. Use one or two words, with letters or digits.");
      place = { nom: this.#numeroter(`${p.nom}.${r}`), dossier: p.dossier, projet: p.projet, parent: p.nom };
    } else {
      const dossier = projet ? dossierProjet(this.lieux, projet) : this.lieux.missions;
      const choisi = identifiant(affiche);
      place = { nom: choisi ? this.#identifier(choisi) : this.#numeroter((projet && enNom(projet)) || "work"), dossier, projet: projet || null, parent: null };
    }
    if (affiche) this.#refuserDoublon(affiche);
    if (neuf) creerDossier(neuf);
    const maintenant = heure();
    const fiche = {
      nom: place.nom, nom_affiche: affiche ?? place.nom, type, harnais: "claude-code", dossier: place.dossier, projet: place.projet,
      mission: null, parent: place.parent, session: null, cree: maintenant, etat: "eteint", depuis: maintenant,
      question: null, attend: null, interruption: null, origine: "berlioz",
    };
    fs.mkdirSync(this.lieux.agent(fiche.nom).dossier, { mode: 0o700, recursive: true });
    const a = this.#ajouter(fiche);
    try {
      if (type === "travail") fiche.mission = this.regles?.ouvrirMission(fiche) ?? null;
      if (type === "equipier") this.regles?.ajouterEquipier(fiche, role);
      this.#demarrer(a, false);
    } catch (e) {
      a.desabonner?.();
      this.#agents.delete(fiche.nom);
      fs.rmSync(this.lieux.agent(fiche.nom).dossier, { recursive: true, force: true });
      if (fiche.mission) fs.rmSync(fiche.mission, { recursive: true, force: true });
      if (neuf) try { fs.rmdirSync(neuf); } catch { /* deja rempli : on n'efface rien */ }
      throw e;
    }
    return { ...a.fiche, avertissement: this.#partage(fiche) };
  }

  // Ce qu'il faut savoir d'un dossier avant d'y ouvrir un agent persistant. Rien n'est lance ni ecrit.
  examiner(chemin) {
    const dossier = dossierReel(chemin);
    let refus = null;
    try { this.#dossierLibre(dossier); } catch (e) { refus = e.message; }
    const agents = this.fiches().filter((f) => f.type !== "equipier" && (estPersistant(f) || estLa(f)) && reel(f.dossier) === dossier)
      .map(({ nom, nom_affiche, type, etat }) => ({ nom, nom_affiche, type, etat }));
    return { dossier, refus, agents, ...this.harnais["claude-code"].examiner(dossier) };
  }

  // L'agent quitte Berlioz. Son dossier de travail n'est pas touche. Sa fiche reste dans `agents/`, marquee : son
  // identifiant ne servira pas a un autre, a qui l'on attribuerait ses messages.
  async retirer(nom) {
    const a = this.#trouver(nom);
    const { type, nom_affiche } = a.fiche;
    if (type === "principal") throw new ErreurRequete(`${nom_affiche} is the main agent, and Berlioz needs one. You can turn it off, not remove it.`);
    if (type !== "persistant") throw new ErreurRequete(`${nom_affiche} works on a mission. Finish the mission or turn the agent off: it leaves the list by itself.`);
    await a.reprise?.catch(() => {});
    await this.eteindre(nom);
    ecrireJson(this.lieux.agent(nom).fiche, { ...a.fiche, retire: heure() });
    a.desabonner?.();
    this.#agents.delete(nom);
    this.emettre("agent.retire", { nom });
  }

  // Seul le nom affiche change : dossiers, commandes et messages gardent l'identifiant. Vide : il y revient.
  nommer(nom, voulu) {
    const a = this.#trouver(nom);
    const nom_affiche = lireNomAffiche(voulu) ?? nom;
    if (nom_affiche !== nom) this.#refuserDoublon(nom_affiche, a);
    this.#poser(a, a.vie, { nom_affiche });
    return { ...a.fiche };
  }

  // `relance` : un agent que Claude avait coupe reprend son travail. Faux : quelqu'un va lui dire autre chose.
  async rallumer(nom, { relance = true } = {}) {
    const a = this.#trouver(nom);
    await a.extinction;
    if (estSuspendu(a.fiche)) {
      if (relance) {
        // L'utilisateur s'en occupe : le compte des essais repart, et il saura si cela rate encore.
        if (a.panne) a.panne = { ...a.panne, depuis: null, faites: 0, prevue: null, renonce: false };
        await this.#relancer(a);
      }
      else if (a.terminal?.vivant) {
        a.panne = null;
        await this.#harnais(a).fermerLimite(a.fiche);
        this.#poser(a, suivant(a.vie, { signal: "fin-de-tour" }));
      }
    }
    if (a.terminal?.vivant) return { ...a.fiche };
    if (this.regles?.estClose(a.fiche)) throw new ErreurRequete(`The mission of ${a.fiche.nom_affiche} is closed. Open a new agent.`);
    a.reprise ??= this.#finirAncien(a)
      .then(() => this.#demarrer(a, this.sabotage !== "reprise-neuve"))
      .finally(() => { a.reprise = null; });
    await a.reprise;
    return { ...a.fiche };
  }

  async eteindre(nom) {
    const a = this.#trouver(nom);
    if (a.terminal?.vivant) {
      a.demandee = true;
      a.extinction ??= this.#harnais(a).eteindre(a.fiche).then(() => a.constat).finally(() => { a.extinction = null; });
      await a.extinction;
    } else if (estSuspendu(a.fiche)) {
      // Coupe par Claude avant un redemarrage du service : plus de programme, mais une reprise peut etre prevue.
      a.panne = null;
      this.#poser(a, vieNeuve("eteint"));
      this.regles?.fin(a.fiche);
    }
    // Un equipier s'eteint avec son agent de travail.
    await Promise.all(this.fiches().filter((f) => f.parent === nom && estLa(f)).map((f) => this.eteindre(f.nom)));
    return { ...a.fiche };
  }

  // Au demarrage du service : chaque agent qui etait allume reprend sa conversation. Celui que l'utilisateur avait
  // eteint le reste, l'agent principal compris. L'un apres l'autre pour ne pas tous les lancer dans la meme seconde.
  async reprendreTous() {
    for (const a of this.#agents.values()) {
      // Le service s'est arrete entre la coupure et son explication. La conversation la donne encore ; une panne, elle,
      // n'est plus relancee seule : rien ne dit plus de quelle erreur il s'agissait.
      if (a.fiche.interruption?.expliquee === false) this.#expliquer(a, a.fiche.interruption, false);
      if (!estAllume(a.fiche.etat) || a.fiche.origine !== "berlioz" || a.terminal) continue;
      try {
        this.#relireCoupure(a);
        await this.rallumer(a.fiche.nom);
        this.noter(`${a.fiche.nom}: resumed${a.coupe ? ", its turn had been cut short" : ""}`);
        await Promise.race([this.#attendrePret(a, 5000).catch(() => {}), a.terminal.fin]);
        if (a.coupe) this.#reprendreTour(a);
        else this.#noterCoupure(a);
      } catch (e) {
        this.noter(`${a.fiche.nom}: could not be resumed (${e.message})`);
        a.coupe = false;
        this.#noterCoupure(a);
        this.#constater(a, {}, { cause: "pas-repris", ...a.arret, erreur: e.message });
      }
    }
  }

  // Arret du service : les fiches gardent leur dernier etat, pour que la reprise les retrouve
  // allumes. Sans ce gel, la fermeture que chacun signale en partant les noterait eteints.
  async arreter() {
    this.#gele = true;
    const vivants = [...this.#agents.values()].filter((a) => a.terminal?.vivant);
    // Si l'un d'eux ne peut pas revenir, voila depuis quand il est arrete.
    for (const a of vivants) if (a.programme) ecrireJson(this.lieux.agent(a.fiche.nom).programme, { ...this.#duProgramme(a), arret: heure() });
    for (const a of vivants) a.terminal.tuer("SIGHUP");
    await Promise.race([Promise.all(vivants.map((a) => a.terminal.fin)), dors(4000)]);
    for (const a of vivants) a.terminal.tuer("SIGKILL");
  }

  // ---- terminal ----

  // Tant qu'une question est ouverte a l'ecran (dossier de confiance, permission) ou qu'un brouillon
  // est dans la saisie, un texte suivi d'Entree y repondrait ou l'enverrait a la place de
  // l'utilisateur : on attend, puis on renonce. `attendreAllume` : attendre aussi un agent eteint.
  // `sansQuestion` : ne pas parler par-dessus une question que l'agent a posee a l'utilisateur.
  // Un agent coupe en plein tour attend sa relance : rien ne passe devant elle, un autre message ferait
  // croire que quelqu'un lui a dit la suite. `devant` : la relance elle-meme, ou l'utilisateur.
  async ecrire(nom, texte, { entree = true, patience = PRET_MS, attendreAllume = false, sansQuestion = false, devant = false, si = () => true } = {}) {
    const a = this.#trouver(nom);
    if (!a.terminal?.vivant && !attendreAllume) throw new ErreurRequete(eteint(a));
    if (devant && a.terminal?.vivant) await this.#harnais(a).fermerLimite(a.fiche);
    await this.#attendrePret(a, patience, () => (attendreAllume || a.terminal?.vivant) && !a.occupe && (devant || (!a.coupe && !estSuspendu(a.fiche))) && !(sansQuestion && a.vie.question)
      && (this.sabotage.includes("saisie-aveugle") || this.#harnais(a).pretAEcrire(a.fiche)), attendreAllume);
    if (!si()) return false;
    a.occupe = true;
    try {
      await this.#harnais(a).ecrire(a.fiche, texte, { entree });
      return true;
    } finally {
      a.occupe = false;
    }
  }

  // Une image de l'utilisateur, posee dans sa saisie comme il l'aurait fait : un brouillon y a le droit, une question
  // non. `ranger` ecrit le fichier et rend son chemin, une fois tout refus ecarte.
  async collerImage(nom, ranger) {
    const a = this.#trouver(nom);
    // Berlioz y tape peut-etre un message : l'image ne doit pas partir avec lui.
    for (const limite = Date.now() + COLLAGE_MS; a.occupe && Date.now() < limite; ) await dors(50);
    const affiche = a.fiche.nom_affiche;
    if (!a.terminal?.vivant) throw new ErreurRequete(eteint(a));
    if (!a.vie.pret) throw new ErreurRequete(`${affiche} hasn't finished starting. Wait a moment, then paste the image again.`);
    if (a.occupe) throw new ErreurRequete(`${affiche} is receiving a message right now. Wait a moment, then paste the image again.`);
    if (a.vie.demandes.length || !this.#harnais(a).saisieOuverte(a.fiche)) {
      throw new ErreurRequete(`A question or a menu is open in the terminal of ${affiche}. Answer it or close it, then paste the image again.`);
    }
    a.occupe = true;
    try {
      const chemin = ranger();
      if (!(await this.#harnais(a).coller(a.fiche, chemin))) {
        throw new ErreurRequete(`${affiche} couldn't read this image. If its path shows in the terminal, clear it, then try another image.`);
      }
      return { chemin };
    } finally {
      a.occupe = false;
    }
  }

  async #attendrePret(a, ms, libre = () => true, attendreAllume = false) {
    let limite = Date.now() + ms;
    while (!a.terminal?.vivant || !a.vie.pret || a.vie.demandes.length || !libre()) {
      if (!a.terminal?.vivant && !attendreAllume) throw new ErreurRequete(eteint(a));
      // Un message de Berlioz attend que l'agent reprenne : ecrit maintenant, il ferait echouer un tour de plus.
      if (attendreAllume && estSuspendu(a.fiche)) limite = Date.now() + ms;
      if (Date.now() > limite) {
        const nom = a.fiche.nom_affiche;
        throw new ErreurRequete(!a.terminal?.vivant ? eteint(a)
          : estSuspendu(a.fiche) ? `${nom} was stopped by Claude.`
          : !a.vie.pret ? `${nom} hasn't finished starting: a question may be waiting in its terminal.`
          : a.vie.question ? `${nom} is waiting for your answer in its terminal: ${a.vie.question}`
          : `There is a draft or a question in the terminal of ${nom}.`);
      }
      await dors(100);
    }
  }

  // Le programme en cours de cet agent est-il bien celui qui parle ?
  estCourant(nom, lancement) {
    const a = this.#agents.get(nom);
    return !!a?.terminal?.vivant && !!lancement && a.lancement === lancement;
  }

  attendrePret(nom, ms) { return this.#attendrePret(this.#trouver(nom), ms); }

  // Le service s'est arrete pendant un tour de cet agent : ce tour ne repart pas seul, il faut le lui dire.
  // Pas deux fois en dix minutes : si c'est ce travail qui fait tomber le service, le relancer sans fin
  // le ferait tomber sans fin.
  #relireRelances(a) {
    let p = null;
    try { p = lireJson(this.lieux.agent(a.fiche.nom).programme); } catch { /* illisible : rien a en tirer */ }
    a.relance = p?.relance ?? null;
    a.panne = p?.panne ?? null;
    return p;
  }

  #relireCoupure(a) {
    const p = this.#relireRelances(a);
    // Ce que l'on sait de l'arret : l'heure seulement si le service a eu le temps de la noter, et si l'ordinateur
    // a demarre apres ce programme. Un arret du service juste avant celui de l'ordinateur ne s'en distingue pas.
    const debut = Date.parse(p?.debut);
    a.arret = { quand: p?.arret ?? null, en_tour: p ? p.tour === true : null, ordinateur_redemarre: debut ? debut < Date.now() - os.uptime() * 1000 : null };
    a.coupe = p?.tour === true && !(Date.now() - Date.parse(a.relance) < RELANCE_MS);
    if (p?.tour && !a.coupe) this.noter(`${a.fiche.nom}: cut short again right after it resumed, not restarted`);
  }

  // Une seule fois par coupure, quand on sait si l'agent a ete relance. Si le service meurt avant, le tour est
  // toujours du dans `process.json` : c'est le retour suivant qui la note.
  #noterCoupure(a, reprise = null) {
    if (a.arret.en_tour) this.regles?.noterCoupure(a.fiche, { heure: a.arret.quand, reprise, cause: "service" });
  }

  async #reprendreTour(a) {
    // Si quelqu'un lui a ecrit entre-temps, c'est lui qui dit la suite.
    const remise = await this.regles?.direCoupure(a.fiche, () => a.coupe);
    if (remise) a.relance = heure();
    this.#noterCoupure(a, remise ? a.relance : null);
    this.#finirReprise(a, remise);
  }

  #finirReprise(a, remise) {
    // Remise, l'agent travaille : son signal va le dire. Sinon, l'etat vrai se montre.
    if (remise && a.coupe) a.vie = { ...a.vie, etat: "travaille" };
    a.coupe = false;
    this.#poser(a, a.vie);
  }

  // ---- un tour coupe par Claude ----

  // Le signal dit pourquoi. Si c'est la limite d'usage, et quand elle revient, seule la conversation le dit.
  async #expliquer(a, interruption, passagere) {
    let { cause, erreur, quand } = interruption;
    let retour = null;
    if (cause === "limite-usage") {
      const vu = await this.#harnais(a).limite?.(a.fiche, Date.parse(quand) - 5000).catch(() => null);
      if (this.#gele) return;
      if (vu && !vu.usage) {
        cause = "fournisseur";
        erreur = "Claude is refusing requests for now.";
      } else if (vu?.retour) retour = heure(new Date(vu.retour));
      else erreur = "Usage limit reached. Claude Code doesn't say when it resets, so this agent won't start again by itself.";
    }
    // Un essai qui rate sans que Claude ait rien repondu : c'est toujours la meme coupure.
    const avant = cause === "fournisseur" ? a.panne : null;
    const neuve = !avant || avant.prise;
    if (neuve) this.regles?.noterCoupure(a.fiche, { heure: quand, reprise: null, cause });
    // Deja repris : l'utilisateur a ete plus rapide.
    if (a.fiche.interruption !== interruption) return;
    const coupure = neuve ? quand : avant.quand;
    const depuis = avant?.depuis ?? quand;
    const renonce = passagere && avant?.faites >= ESSAIS_MIN.length;
    if (renonce) erreur = `Claude still can't be reached after ${ESSAIS_MIN.length} tries, so Berlioz stopped trying. Turn this agent on again once Claude is back.`;
    a.panne = cause !== "fournisseur" ? null
      : { quand: coupure, depuis, faites: avant?.faites ?? 0, prevue: avant?.prevue ?? null, passagere, relance: null, prise: false, renonce };
    this.#poser(a, a.vie, { interruption: { ...interruption, quand: coupure, cause, erreur, retour, ...this.#planifier(a, cause, retour), expliquee: true } });
    // Une a la coupure, une au renoncement : pas a chaque essai rate.
    if (neuve || !avant.depuis || !passagere || (renonce && !avant.renonce)) this.emettre("alerte", { type: "interrompu", agent: { ...a.fiche } });
  }

  // Quand Berlioz le relancera, d'apres le reglage, la cause et les essais deja faits.
  #planifier(a, cause, retour) {
    const p = a.panne;
    // Renonce : aucun essai prevu, et combien ont ete joues, meme si le reglage est coupe depuis.
    if (p?.passagere && p.faites >= ESSAIS_MIN.length) return { ...SANS_REPRISE, essais: p.faites };
    if (!this.#repriseVoulue()) {
      if (p) p.prevue = null;
      return SANS_REPRISE;
    }
    if (cause === "limite-usage") return { ...SANS_REPRISE, reprise_prevue: retour && this.#prevoir(a, Date.parse(retour) + MARGE_MS) };
    if (!p?.passagere) return SANS_REPRISE;
    // Un essai a pu travailler longtemps avant d'etre coupe : jamais moins de cinq minutes apres.
    p.prevue ??= this.#prevoir(a, Math.max(Date.parse(p.depuis) + ESSAIS_MIN[p.faites] * this.minute, p.faites ? Date.now() + ESSAIS_MIN[0] * this.minute : 0));
    return { reprise_prevue: p.prevue, essai: p.faites + 1, essais: ESSAIS_MIN.length };
  }

  // Ce que ce signal dit de la panne en cours. Des que Claude repond, l'essai a pris ; le compte ne repart de zero
  // qu'a la fin d'un tour : une panne qui laisse passer une reponse sur deux ne relance pas sans fin.
  #suivrePanne(a, s) {
    const p = a.panne;
    if (!p) return;
    if (["outil", "fin-de-tour", "fin-refusee"].includes(s.signal) && !p.prise) {
      p.prise = true;
      if (p.relance) this.regles?.noterReprise(a.fiche, p.relance);
    }
    if (["fin-de-tour", "interruption"].includes(s.signal) || (s.signal === "message" && s.auteur === "utilisateur")) a.panne = null;
  }

  // `auto_resume` de `berlioz.json`. Fichier abime : on ne sait plus si l'utilisateur l'a coupee, on ne relance pas.
  #repriseVoulue() {
    try { return lireReglages(this.lieux).reprise_limite; } catch (e) { this.noter(e.message); return false; }
  }

  // Une place a chacun, et jamais deux relances du meme agent en dix minutes.
  #prevoir(a, voulu) {
    const prises = this.fiches().filter((f) => f !== a.fiche).map((f) => Date.parse(f.interruption?.reprise_prevue)).filter(Number.isFinite);
    let t = Math.max(voulu, Date.now(), (Date.parse(a.relance) || 0) + ENTRE_RELANCES_MIN * this.minute);
    while (prises.some((p) => Math.abs(p - t) < ECART_MS)) t += ECART_MS;
    return heure(new Date(t));
  }

  #deprogrammer(a, plus = {}) {
    if (a.panne) a.panne.prevue = null;
    this.#poser(a, a.vie, { interruption: { ...a.fiche.interruption, ...SANS_REPRISE, ...plus } });
  }

  // Le reglage vient de changer.
  replanifier() {
    const voulue = this.#repriseVoulue();
    for (const a of this.#agents.values()) {
      const { interruption: i } = a.fiche;
      // Pas encore expliquee : `#expliquer` lira le reglage lui-meme.
      if (!estSuspendu(a.fiche) || !i.expliquee || voulue === !!i.reprise_prevue) continue;
      this.#poser(a, a.vie, { interruption: { ...i, ...this.#planifier(a, i.cause, i.retour) } });
    }
  }

  // Appele toutes les cinq secondes. Un seul agent a la fois, meme si l'ordinateur etait eteint a l'heure prevue.
  async reprendreLimites(maintenant = Date.now()) {
    this.#memoire = { avant: this.#memoire.vu, vu: tuesFauteDeMemoire() };
    if (this.#gele || maintenant - this.#derniereReprise < ECART_MS) return;
    const dus = [...this.#agents.values()].filter((a) => estSuspendu(a.fiche) && Date.parse(a.fiche.interruption.reprise_prevue) <= maintenant);
    const a = dus.sort((x, y) => Date.parse(x.fiche.interruption.reprise_prevue) - Date.parse(y.fiche.interruption.reprise_prevue))[0];
    if (!a) return;
    if (!this.#repriseVoulue()) return this.#deprogrammer(a);
    this.#derniereReprise = maintenant;
    if (a.panne) a.panne = { ...a.panne, faites: a.panne.faites + 1, prevue: null };
    this.noter(`${a.fiche.nom}: ${a.panne ? `try ${a.panne.faites} of ${ESSAIS_MIN.length} after an outage` : "usage limit reset, resuming"}`);
    try {
      await this.#relancer(a);
    } catch (e) {
      this.noter(`${a.fiche.nom}: could not be resumed (${e.message})`);
      if (!estSuspendu(a.fiche)) return;
      this.#deprogrammer(a, { erreur: e.message });
      this.emettre("alerte", { type: "interrompu", agent: { ...a.fiche } });
    }
  }

  // Par Berlioz a l'heure prevue, ou par l'utilisateur. `coupe` : jusqu'a sa relance, il n'est pas libre et rien d'autre
  // ne lui est remis. Rend la main une fois l'agent allume ; la remise suit.
  async #relancer(a) {
    const { interruption } = a.fiche;
    if (a.terminal?.vivant) {
      a.coupe = true;
      this.#poser(a, { ...a.vie, etat: "travaille" });
    } else {
      a.reprise ??= this.#finirAncien(a).then(() => { this.#demarrer(a, true); a.coupe = true; }).finally(() => { a.reprise = null; });
      await a.reprise;
    }
    this.#direReprise(a, interruption).catch((e) => this.noter(`${a.fiche.nom}: ${e.message}`));
  }

  async #direReprise(a, interruption) {
    const { panne } = a;
    const remise = await this.regles?.direCoupure(a.fiche, () => a.coupe, interruption.cause);
    if (remise) {
      a.relance = heure();
      // Apres une panne, rien ne dit encore que Claude repond : `#suivrePanne` le notera.
      if (panne && !panne.prise) panne.relance = a.relance;
      else this.regles?.noterReprise(a.fiche, a.relance);
    } else if (a.coupe && a.terminal?.vivant) {
      // Rien n'est parti (un brouillon dans la saisie) : son travail est toujours au milieu.
      a.coupe = false;
      return this.#poser(a, suivant(a.vie, { signal: "tour-coupe" }), { interruption: { ...interruption, ...SANS_REPRISE, expliquee: true } });
    }
    this.#finirReprise(a, remise);
  }

  // Le programme de l'agent, et ce qu'il faudra savoir de son tour si le service meurt.
  #noterProgramme(a) {
    if (!a.programme) return;
    const p = this.#duProgramme(a);
    const vu = JSON.stringify(p);
    if (vu === a.programmeVu) return;
    a.programmeVu = vu;
    ecrireJson(this.lieux.agent(a.fiche.nom).programme, p);
  }

  #duProgramme(a) { return { ...a.programme, tour: a.coupe || enTour(a.vie), relance: a.relance, panne: a.panne }; }

  // Le harnais ne parle qu'une fois son dossier accepte par l'utilisateur : le premier signal d'un programme vaut
  // accord, pour le dossier reel ou il a ete lance. Note a part de la fiche : la changer ne donne aucun accord.
  #accord(a) { try { return lireJson(this.lieux.agent(a.fiche.nom).accord)?.dossier ?? null; } catch { return null; } }

  #noterAccord(a) {
    if (this.#accord(a) !== a.ici) ecrireJson(this.lieux.agent(a.fiche.nom).accord, { dossier: a.ici, depuis: heure() });
  }

  // Sous le capot : ce qui definit cet agent, en lecture seule.
  decrire(nom) {
    const a = this.#trouver(nom);
    return this.#harnais(a).decrire({ ...a.fiche });
  }

  frapper(nom, donnees) {
    const a = this.#trouver(nom);
    if (!a.terminal?.vivant) throw new ErreurRequete(eteint(a));
    a.terminal.frapper(donnees);
    this.#harnais(a).observerFrappe?.(nom, donnees);
  }

  tailler(nom, colonnes, lignes) {
    const a = this.#trouver(nom);
    if (a.taille.colonnes === colonnes && a.taille.lignes === lignes) return;
    a.taille = { colonnes, lignes };
    a.terminal?.tailler(colonnes, lignes);
  }

  tampon(nom) {
    const a = this.#trouver(nom);
    if (a.terminal) return a.terminal.tampon();
    try { return fs.readFileSync(this.lieux.agent(nom).journalTerminal, "utf8"); } catch { return ""; }
  }

  // ---- signaux ----

  // Une enveloppe de `berlioz-signal`. `retard` : elle vient de la file d'attente.
  recevoir({ agent, lancement, heure: quand, genre, charge }, { retard = false } = {}) {
    const a = this.#agents.get(agent);
    if (!a || !charge || typeof charge !== "object") return null;
    // Un programme precedent peut encore parler apres une reprise : il ne dit plus rien de celui-ci.
    a.perime = lancement !== a.lancement || (retard && quand < a.dernier);
    a.retard = retard;
    a.quand = quand;
    try {
      return this.#harnais(a).recevoir(agent, genre, charge);
    } finally {
      a.perime = a.retard = false;
      a.quand = null;
    }
  }

  #signal(a, s) {
    const { nom } = a.fiche;
    if (s.signal === "jauge") {
      const { signal, ...jauge } = s;
      this.emettre("agent.jauge", { nom, ...jauge });
      return;
    }
    const applique = !a.perime && !this.#gele;
    const refus = applique && !a.retard ? this.regles?.juger(a.fiche, s) ?? null : null;
    if (refus && s.signal === "fin-de-tour") s = { ...s, signal: "fin-refusee" };
    if (s.signal === "fin-de-tour" || (s.signal === "allume" && s.source === "resume" && a.relire)) {
      s = { ...s, ...this.regles?.repos(a.fiche) };
    }
    if (applique && s.signal === "message") a.coupe = false;
    const vie = applique ? suivant(a.vie, s) : a.vie;
    const change = vie !== a.vie;
    if (DERIVES.includes(s.signal) && !change) return;
    const { cle, appel, continue: _, texte: entier, ...contenu } = s; // le texte entier d'un message ne va qu'au courrier
    this.#journal({ heure: heure(new Date(a.quand ?? Date.now())), agent: nom, ...contenu, ...(refus ? { refus: true } : {}), ...(a.retard ? { retard: true } : {}) });
    if (s.signal === "outil" && s.sens) this.#agir(a, { heure: heure(new Date(a.quand ?? Date.now())), sens: s.sens });
    if (!applique) return;
    this.#suivrePanne(a, s);
    a.dernier = a.quand ?? Date.now();
    if (s.signal === "allume") this.#noterAccord(a);
    const interruption = s.signal !== "tour-coupe" ? null : {
      cause: s.cause, quand: heure(new Date(a.dernier)), en_tour: true, ordinateur_redemarre: false, code: null, signal: null,
      erreur: s.raison, detail: s.detail, retour: null, ...SANS_REPRISE,
      expliquee: false, // `#expliquer` dira le reste
    };
    this.#poser(a, vie, { ...(s.session ? { session: s.session } : {}), ...(interruption ? { interruption } : {}) });
    this.regles?.suite(a.fiche, s);
    if (interruption) this.#expliquer(a, interruption, s.passagere === true);
    return refus;
  }

  #agir(a, geste) {
    a.activite = [...recente(a), geste];
    this.emettre("agent.activite", { nom: a.fiche.nom, ...geste });
  }

  // Apres un redemarrage du service, les gestes des dix dernieres minutes sont dans le journal.
  #relireActivite() {
    const depuis = new Date(Date.now() - ACTIVITE_MS);
    for (const j of new Set([jour(depuis), jour()])) {
      let lignes = [];
      try { lignes = fs.readFileSync(path.join(this.lieux.signaux, `${j}.jsonl`), "utf8").split("\n"); } catch { continue; }
      for (const ligne of lignes) {
        if (!ligne.includes('"sens"')) continue;
        try {
          const { agent, heure, sens } = JSON.parse(ligne);
          if (Date.parse(heure) >= depuis) this.#agents.get(agent)?.activite.push({ heure, sens });
        } catch { /* ligne coupee par un arret brutal */ }
      }
    }
  }

  #journal(ligne) {
    fs.appendFileSync(path.join(this.lieux.signaux, `${jour()}.jsonl`), JSON.stringify(ligne) + "\n", { mode: 0o600 });
  }

  // La fiche ne s'ecrit et ne s'annonce que si elle change. Tant qu'une relance est due, l'agent n'est pas
  // libre : il va reprendre le tour ou il a ete coupe.
  #poser(a, vie, plus = {}) {
    a.vie = vie;
    this.#noterProgramme(a);
    const f = a.fiche;
    const neuf = { ...f, ...plus, etat: a.coupe && vie.etat === "libre" ? "travaille" : vie.etat, question: vie.question, attend: vie.attend };
    if (neuf.etat !== "interrompu") neuf.interruption = null;
    if (neuf.etat !== f.etat) neuf.depuis = heure();
    if (Object.keys(neuf).every((k) => neuf[k] === f[k])) return;
    Object.assign(f, neuf);
    ecrireJson(this.lieux.agent(f.nom).fiche, f);
    this.emettre("agent.change", { agent: { ...f } });
  }

  // ---- le programme ----

  // `full_screen` de `berlioz.json`. Un fichier abime ne doit pas empecher un agent de revenir.
  #pleinEcran() {
    try { return lireFichier(this.lieux).plein_ecran !== false; } catch (e) { this.noter(e.message); return true; }
  }

  // `disabled_mcp_servers` et `disabled_plugins` de `berlioz.json`, relus a chaque lancement. Illisible : null, et le harnais
  // refuse tout ce que la liste pourrait viser. Une faute de frappe ne doit pas relancer ce que l'utilisateur a refuse.
  #refuses(cle) {
    if (this.sabotage.includes("refus-oublies")) return [];
    try { return lireRefus(this.lieux, cle); } catch (e) { this.noter(e.message); return null; }
  }

  // Au demarrage du service, puis a chaque lancement d'agent : le fichier a pu changer entre-temps. Une ligne par cle.
  signalerCles() {
    let cles = [];
    try { cles = clesInconnues(this.lieux); } catch { /* illisible : dit par ceux qui s'en servent */ }
    for (const c of cles.filter((x) => !this.#clesDites.has(x))) { this.#clesDites.add(c); this.noter(direInconnue(c)); }
  }

  #demarrer(a, reprise) {
    this.signalerCles();
    const l = this.lieux.agent(a.fiche.nom);
    if (!fs.existsSync(a.fiche.dossier)) throw new ErreurRequete(`The folder ${a.fiche.dossier} is gone. Put it back, then try again.`);
    a.lancement = randomUUID();
    a.ici = fs.realpathSync(a.fiche.dossier);
    const pour = { ...a.fiche, lancement: a.lancement };
    // Sa question tient toujours s'il etait au repos ; s'il a ete coupe en plein tour, elle est perimee.
    // `attend` ne se pose qu'a la fin d'un tour : lui aussi etait au repos.
    a.relire = reprise && (!!a.fiche.attend || !["travaille", "interrompu", "demarre"].includes(a.vie.etat));
    const consigne = this.regles?.consigne(a.fiche) ?? null;
    const options = { ...a.taille, ...this.regles?.moyens(a.fiche), accepte: this.#accord(a) === a.ici ? a.ici : null, pleinEcran: this.#pleinEcran(), refuses: this.#refuses("serveurs_refuses"), greffonsRefuses: this.#refuses("greffons_refuses") };
    const h = this.#harnais(a);
    const t = reprise ? h.reprendre(pour, consigne, options) : h.lancer(pour, consigne, options);
    a.terminal = t;
    a.demandee = false;
    a.dernier = Date.now();
    a.programme = { pid: t.pid, debut: debutProgramme(t.pid) };
    a.programmeVu = null;
    // Les fenetres deja attachees repartent d'un ecran vide.
    this.emettre("terminal.sortie", { nom: a.fiche.nom, donnees: "\x1bc" });
    let minuterie = null;
    const garder = () => {
      minuterie = null;
      try { ecrireFichier(l.journalTerminal, t.page?.() ?? t.tampon().slice(-JOURNAL_TERMINAL_MAX)); } catch (e) { this.noter(e.message); }
    };
    t.surSortie((donnees) => {
      this.emettre("terminal.sortie", { nom: a.fiche.nom, donnees });
      minuterie ??= setTimeout(garder, JOURNAL_TERMINAL_MS);
    });
    a.constat = t.fin.then(async (fin) => {
      clearTimeout(minuterie);
      garder();
      if (this.#gele) return;
      // Le dernier signal peut etre encore en chemin quand le programme a deja disparu.
      if (!a.demandee) await dors(300);
      if (a.terminal !== t || this.#gele) return;
      // En sortant du plein ecran, le programme a tout efface : les fenetres attachees retrouvent sa derniere page.
      const page = t.page?.();
      if (page) this.emettre("terminal.sortie", { nom: a.fiche.nom, donnees: `\x1bc${page}` });
      a.programme = null;
      fs.rmSync(l.programme, { force: true });
      this.#constater(a, fin);
    });
    this.#poser(a, suivant(a.vie, { signal: "lance" }));
    setTimeout(() => {
      if (a.terminal !== t || this.#gele) return;
      const vie = suivant(a.vie, { signal: "sans-nouvelles", question: h.questionOuverte?.(a.fiche) });
      if (vie === a.vie) return;
      this.#poser(a, vie);
      // A l'ouverture, l'utilisateur vient de cliquer. A la reprise, personne ne regarde ce terminal.
      if (reprise) this.emettre("alerte", { type: "bloque-au-depart", agent: { ...a.fiche } });
    }, DEMARRAGE_MS).unref();
  }

  // `pourquoi` : ce que le service sait de plus que la mort du programme, qu'il a vue lui-meme.
  #constater(a, fin = {}, pourquoi = null) {
    a.terminal = null;
    a.panne = null;
    if (this.sabotage === "mort-muette") return;
    const interruption = {
      cause: a.vie.pret ? "programme-arrete" : "jamais-pret", quand: heure(), en_tour: a.coupe || enTour(a.vie),
      ordinateur_redemarre: false, code: fin.code ?? null, signal: fin.signal || null, erreur: null,
      detail: null, retour: null, ...SANS_REPRISE, expliquee: true, ...pourquoi,
    };
    if (!pourquoi && fin.signal === 9 && tuesFauteDeMemoire() > (this.#memoire.avant ?? this.#memoire.vu)) {
      Object.assign(interruption, { cause: "memoire", erreur: "The computer ran out of memory and stopped this agent. Close something, then turn it on again." });
    }
    const vie = suivant(a.vie, { signal: "fin-programme", demandee: a.demandee });
    this.#journal({ heure: heure(), agent: a.fiche.nom, signal: "fin-programme", etat: vie.etat, code: fin.code ?? null, tue: fin.signal ?? null });
    this.#poser(a, vie, { interruption });
    this.regles?.fin(a.fiche);
    // Ceux qui attendaient cet agent n'attendent plus personne.
    for (const autre of this.#agents.values()) {
      if (autre.vie.ailleurs) this.#poser(autre, suivant(autre.vie, { signal: "fin-de-tour", ...this.regles?.repos(autre.fiche) }));
    }
    if (vie.etat === "interrompu") this.emettre("alerte", { type: "interrompu", agent: { ...a.fiche } });
  }

  // Le programme d'avant un arret brutal du service peut mettre un instant a mourir. Deux
  // programmes sur une meme conversation la melangeraient : on attend sa fin, puis on l'exige.
  async #finirAncien(a) {
    const f = this.lieux.agent(a.fiche.nom).programme;
    let ancien = null;
    try { ancien = lireJson(f); } catch { /* illisible : rien a en tirer */ }
    if (!ancien?.pid) return;
    // La date de naissance distingue notre programme d'un autre qui aurait repris son numero.
    const vit = () => ancien.debut && debutProgramme(ancien.pid) === ancien.debut;
    for (const [signal, ms] of [[null, 5000], ["SIGTERM", 3000], ["SIGKILL", 2000]]) {
      if (!vit()) return;
      if (signal) { try { process.kill(ancien.pid, signal); } catch { return; } }
      for (const limite = Date.now() + ms; Date.now() < limite && vit(); ) await dors(200);
    }
    if (vit()) throw new Error(`The previous Claude Code of this agent (process ${ancien.pid}) won't stop. Stop it yourself, then try again.`);
  }

  // ---- noms et dossiers ----

  #pris(nom) { return this.#agents.has(nom) || fs.existsSync(this.lieux.agent(nom).dossier); }

  #numeroter(racine, n = 1) {
    while (this.#pris(`${racine}-${n}`)) n++;
    return `${racine}-${n}`;
  }

  // Un nom choisi sert tel quel s'il est libre, sinon avec un numero. Ceux de l'agent principal lui sont gardes.
  #identifier(racine) {
    return RESERVES.includes(racine) || this.#pris(racine) ? this.#numeroter(racine, 2) : racine;
  }

  // Deux agents permanents dans un meme dossier ecriraient la meme memoire. Le dossier reel compte, pas son chemin.
  #dossierLibre(dossier) {
    const vrai = dossierReel(dossier);
    const deja = this.fiches().find((f) => estPersistant(f) && reel(f.dossier) === vrai);
    if (deja) throw new ErreurRequete(`${deja.nom_affiche} already works in this folder. Choose another folder, or use that agent.`);
    return dossier;
  }

  // Un agent permanent et un agent de travail peuvent partager un dossier, mais l'utilisateur doit le savoir.
  #partage(fiche) {
    if (fiche.type === "equipier") return null;
    const vrai = reel(fiche.dossier);
    const autre = this.fiches().find((f) => f.nom !== fiche.nom && f.type !== "equipier" && estPersistant(f) !== estPersistant(fiche)
      && (estPersistant(f) || estAllume(f.etat)) && reel(f.dossier) === vrai);
    return autre ? `${autre.nom_affiche} works in this folder too. They share its files, and whatever its settings start, such as a messaging channel, runs once for each of them.` : null;
  }

  // Deux agents que l'utilisateur voit en meme temps ne portent pas le meme nom. Un agent de travail eteint, lui, ne
  // garde pas le sien.
  #refuserDoublon(affiche, sauf = null) {
    for (const a of this.#agents.values()) {
      const { nom, nom_affiche, type, etat } = a.fiche;
      if (a === sauf || (etat === "eteint" && !estPersistant({ type }))) continue;
      if (memeNom(affiche, nom) || memeNom(affiche, nom_affiche)) throw new ErreurRequete(`Another agent is already called ${nom_affiche}. Choose another name.`);
    }
  }
}

const recente = (a) => a.activite.filter((g) => Date.parse(g.heure) >= Date.now() - ACTIVITE_MS);

// Combien de programmes de ce groupe, service et agents, le systeme a tues faute de memoire. Linux seulement ; 0 ailleurs.
function tuesFauteDeMemoire() {
  try {
    const groupe = /^0::(.*)$/m.exec(fs.readFileSync("/proc/self/cgroup", "utf8"))[1];
    return Number(/^oom_kill (\d+)$/m.exec(fs.readFileSync(path.join("/sys/fs/cgroup", groupe, "memory.events"), "utf8"))[1]);
  } catch {
    return 0;
  }
}

function debutProgramme(pid) {
  try {
    return execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", env: { ...process.env, LC_ALL: "C" }, stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}
