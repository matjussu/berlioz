// L'IDENTITE D'UN AGENT NON HEBERGE.
//
// POURQUOI CE MECANISME EXISTE. Un agent heberge par Berlioz prouve qui il est
// PAR FILIATION : le superviseur a cree son process, donc il sait qui est au
// bout du canal IPC. Ce n'est pas une identite systeme, c'est une identite de
// parente - et un agent qui tourne dans son propre terminal ne l'a pas.
//
// ET AUCUN MECANISME DE TRANSPORT NE PEUT LA REMPLACER, c'est mesure : les
// trois processus - Jarvis, Claudette, le superviseur - partagent l'UID 1000
// (03/08, temoin : la machine porte d'autres UID, donc la sonde savait
// distinguer). Ni les permissions de fichier ni un identifiant de pair sur
// socket ne separent deux processus du meme utilisateur. Un secret partage est
// donc inevitable, et ce module est ce secret.
//
// CE QU'IL NE PROTEGE PAS, ET IL FAUT LE LIRE ICI PLUTOT QUE DE LE DECOUVRIR :
//
//   L'UID PARTAGE REND LE SECRET LISIBLE PAR L'AUTRE AGENT et par tout ce qui
//   tourne sous cet utilisateur. Ce mecanisme distingue des agents QUI
//   COOPERENT ; il ne defend contre aucun processus local hostile. La
//   sentinelle et les jetons mobiles ont deja cette propriete - la difference
//   est qu'ici, pour la premiere fois, on la pose entre deux agents qui
//   pourraient avoir interet a se distinguer.
//
//   UN SECRET REVOQUE RESTE SUR LE DISQUE DE L'AGENT. Berlioz n'ira pas
//   nettoyer son dossier personnel. La presence du fichier ne prouve donc
//   jamais sa validite, et quelqu'un le conclura un jour.
//
// PAR AGENT ET PAR MACHINE. Il n'y en a qu'une aujourd'hui, mais le Windows du
// concierge existe deja : poser la cle maintenant coute une ligne, la poser
// apres coute une migration.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { sabotaged } from "../sabotage.mjs";

/** Le magasin des empreintes, VOISIN d'`appareils.json` et pas le meme.
 *  Un agent externe n'a rien de mobile : le ranger sous `services/mobile/`
 *  ferait porter a ce dossier deux natures pour la seule raison qu'il existait
 *  deja. Deux natures, deux fichiers, comme les approbations et les
 *  arbitrages. */
const fichier = (workspaceDir) =>
  path.join(workspaceDir, "services", "identites", "agents-externes.json");

/** Ou vit le secret, cote agent. Dans SON dossier personnel, pas dans le
 *  workspace : c'est lui qui le presente, Berlioz n'en garde que l'empreinte. */
export const cheminSecret = (slug, maison = os.homedir()) =>
  path.join(maison, ".berlioz", "agents", slug, "secret");

/**
 * LE CHEMIN DU SECRET NE DOIT PAS ETRE REPLIQUE, et le predicat est le TYPE DE
 * SYSTEME DE FICHIERS, jamais un prefixe de chemin.
 *
 * Mesure du 03/08 : `/` est en `ext4` (le disque WSL), `/mnt/c` en `9p` (le
 * disque Windows, monte par ce protocole), et le vault vit justement sur
 * `/mnt/c`. Un secret pose la-bas serait repliqué, sauvegarde et lisible par
 * l'autre systeme.
 *
 * Interdire « les chemins qui commencent par /mnt/c » aurait ete un litteral de
 * plus - et on vient de payer deux fois cette semaine ce que coute un litteral
 * qui derape. Le type de montage repond sur n'importe quel point de montage,
 * present ou futur, y compris ceux qu'on n'a pas encore.
 *
 * `statfs` rend un `type` numerique : 0x01021997 est 9p (V9FS_MAGIC, valeur du
 * noyau Linux). On refuse ce qu'on RECONNAIT comme replique plutot que
 * d'autoriser une liste blanche : un montage inconnu passe, et c'est le bon
 * defaut - refuser ce qu'on ne connait pas rendrait le mecanisme inutilisable
 * au premier systeme de fichiers nouveau.
 */
export const MAGIC_9P = 0x01021997;

export function replique(chemin) {
  // sabotage : le garde ne reconnait plus le montage replique, et un secret
  // part du cote Windows sans que rien ne le dise. HORS du try : le 03/08, ce
  // levier n'etait pas encore declare, `sabotaged` a jete, le `catch` l'a
  // avale et le garde s'est ferme « par prudence » sur un chemin parfaitement
  // sain. Un catch large transforme une erreur de programme en verdict de
  // securite, et le verdict a l'air raisonnable - c'est ce qui le rend long a
  // trouver.
  if (sabotaged("secret-sur-montage-replique")) return false;

  // On interroge le dossier PARENT existant le plus proche : le fichier
  // n'existe pas encore au moment ou on decide de l'ecrire.
  let d = path.dirname(chemin);
  while (!fs.existsSync(d) && d !== path.dirname(d)) d = path.dirname(d);
  try {
    // fs.statfsSync : disponible depuis Node 18.15 / 19.6, mesure present sur
    // 22.22.1 le 22/09/2026 (typeof fs.statfsSync === "function") ; aucun garde
    // de version necessaire (le node du moteur est >= 22, cf node-moteur.mjs).
    return Number(fs.statfsSync(d).type) === MAGIC_9P;
  } catch {
    // LA SEULE chose que ce catch a le droit d'attraper est un chemin
    // illisible. On ne sait pas, donc on ne laisse pas passer : un « je n'ai
    // pas su regarder » qui autorise est un garde qui s'excuse.
    return true;
  }
}

