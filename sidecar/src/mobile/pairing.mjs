// Appairage d'un appareil mobile.
//
// Mecanisme valide par Matteo : le poste affiche un code a USAGE UNIQUE,
// saisi une fois sur le telephone ; l'appareil reste autorise jusqu'a
// revocation depuis le bureau. Pas de mot de passe, pas de compte.
//
// Le code est une INTENTION avec fenetre de validite - meme motif que
// l'intention d'arret de la sentinelle, et pour la meme raison : un etat
// qui survit a l'evenement qu'il decrit devient faux. Un code affiche il y
// a trois jours et jamais saisi ne doit plus rien autoriser.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { sabotaged } from "../sabotage.mjs";

export const CODE_VALIDITE_MS = Number(
  process.env.ROSTER_PAIRING_TTL_MS ?? 5 * 60_000
);

function fichier(workspaceDir) {
  return path.join(workspaceDir, "services", "mobile", "appareils.json");
}

function lire(workspaceDir) {
  const f = fichier(workspaceDir);
  if (!fs.existsSync(f)) return { code_en_cours: null, appareils: [] };
  return JSON.parse(fs.readFileSync(f, "utf8"));
}

function ecrire(workspaceDir, data) {
  const f = fichier(workspaceDir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(data, null, 2) + "\n");
}

/** Code court, lisible a l'oeil et saisissable sur un telephone. */
function genererCode() {
  // pas de 0/O ni 1/I : ce code est recopie a la main
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let out = "";
  const buf = crypto.randomBytes(6);
  for (const b of buf) out += alphabet[b % alphabet.length];
  return `${out.slice(0, 3)}-${out.slice(3)}`;
}

/** Affiche un code sur le poste. Remplace tout code en attente. */
export function ouvrirAppairage(workspaceDir, { maintenant = Date.now() } = {}) {
  const data = lire(workspaceDir);
  const code = genererCode();
  data.code_en_cours = {
    code,
    cree_le: new Date(maintenant).toISOString(),
    expire_le: new Date(maintenant + CODE_VALIDITE_MS).toISOString(),
    utilise: false,
  };
  ecrire(workspaceDir, data);
  return { code, expire_le: data.code_en_cours.expire_le };
}

/**
 * Etat d'appairage tel que le BUREAU doit l'afficher.
 *
 * Le code n'est rendu QUE s'il est encore ouvrable : ni expire, ni deja
 * utilise. C'est la meme regle que partout ailleurs dans ce projet - un code
 * perime qui resterait affiche serait un etat qui survit a l'evenement qu'il
 * decrit, et il ferait echouer un appairage sans que personne ne comprenne
 * pourquoi. L'ecran ne peut donc PAS montrer un code mort : il n'en recoit
 * plus.
 *
 * `fini` distingue les deux facons dont un code cesse d'etre utilisable, car
 * elles ne se racontent pas pareil a l'utilisateur : "utilise" (un telephone
 * vient de s'appairer, c'est un succes) et "expire" (la fenetre est passee,
 * il faut en ouvrir un autre).
 */
export function etatAppairage(workspaceDir, { maintenant = Date.now() } = {}) {
  const data = lire(workspaceDir);
  const c = data.code_en_cours;
  const appareils = data.appareils
    .filter((a) => !a.revoque)
    .map(({ jeton_hash, ...reste }) => reste);
  if (!c) return { ouvert: false, code: null, expire_le: null, fini: null, appareils };
  const expire = new Date(c.expire_le).getTime() <= maintenant;
  const ouvrable = !c.utilise && !expire;
  return {
    ouvert: ouvrable,
    // JAMAIS le code d'un appairage qui ne peut plus aboutir.
    code: ouvrable ? c.code : null,
    expire_le: c.expire_le,
    fini: ouvrable ? null : c.utilise ? "utilise" : "expire",
    appareils,
  };
}

export function codeValide(workspaceDir, { maintenant = Date.now() } = {}) {
  const c = lire(workspaceDir).code_en_cours;
  if (!c || c.utilise) return false;
  return new Date(c.expire_le).getTime() > maintenant;
}

/**
 * Consomme le code et autorise l'appareil. USAGE UNIQUE : le code est
 * marque utilise, une seconde saisie echoue meme dans la fenetre.
 */
export function appairer(
  workspaceDir,
  { code, appareil, maintenant = Date.now() } = {}
) {
  const data = lire(workspaceDir);
  const c = data.code_en_cours;
  if (!c) return { ok: false, raison: "aucun appairage en cours" };
  if (c.utilise) return { ok: false, raison: "code deja utilise" };
  if (new Date(c.expire_le).getTime() <= maintenant) {
    return { ok: false, raison: "code expire" };
  }
  if (String(code).trim().toUpperCase() !== c.code) {
    return { ok: false, raison: "code invalide" };
  }

  const jeton = crypto.randomBytes(32).toString("hex");
  c.utilise = true;
  data.appareils.push({
    id: crypto.randomUUID(),
    nom: appareil?.nom ?? "appareil sans nom",
    jeton_hash: crypto.createHash("sha256").update(jeton).digest("hex"),
    appaire_le: new Date(maintenant).toISOString(),
    revoque: false,
  });
  ecrire(workspaceDir, data);
  // le jeton en clair n'est retourne QU'ICI, jamais stocke
  return { ok: true, jeton };
}

