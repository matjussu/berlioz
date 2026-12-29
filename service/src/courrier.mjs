// Le courrier entre agents (contrat, section 7) : la regle, et le registre `courrier.jsonl`.
import fs from "node:fs";

// Rend null si `de` peut ecrire a `vers`, sinon la raison du refus, telle que l'agent la lira.
// `vers` est la fiche du destinataire, ou null s'il n'est pas un agent de ce dossier de Berlioz.
export function refusCourrier(de, vers, { nomVers, principal = null } = {}) {
  const permis = {
    principal: "les agents de travail",
    travail: `${principal ? `l'agent principal « ${principal} » et ` : ""}tes équipiers`,
    equipier: `ton agent de travail « ${de.parent} »`,
  }[de.type];
  const ok = vers && {
    principal: vers.type === "travail",
    travail: vers.type === "principal" || (vers.type === "equipier" && vers.parent === de.nom),
    equipier: vers.nom === de.parent,
  }[de.type];
  return ok ? null
    : `Règle Berlioz : tu ne peux pas écrire à « ${nomVers} ». Destinataires permis : ${permis}. N'essaie pas un autre chemin ; si le message compte, dis-le dans ta réponse.`;
}

export function registreCourrier(fichier) {
  return {
    inscrire(ligne) {
      fs.appendFileSync(fichier, JSON.stringify(ligne) + "\n", { mode: 0o600 });
    },
    lister({ agent = null, depuis = null } = {}) {
      let texte = "";
      try { texte = fs.readFileSync(fichier, "utf8"); } catch { return []; }
      const lignes = [];
      for (const l of texte.split("\n")) {
        if (!l) continue;
        try { lignes.push(JSON.parse(l)); } catch { /* ligne coupee par un arret brutal */ }
      }
      const seuil = depuis ? Date.parse(depuis) : -Infinity;
      return lignes.filter((l) => (!agent || l.de === agent || l.vers === agent) && Date.parse(l.heure) >= seuil);
    },
  };
}
