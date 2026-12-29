// Aujourd'hui (contrat, section 11) : l'agenda et les emails. Aucun agent, aucun modele. Les secrets
// restent dans le trousseau ; `berlioz.json` dit seulement ce qui est branche.
import { adresseCalendrier, evenementsDuJour, telechargerCalendrier } from "./agenda.mjs";
import { lireBoite } from "./emails.mjs";
import { ecrireJson, heure, jour, lireJson } from "./fichiers.mjs";
import { ErreurRequete, texte } from "./protocole.mjs";
import { lireReglages } from "./reglages.mjs";

const CADENCES = { agenda: 10 * 60_000, emails: 5 * 60_000 };

export class Aujourdhui {
  // source -> { lu, erreur, donnees, enCours, arret }
  #etats = { agenda: {}, emails: {} };
  #minuteries = [];
  #dit = null;
  #jour = {};

  constructor({ lieux, trousseau, emettre, noter = () => {}, cadences = CADENCES }) {
    Object.assign(this, { lieux, trousseau, emettre, noter, cadences });
    // Ce que chaque source garde au trousseau, et comment elle se lit.
    this.sources = {
      agenda: ({ adresse }) => telechargerCalendrier(adresse),
      emails: (secret) => lireBoite(secret),
    };
  }

  demarrer() {
    for (const s of Object.keys(this.sources)) {
      this.#relire(s);
      const m = setInterval(() => this.#relire(s), this.cadences[s]);
      m.unref();
      this.#minuteries.push(m);
    }
  }

  arreter() { this.#minuteries.forEach(clearInterval); }

  #branche(source) { return lireReglages(this.lieux).connexions?.[source] === true; }

  lire() {
    const { agenda, emails } = this.#etats;
    const commun = (e) => ({ connecte: true, lu: e.lu ?? null, erreur: e.erreur ?? null });
    return {
      agenda: this.#branche("agenda") ? { ...commun(agenda), evenements: agenda.donnees ? this.#duJour(agenda.donnees) : [] } : { connecte: false },
      emails: this.#branche("emails") ? { ...commun(emails), compte: emails.compte ?? null, non_lus: emails.donnees?.non_lus ?? null, derniers: emails.donnees?.derniers ?? [] } : { connecte: false },
    };
  }

  // Le calendrier entier est garde : a minuit, la journee change sans nouvelle lecture.
  #duJour(ics) {
    if (this.#jour.ics !== ics || this.#jour.jour !== jour()) this.#jour = { ics, jour: jour(), evenements: evenementsDuJour(ics) };
    return this.#jour.evenements;
  }

  #annoncer() {
    const etat = this.lire();
    // L'heure de lecture seule ne vaut pas une annonce.
    const dit = JSON.stringify(etat, (cle, v) => (cle === "lu" && typeof v === "string" ? undefined : v));
    if (dit === this.#dit) return;
    this.#dit = dit;
    this.emettre("aujourdhui.change", etat);
  }

  async #relire(source) {
    const e = this.#etats[source];
    // Un mot de passe refuse n'est pas represente toutes les cinq minutes : le compte finirait bloque.
    if (e.enCours || e.arret || !this.#branche(source)) return;
    e.enCours = true;
    try {
      const brut = await this.trousseau.lire(source);
      if (!brut) throw new ErreurRequete("The system keychain doesn't give the password back. Unlock it, or connect again.");
      const secret = JSON.parse(brut);
      const donnees = await this.sources[source](secret);
      if (this.#etats[source] === e) Object.assign(e, { donnees, compte: secret.identifiant, lu: heure(), erreur: null });
    } catch (x) {
      e.erreur = x instanceof ErreurRequete ? x.message : "Berlioz couldn't read this. It tries again in a few minutes.";
      e.arret = x.refuse === true;
      this.noter(`${source}: ${e.erreur}`);
    } finally {
      e.enCours = false;
    }
    if (this.#etats[source] === e) this.#annoncer();
  }

  // L'essai d'abord : un branchement qui ne marche pas ne laisse rien derriere lui.
  async connecter(source, secret) {
    const donnees = await this.sources[source](secret);
    await this.trousseau.ecrire(source, JSON.stringify(secret));
    this.#etats[source] = { donnees, compte: secret.identifiant, lu: heure(), erreur: null };
    this.#noterBranche(source, true);
    return this.lire()[source];
  }

  async deconnecter(source) {
    await this.trousseau.effacer(source);
    this.#etats[source] = {};
    this.#noterBranche(source, false);
    return this.lire()[source];
  }

  #noterBranche(source, vrai) {
    const r = lireJson(this.lieux.reglages, {});
    ecrireJson(this.lieux.reglages, { ...r, connexions: { ...r.connexions, [source]: vrai } });
    this.emettre("reglages.change", { reglages: lireReglages(this.lieux) });
    this.#annoncer();
  }

  gestes() {
    return {
      "aujourdhui.lire": () => this.lire(),
      "agenda.connecter": (p) => this.connecter("agenda", { adresse: adresseCalendrier(texte(p, "adresse")) }),
      "agenda.deconnecter": () => this.deconnecter("agenda"),
      "emails.connecter": (p) => {
        const port = p.port ?? 993;
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ErreurRequete("The port must be a number from 1 to 65535. It is usually 993.");
        const hote = texte(p, "hote").trim();
        if (!/^[A-Za-z0-9.:-]+$/.test(hote)) throw new ErreurRequete("This isn't the name of a mail server. It looks like imap.gmail.com.");
        // Google affiche ses mots de passe d'application en quatre groupes ; les espaces n'en font pas partie.
        const mdp = texte(p, "mot_de_passe");
        return this.connecter("emails", {
          hote, port, identifiant: texte(p, "identifiant").trim(), mot_de_passe: /^[a-z]{4}( [a-z]{4}){3}$/.test(mdp.trim()) ? mdp.replaceAll(" ", "") : mdp,
        });
      },
      "emails.deconnecter": () => this.deconnecter("emails"),
    };
  }
}
