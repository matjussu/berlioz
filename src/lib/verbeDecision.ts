// LE VERBE D'UNE DECISION.
//
// Le bouton principal d'une decision NOMME L'ACTE REEL. "Accepter" ne dit rien
// de ce qui va se produire : accepter quoi, une fusion, une publication, une
// suppression ? Ce sont trois gestes dont les consequences n'ont rien de
// commun, et le seul moment ou l'utilisateur peut encore les distinguer est
// celui ou il appuie.
//
// La source est `action_kind`, classe PAR LE MOTEUR a la reception de la
// demande (supervisor.mjs:1351, `classifyAction`). Cinq valeurs y sont
// produites, et une sixieme, `other`, sert de refuge quand la classification
// n'a rien reconnu.
//
// ON N'INVENTE PAS DE VERBE POUR `other`. C'est la que la regle mord : un
// libelle neutre est moins beau qu'un verbe precis, mais il est vrai. Fabriquer
// "Installer" parce que la commande CONTIENT le mot install reviendrait a
// deviner l'intention d'une commande qu'on n'a pas su classer - et a le faire
// juste au-dessus du bouton qui l'execute.

export type ActionKind = "merge" | "deploy" | "file-delete" | "shell" | "network" | "other" | string;

interface Verbe {
  /** Le geste principal, tel qu'il s'ecrit sur le bouton. */
  faire: string;
  /** Le meme geste, en regle durable : "faire, et ne plus me demander". */
  toujours: string;
  /** La nature de l'acte, en une phrase courte, pour le sous-titre. */
  nature: string;
}

const VERBES: Record<string, Verbe> = {
  merge: {
    faire: "Merger",
    toujours: "Merger et ne plus me demander pour ce dépôt",
    nature: "fusion de branche",
  },
  deploy: {
    faire: "Publier",
    toujours: "Publier et ne plus me demander pour ce dépôt",
    nature: "mise en production",
  },
  "file-delete": {
    faire: "Supprimer",
    toujours: "Supprimer et ne plus me demander pour ce dépôt",
    nature: "suppression de fichiers",
  },
  shell: {
    faire: "Exécuter",
    toujours: "Exécuter et ne plus me demander pour ce dépôt",
    nature: "commande shell",
  },
  network: {
    faire: "Autoriser l'accès",
    toujours: "Autoriser et ne plus me demander pour ce dépôt",
    nature: "accès réseau",
  },
};

/** Libelle NEUTRE, pour un acte que le moteur n'a pas su classer. */
const NEUTRE: Verbe = {
  faire: "Autoriser",
  toujours: "Autoriser et ne plus me demander pour ce dépôt",
  // Pas de nature : on n'en connait pas. Ecrire "autre action" ajouterait un
  // mot sans ajouter une information.
  nature: "",
};

export function verbeDecision(kind: ActionKind | null | undefined): Verbe {
  return (kind && VERBES[kind]) || NEUTRE;
}
