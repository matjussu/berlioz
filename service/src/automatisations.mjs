// Les automatisations (contrat, section 10) : un texte donne a un agent, a l'heure dite. Un fichier
// par automatisation, `automatisations/<slug>.json`.
import fs from "node:fs";
import path from "node:path";
import { enNom } from "./noms.mjs";
import { ecrireJson, heure, lireJson } from "./fichiers.mjs";
import { JOURS, controlerHoraire, echeancePassee, horaireEnClair, prochaineEcheance } from "./horaires.mjs";
import { dossierProjet, nomsProjets } from "./projets.mjs";
import { ErreurRequete, PERDU, texte } from "./protocole.mjs";

const CADENCE_MS = 10_000;
const PATIENCE_MS = 10 * 60_000;
const PASSAGES = 20;

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["nom", "horaire", "cible", "texte", "doute"],
  properties: {
    nom: { type: "string", description: "deux à quatre mots" },
    horaire: {
      type: "object", additionalProperties: false, required: ["type"],
      properties: {
        type: { enum: ["interval", "daily", "weekly"] }, minutes: { type: "integer" },
        heure: { type: "string", description: "HH:MM sur 24 heures" }, jours: { type: "array", items: { enum: JOURS } },
      },
    },
    cible: {
      type: "object", additionalProperties: false, required: ["type"],
      properties: { type: { enum: ["agent", "nouvel_agent"] }, agent: { type: "string" }, projet: { type: "string" } },
    },
    texte: { type: "string" },
    doute: { type: ["string", "null"] },
  },
};

const consigne = (phrase, agents, projets) => `Traduis une phrase de l'utilisateur en automatisation. Tu ne l'exécutes pas.

- horaire : « interval » avec minutes, « daily » avec heure, ou « weekly » avec heure et jours. « De semaine » veut dire du lundi au vendredi.
- cible : « agent » avec son nom exact s'il est dans la liste (« le principal » est celui de type principal), ou « nouvel_agent » si l'utilisateur veut un agent neuf, avec projet s'il en nomme un.
- texte : le message que l'agent recevra, à l'impératif, adressé à lui, sans l'horaire. C'est l'agent qui fait et qui répond : « demande-lui combien il y en a » devient « Dis-moi combien il y en a », « demande à X de ranger » devient « Range » ; le texte ne commence jamais par « Demande ». Garde les mots de l'utilisateur, surtout les mots à double sens : « la veille » peut être une veille d'actualité et non le jour d'avant, « la veille du jour » s'écrit « la veille du jour ».
- doute : null, sauf si le moment ou le destinataire manque, n'est pas dans les listes, ou se comprend de deux façons ; pose alors la question à l'utilisateur, en anglais simple, quinze mots au plus, sans dire ce que tu as rempli ou laissé vide. N'invente ni heure ni destinataire sans le dire ici. L'heure est toujours celle de la machine, et l'agent comprendra seul le reste du message : n'en dis rien.

Agents : ${agents.map((f) => `${f.nom} (${f.type}${f.projet ? `, projet ${f.projet}` : ""})`).join(" ; ") || "aucun"}
Projets : ${projets.join(", ") || "aucun"}

Phrase : ${JSON.stringify(phrase)}`;

export class Automatisations {
  #toutes = new Map();
  #enCours = new Set();
  #minuterie = null;

  // `demander(consigne, schema)` : une question au harnais, qui rend un objet.
  // `sabotage` : levier de falsification `echeance-gardee` (une echeance partie reste due).
  constructor({ lieux, agents, emettre, noter = () => {}, abimes = null, demander = null, patience = PATIENCE_MS, sabotage = "" }) {
    Object.assign(this, { lieux, agents, emettre, noter, demander, patience, sabotage });
    fs.mkdirSync(lieux.automatisations, { recursive: true, mode: 0o700 });
    for (const f of fs.readdirSync(lieux.automatisations).filter((n) => n.endsWith(".json"))) {
      try {
        const a = lireJson(path.join(lieux.automatisations, f));
        controlerHoraire(a.horaire);
        this.#toutes.set(a.slug, a);
        const dernier = a.passages?.at(-1);
        // Le texte est peut-etre parti : on ne le renvoie pas, on le dit.
        if (dernier && dernier.reussi === null) this.#finir(a, dernier, false, "Berlioz stopped during this run. Check whether the agent got the text.");
      } catch (e) {
        abimes?.signaler("automatisation", f.replace(/\.json$/, ""), path.join(lieux.automatisations, f), e.message);
      }
    }
  }

