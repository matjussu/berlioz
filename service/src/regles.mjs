// Les regles de Berlioz autour des agents : missions, controle de fin de tour, courrier, cloture.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { refusCourrier, registreCourrier } from "./courrier.mjs";
import { estAllume } from "./etats.mjs";
import { ecrireJson, heure, jour, lireJson } from "./fichiers.mjs";
import {
  GABARIT, consigne, demandeCompteRendu, lireMission, rappelCompteRendu, rappelFiche, resteAFaire, titresManquants,
} from "./mission.mjs";
import { ErreurRequete } from "./protocole.mjs";

const VEILLE_MS = 1500;
const PATIENCE_MS = 10 * 60_000;
const CLOTURE_MS = 15 * 60_000;
const court = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

export class Regles {
  #vus = new Map(); // agent -> date et taille de mission.md a la derniere lecture
  #clotures = new Map(); // agent -> { vue, minuterie }
  #files = new Map(); // agent -> promesse : les messages de Berlioz partent dans l'ordre

  // `sabotage` : courrier-ouvert (aucun refus d'envoi), controle-muet (aucun controle de fin de tour).
  constructor({ lieux, agents, emettre, noter = () => {}, sabotage = "", patience = PATIENCE_MS }) {
    Object.assign(this, { lieux, agents, emettre, noter, sabotage, patience });
    this.courrier = registreCourrier(lieux.courrier);
    this.minuterie = setInterval(() => this.veiller(), VEILLE_MS);
    this.minuterie.unref();
  }

  arreter() { clearInterval(this.minuterie); }

  principal() { return this.agents.fiches().find((f) => f.type === "principal") ?? null; }
  equipiers(nom) { return this.agents.fiches().filter((f) => f.parent === nom); }

  // ---- la fiche de mission ----

  ouvrirMission(fiche, { sansFin = false } = {}) {
    const racine = fiche.projet ? path.join(fiche.dossier, ".berlioz") : null;
    if (racine && !fs.existsSync(racine)) {
      fs.mkdirSync(racine);
      exclureDeGit(fiche.dossier);
    }
    const missions = racine ? path.join(racine, "missions") : this.lieux.missions;
    const dossier = path.join(missions, `${jour()}-${fiche.nom}`);
    fs.mkdirSync(dossier, { recursive: true });
    fs.writeFileSync(path.join(dossier, "mission.md"), GABARIT, { flag: "wx" });
    ecrireJson(path.join(dossier, "faits.json"), {
      titre: null, projet: fiche.projet, agent: fiche.nom, ouverte: fiche.cree, ouverte_par: "utilisateur",
      dossier: fiche.dossier, etat: "ouverte", sans_fin: !!sansFin, equipiers: [], close: null,
    });
    return dossier;
  }

  #md(fiche) { return path.join(fiche.mission, "mission.md"); }
  #lire(fiche) {
    let texte = "";
    try { texte = fs.readFileSync(this.#md(fiche), "utf8"); } catch { /* effacee par l'agent : vide */ }
    return { texte, ...lireMission(texte) };
  }
  faits(fiche) { return fiche.mission ? lireJson(path.join(fiche.mission, "faits.json")) : null; }

  #changerFaits(fiche, changement) {
    const faits = this.faits(fiche);
    if (!faits) return;
    ecrireJson(path.join(fiche.mission, "faits.json"), { ...faits, ...changement(faits) });
    this.emettre("mission.change", { agent: fiche.nom });
  }

  lireFiche(nom) {
    const fiche = this.agents.fiche(nom);
    if (!fiche.mission) throw new ErreurRequete(`${nom} n'a pas de fiche de mission`);
    const { texte, ...sections } = this.#lire(fiche);
    return { faits: this.faits(fiche), texte, sections };
  }

  // ---- ce que les agents demandent aux regles ----

