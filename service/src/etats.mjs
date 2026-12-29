// Les etats d'un agent (contrat, section 5), calcules a partir de ses signaux. Module pur.
//
// `vie` :
//   etat, question : ce que montre la fiche ;
//   pret     : le programme a signale son demarrage depuis son lancement ;
//   fermee   : il a signale une vraie fermeture (pas un /clear, qui ferme la session sans quitter) ;
//   ailleurs : son tour est fini, mais il attend un autre agent : pour l'utilisateur, il travaille ;
//   attend   : le nom de cet agent, s'il est connu et allume ;
//   demandes : les permissions en attente d'une reponse, la plus ancienne d'abord.

export const ALLUMES = ["demarre", "travaille", "t-attend", "libre"];
export const estAllume = (etat) => ALLUMES.includes(etat);

// Claude a coupe le tour (limite d'usage, panne) : l'agent est `interrompu`, mais son programme vit d'ordinaire encore.
const COUPES = ["limite-usage", "fournisseur"];
export const estSuspendu = (f) => f.etat === "interrompu" && COUPES.includes(f.interruption?.cause);
export const estLa = (f) => estAllume(f.etat) || estSuspendu(f);

// Un tour est commence et pas fini. Une permission en attente en fait partie.
export const enTour = (v) => (v.etat === "travaille" && !v.ailleurs) || v.demandes.length > 0;

export const vieNeuve = (etat = "eteint", question = null) =>
  ({ etat, question, pret: false, fermee: false, ailleurs: false, attend: null, demandes: [] });

const travaille = (v) => ({ ...v, etat: "travaille", question: null, ailleurs: false, attend: null, demandes: [] });
const libre = (v) => ({ ...v, etat: "libre", question: null, ailleurs: false, attend: null, demandes: [] });

// `question` : celle que la ligne Attente de sa fiche pose a l'utilisateur.
// `ailleurs` : elle dit qu'il attend un autre agent.
const repose = (v, s) => (s.question ? { ...libre(v), etat: "t-attend", question: s.question }
  : s.ailleurs ? { ...travaille(v), ailleurs: true, attend: s.attend ?? null } : libre(v));

function sansDemande(v, demandes) {
  if (demandes.length === v.demandes.length) return v;
  return demandes.length ? { ...v, demandes, question: demandes[0].question } : travaille(v);
}

export function suivant(v, s) {
  switch (s.signal) {
    // Pose par le service quand il lance ou reprend le programme : un tour coupe ou une permission
    // en attente ne survivent pas a l'arret. (Chantier 2 : la ligne Attente se relira ici.)
    case "lance":
      return vieNeuve("demarre");

    // Pose par le service 5 secondes apres le lancement, si le programme n'a encore rien signale.
    case "sans-nouvelles":
      return v.etat === "demarre" ? { ...v, etat: "t-attend", question: s.question ?? "Answer in the terminal" } : v;

    case "allume":
      // Un resume de contexte rouvre la session en plein tour : l'agent travaille toujours.
      if (s.source === "compact") return { ...v, pret: true };
      return { ...repose(v, s), pret: true };

    case "message":
      return travaille(v);

    // Un sous-agent peut finir apres le tour de son agent : il ne le remet pas au travail.
    // Une permission en attente le reste tant que rien ne dit qu'on y a repondu.
    case "outil":
      return s.sous_agent || v.demandes.length ? v : travaille(v);

    case "demande":
      return {
        ...v,
        etat: "t-attend",
        demandes: [...v.demandes, { cle: s.cle, question: s.question, questionnaire: !!s.questionnaire }],
        question: v.demandes[0]?.question ?? s.question,
      };

    case "outil-fini":
      return sansDemande(v, v.demandes.filter((d) => d.cle !== s.cle));

    // L'utilisateur a valide un choix dans le terminal. Sans attendre la fin de l'outil, qui peut
    // durer, la permission est tenue pour donnee ; si elle est refusee, une interruption suit.
    case "reponse":
      return v.demandes[0]?.questionnaire ? v : sansDemande(v, v.demandes.slice(1));

    case "interruption":
      return (v.etat === "travaille" && !v.ailleurs) || v.demandes.length ? libre(v) : v;

    case "fin-de-tour":
      return repose(v, s);

    // Jamais libre : son travail est au milieu.
    case "tour-coupe":
      return { ...libre(v), etat: "interrompu" };

    case "attend":
      return v.etat === "travaille" && !v.ailleurs ? libre(v) : v;

    case "eteint":
      return s.continue ? v : { ...v, fermee: true };

    // Pose par le service quand le programme a disparu. Une fermeture signalee par un programme
    // qui n'a jamais demarre est un echec de lancement (mesure du 29/12/2026 : une reprise
    // impossible emet SessionEnd et sort en 1).
    case "fin-programme":
      return { ...vieNeuve(s.demandee || (v.pret && v.fermee) ? "eteint" : "interrompu") };

    default:
      return v;
  }
}