  demarrer() {
    this.verifier();
    this.#minuterie = setInterval(() => this.verifier(), CADENCE_MS);
    this.#minuterie.unref();
  }

  arreter() { clearInterval(this.#minuterie); }

  // Une echeance au plus par automatisation, la derniere, meme apres une longue absence.
  verifier(maintenant = Date.now()) {
    for (const a of this.#toutes.values()) {
      if (!a.active || this.#enCours.has(a.slug)) continue;
      const prevu = echeancePassee(a.horaire, Date.parse(a.depuis), maintenant);
      if (prevu !== null) this.#passer(a, prevu);
    }
  }

  // ---- un passage ----

  async #passer(a, prevu) {
    this.#enCours.add(a.slug);
    const passage = { heure: heure(), prevu: prevu && heure(new Date(prevu)), reussi: null, pourquoi: null, agent: null };
    a.passages = [...a.passages, passage].slice(-PASSAGES);
    // L'echeance est consommee avant d'ecrire : un arret brutal ne fait pas partir le texte deux fois.
    if (prevu && !this.sabotage.includes("echeance-gardee")) a.depuis = passage.heure;
    this.#garder(a);
    try {
      passage.agent = await this.#remettre(a);
      this.#enCours.delete(a.slug);
      this.#finir(a, passage, true, null);
    } catch (e) {
      this.#enCours.delete(a.slug);
      this.#finir(a, passage, false, e.message);
      this.noter(`automation ${a.slug}: ${e.message}`);
    }
  }

  #finir(a, passage, reussi, pourquoi) {
    Object.assign(passage, { reussi, pourquoi });
    if (reussi) a.dernier_succes = passage.heure;
    if (this.#toutes.get(a.slug) === a) this.#garder(a);
  }

  async #remettre({ cible, texte: t }) {
    let nom = cible.agent;
    if (nom) {
      const f = this.agents.fiche(nom);
      if (f.interruption?.essai) throw new ErreurRequete(`${f.nom_affiche} was stopped because Claude can't be reached. Berlioz will start it again by itself, and the next run will go through once it is back.`);
      if (f.interruption?.reprise_prevue) throw new ErreurRequete(`${f.nom_affiche} is waiting for its usage limit to reset. Its next run will go through once it is back.`);
      if (f.etat === "interrompu") throw new ErreurRequete(`${f.nom_affiche} was interrupted. Turn it on again, and this automation will start again.`);
      await this.agents.rallumer(nom);
    } else {
      ({ nom } = this.agents.ouvrir({ type: "travail", projet: cible.nouvel_agent.projet }));
    }
    try {
      await this.agents.ecrire(nom, t, { patience: this.patience, sansQuestion: true });
    } catch (e) {
      throw new ErreurRequete(`The text was not delivered. ${e.message}`);
    }
    return nom;
  }

  // ---- la liste ----

  #garder(a) {
    ecrireJson(path.join(this.lieux.automatisations, `${a.slug}.json`), a);
    this.emettre("automatisations.change", { automatisations: this.lister() });
  }

  #montrer(a) {
    const { depuis, ...visible } = a;
    const p = a.active ? prochaineEcheance(a.horaire, Date.parse(depuis), Date.now()) : null;
    return { ...visible, en_clair: enClair(a), prochain: p && heure(new Date(p)), en_cours: this.#enCours.has(a.slug) };
  }

  lister() { return [...this.#toutes.values()].map((a) => this.#montrer(a)); }

  #trouver(slug) {
    const a = this.#toutes.get(slug);
    if (!a) throw new ErreurRequete("This automation no longer exists.");
    return a;
  }

  #controlerCible(c) {
    if (typeof c?.agent === "string") {
      if (!c.agent) throw new ErreurRequete("Choose who gets the text.");
      if (this.agents.fiche(c.agent).type === "equipier") {
        throw Object.assign(new ErreurRequete(`${c.agent} is a teammate, and turns off with its agent. Choose that agent instead.`), { precis: true });
      }
      return { agent: c.agent };
    }
    if (!c?.nouvel_agent) throw new ErreurRequete(PERDU);
    const projet = c.nouvel_agent.projet || null;
    if (projet) dossierProjet(this.lieux, projet);
    return { nouvel_agent: { projet } };
  }