/** Un jeton correspond-il a un appareil autorise et non revoque ? */
export function appareilAutorise(workspaceDir, jeton) {
  if (!jeton) return null;
  const h = crypto.createHash("sha256").update(String(jeton)).digest("hex");
  const a = lire(workspaceDir).appareils.find(
    (x) => x.jeton_hash === h && !x.revoque
  );
  return a ?? null;
}

// ---------------------------------------------------------------------------
// SECOND NIVEAU : LIRE n'est pas AGIR.
//
// L'appairage autorise a LIRE. Agir - eteindre un agent, changer son modele,
// repondre a une approbation - exige une autorisation DISTINCTE, accordee
// depuis le poste et BORNEE DANS LE TEMPS.
//
// Deux declencheurs de liberation, comme partout ici : l'expiration ET la
// revocation. Un droit qui survit a l'evenement qui l'a justifie produit une
// decision fausse en silence, et on a deja paye ce motif quatre fois.
//
// Ecarte deliberement : la confirmation au poste a chaque action (elle vide
// le cas d'usage - Matteo est loin du poste, c'est tout l'interet) et le code
// court par action (quatre gestes deviendraient quatre saisies). Une mesure
// de securite qui annule l'usage n'est pas adoptee, elle est contournee.
// ---------------------------------------------------------------------------

export const AGIR_DUREE_MS = Number(
  process.env.ROSTER_AGIR_TTL_MS ?? 12 * 60 * 60_000
);

/**
 * Accorde le droit d'AGIR a un appareil, depuis le BUREAU.
 *
 * Deux formes, EXCLUSIVES : temporel (fenetre `duree`, defaut 12h) ou PERMANENT
 * (`permanent: true`, sans expiration - ordre Matteo 23/07). Le permanent est un
 * BOOLEEN explicite `agir_illimite`, pas une date factice : l'UI affiche
 * "illimite", elle ne ment pas en montrant une echeance qui n'existe pas. Il
 * reste REVOCABLE (retirerAgir l'efface) et VISIBLE (liste bureau) - le seul
 * filet si le telephone est perdu. On ne cumule jamais les deux : accorder l'une
 * eteint l'autre, pour que l'etat lu soit sans ambiguite.
 */
export function accorderAgir(
  workspaceDir,
  id,
  { maintenant = Date.now(), duree = AGIR_DUREE_MS, permanent = false } = {}
) {
  const data = lire(workspaceDir);
  const a = data.appareils.find((x) => x.id === id);
  if (!a) return { ok: false, raison: "appareil inconnu" };
  if (a.revoque) return { ok: false, raison: "appareil revoque" };
  if (permanent) {
    a.agir_illimite = true;
    a.agir_jusqu_a = null;
  } else {
    a.agir_illimite = false;
    a.agir_jusqu_a = new Date(maintenant + duree).toISOString();
  }
  ecrire(workspaceDir, data);
  return { ok: true, agir_illimite: Boolean(a.agir_illimite), agir_jusqu_a: a.agir_jusqu_a };
}

/** Retire le droit d'AGIR sans desappairer : l'appareil continue de LIRE. */
export function retirerAgir(workspaceDir, id) {
  const data = lire(workspaceDir);
  const a = data.appareils.find((x) => x.id === id);
  if (!a) return { ok: false, raison: "appareil inconnu" };
  // Efface les DEUX formes : temporel ET permanent. Retirer est le seul filet
  // si le telephone est perdu ou vole - il doit couper meme un droit illimite,
  // sinon "revocable" serait un mensonge pour le cas qui compte le plus.
  a.agir_jusqu_a = null;
  a.agir_illimite = false;
  ecrire(workspaceDir, data);
  return { ok: true };
}

/**
 * Cet appareil peut-il AGIR maintenant ?
 *
 * Renvoie l'appareil ou null. Un jeton de LECTURE valide echoue ici - c'est
 * toute la frontiere.
 */
export function appareilPeutAgir(workspaceDir, jeton, { maintenant = Date.now() } = {}) {
  const a = appareilAutorise(workspaceDir, jeton);
  if (!a) return null;
  // sabotage : le second niveau devient decoratif. Tout appareil appaire agit,
  // donc un jeton de lecture agit.
  if (sabotaged("mobile-jeton-lecture-agit")) return a;
  // Droit PERMANENT : peut agir sans echeance, jamais rattrape par le TTL.
  if (a.agir_illimite) return a;
  if (!a.agir_jusqu_a) return null;
  return new Date(a.agir_jusqu_a).getTime() > maintenant ? a : null;
}

export function listerAppareils(workspaceDir) {
  return lire(workspaceDir).appareils.map(({ jeton_hash, ...reste }) => reste);
}

/** Revocation depuis le BUREAU uniquement (jamais exposee au mobile). */
export function revoquer(workspaceDir, id) {
  const data = lire(workspaceDir);
  const a = data.appareils.find((x) => x.id === id);
  if (!a) return { ok: false, raison: "appareil inconnu" };
  a.revoque = true;
  a.revoque_le = new Date().toISOString();
  ecrire(workspaceDir, data);
  return { ok: true };
}
