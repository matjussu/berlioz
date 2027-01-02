// Les regles de Berlioz autour des agents : missions, controle de fin de tour, courrier, cloture.
import fs from "node:fs";
import path from "node:path";
import { borner, estPersistant, refusCourrier, registreCourrier, veilleurDeBoucles } from "./courrier.mjs";
import { estLa } from "./etats.mjs";
import { ecrireJson, heure, jour, lireJson } from "./fichiers.mjs";
import {
  GABARIT, OU_EN_EST_ON, consigne, demandeCompteRendu, lireMission, rappelCompteRendu, rappelFiche, resteAFaire, titresManquants,
} from "./mission.mjs";
import { fichiersProjet, lireOuEnEstOn, listerProjets, preparerProjet } from "./projets.mjs";
import { memeNom } from "./noms.mjs";
import { ErreurRequete } from "./protocole.mjs";

const VEILLE_MS = 1500;
const PATIENCE_MS = 10 * 60_000;
const CLOTURE_MS = 15 * 60_000;
const court = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

export class Regles {
  #vus = new Map(); // agent -> date et taille de mission.md a la derniere lecture
  #clotures = new Map(); // agent -> { vue, minuterie }
  #envois = new Map(); // appel d'outil -> envoi accepte dont on attend le resultat
  #files = new Map(); // agent -> promesse : les messages de Berlioz partent dans l'ordre

  // `sabotage` : courrier-ouvert (aucun refus d'envoi), controle-muet (aucun controle de fin de tour).
  constructor({ lieux, agents, emettre, noter = () => {}, abimes = null, sabotage = "", patience = PATIENCE_MS }) {
    Object.assign(this, { lieux, agents, emettre, noter, abimes, sabotage, patience });
    this.courrier = registreCourrier(lieux.courrier);
    this.boucles = veilleurDeBoucles();
    this.minuterie = setInterval(() => this.veiller(), VEILLE_MS);
    this.minuterie.unref();
  }

  arreter() { clearInterval(this.minuterie); }

  principal() { return this.agents.fiches().find((f) => f.type === "principal") ?? null; }
  persistants() { return this.agents.fiches().filter(estPersistant); }
  equipiers(nom) { return this.agents.fiches().filter((f) => f.parent === nom); }

  // ---- la fiche de mission ----

  ouvrirMission(fiche) {
    if (fiche.projet) preparerProjet(fiche.dossier);
    const missions = fiche.projet ? path.join(fiche.dossier, ".berlioz", "missions") : this.lieux.missions;
    const dossier = path.join(missions, `${jour()}-${fiche.nom}`);
    fs.mkdirSync(dossier, { recursive: true });
    fs.writeFileSync(path.join(dossier, "mission.md"), GABARIT, { flag: "wx" });
    ecrireJson(path.join(dossier, "facts.json"), {
      titre: null, projet: fiche.projet, agent: fiche.nom, ouverte: fiche.cree, ouverte_par: "utilisateur",
      dossier: fiche.dossier, etat: "ouverte", equipiers: [], coupures: [], close: null,
    });
    this.#annoncerProjets(fiche);
    return dossier;
  }