  async interpreter(phrase) {
    if (!this.demander) throw new ErreurRequete("Berlioz can't read a sentence right now. Choose the time and the agent yourself.");
    const agents = this.agents.fiches().filter((f) => f.type !== "equipier");
    const r = await this.demander(consigne(phrase, agents, nomsProjets(this.lieux)), SCHEMA);
    const problemes = r.doute ? [r.doute] : [];
    // Des phrases pour l'utilisateur, sans nom de champ. Ce qui manque n'est dit que si le doute ne le dit pas deja.
    const essayer = (f, manque, inconnu = null) => {
      try { return f(); } catch (e) {
        const dit = (e.precis ? e.message : null) ?? inconnu ?? (r.doute ? null : manque);
        if (dit) problemes.push(dit);
        return null;
      }
    };
    const horaire = essayer(() => controlerHoraire(r.horaire), "When should it run? Choose a day and a time.");
    const vers = r.cible.type === "agent" ? { agent: r.cible.agent ?? "" } : { nouvel_agent: { projet: r.cible.projet } };
    const demande = r.cible.type === "agent" ? r.cible.agent : r.cible.projet;
    const cible = essayer(() => this.#controlerCible(vers), "Who should get it? Choose an agent or a project.",
      demande ? `Berlioz doesn't know “${demande}”. Choose the agent or the project.` : null);
    return { nom: r.nom, phrase, horaire, cible, texte: r.texte, en_clair: horaire && cible ? enClair({ horaire, cible, texte: r.texte }) : null, problemes };
  }

  creer(p) {
    const phrase = typeof p.phrase === "string" ? p.phrase : "";
    const racine = enNom(p.nom || phrase || "automatisation").slice(0, 40).replace(/-+$/, "") || "automatisation";
    let slug = racine;
    for (let n = 2; this.#toutes.has(slug); n++) slug = `${racine}-${n}`;
    const a = {
      slug, phrase, horaire: controlerHoraire(p.horaire), cible: this.#controlerCible(p.cible), texte: texte(p, "texte").trim(),
      active: true, creee: heure(), depuis: heure(), dernier_succes: null, passages: [],
    };
    if (!a.texte) throw new ErreurRequete("Write the text to send first.");
    this.#toutes.set(slug, a);
    this.#garder(a);
    return this.#montrer(a);
  }

  modifier(p) {
    const a = this.#trouver(p.slug);
    const neuf = {
      ...("phrase" in p ? { phrase: String(p.phrase) } : {}),
      ...("horaire" in p ? { horaire: controlerHoraire(p.horaire) } : {}),
      ...("cible" in p ? { cible: this.#controlerCible(p.cible) } : {}),
      ...("texte" in p ? { texte: texte(p, "texte") } : {}),
      ...("active" in p ? { active: p.active === true } : {}),
    };
    // Ce qui n'est pas parti pendant une pause, ou sous un autre horaire, n'est pas a rattraper.
    if ("horaire" in neuf || (neuf.active && !a.active)) neuf.depuis = heure();
    Object.assign(a, neuf);
    this.#garder(a);
    return this.#montrer(a);
  }

  supprimer(slug) {
    this.#trouver(slug);
    this.#toutes.delete(slug);
    fs.rmSync(path.join(this.lieux.automatisations, `${slug}.json`), { force: true });
    this.emettre("automatisations.change", { automatisations: this.lister() });
  }

  // Tout de suite, a la demande de l'utilisateur : l'echeance prevue reste due.
  lancer(slug) {
    const a = this.#trouver(slug);
    if (this.#enCours.has(slug)) throw new ErreurRequete("This automation is already running. Wait for it to finish.");
    this.#passer(a, null);
  }

  gestes() {
    return {
      "automatisations.lister": () => this.lister(),
      "automatisations.interpreter": (p) => this.interpreter(texte(p, "phrase")),
      "automatisations.creer": (p) => this.creer(p),
      "automatisations.modifier": (p) => this.modifier(p),
      "automatisations.supprimer": (p) => this.supprimer(p.slug),
      "automatisations.lancer": (p) => this.lancer(p.slug),
    };
  }
}

function enClair({ horaire, cible, texte: t }) {
  const qui = cible.agent ? `write to ${cible.agent}`
    : `open a new agent${cible.nouvel_agent.projet ? ` on ${cible.nouvel_agent.projet}` : " without a project"} and write to it`;
  return `${horaireEnClair(horaire)}, ${qui}: “${t}”`;
}
