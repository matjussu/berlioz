// Le courrier entre agents (contrat, section 7) : la regle, et le registre `messages.jsonl`.
import fs from "node:fs";

// L'agent principal et les agents persistants : l'equipe que l'utilisateur garde. Ils se parlent librement, et le
// registre le montre.
export const estPersistant = (f) => f?.type === "principal" || f?.type === "persistant";
export const appeler = (f) => (f.nom_affiche && f.nom_affiche !== f.nom ? `${f.nom} ("${f.nom_affiche}")` : f.nom);

// Rend null si `de` peut ecrire a `vers`, sinon la raison du refus, telle que l'agent la lira.
// `vers` est la fiche du destinataire, ou null s'il n'est pas un agent de ce dossier de Berlioz.
// `persistants` : leurs fiches a cet instant ; la consigne de l'agent, elle, date de son allumage.
export function refusCourrier(de, vers, { nomVers, persistants = [] } = {}) {
  const equipe = persistants.filter((f) => f.nom !== de.nom).map(appeler).join(", ");
  const permanents = equipe && `the permanent agents ${equipe}`;
  const permis = de.type === "equipier" ? `your work agent "${de.parent}"`
    : [permanents, estPersistant(de) ? "work agents" : "your teammates"].filter(Boolean).join(" and ");
  const ok = vers && vers.nom !== de.nom && (de.type === "equipier" ? vers.nom === de.parent
    : estPersistant(vers) || (estPersistant(de) ? vers.type === "travail" : vers.type === "equipier" && vers.parent === de.nom));
  return ok ? null
    : `Berlioz rule: you can't write to "${nomVers}". You can write to: ${permis}. Don't try another way; if the message matters, say so in your answer.`;
}

// Un message est garde en entier jusque-la. Mesure du 01/01/2027 sur 662 envois entre sessions : 161 depassent 200
// caracteres, 14 en depassent 4 000, le plus long en compte 6 983.
export const TEXTE_MAX = 16_000;
// Jamais au milieu d'un caractere ecrit en deux morceaux, comme un emoji.
export const borner = (t) => (t.length > TEXTE_MAX ? { texte: t.slice(0, TEXTE_MAX).replace(/[\uD800-\uDBFF]$/, ""), coupe: true } : { texte: t });

// L'agent principal lit ce fichier : ses champs sont en anglais. Le service et la fenetre gardent ceux du protocole.
const CHAMPS = { heure: "time", de: "from", vers: "to", debut: "start", texte: "text", coupe: "truncated", refuse: "refused", remis: "delivered" };
const ecrite = (ligne) => Object.fromEntries(Object.entries(ligne).map(([k, v]) => [CHAMPS[k], v]));
const relue = (l) => Object.fromEntries(Object.entries(CHAMPS).filter(([, e]) => l[e] !== undefined).map(([k, e]) => [k, l[e]]));

export function registreCourrier(fichier) {
  return {
    inscrire(ligne) {
      fs.appendFileSync(fichier, JSON.stringify(ecrite(ligne)) + "\n", { mode: 0o600 });
    },
    lister({ agent = null, depuis = null } = {}) {
      let texte = "";
      try { texte = fs.readFileSync(fichier, "utf8"); } catch { return []; }
      const lignes = [];
      for (const l of texte.split("\n")) {
        if (!l) continue;
        try { lignes.push(relue(JSON.parse(l))); } catch { /* ligne coupee par un arret brutal */ }
      }
      const seuil = depuis ? Date.parse(depuis) : -Infinity;
      return lignes.filter((l) => (!agent || l.de === agent || l.vers === agent) && Date.parse(l.heure) >= seuil);
    },
  };
}

export const BOUCLE = 12;
const BOUCLE_MS = 10 * 60_000;

// Deux agents qui se repondent sans fin. On compte les reponses, pas les messages : dix nouvelles envoyees de suite
// dans le meme sens n'en font qu'une. La suite est rompue quand l'utilisateur ecrit a l'un des deux, ou apres dix
// minutes de silence. Rend le nombre de reponses quand il faut alerter, a 12, puis 24, 48... : une alerte, jamais un refus.
export function veilleurDeBoucles({ seuil = BOUCLE, silence = BOUCLE_MS } = {}) {
  const suites = new Map(); // les deux noms -> { noms, dernier, quand, reponses, prochaine }
  return {
    message(de, vers, quand = Date.now()) {
      const noms = [de, vers].sort();
      const cle = noms.join(" ");
      let s = suites.get(cle);
      if (!s || quand - s.quand > silence) suites.set(cle, s = { noms, dernier: null, reponses: 0, prochaine: seuil });
      if (s.dernier !== de) s.reponses++;
      Object.assign(s, { dernier: de, quand });
      if (s.reponses < s.prochaine) return null;
      s.prochaine *= 2;
      return s.reponses;
    },
    utilisateur(nom) { for (const [cle, s] of suites) if (s.noms.includes(nom)) suites.delete(cle); },
  };
}