  #annoncerProjets(fiche) {
    if (fiche.projet) this.emettre("projets.change", { projets: listerProjets(this.lieux) });
  }

  #md(fiche) { return path.join(fiche.mission, "mission.md"); }
  #lire(fiche) {
    let texte = "";
    try { texte = fs.readFileSync(this.#md(fiche), "utf8"); } catch { /* effacee par l'agent : vide */ }
    return { texte, ...lireMission(texte) };
  }
  #duProjet(fiche) { return fiche.mission && fiche.projet ? fichiersProjet(fiche.dossier) : null; }

  // Ce qui manque pour clore : des titres du compte rendu, et « ou en est-on » s'il n'a pas ete reecrit
  // et signe pendant cette mission.
  #manquePourClore(fiche, m = this.#lire(fiche)) {
    const manque = titresManquants(m);
    if (!this.#duProjet(fiche)) return manque;
    const dit = lireOuEnEstOn(fiche.dossier);
    const fait = dit && Date.parse(dit.heure) >= Date.parse(this.faits(fiche).ouverte) && dit.texte.includes(fiche.nom);
    return fait ? manque : [...manque, OU_EN_EST_ON];
  }

  #reclamer(fiche, manque = null) {
    const suite = [this.#md(fiche), this.#duProjet(fiche)?.ouEnEstOn, fiche.nom];
    return manque ? rappelCompteRendu(manque, ...suite) : demandeCompteRendu(...suite);
  }

  // null aussi quand le fichier est abime : l'agent continue, l'utilisateur est prevenu, et rien n'est ecrit par-dessus.
  faits(fiche) {
    if (!fiche.mission) return null;
    const fichier = path.join(fiche.mission, "facts.json");
    try {
      const faits = lireJson(fichier);
      if (faits && !Array.isArray(faits.equipiers)) throw new Error("it isn't a mission");
      return faits && { coupures: [], ...faits };
    } catch (e) {
      this.abimes?.signaler("mission", fiche.nom, fichier, e.message);
      return null;
    }
  }

  #changerFaits(fiche, changement) {
    const faits = this.faits(fiche);
    if (!faits) return;
    ecrireJson(path.join(fiche.mission, "facts.json"), { ...faits, ...changement(faits) });
    this.emettre("mission.change", { agent: fiche.nom });
  }

  lireFiche(nom) {
    const fiche = this.agents.fiche(nom);
    if (!fiche.mission) throw new ErreurRequete(`${fiche.nom_affiche} has no mission.`);
    const { texte, ...sections } = this.#lire(fiche);
    const faits = this.faits(fiche);
    if (!faits) throw new ErreurRequete("Berlioz can't read this mission: its file is missing or damaged.");
    return { faits, texte, sections };
  }

  // ---- ce que les agents demandent aux regles ----

  consigne(fiche) {
    const role = fiche.parent
      ? this.faits(this.agents.fiche(fiche.parent))?.equipiers.find((e) => e.nom === fiche.nom)?.role
      : null;
    return consigne(fiche, { persistants: this.persistants(), role, chemin: fiche.mission && this.#md(fiche), projet: this.#duProjet(fiche) });
  }

  // Ce que Berlioz met a la portee de l'agent, sans permission a demander : sa fiche, et pour un
  // agent de travail la commande qui allume un equipier.
  moyens(fiche) {
    const p = this.#duProjet(fiche);
    // L'agent principal tient l'intendance : il lit les missions sans projet et le registre du courrier, il n'y ecrit pas.
    if (fiche.type === "principal") return { lus: [`${this.lieux.missions}/**`, this.lieux.courrier] };
    return fiche.type === "travail" ? { tenus: [this.#md(fiche), ...(p ? [p.ouEnEstOn, p.decisions] : [])], commandes: ["berlioz teammate *"] } : {};
  }

  // La commande « berlioz teammate » d'un agent de travail, pour lui-meme : en allumer un, ou rendre
  // l'un des siens.
  async demander({ agent, lancement, charge }) {
    const non = (texte) => ({ ok: false, texte });
    if (!this.agents.estCourant(agent, lancement)) return non("Berlioz doesn't recognise this agent.");
    const fiche = this.agents.fiche(agent);
    if (fiche.type !== "travail") return non("Berlioz rule: only a work agent can ask for a teammate.");
    if (charge?.verbe === "rendre") {
      const { nom } = charge;
      const f = this.agents.fiches().find((x) => x.nom === nom);
      if (f?.parent !== agent) {
        const siens = this.equipiers(agent).filter(estLa).map((x) => x.nom);
        return non(`Berlioz rule: "${nom}" isn't one of your teammates. Yours, turned on: ${siens.join(", ") || "none"}.`);
      }
      await this.agents.eteindre(nom);
      return { ok: true, texte: `Teammate turned off: ${nom}.` };
    }
    if (this.faits(fiche)?.etat !== "ouverte") return non("Berlioz rule: the mission is finishing, no teammate can start.");
    let nom;
    try {
      ({ nom } = this.agents.ouvrir({ type: "equipier", parent: agent, role: String(charge?.role ?? "") }));
    } catch (e) {
      return non(`No teammate was started: ${e.message}`);
    }
    const suite = `Write to it with SendMessage, to = "${nom}": it knows nothing about your mission. It will answer you the same way, and turn off with you.`;
    try {
      await this.agents.attendrePret(nom, 20_000);
      return { ok: true, texte: `Teammate started: ${nom}. ${suite}` };
    } catch (e) {
      return { ok: true, texte: `Teammate started: ${nom}, but not ready yet (${e.message}). Don't start another one. ${suite}` };
    }
  }

  ajouterEquipier(fiche, role) {
    this.#changerFaits(this.agents.fiche(fiche.parent), (f) => ({
      equipiers: [...f.equipiers, { nom: fiche.nom, role: role || null, etat: "allume" }],
    }));
  }

  #noterEquipier(fiche, etat) {
    this.#changerFaits(this.agents.fiche(fiche.parent), (f) => ({
      equipiers: f.equipiers.map((e) => (e.nom === fiche.nom ? { ...e, etat } : e)),
    }));
  }

  // Rien de ces agents ne se purge. Une fiche ou des faits illisibles comptent comme une mission ouverte.
  tenusParMission() {
    const fiches = this.agents.fiches();
    const noms = new Set(fiches.filter((f) => f.mission && !this.estClose(f)).map((f) => f.nom));
    for (const f of fiches) if (noms.has(f.parent)) noms.add(f.nom);
    for (const x of this.abimes?.lister() ?? []) if (x.quoi === "agent") noms.add(x.nom);
    return noms;
  }

  estClose(fiche) { return this.faits(fiche)?.etat === "close"; }

  // Ce que la ligne Attente dit d'un agent au repos. Un agent eteint ou inconnu ne repondra pas :
  // l'attendre n'est pas travailler. Un sous-agent, ou « mon équipier » sans son nom, compte quand meme.
  repos(fiche) {
    const attente = fiche.mission ? this.#lire(fiche).attente : null;
    if (attente?.type !== "agent") return { question: attente?.question ?? null, ailleurs: false, attend: null };
    const allumes = this.equipiers(fiche.nom).filter(estLa);
    const { agent } = attente;
    // Un agent ecrit parfois « relecteur-1 », ou « relecteur », pour « essai-1.relecteur-1 ».
    const court = allumes.filter((e) => e.nom === `${fiche.nom}.${agent}` || e.nom.startsWith(`${fiche.nom}.${agent}-`));
    const autre = agent && (this.agents.fiches().find((f) => f.nom === agent && f.nom !== fiche.nom) ?? (court.length === 1 ? court[0] : null));
    const attend = autre && estLa(autre) ? autre.nom : null;
    return { question: null, attend, ailleurs: !!attend || (!agent && (!!attente.sous_agent || allumes.length > 0)) };
  }

  // Avant qu'un signal ne compte. Rend la raison d'un refus, ou null.
  juger(fiche, s) {
    if (s.signal === "outil" && s.vers !== undefined) return this.#jugerEnvoi(fiche, s);
    // Un autre reseau d'agents : ni regle ni registre. Ses outils de lecture restent permis.
    if (s.signal === "outil" && /^mcp__(?:.*_)?claude-peers__send_message$/.test(s.outil) && !this.sabotage.includes("courrier-ouvert")) {
      return "Berlioz rule: in a Berlioz agent, messages between agents go through the SendMessage tool, not through claude-peers.";
    }
    if (s.signal === "fin-de-tour" && fiche.mission && !s.erreur && !this.estClose(fiche)) return this.#jugerFin(fiche, s);
    return null;
  }

  #jugerEnvoi(fiche, s) {
    // Un sous-agent qui rend compte a sa propre session n'ecrit a personne d'autre.
    if (s.sous_agent && s.vers === "main") return null;
    // Ses propres sous-agents ne sont pas une autre session : la regle ne les concerne pas.
    if (s.a_lui) return null;
    const vers = this.agents.fiches().find((f) => f.nom === s.vers) ?? null;
    let refus = refusCourrier(fiche, vers, { nomVers: s.vers, persistants: this.persistants() });
    // Le nom que l'utilisateur voit n'est pas une adresse : le refus donne la bonne, sinon l'agent renonce (vu le 29/12/2026).
    if (refus && !vers) {
      const memes = this.agents.fiches().filter((f) => memeNom(f.nom_affiche, s.vers) && !refusCourrier(fiche, f, { nomVers: f.nom }));
      const vise = memes.find(estLa) ?? memes[0];
      if (vise) refus = `Berlioz rule: "${s.vers}" is the display name of the agent "${vise.nom}". Send your message again with to = "${vise.nom}".`;
    }
    // Un agent eteint ne lit rien, et une session etrangere pourrait porter son nom.
    if (!refus && !estLa(vers)) refus = `Berlioz rule: "${vers.nom}" is off, it won't read this message.`;
    // Absente, l'agent n'est pas encore dans la liste de Claude Code : un homonyme etranger y serait seul.
    if (!refus && s.adresse_vers === null) refus = `Berlioz rule: "${vers.nom}" can't be reached yet. Try again once, in a moment.`;
    // Une session etrangere peut porter le meme nom (vu le 29/12/2026 avec deux « essai-1 »). Claude Code
    // n'envoie alors rien et fait choisir une reference, dont on ne sait pas qui elle designe : on donne
    // l'adresse. La remplacer dans l'appel ne marche pas, le mode automatique refuse un appel modifie. Un agent
    // ecrit aussi « nom [adresse] » de lui-meme, sans homonyme (vu le 02/01/2027) : la phrase vaut pour les deux.
    if (!refus && s.reference) refus = `Berlioz rule: a name followed by brackets isn't accepted here. To write to "${vers.nom}", send your message again with its address alone: to = "${s.adresse_vers}".`;
    if (this.sabotage.includes("courrier-ouvert")) refus = null;
    if (refus) this.#inscrire(fiche.nom, s.vers, s.debut, { texte: s.texte, refuse: true, remis: false });
    else this.#envois.set(s.appel, { de: fiche.nom, vers: s.vers, debut: s.debut, texte: s.texte, sous_agent: !!s.sous_agent });
    return refus;
  }

  #jugerFin(fiche, s) {
    if (this.sabotage.includes("controle-muet")) return null;
    const m = this.#lire(fiche);
    const cloture = this.#clotures.get(fiche.nom);
    if (cloture) {
      const manque = this.#manquePourClore(fiche, m);
      if (!manque.length) return null;
      if (!s.relance) return this.#reclamer(fiche, manque);
      // Un refus, pas deux. Un tour fini avant d'avoir lu la demande ne compte pas.
      if (cloture.vue) this.#renoncer(fiche, "compte-rendu-incomplet", { manque });
      return null;
    }
    return s.relance ? null : rappelFiche(m, this.#md(fiche), s);
  }

  // Un envoi accepte s'inscrit quand on sait s'il est parti. Sans resultat a la fin du tour
  // (permission refusee, tour interrompu), il n'est pas parti.
  #solderEnvois(fiche, s) {
    if (s.signal === "outil-fini" && this.#envois.has(s.appel)) this.#solder(s.appel, s.remis === true);
    const fini = ["fin-de-tour", "tour-coupe", "interruption"].includes(s.signal);
    if (!fini && s.signal !== "eteint") return;
    for (const [appel, e] of this.#envois) if (e.de === fiche.nom && !(fini && e.sous_agent)) this.#solder(appel, false);
  }

  #solder(appel, remis) {
    const { de, vers, debut, texte } = this.#envois.get(appel);
    this.#envois.delete(appel);
    this.#inscrire(de, vers, debut, { texte, remis });
  }

  // Apres qu'un signal a compte.
  suite(fiche, s) {
    this.#solderEnvois(fiche, s);
    if (s.signal === "message") {
      const cloture = this.#clotures.get(fiche.nom);
      if (s.auteur === "berlioz" && cloture) cloture.vue = true;
      if (s.externe) this.#inscrire(s.auteur, fiche.nom, s.debut, { texte: s.texte });
      if (s.auteur === "utilisateur") this.boucles.utilisateur(fiche.nom);
      if (s.auteur === "utilisateur" && fiche.type === "equipier") {
        this.prevenir(fiche.parent, `[Berlioz] The user wrote to ${fiche.nom}: "${court(uneLigne(s.debut), 150)}"`);
      }
    }
    if (s.signal === "tour-coupe") this.#noterTourCoupe(fiche);
    if (s.signal === "message" || s.signal === "allume") this.#noterRetour(fiche);
    if (s.signal === "allume") {
      if (fiche.type === "equipier" && s.source !== "compact") this.#noterEquipier(fiche, "allume");
    }
    if (s.signal === "fin-de-tour" && fiche.mission) {
      this.#relire(fiche);
      if (this.#clotures.has(fiche.nom) && !this.#manquePourClore(fiche).length) this.#clore(fiche);
    }
  }

  // Le « + » d'Aujourd'hui. Berlioz lit l'agenda sans pouvoir y ecrire : l'agent principal ajoute l'evenement avec
  // ses propres acces. Sans [Berlioz] devant : c'est la demande de l'utilisateur, il doit y donner suite.
  async demanderEvenement(texte, options = {}) {
    const t = texte.trim();
    if (!t) throw new ErreurRequete("Write the event first, with its day and time.");
    return this.#demanderAuPrincipal(`Add this event to my calendar, with your own access: ${t}`, options);
  }

  // Le bouton d'un fichier abime. Seulement un fichier signale : la fenetre ne choisit pas ce que l'agent va modifier.
  async demanderReparation(fichier, options = {}) {
    const abime = this.abimes?.lister().find((a) => a.fichier === fichier);
    if (!abime) throw new ErreurRequete("This file isn't damaged any more.");
    return this.#demanderAuPrincipal(`Berlioz can no longer read one of its files: ${fichier}
Repair it: valid JSON, in the same form as other files of the same kind. First keep a copy of the original next to it, under the same name followed by ".copy". Don't make anything up: if some information is lost, tell me. At the end, tell me what you did${abime.quoi === "notes" ? "" : ", and to restart Berlioz so that it reads the file again"}.`, options);
  }

  async #demanderAuPrincipal(texte, options) {
    const p = this.principal();
    // Aussi quand c'est sa propre fiche qui est abimee.
    if (!p) throw new ErreurRequete("There is no main agent to ask.");
    // Tape comme un message de l'utilisateur, qui n'a pas choisi cette langue.
    const entier = `${texte}\n\nBerlioz wrote this for me in English. Answer me in the language I usually write to you in.`;
    await this.agents.ecrire(p.nom, entier, { devant: true, ...options });
    return { agent: p.nom };
  }

  // Claude a coupe son tour. L'agent principal n'en est pas prevenu : la meme limite l'arreterait a son tour.
  #noterTourCoupe(fiche) {
    if (fiche.type === "equipier") return this.#noterEquipier(fiche, "interrompu");
    if (!fiche.mission || this.estClose(fiche)) return;
    this.#oublierCloture(fiche.nom);
    this.#changerFaits(fiche, () => ({ etat: "interrompue" }));
  }

  #noterRetour(fiche) {
    if (fiche.mission && this.faits(fiche)?.etat === "interrompue") this.#changerFaits(fiche, () => ({ etat: "ouverte" }));
    if (fiche.type !== "equipier") return;
    const { etat } = this.faits(this.agents.fiche(fiche.parent))?.equipiers.find((e) => e.nom === fiche.nom) ?? {};
    if (etat === "interrompu") this.#noterEquipier(fiche, "allume");
  }

  // Une commande a pu s'arreter au milieu : la relancer sans regarder pourrait la faire deux fois.
  direCoupure(fiche, si, cause = "service") {
    const quoi = {
      service: "The service restarted during your turn. Pick up where you left off. " +
        "Your last command may have stopped halfway: check what it really did before you run it again.",
      "limite-usage": "The usage limit had cut your turn short. Pick up where you left off, and check what is already done before you do it again.",
      fournisseur: "A Claude error had cut your turn short. Pick up where you left off, and check what is already done before you do it again.",
    }[cause];
    // Hors de la file : ce qui y est deja attend justement cette relance.
    return this.#remettre(fiche.nom, `[Berlioz] ${quoi}` +
      (fiche.mission ? " Note this interruption on one line in the log of your mission sheet." : ""), { si, devant: true });
  }

  // Berlioz le sait de lui-meme : ce fait ne depend pas de ce que l'agent note, ou oublie, dans sa fiche.
  noterCoupure(fiche, coupure) {
    try {
      this.#changerFaits(fiche, ({ coupures }) => ({ coupures: [...coupures, coupure] }));
    } catch (e) {
      this.noter(`${fiche.nom}: could not record the cut in its mission (${e.message})`);
    }
  }

  // La relance d'un tour que Claude avait coupe : la ligne existe deja, il lui manque sa reprise.
  noterReprise(fiche, reprise) {
    try {
      this.#changerFaits(fiche, ({ coupures }) => ({
        coupures: coupures.map((c, i) => (i === coupures.length - 1 && !c.reprise && c.cause !== "service" ? { ...c, reprise } : c)),
      }));
    } catch (e) {
      this.noter(`${fiche.nom}: could not record that it resumed (${e.message})`);
    }
  }

  // Le programme d'un agent a disparu.
  fin(fiche) {
    this.#solderEnvois(fiche, { signal: "eteint" });
    if (fiche.type === "equipier") this.#noterEquipier(fiche, fiche.etat === "interrompu" ? "interrompu" : "rendu");
    if (fiche.etat === "eteint" && this.#clotures.has(fiche.nom)) {
      this.#renoncer(fiche, "compte-rendu-incomplet", { manque: this.#manquePourClore(fiche) });
    }
    // Eteint pendant qu'il attendait la fin d'une limite : la mission n'est plus interrompue, son agent est eteint.
    if (fiche.etat === "eteint") this.#noterRetour(fiche);
    if (fiche.etat !== "interrompu" || !fiche.mission || this.estClose(fiche)) return;
    this.#oublierCloture(fiche.nom);
    this.#changerFaits(fiche, () => ({ etat: "interrompue" }));
    this.#direAuPrincipal(`Mission interrupted: ${fiche.nom} ${sur(fiche)}. Mission sheet: ${this.#md(fiche)}`);
  }

  // ---- la veille des fiches ----

  veiller() {
    for (const f of this.agents.fiches()) {
      if (!f.mission || !estLa(f)) continue;
      try { this.#relire(f); } catch (e) { this.noter(`${f.nom}: unreadable mission file (${e.message})`); }
    }
  }

  #relire(fiche) {
    const st = fs.statSync(this.#md(fiche), { throwIfNoEntry: false });
    const marque = st ? `${st.mtimeMs}/${st.size}` : "absente";
    const avant = this.#vus.get(fiche.nom);
    if (marque === avant) return;
    this.#vus.set(fiche.nom, marque);
    if (avant !== undefined) this.emettre("mission.change", { agent: fiche.nom });
    // Le titre pose dit que la mission a deja ete annoncee.
    const { objectif } = this.#lire(fiche);
    if (!objectif || this.faits(fiche)?.titre !== null) return;
    this.#changerFaits(fiche, () => ({ titre: objectif }));
    this.#direAuPrincipal(`Mission opened: ${fiche.nom} ${sur(fiche)}. Goal: ${court(objectif, 300)} Mission sheet: ${this.#md(fiche)}`);
  }

  // ---- la cloture ----

  async terminer(nom) {
    let fiche = this.agents.fiche(nom);
    if (!fiche.mission) throw new ErreurRequete(`${fiche.nom_affiche} has no mission to finish.`);
    if (this.estClose(fiche)) throw new ErreurRequete(`The mission of ${fiche.nom_affiche} is already closed.`);
    if (this.#clotures.has(nom)) return;
    // Un compte rendu deja complet ne se redemande pas.
    if (fiche.etat !== "travaille" && !this.#manquePourClore(fiche).length) {
      this.#clore(fiche);
      return;
    }
    const minuterie = setTimeout(() => this.#renoncer(fiche, "compte-rendu-incomplet", { manque: this.#manquePourClore(fiche) }), CLOTURE_MS);
    minuterie.unref();
    this.#clotures.set(nom, { vue: false, minuterie });
    this.#changerFaits(fiche, () => ({ etat: "en-cloture" }));
    try {
      fiche = await this.agents.rallumer(nom, { relance: false });
    } catch (e) {
      this.#rouvrir(fiche);
      throw e;
    }
    this.prevenir(nom, this.#reclamer(fiche)).then((remis) => { if (!remis && this.#clotures.has(nom)) this.#rouvrir(fiche); });
  }

  #oublierCloture(nom) {
    clearTimeout(this.#clotures.get(nom)?.minuterie);
    this.#clotures.delete(nom);
  }

  #rouvrir(fiche) {
    this.#oublierCloture(fiche.nom);
    this.#changerFaits(fiche, () => ({ etat: "ouverte" }));
  }

  // Une cloture demandee avant un redemarrage du service n'est plus suivie par personne.
  auDemarrage() {
    for (const f of this.agents.fiches()) if (this.faits(f)?.etat === "en-cloture") this.#rouvrir(f);
  }

  // La mission reste ouverte : l'utilisateur est alerte et peut redemander la cloture.
  #renoncer(fiche, type, plus) {
    this.#rouvrir(fiche);
    this.emettre("alerte", { type, agent: this.agents.fiche(fiche.nom), ...plus });
  }

  #clore(fiche) {
    this.#oublierCloture(fiche.nom);
    const reste = resteAFaire(this.#lire(fiche));
    if (fiche.projet && reste.length) ajouterReste(fichiersProjet(fiche.dossier).reste, reste);
    this.#changerFaits(fiche, () => ({ etat: "close", close: heure() }));
    this.#annoncerProjets(fiche);
    this.#direAuPrincipal(`Mission closed: ${fiche.nom} ${sur(fiche)}. Final report: ${this.#md(fiche)}`);
    // Une fois la reponse au signal de fin de tour rendue a l'agent.
    setTimeout(() => this.agents.eteindre(fiche.nom).catch((e) => this.noter(`${fiche.nom}: ${e.message}`)), 500);
  }

  // ---- les messages ----

  // `remis` : le message est arrive dans la boite du destinataire. Ne dit pas qu'il l'a lu.
  #inscrire(de, vers, debut, { texte = debut, refuse = false, remis = true } = {}) {
    const ligne = { heure: heure(), de, vers, debut: court(uneLigne(debut), 200), ...borner(String(texte ?? "")), refuse, remis };
    this.courrier.inscrire(ligne);
    this.emettre("courrier.nouveau", { ligne });
    if (!remis || de === "berlioz") return;
    const reponses = this.boucles.message(de, vers);
    const [agent, avec] = [de, vers].map((nom) => this.agents.fiches().find((f) => f.nom === nom));
    if (reponses && agent && avec) this.emettre("alerte", { type: "boucle", agent: { ...agent }, avec: { ...avec }, reponses });
  }

  #direAuPrincipal(texte) {
    const p = this.principal();
    if (p) this.prevenir(p.nom, `[Berlioz] ${texte}`);
    else this.noter(`no main agent to read: ${texte}`);
  }

  // Ecrit dans le terminal d'un agent des que sa saisie est libre. Rend false s'il a fallu renoncer.
  // Rend true si l'agent l'a recu. `si` : renoncer sans bruit si ce n'est plus vrai au moment d'ecrire.
  prevenir(nom, texte, si = () => true) {
    const file = (this.#files.get(nom) ?? Promise.resolve()).then(() => this.#remettre(nom, texte, { si }));
    this.#files.set(nom, file);
    return file;
  }

  async #remettre(nom, texte, options) {
    try {
      if (!(await this.agents.ecrire(nom, texte, { patience: this.patience, attendreAllume: true, ...options }))) return false;
      this.#inscrire("berlioz", nom, texte.replace(/^\[Berlioz\] /, ""));
      return true;
    } catch (e) {
      this.#inscrire("berlioz", nom, texte.replace(/^\[Berlioz\] /, ""), { remis: false });
      this.noter(`message not delivered to ${nom}: ${e.message}`);
      this.emettre("alerte", { type: "message-non-remis", agent: this.agents.fiche(nom), texte });
      return false;
    }
  }
}

const uneLigne = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const sur = (f) => (f.projet ? `on ${f.projet}` : "without a project");

function ajouterReste(fichier, lignes) {
  let texte = "";
  try { texte = fs.readFileSync(fichier, "utf8"); } catch { texte = "# To do\n\n"; }
  const deja = new Set(texte.split("\n").map((l) => l.replace(/^\s*[-*]\s*/, "").trim()));
  const neuves = lignes.filter((l) => !deja.has(l));
  if (!neuves.length) return;
  if (!texte.endsWith("\n")) texte += "\n";
  fs.writeFileSync(fichier, texte + neuves.map((l) => `- ${l}\n`).join(""));
}