  consigne(fiche) {
    const role = fiche.parent
      ? this.faits(this.agents.fiche(fiche.parent))?.equipiers.find((e) => e.nom === fiche.nom)?.role
      : null;
    return consigne(fiche, { principal: this.principal()?.nom, role, chemin: fiche.mission && this.#md(fiche) });
  }

  // Les fichiers que l'agent doit pouvoir tenir sans demander la permission a chaque fois.
  fichiersTenus(fiche) { return fiche.mission ? [this.#md(fiche)] : []; }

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

  estClose(fiche) { return this.faits(fiche)?.etat === "close"; }

  // Rallumes a chaque demarrage du service, meme eteints ; jamais apres une interruption.
  estPermanent(fiche) {
    return fiche.type === "principal" || (this.faits(fiche)?.sans_fin === true && !this.estClose(fiche));
  }

  // La question de la ligne Attente, ou null.
  question(fiche) { return fiche.mission ? this.#lire(fiche).attente?.question ?? null : null; }

  // Avant qu'un signal ne compte. Rend la raison d'un refus, ou null.
  juger(fiche, s) {
    if (s.signal === "outil" && s.vers !== undefined) return this.#jugerEnvoi(fiche, s);
    if (s.signal === "fin-de-tour" && fiche.mission && !s.erreur && !this.estClose(fiche)) return this.#jugerFin(fiche, s);
    return null;
  }

  #jugerEnvoi(fiche, s) {
    // Un sous-agent qui rend compte a sa propre session n'ecrit a personne d'autre.
    if (s.sous_agent && s.vers === "main") return null;
    const vers = this.agents.fiches().find((f) => f.nom === s.vers) ?? null;
    let refus = refusCourrier(fiche, vers, { nomVers: s.vers, principal: this.principal()?.nom });
    // Un agent eteint ne lit rien, et une session etrangere pourrait porter son nom.
    if (!refus && !estAllume(vers.etat)) refus = `Règle Berlioz : « ${vers.nom} » est éteint, il ne lira pas ce message.`;
    // Absente, l'agent n'est pas encore dans la liste de Claude Code : un homonyme etranger y serait seul.
    if (!refus && s.adresse_vers === null) refus = `Règle Berlioz : « ${vers.nom} » n'est pas encore joignable. Réessaie une fois, dans un moment.`;
    // Une session etrangere peut porter le meme nom (vu le 29/12/2026 avec deux « essai-1 »). Claude Code
    // n'envoie alors rien et fait choisir une reference, dont on ne sait pas qui elle designe : on donne
    // l'adresse. La remplacer dans l'appel ne marche pas, le mode automatique refuse un appel modifie.
    if (!refus && s.reference) refus = `Règle Berlioz : plusieurs sessions s'appellent « ${vers.nom} ». L'agent de Berlioz est à cette adresse : renvoie-lui ton message avec to = "${s.adresse_vers}".`;
    if (this.sabotage.includes("courrier-ouvert")) refus = null;
    this.#inscrire(fiche.nom, s.vers, s.debut, !!refus);
    return refus;
  }

  #jugerFin(fiche, s) {
    if (this.sabotage.includes("controle-muet")) return null;
    const m = this.#lire(fiche);
    const cloture = this.#clotures.get(fiche.nom);
    if (cloture) {
      const manque = titresManquants(m);
      if (!manque.length) return null;
      if (!s.relance) return rappelCompteRendu(manque, this.#md(fiche));
      // Un refus, pas deux. Un tour fini avant d'avoir lu la demande ne compte pas.
      if (cloture.vue) this.#renoncer(fiche, "compte-rendu-incomplet", { manque });
      return null;
    }
    return s.relance ? null : rappelFiche(m, this.#md(fiche));
  }

  // Apres qu'un signal a compte.
  suite(fiche, s) {
    if (s.signal === "message") {
      const cloture = this.#clotures.get(fiche.nom);
      if (s.auteur === "berlioz" && cloture) cloture.vue = true;
      if (s.externe) this.#inscrire(s.auteur, fiche.nom, s.debut, false);
      if (s.auteur === "utilisateur" && fiche.type === "equipier") {
        this.prevenir(fiche.parent, `[Berlioz] L'utilisateur a écrit à ${fiche.nom} : « ${court(uneLigne(s.debut), 150)} »`);
      }
    }
    if (s.signal === "allume") {
      if (fiche.mission && this.faits(fiche)?.etat === "interrompue") this.#changerFaits(fiche, () => ({ etat: "ouverte" }));
      if (fiche.type === "equipier" && s.source !== "compact") this.#noterEquipier(fiche, "allume");
    }
    if (s.signal === "fin-de-tour" && fiche.mission) {
      this.#relire(fiche);
      if (this.#clotures.has(fiche.nom) && !titresManquants(this.#lire(fiche)).length) this.#clore(fiche);
    }
  }

  // Le programme d'un agent a disparu.
  fin(fiche) {
    if (fiche.type === "equipier") this.#noterEquipier(fiche, fiche.etat === "interrompu" ? "interrompu" : "rendu");
    if (fiche.etat === "eteint" && this.#clotures.has(fiche.nom)) {
      this.#renoncer(fiche, "compte-rendu-incomplet", { manque: titresManquants(this.#lire(fiche)) });
    }
    if (fiche.etat !== "interrompu" || !fiche.mission || this.estClose(fiche)) return;
    this.#oublierCloture(fiche.nom);
    this.#changerFaits(fiche, () => ({ etat: "interrompue" }));
    this.#direAuPrincipal(`Mission interrompue : ${fiche.nom} ${sur(fiche)}. Fiche : ${this.#md(fiche)}`);
  }

  // ---- la veille des fiches ----

  veiller() {
    for (const f of this.agents.fiches()) {
      if (!f.mission || !estAllume(f.etat)) continue;
      try { this.#relire(f); } catch (e) { this.noter(`${f.nom} : fiche illisible (${e.message})`); }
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
    this.#changerFaits(fiche, () => ({ titre: court(objectif, 80) }));
    this.#direAuPrincipal(`Mission ouverte : ${fiche.nom} ${sur(fiche)}. Objectif : ${court(objectif, 300)} Fiche : ${this.#md(fiche)}`);
  }

  // ---- la cloture ----

  async terminer(nom) {
    let fiche = this.agents.fiche(nom);
    if (!fiche.mission) throw new ErreurRequete(`${nom} n'a pas de mission à terminer`);
    if (this.estClose(fiche)) throw new ErreurRequete(`la mission de ${nom} est déjà close`);
    if (this.#clotures.has(nom)) return;
    // Un agent sans fin ne doit pas de compte rendu ; un compte rendu deja complet ne se redemande pas.
    if (this.faits(fiche).sans_fin || (fiche.etat !== "travaille" && !titresManquants(this.#lire(fiche)).length)) {
      this.#clore(fiche);
      return;
    }
    const minuterie = setTimeout(() => this.#renoncer(fiche, "compte-rendu-incomplet", { manque: titresManquants(this.#lire(fiche)) }), CLOTURE_MS);
    minuterie.unref();
    this.#clotures.set(nom, { vue: false, minuterie });
    this.#changerFaits(fiche, () => ({ etat: "en-cloture" }));
    try {
      fiche = await this.agents.rallumer(nom);
    } catch (e) {
      this.#rouvrir(fiche);
      throw e;
    }
    this.prevenir(nom, demandeCompteRendu(this.#md(fiche))).then((remis) => { if (!remis && this.#clotures.has(nom)) this.#rouvrir(fiche); });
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
    if (fiche.projet && reste.length) ajouterReste(path.join(fiche.dossier, ".berlioz", "reste-a-faire.md"), reste);
    this.#changerFaits(fiche, () => ({ etat: "close", close: heure() }));
    this.#direAuPrincipal(`Mission close : ${fiche.nom} ${sur(fiche)}. Compte rendu : ${this.#md(fiche)}`);
    // Une fois la reponse au signal de fin de tour rendue a l'agent.
    setTimeout(() => this.agents.eteindre(fiche.nom).catch((e) => this.noter(`${fiche.nom} : ${e.message}`)), 500);
  }

  // ---- les messages ----

  #inscrire(de, vers, debut, refuse) {
    const ligne = { heure: heure(), de, vers, debut: court(uneLigne(debut), 200), refuse };
    this.courrier.inscrire(ligne);
    this.emettre("courrier.nouveau", { ligne });
  }

  #direAuPrincipal(texte) {
    const p = this.principal();
    if (p) this.prevenir(p.nom, `[Berlioz] ${texte}`);
    else this.noter(`pas d'agent principal pour lire : ${texte}`);
  }

  // Ecrit dans le terminal d'un agent des que sa saisie est libre. Rend false s'il a fallu renoncer.
  prevenir(nom, texte) {
    const file = (this.#files.get(nom) ?? Promise.resolve()).then(async () => {
      try {
        await this.agents.ecrire(nom, texte, { patience: this.patience, attendreAllume: true });
        this.#inscrire("berlioz", nom, texte.replace(/^\[Berlioz\] /, ""), false);
        return true;
      } catch (e) {
        this.noter(`message non remis à ${nom} : ${e.message}`);
        this.emettre("alerte", { type: "message-non-remis", agent: this.agents.fiche(nom), texte });
        return false;
      }
    });
    this.#files.set(nom, file);
    return file;
  }
}

const uneLigne = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const sur = (f) => (f.projet ? `sur ${f.projet}` : "sans projet");

function ajouterReste(fichier, lignes) {
  let texte = "";
  try { texte = fs.readFileSync(fichier, "utf8"); } catch { texte = "# Reste à faire\n\n"; }
  const deja = new Set(texte.split("\n").map((l) => l.replace(/^\s*[-*]\s*/, "").trim()));
  const neuves = lignes.filter((l) => !deja.has(l));
  if (!neuves.length) return;
  if (!texte.endsWith("\n")) texte += "\n";
  fs.writeFileSync(fichier, texte + neuves.map((l) => `- ${l}\n`).join(""));
}

// Rien du dossier .berlioz/ ne part en ligne par accident. Fait une fois, a la creation du dossier :
// l'utilisateur peut retirer la ligne.
export function exclureDeGit(dossier) {
  let exclusion;
  try {
    exclusion = path.resolve(dossier, execFileSync("git", ["rev-parse", "--git-path", "info/exclude"], {
      cwd: dossier, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim());
  } catch {
    return; // pas un depot
  }
  let texte = "";
  try { texte = fs.readFileSync(exclusion, "utf8"); } catch { fs.mkdirSync(path.dirname(exclusion), { recursive: true }); }
  if (/^\/?\.berlioz\/?$/m.test(texte)) return;
  fs.appendFileSync(exclusion, `${texte && !texte.endsWith("\n") ? "\n" : ""}.berlioz/\n`);
}