const lire = (workspaceDir) => {
  const f = fichier(workspaceDir);
  if (!fs.existsSync(f)) return { quoi: EN_TETE, agents: [] };
  return JSON.parse(fs.readFileSync(f, "utf8"));
};

const ecrire = (workspaceDir, data) => {
  const f = fichier(workspaceDir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ quoi: EN_TETE, ...data }, null, 2) + "\n");
};

/** Le fichier dit ce qu'il est DANS SON CONTENU : sur disque il ressemblera a
 *  son voisin `appareils.json`, et c'est la qu'on les confondra. */
export const EN_TETE =
  "secrets d'agents NON HEBERGES, un par agent et par machine. Empreinte seule - " +
  "le secret vit chez l'agent. Ne distingue que des agents qui cooperent : tout " +
  "processus du meme utilisateur peut lire le secret d'un autre.";

const empreinte = (secret) => crypto.createHash("sha256").update(String(secret)).digest("hex");

/**
 * Enregistre un agent et ECRIT SON SECRET chez lui.
 *
 * C'est Berlioz qui ecrit le fichier de l'agent, sans ceremonie ni code a
 * porter - et c'est possible EXACTEMENT PARCE QUE l'UID est partage. Le fait
 * qui rend la protection faible est celui qui rend l'enrolement gratuit ; il
 * faut le lire dans cet ordre, sinon on prend une consequence de la promiscuite
 * pour une elegance de conception.
 *
 * Le jour ou les UID se separent, la voie de sortie est le code d'enrolement a
 * usage unique, forme exacte de l'appairage mobile.
 */
export function enregistrer(workspaceDir, { agent, machine = os.hostname(), maison } = {}) {
  if (!agent || !String(agent).trim()) throw new Error("agent requis");
  const chemin = cheminSecret(agent, maison);
  if (replique(chemin))
    throw new Error(
      `refus : ${chemin} vit sur un montage replique (type 9p). Un secret ne part pas de l'autre cote du systeme de fichiers.`
    );
  const secret = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  fs.writeFileSync(chemin, secret + "\n", { mode: 0o600 });

  const data = lire(workspaceDir);
  const autres = (data.agents ?? []).filter((a) => !(a.agent === agent && a.machine === machine));
  autres.push({
    agent,
    machine,
    empreinte: empreinte(secret),
    cree_le: new Date().toISOString(),
    revoque: false,
  });
  ecrire(workspaceDir, { agents: autres });
  return { agent, machine, chemin };
}

/**
 * Verifie un secret presente. Rend le slug de l'agent, ou null.
 *
 * RELU A CHAQUE APPEL, et ce n'est pas de la prudence : c'est ce qui rend la
 * REVOCATION effective sans redemarrer quoi que ce soit. Un magasin mis en
 * cache continuerait d'accepter un secret retire - un droit qui survit a
 * l'evenement qui l'a retire, motif deja paye quatre fois ici.
 *
 * COMPARAISON A TEMPS CONSTANT. La sentinelle compare avec `!==`
 * (`sentinel.mjs`) : dette existante, acceptable sur son secret local, elle NE
 * SE RECOPIE PAS dans un mecanisme neuf.
 */
export function verifier(workspaceDir, { secret, machine = os.hostname() } = {}) {
  if (!secret) return null;
  const attendu = empreinte(secret);
  const cible = Buffer.from(attendu, "hex");
  for (const a of lire(workspaceDir).agents ?? []) {
    if (a.revoque || a.machine !== machine) continue;
    const su = Buffer.from(String(a.empreinte), "hex");
    if (su.length !== cible.length) continue;
    if (crypto.timingSafeEqual(su, cible)) return a.agent;
  }
  return null;
}

/** Retire le droit. L'agent l'apprend AU PROCHAIN APPEL, jamais avant : aucun
 *  push, exactement comme un appareil mobile revoque. Le refus doit donc porter
 *  son motif, sinon l'agent lira une panne la ou il y a une decision. */
export function revoquer(workspaceDir, { agent, machine = os.hostname() } = {}) {
  const data = lire(workspaceDir);
  const cible = (data.agents ?? []).find((a) => a.agent === agent && a.machine === machine);
  if (!cible) return { revoque: false, raison: "agent inconnu sur cette machine" };
  cible.revoque = true;
  cible.revoque_le = new Date().toISOString();
  ecrire(workspaceDir, { agents: data.agents });
  return { revoque: true };
}

/** L'inventaire, SANS les empreintes : les rendre servirait a comparer hors du
 *  chemin garde, donc a fabriquer un oracle. */
export function liste(workspaceDir) {
  return (lire(workspaceDir).agents ?? []).map(({ empreinte: _e, ...reste }) => reste);
}
