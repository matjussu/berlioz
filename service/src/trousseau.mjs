// Les secrets de Berlioz, dans le trousseau du systeme : Secret Service sous Linux, Trousseau sous Mac.
// Jamais ailleurs. Mesures du 29/12/2026 (@napi-rs/keyring 2.1.3, gnome-keyring 50) :
// - sans Secret Service, la bibliotheque se rabat sans le dire sur la memoire du noyau, que le
//   redemarrage de la machine vide : on lui impose le trousseau, et elle echoue ;
// - un trousseau verrouille rend « absent » a la lecture, et une erreur a l'ecriture.
import { panne } from "./protocole.mjs";

const DELAI = 20_000;

export class Trousseau {
  // `dossier` : deux dossiers de Berlioz (l'un d'essai) ne partagent pas leurs secrets.
  constructor(dossier) { this.dossier = dossier; }

  async #faire(nom, geste) {
    let minuterie;
    try {
      const { AsyncEntry } = await import("@napi-rs/keyring");
      const entree = new AsyncEntry("Berlioz", `${nom} (${this.dossier})`, { linux: { store: "secret-service" } });
      // Un trousseau verrouille peut ouvrir une demande sur le bureau, ou personne ne repond.
      return await Promise.race([
        geste(entree),
        new Promise((_, non) => { minuterie = setTimeout(() => non(new Error("it took too long")), DELAI); }),
      ]);
    } catch (e) {
      throw panne("The system keychain is locked, or doesn't answer.", { conseil: "Unlock it, then try again. Berlioz keeps your passwords nowhere else.", detail: e.message });
    } finally {
      clearTimeout(minuterie);
    }
  }

  lire(nom) { return this.#faire(nom, (e) => e.getPassword()); }
  effacer(nom) { return this.#faire(nom, (e) => e.deletePassword()); }

  async ecrire(nom, valeur) {
    await this.#faire(nom, (e) => e.setPassword(valeur));
    if (await this.lire(nom) !== valeur) throw panne("The system keychain didn't keep the password.", { conseil: "Unlock it, then try again." });
  }
}
