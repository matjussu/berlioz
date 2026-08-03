// SENTINELLE - superviseur externe de Roster.
//
// LE PIEGE QUI JUSTIFIE CE PROGRAMME : si Roster meurt, tout ce qu'il porte
// meurt avec lui - la vue web, le lien Telegram, les agents. Rien de ce qui
// vit DANS Roster ne peut servir a le relancer. Le sauveur ne peut pas etre
// celui qui est tombe.
//
// CONSEQUENCE ASSUMEE : ce fichier n'importe RIEN de Roster. Ni le bus, ni
// les gardes de chemins, ni le module de sabotage - meme s'ils sont bons et
// que ce serait tentant. Une dependance partagee serait un point de
// defaillance commun : un module casse emporterait Roster ET son sauveur.
// Redondance volontaire plutot que factorisation.
//
// SA SIMPLICITE EST SA FIABILITE. Pas de logs applicatifs, pas de
// metriques, pas de configuration a chaud, pas de plugins. Toute
// fonctionnalite ajoutee ici est une facon de le faire tomber.
//
// Il ne fait QUE demarrer et arreter un process. Il ne touche jamais au
// workspace ni aux memoires.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const HOME = os.homedir();
const DIR = process.env.SENTINEL_DIR || path.join(HOME, ".roster-sentinelle");
const ETAT = path.join(DIR, "etat.json");
const INTENTION = path.join(DIR, "arret-demande");
const SECRET_FILE = path.join(DIR, "secret");

// Bornes de relance. Une relance qui s'acharne masque la panne.
export const MAX_RELANCES = Number(process.env.SENTINEL_MAX ?? 3);
export const DELAI_BASE_MS = Number(process.env.SENTINEL_DELAY_MS ?? 3000);

// LISTE BLANCHE STRICTE. Quatre actions, sans parametre libre.
// Il n'existe AUCUNE primitive d'execution de chaine dans ce programme :
// on ne peut pas mal utiliser ce qui n'existe pas.
export const ACTIONS = ["etat", "demarrer", "arreter", "redemarrer", "code-agir"];

/**
 * LE CODE D'OCTROI - la SEULE chose que la sentinelle ajoute a son role, et
 * il faut dire precisement ce qu'elle ne fait pas.
 *
 * LE PROBLEME, mesure le 31/07. Le droit d'AGIR d'un telephone ne s'accordait
 * que depuis l'interface bureau, laquelle ne peut pas s'ouvrir sur une
 * installation sans ecran (ni DISPLAY ni WAYLAND_DISPLAY dans le gestionnaire
 * systemd utilisateur). Sur cette machine, le second niveau etait donc
 * inatteignable par tout chemin.
 *
 * POURQUOI C'EST LA SENTINELLE QUI LE PORTE. Le second niveau ne peut pas
 * s'accorder par une route du meme systeme de jetons : classee "action" elle
 * exigerait deja ce qu'elle accorde, classee "lecture" tout appareil appaire
 * se l'accorderait. Il faut une SECONDE asymetrie, d'une autre nature. La
 * sentinelle en porte deja une : la possession de son secret, qui vit hors du
 * systeme de jetons du mobile et permet deja d'arreter et de relancer
 * Berlioz. L'autorite existait ; elle etait mal cablee.
 *
 * CE QUE CETTE FONCTION NE FAIT PAS, et c'est ce qui garde la sentinelle
 * independante de ce qu'elle sauve : elle n'ecrit RIEN dans le workspace de
 * Berlioz, ne connait aucun appareil, ne sait pas ce qu'est un jeton mobile.
 * Elle affiche un secret de plus dans SON dossier. C'est Berlioz qui echange
 * ce code contre un droit, et c'est Berlioz qui se souvient de l'avoir
 * consomme.
 *
 * VOCABULAIRE DISTINCT DU CODE D'APPAIRAGE, delibere : deux niveaux, deux
 * formes. Un code d'appairage vaut "ABC-234" ; celui-ci est prefixe AGIR-.
 * Confondre les deux ferait saisir un code de premier niveau la ou l'on
 * demande le second, et un utilisateur ne doit pas avoir a se souvenir lequel
 * est lequel.
 */
const CODE_AGIR_FICHIER = () => path.join(DIR, "code-agir.json");

/**
 * L'AVIS D'ABANDON - un renoncement qui s'adresse a quelqu'un.
 *
 * LE DEFAUT QU'IL FERME, et ce n'est PAS le renoncement lui-meme. La regle
 * « s'acharner masquerait la panne » est bonne et reste : c'est elle qui a
 * permis, le 03/08, de DATER un incident au lieu de le decouvrir par hasard.
 * Ce qui manquait, c'est que le renoncement n'avait aucun DESTINATAIRE. La
 * sentinelle reecrivait son alerte dans le journal systemd toutes les 5
 * secondes, indefiniment - mesure du 03/08, de 13:45 a 13:48 sans une
 * interruption. Un journal que personne ne lit n'est pas un destinataire, et
 * une phrase repetee toutes les 5 secondes est du bruit, pas une alerte. Le
 * telephone de Matteo n'a rien servi pendant 13 minutes ce matin-la, et rien
 * ni personne ne l'a dit.
 *
 * TROIS PROPRIETES, ET CHACUNE REPOND A UNE FACON D'ECHOUER :
 *
 *   1. IL SURVIT AU PROCESSUS QUI L'EMET. Un avis qui ne vit que dans un
 *      journal qui tourne, ou dans un canal ouvert, n'est pas un avis : il
 *      n'est plus la quand quelqu'un revient une heure plus tard. Celui-ci est
 *      un fichier.
 *   2. IL EST ADRESSE A UN ROLE, PAS A UNE IDENTITE. Aucun identifiant de
 *      session, aucun destinataire nomme. Un avis cable sur l'identite du jour
 *      vieillit mal et echoue en silence - c'est-a-dire exactement le defaut
 *      qu'on repare. Le champ `pour` dit « celui qui supervise », et c'est
 *      tout ce qu'il a le droit de savoir.
 *   3. IL EST ECRIT UNE FOIS. Pose a la TRANSITION vers l'abandon, pas a
 *      chaque tour de boucle.
 *
 * ET IL SE LEVE. Un avis qui reste actif apres le retour de Berlioz serait un
 * etat qui survit a l'evenement qu'il decrit - le motif que ce depot passe ses
 * journees a retirer. `demarrer()` le leve. Mais il ne l'EFFACE pas : `actif`
 * passe a false et `leve_le` est date. Une trace se deplace, elle ne se
 * supprime pas ; celui qui arrive apres coup doit pouvoir apprendre qu'il y a
 * eu un abandon, meme resolu.
 *
 * POURQUOI ICI ET PAS DANS L'ESPACE DE TRAVAIL DE BERLIOZ. La premiere ligne
 * de la charte de la sentinelle est qu'elle n'importe RIEN de lui, et l'unite
 * systemd ne lui declare en ecriture que son propre dossier
 * (`ReadWritePaths=%h/.roster-sentinelle`). Ecrire chez Berlioz inverserait la
 * dependance au moment precis ou il est mort. Le sens de lecture existe deja
 * dans l'autre sens : `mobile/octroi.mjs` lit deja `code-agir.json` ICI.
 */
const AVIS_ABANDON = () => path.join(DIR, "abandon.json");

/** L'avis courant, ou null. Ne leve jamais : meme regle que partout ici. */
export function lireAvisAbandon() {
  try {
    return JSON.parse(fs.readFileSync(AVIS_ABANDON(), "utf8"));
  } catch {
    return null;
  }
}

/** Pose l'avis, UNE SEULE FOIS par episode. Rend true s'il vient d'etre pose. */
function poserAvisAbandon(avis) {
  const existant = lireAvisAbandon();
  if (existant?.actif) return false;
  try {
    fs.writeFileSync(
      AVIS_ABANDON(),
      JSON.stringify({ actif: true, leve_le: null, pour: "celui qui supervise", ...avis }, null, 2) +
        "\n"
    );
    return true;
  } catch {
    // Un surveillant qui meurt en voulant PREVENIR est pire que l'absence
    // d'avis : il emporterait la relance avec lui.
    return false;
  }
}

/** Leve l'avis sans l'effacer. Rend true s'il y en avait un d'actif. */
function leverAvisAbandon(at) {
  const a = lireAvisAbandon();
  if (!a?.actif) return false;
  try {
    fs.writeFileSync(AVIS_ABANDON(), JSON.stringify({ ...a, actif: false, leve_le: at }, null, 2) + "\n");
    return true;
  } catch {
    return false;
  }
}
export const CODE_AGIR_VALIDITE_MS = Number(
  process.env.SENTINEL_CODE_TTL_MS ?? 5 * 60_000
);

function genererCodeAgir() {
  // Recopie a la main : ni 0/O ni 1/I.
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let out = "";
  for (const b of crypto.randomBytes(8)) out += alphabet[b % alphabet.length];
  return `AGIR-${out.slice(0, 4)}-${out.slice(4)}`;
}

/** Emet un code d'octroi. Remplace tout code en attente. */
export function ouvrirCodeAgir({ maintenant = Date.now() } = {}) {
  fs.mkdirSync(DIR, { recursive: true });
  const code = genererCodeAgir();
  const entree = {
    code,
    cree_le: new Date(maintenant).toISOString(),
    expire_le: new Date(maintenant + CODE_AGIR_VALIDITE_MS).toISOString(),
  };
  fs.writeFileSync(CODE_AGIR_FICHIER(), JSON.stringify(entree, null, 2) + "\n", { mode: 0o600 });
  return entree;
}

/** Le code en cours, ou null. Lecture seule - la consommation est chez Berlioz. */
export function codeAgirEnCours({ maintenant = Date.now() } = {}) {
  try {
    const e = JSON.parse(fs.readFileSync(CODE_AGIR_FICHIER(), "utf8"));
    if (new Date(e.expire_le).getTime() <= maintenant) return null;
    return e;
  } catch {
    return null;
  }
}

// Commande de lancement : argv FIXE, jamais une chaine passee au shell.
// Elle est lue une fois au demarrage et n'est pas modifiable par l'API.
function lireConfig() {
  const f = path.join(DIR, "config.json");
  const defaut = {
    argv: ["pnpm", "tauri", "dev"],
    cwd: path.join(HOME, "projets", "berlioz"),
    port: 8791,
  };
  if (!fs.existsSync(f)) return defaut;
  const c = JSON.parse(fs.readFileSync(f, "utf8"));
  return {
    argv: Array.isArray(c.argv) && c.argv.length ? c.argv : defaut.argv,
    cwd: c.cwd ?? defaut.cwd,
    port: Number(c.port ?? defaut.port),
    // Sans cette ligne, le drapeau lu dans le fichier n'atteignait jamais
    // l'appelant : le mode observation aurait ete un reglage inerte, du
    // cablage qui ne fait rien. On mesure son EFFET, pas sa presence.
    observer_seulement: c.observer_seulement === true,
  };
}

/** La limite, transportee AVEC la valeur. Un champ qui ne dit pas sa portee se
 *  lit comme une certitude, et c'est ce qu'on passe la semaine a retirer. */
export const PORTEE_ARBRE =
  "commit d'origine, pas l'etat exact du code : les modifications non commitees ne sont pas vues";

/**
 * CE QUE L'ARBRE PORTE AU MOMENT OU ON LANCE - branche et commit court.
 *
 * POURQUOI C'EST ICI ET PAS AILLEURS. La sentinelle relance Berlioz depuis
 * l'arbre de travail principal (`config.cwd`). Tout etat de cet arbre part donc
 * en production au prochain relevement, et il y en a eu quatre les 01 et 02/08,
 * declenches par les verifications elles-memes. Le 01/08 c'etait un `git switch`
 * volontaire - 50 minutes de code non merge sur le telephone de Matteo. Le
 * 02/08, PERSONNE N'A RIEN FAIT : la sentinelle l'a fait seule, et c'est la
 * version dangereuse du meme defaut parce qu'aucun geste humain ne la precede.
 *
 * SANS LE BINAIRE GIT, ET CE N'EST PAS UNE ELEGANCE. Cette sentinelle tourne
 * sous un service systemd utilisateur au PATH minimal - celui-la meme ou `pnpm`
 * etait introuvable le 31/07, ce qui a impose de prefixer le PATH de l'enfant
 * dans `demarrer()`. Passer par un SOUS-PROCESSUS `git` reintroduirait
 * exactement cet ENOENT, dans le SEUL processus qui doit rester debout. On lit
 * donc les fichiers : `HEAD`, puis `refs/heads/<branche>`, `packed-refs` en
 * repli.
 *
 * (Et la garde RES4 de la suite interdit toute primitive d'execution de chaine
 * dans ce fichier - jusqu'a sa MENTION dans un commentaire. Elle a raison
 * d'etre aussi bete : une garde qu'on affine pour la faire passer cesse d'etre
 * une garde. On reformule, on ne la retaille pas.)
 *
 * NE LEVE JAMAIS. Meme regle que l'ecouteur `error` de `demarrer()` : un
 * surveillant qui meurt en voulant DECRIRE est pire que l'absence de
 * description. Tout echec rend `null`, et `null` se lit « je n'ai pas su lire »,
 * jamais « il n'y a rien ».
 *
 * CE QUE CE RELEVE NE DIT PAS, et le champ le porte lui-meme : `HEAD` ne
 * capture AUCUNE modification non commitee. Branche et SHA disent « depuis quel
 * commit », pas « exactement ce code ». Suffisant pour attribuer un relevement,
 * insuffisant pour garantir l'identite - le voir demanderait le binaire git,
 * donc le risque qu'on vient d'ecarter.
 */
export function releverArbre(cwd) {
  try {
    const git = path.join(cwd, ".git");
    const head = fs.readFileSync(path.join(git, "HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) {
      // HEAD detache : pas de branche, le commit est ecrit tel quel.
      return { branche: null, sha: head.slice(0, 7), detache: true, portee: PORTEE_ARBRE };
    }
    const ref = head.slice(5).trim();
    const branche = ref.replace(/^refs\/heads\//, "");
    let sha = null;
    const direct = path.join(git, ref);
    if (fs.existsSync(direct)) {
      sha = fs.readFileSync(direct, "utf8").trim();
    } else {
      // Reference EMPAQUETEE : une branche qui n'a pas bouge depuis un `gc` n'a
      // pas de fichier a elle. L'oublier rendrait `null` sur un depot
      // parfaitement lisible, et on lirait ce null comme une panne.
      const ligne = fs
        .readFileSync(path.join(git, "packed-refs"), "utf8")
        .split("\n")
        .find((l) => l.endsWith(` ${ref}`));
      sha = ligne ? ligne.split(" ")[0] : null;
    }
    if (!sha) return null;
    return { branche, sha: sha.slice(0, 7), detache: false, portee: PORTEE_ARBRE };
  } catch {
    return null;
  }
}

export function lireEtat() {
  if (!fs.existsSync(ETAT))
    return { pid: null, demarre_le: null, dernier_arret: null, historique: [], relances: 0 };
  return JSON.parse(fs.readFileSync(ETAT, "utf8"));
}

function ecrireEtat(e) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(ETAT, JSON.stringify(e, null, 2) + "\n");
}

export function vivant(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * OU EST LE BINAIRE - et on le sait AVANT de tenter.
 *
 * CE QUI JUSTIFIE CETTE FONCTION, mesure le 31/07 a 12h36. Matteo appuie sur
 * Demarrer depuis son telephone. La config portait `argv: ["pnpm", ...]`, un
 * nom nu ; la sentinelle tourne en service systemd UTILISATEUR, dont le PATH
 * est minimal et ne contient pas le repertoire nvm ou vit pnpm. `spawn` a
 * donc emis un `error` ENOENT - de facon ASYNCHRONE, apres le retour de
 * `demarrer`, sur un ChildProcess sans ecouteur. Exception non captee, et LA
 * SENTINELLE EST MORTE. Le geste cense relancer Berlioz a tue le programme
 * qui surveille Berlioz.
 *
 * Un ENOENT asynchrone est la pire forme d'echec ici : il arrive apres qu'on
 * a repondu, donc l'appelant a deja recu un succes, et il tue le processus
 * plutot que la requete. On le transforme donc en refus SYNCHRONE : on
 * regarde si le binaire existe avant de le lancer, et on nomme ce qu'on a
 * cherche. Un echec qui se produit avant l'action est un echec qu'on peut
 * raconter.
 *
 * Le garde asynchrone reste pose quand meme (voir `demarrer`) : cette
 * fonction couvre le cas mesure, pas tous les cas. Un binaire present mais
 * non executable, un cwd disparu, une limite de processus atteinte, echouent
 * encore a l'autre bout - et ne doivent pas plus tuer la sentinelle.
 */
export function resoudreBinaire(cmd, { env = process.env, acces = fs.accessSync } = {}) {
  if (!cmd || typeof cmd !== "string")
    return { ok: false, raison: "aucune commande configuree (argv vide)" };

  const executable = (p) => {
    try {
      acces(p, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  };

  // Chemin ABSOLU : c'est la forme que l'installateur pose, et la seule qui
  // ne depende pas du PATH du service.
  if (cmd.includes("/")) {
    return executable(cmd)
      ? { ok: true, chemin: cmd }
      : {
          ok: false,
          raison: `binaire introuvable ou non executable : ${cmd}`,
          cherche: [cmd],
        };
  }

  // Nom NU : on refait ce que ferait spawn, mais en le RACONTANT. La liste
  // des chemins essayes part dans la reponse : "pnpm introuvable" sans dire ou
  // on a cherche oblige a deviner, et c'est justement ce que Matteo a vecu.
  const chemins = String(env.PATH ?? "").split(":").filter(Boolean);
  const essayes = chemins.map((d) => path.join(d, cmd));
  const trouve = essayes.find(executable);
  return trouve
    ? { ok: true, chemin: trouve }
    : {
        ok: false,
        raison: `"${cmd}" introuvable dans le PATH du service (${chemins.length} repertoire(s))`,
        cherche: essayes,
      };
}

/**
 * PLANTAGE vs ARRET VOLONTAIRE - le coeur du lot.
 *
 * La nature d'un arret n'est PAS deduite du code de sortie : un code 0 peut
 * suivre un crash gere, un code non nul peut suivre un arret demande. Elle
 * repose sur une INTENTION declaree AVANT l'arret.
 *
 * Un fichier d'intention est pose par l'action "arreter" (et pourrait
 * l'etre par Roster lui-meme lors d'une extinction propre). Un process qui
 * disparait SANS cette intention est un plantage.
 *
 * Sans cette distinction, l'utilisateur ne pourrait plus jamais eteindre
 * Roster : la sentinelle le relancerait aussitot.
 */
// Fenetre de validite d'une intention d'arret. Au-dela, elle ne vaut rien.
// Une intention est une declaration sur un evenement IMMINENT, pas un etat
// durable.
export const INTENTION_VALIDITE_MS = Number(
  process.env.SENTINEL_INTENT_TTL_MS ?? 5 * 60_000
);

/**
 * Une intention d'arret n'est valable que si elle est PRESENTE et RECENTE.
 *
 * Cas de l'INTENTION PERIMEE (signale par Jarvis) : si le fichier survit a
 * l'arret qu'il annoncait et que Roster est relance a la main puis plante,
 * l'ancienne intention ferait passer un vrai plantage pour un arret voulu -
 * donc aucune relance, panne silencieuse. Deux parades cumulees : elle est
 * CONSOMMEE au demarrage, et elle expire.
 *
 * Meme forme de piege que le marqueur des rituels ce matin : un etat qui
 * survit a l'evenement qu'il decrit.
 */
export function arretVolontaireDemande({ maintenant = Date.now() } = {}) {
  if (!fs.existsSync(INTENTION)) return false;
  try {
    const { at } = JSON.parse(fs.readFileSync(INTENTION, "utf8"));
    const age = maintenant - new Date(at).getTime();
    if (age > INTENTION_VALIDITE_MS) return false; // perimee : ne vaut rien
    return true;
  } catch {
    return false; // illisible : on ne lui fait pas confiance
  }
}

/** Heure de demarrage de la machine, pour distinguer un reboot d'un crash. */
export function bootTimeMs({ maintenant = Date.now(), uptimeSec = os.uptime() } = {}) {
  return maintenant - uptimeSec * 1000;
}

export function poserIntentionArret(par = "utilisateur") {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(
    INTENTION,
    JSON.stringify({ par, at: new Date().toISOString() }) + "\n"
  );
}

export function leverIntentionArret() {
  if (fs.existsSync(INTENTION)) fs.unlinkSync(INTENTION);
}

/**
 * Classe un arret. Trois natures, pas deux.
 *
 * Cas du REDEMARRAGE MACHINE (signale par Jarvis) : le PC redemarre, Roster
 * disparait sans intention. Le relancer est le bon comportement, mais
 * l'appeler "plantage" ferait MENTIR l'historique - Matteo verrait des
 * plantages qui n'ont pas eu lieu et cesserait de croire le compteur. On le
 * classe donc a part, et il ne compte pas dans les relances consecutives.
 */
export function classerArret({
  intentionPresente,
  demarreLe = null,
  bootMs = bootTimeMs(),
}) {
  if (intentionPresente) return { nature: "arret-volontaire", relancable: false };
  // Roster avait ete demarre AVANT le dernier boot : il n'a pas plante, la
  // machine a redemarre sous lui.
  if (demarreLe && new Date(demarreLe).getTime() < bootMs) {
    return { nature: "redemarrage-machine", relancable: true, compteDansRelances: false };
  }
  return { nature: "plantage", relancable: true, compteDansRelances: true };
}

// ---------- actions (liste blanche, aucune commande libre) ----------

/** Consigne un echec de lancement dans l'etat, sans jamais lever. */
function consignerEchec(raison, { cherche = null } = {}) {
  const maintenant = new Date().toISOString();
  try {
    const e = lireEtat();
    ecrireEtat({
      ...e,
      pid: null,
      dernier_echec: { at: maintenant, raison, cherche },
      historique: [...(e.historique ?? []), { evt: "echec-lancement", at: maintenant, raison }].slice(-50),
    });
  } catch {
    // Meme le journal ne doit pas pouvoir tuer la sentinelle. Un disque plein
    // fait perdre la trace, pas le surveillant.
  }
  return { at: maintenant, raison, cherche };
}

export function demarrer({ config = lireConfig(), spawnFn = spawn } = {}) {
  const e = lireEtat();
  if (vivant(e.pid)) return { deja_lance: true, pid: e.pid };

  const [cmd, ...args] = config.argv;

  // PRE-VOL. On refuse AVANT de tenter, et on dit ce qu'on a cherche.
  const bin = resoudreBinaire(cmd);
  if (!bin.ok) {
    const echec = consignerEchec(bin.raison, { cherche: bin.cherche ?? null });
    return { demarre: false, pid: null, erreur: echec.raison, cherche: echec.cherche };
  }

  // CONSOMMATION de l'intention : elle a decrit un arret qui a eu lieu,
  // elle ne doit pas survivre au demarrage suivant.
  leverIntentionArret();

  let child;
  try {
    // shell: false - aucune interpolation, aucune chaine passee a un shell
    child = spawnFn(bin.chemin, args, {
      cwd: config.cwd,
      detached: true,
      stdio: "ignore",
      shell: false,
      /**
       * LE PATH DE L'ENFANT PORTE LE DOSSIER DU BINAIRE.
       *
       * Resoudre le lanceur en chemin absolu ne suffit pas : un lanceur
       * cherche ses voisins. `pnpm` invoque `node`, et tous deux vivent dans
       * le meme repertoire nvm - absent du PATH minimal d'un service systemd
       * utilisateur (mesure du 31/07 : ni /home/.../nvm/... ni rien d'
       * approchant dans les neuf repertoires du service). Sans cette ligne, on
       * deplace l'ENOENT du parent vers l'enfant, et il redevient invisible.
       *
       * On PREFIXE, on ne remplace pas : ce qui etait joignable le reste.
       */
      env: {
        ...process.env,
        PATH: `${path.dirname(bin.chemin)}:${process.env.PATH ?? ""}`,
      },
    });
  } catch (err) {
    // Echec SYNCHRONE (cwd inexistant, arguments invalides).
    const echec = consignerEchec(`lancement refuse : ${String(err?.message ?? err)}`);
    return { demarre: false, pid: null, erreur: echec.raison };
  }

  /**
   * LE GARDE QUI MANQUAIT, et c'est lui qui a coute la sentinelle.
   *
   * `spawn` ne leve pas : il emet `error` sur l'enfant, plus tard, sur une
   * autre boucle. Un ChildProcess sans ecouteur `error` transforme cet
   * evenement en exception non captee - donc en mort du processus PARENT.
   * Le 31/07, le parent etait la sentinelle.
   *
   * Cet ecouteur ne repare rien : il ENREGISTRE et il se tait. C'est
   * exactement ce qu'on veut d'un surveillant - il n'a pas a savoir relancer
   * ce qui ne se lance pas, il a a rester debout pour le dire.
   */
  child.on?.("error", (err) => {
    consignerEchec(`lancement echoue : ${String(err?.message ?? err)}`);
  });
  child.unref?.();

  // PAS DE PID, PAS DE DEMARRAGE. Avant, l'etat etait ecrit avec `pid: null`
  // et la reponse annoncait `demarre: true` - un succes affirme sur un
  // lancement qui n'avait pas eu lieu.
  if (!child.pid) {
    const echec = consignerEchec("lancement sans pid : le processus n'a pas ete cree");
    return { demarre: false, pid: null, erreur: echec.raison };
  }

  const maintenant = new Date().toISOString();
  // CE QU'ON VIENT DE DEPLOYER, releve APRES le spawn reussi et jamais avant :
  // un arbre releve sur un lancement qui echoue decrirait un deploiement qui
  // n'a pas eu lieu. `null` si la lecture echoue - il se lit « je n'ai pas su
  // lire », jamais « il n'y a rien ».
  const arbre = releverArbre(config.cwd);
  ecrireEtat({
    ...e,
    pid: child.pid,
    demarre_le: maintenant,
    dernier_echec: null,
    arbre,
    // DANS L'HISTORIQUE AUSSI, et c'est ce qui rend un relevement ATTRIBUABLE
    // apres coup. L'etat courant ne dit que le dernier ; les quatre relevements
    // des 01-02/08 se sont produits en quelques heures, et sans cette ligne on
    // ne saurait toujours pas lequel a mis quoi en production.
    historique: [...(e.historique ?? []), { evt: "demarrage", at: maintenant, arbre }].slice(-50),
  });
  // L'AVIS SE LEVE QUAND SON EVENEMENT CESSE. Berlioz est reparti : « la
  // sentinelle a renonce » n'est plus vrai, et un avis actif qui le dirait
  // encore serait un etat qui survit a l'evenement qu'il decrit. Il n'est pas
  // efface pour autant - `actif: false` et `leve_le` date : celui qui arrive
  // ensuite doit pouvoir apprendre qu'il y a eu un abandon, meme resolu.
  const avisLeve = leverAvisAbandon(maintenant);
  return { demarre: true, pid: child.pid, binaire: bin.chemin, arbre, avis_abandon_leve: avisLeve };
}

export function arreter({ killFn = (pid, sig) => process.kill(pid, sig) } = {}) {
  const e = lireEtat();
  // INTENTION posee AVANT de tuer : sinon la surveillance verrait un
  // process disparu sans intention et le classerait en plantage.
  poserIntentionArret("utilisateur");
  const maintenant = new Date().toISOString();
  if (e.pid && vivant(e.pid)) {
    try {
      killFn(e.pid, "SIGTERM");
    } catch {
      /* deja mort */
    }
  }
  ecrireEtat({
    ...e,
    pid: null,
    dernier_arret: { at: maintenant, nature: "arret-volontaire" },
    relances: 0,
    historique: [...(e.historique ?? []), { evt: "arret-volontaire", at: maintenant }].slice(-50),
  });
  return { arrete: true, nature: "arret-volontaire" };
}

export function redemarrer(opts = {}) {
  arreter(opts);
  leverIntentionArret();
  return demarrer(opts);
}

export function etat() {
  const e = lireEtat();
  const enVie = vivant(e.pid);
  return {
    roster: enVie ? "en-marche" : "arrete",
    pid: enVie ? e.pid : null,
    depuis: enVie ? e.demarre_le : null,
    dernier_arret: e.dernier_arret ?? null,
    arret_volontaire_en_cours: arretVolontaireDemande(),
    relances_consecutives: e.relances ?? 0,
    abandonne: (e.relances ?? 0) >= MAX_RELANCES,
    // LE DERNIER ECHEC DE LANCEMENT, s'il y en a eu un. Il sort de l'etat
    // parce qu'un geste qui echoue doit se voir SUR LA PAGE : le 31/07,
    // Matteo a appuye et n'a rien su, sinon que "ca plante". La sentinelle
    // est precisement l'endroit ou l'on se trouve quand plus rien d'autre ne
    // parle - c'est le dernier endroit qui a le droit de se taire.
    dernier_echec: e.dernier_echec ?? null,
    // CE QUI A ETE LANCE, au niveau de tete et pas seulement dans l'historique.
    //
    // Il manquait a la premiere ecriture : le champ etait ECRIT dans l'etat et
    // absent de cette projection, dont les cles sont litterales. Consequence
    // mesuree dans l'heure - Jarvis a lu la route au niveau de tete, obtenu
    // `null`, et a failli conclure que le lot n'etait pas en vigueur alors
    // qu'il l'etait. Un champ qu'on ecrit et qu'une projection litterale
    // n'accompagne pas est un champ qui n'existe pas pour son lecteur.
    //
    // NULL QUAND RIEN NE TOURNE, comme `pid` et `depuis` juste au-dessus : ce
    // champ decrit l'origine du processus VIVANT. Le garder sur un Roster mort
    // ferait lire « voila ce qui tourne » sur ce qui ne tourne plus - un etat
    // qui survit a l'evenement qu'il decrit. L'archeologie reste dans
    // `historique`, qui est fait pour ca.
    arbre: enVie ? (e.arbre ?? null) : null,
    // L'AVIS D'ABANDON, ACTIF OU LEVE. Il sort au niveau de tete parce qu'une
    // projection a cles litterales qui ne suit pas un ajout est un champ qui
    // n'existe pas pour son lecteur - le defaut 6.13, paye le 02/08 sur
    // `arbre`, exactement ici.
    avis_abandon: lireAvisAbandon(),
    historique: (e.historique ?? []).slice(-10),
  };
}

/**
 * Un tour de surveillance. Retourne ce qui a ete fait, sans rien supposer.
 * Appele periodiquement par la boucle, ou une fois par les tests.
 */
export function surveiller({
  maintenant = Date.now(),
  spawnFn = spawn,
  bootMs = bootTimeMs({ maintenant }),
  observerSeulement = lireConfig().observer_seulement === true,
} = {}) {
  const e = lireEtat();
  if (vivant(e.pid)) {
    /**
     * LE COMPTEUR S'APPELAIT "CONSECUTIVES" ET NE L'ETAIT PAS.
     *
     * Rien ne le remettait a zero, sauf un arret volontaire. Un Berlioz qui
     * tombait une fois par semaine epuisait donc son budget en trois semaines,
     * et la sentinelle renoncait a le relancer alors qu'il n'y avait jamais eu
     * de crise. Le defaut etait INERTE tant que `observer_seulement` valait
     * true - `surveiller` n'atteignait jamais le compteur. Il devient
     * load-bearing le jour ou l'on active la relance, c'est-a-dire
     * aujourd'hui.
     *
     * Une observation de vivacite ROMPT la chaine, et c'est le sens litteral
     * du mot : pas un seuil invente pour l'occasion, juste le fait constate
     * qu'il tourne.
     *
     * BORNE CONNUE, ecrite plutot que masquee : un processus qui survit a plus
     * d'un tour de surveillance entre deux chutes remet le compteur a zero a
     * chaque fois, donc n'epuise jamais le budget. Un battement plus lent que
     * le tour de boucle n'est pas attrape par cette borne-ci. Voir
     * docs/NON-VERIFIE.md.
     */
    if ((e.relances ?? 0) !== 0) ecrireEtat({ ...e, relances: 0 });
    return { action: "rien", raison: "roster tourne", relances_remises_a_zero: (e.relances ?? 0) !== 0 };
  }

  /**
   * MODE OBSERVATION. Dans ce mode elle REPOND - c'est tout ce dont la vue
   * mobile a besoin pour distinguer "poste eteint" de "Berlioz arrete" - mais
   * ne lance jamais rien d'elle-meme. La relance reste offerte, en un geste
   * humain explicite depuis sa page.
   *
   * POURQUOI CE DRAPEAU EXISTE, ET POURQUOI IL EST DESORMAIS A false CHEZ
   * MATTEO. L'histoire compte ici, parce que sans elle on croirait qu'on a
   * corrige une erreur, alors qu'on a suivi un fait qui a bouge.
   *
   * Mesure du 22/07 : installee en relance automatique, la sentinelle a tente
   * trois fois de lancer `pnpm tauri dev` depuis une session systemd sans
   * affichage, a echoue trois fois, puis a - correctement - abandonne. La
   * conclusion tiree a l'epoque : "une application de bureau ne se relance pas
   * toute seule depuis un service d'arriere-plan". Le constat etait juste.
   *
   * Ce qu'il avait de trop general, on ne l'a vu que le 31/07 : ce n'etait pas
   * la RELANCE qui etait impossible, c'etait CETTE COMMANDE-LA. Mesure du
   * 31/07 : le gestionnaire systemd utilisateur ne porte ni DISPLAY ni
   * WAYLAND_DISPLAY - `tauri dev` n'a aucun ecran ou s'ouvrir, quel que soit
   * celui qui le lance. La config lance desormais le SIDECAR, qui n'a besoin
   * d'aucun affichage, et l'obstacle disparait avec la commande.
   *
   * Le drapeau reste, et il garde son sens : une installation peut vouloir une
   * sentinelle qui observe sans agir. Ce qui a change n'est pas le mecanisme,
   * c'est que sa raison d'etre par defaut ne s'applique plus a ce qu'on lance.
   * Arbitrage Matteo du 31/07 a 13h20.
   */
  if (observerSeulement) {
    return { action: "rien", raison: "mode observation : aucune relance automatique" };
  }

  const classement = classerArret({
    intentionPresente: arretVolontaireDemande({ maintenant }),
    demarreLe: e.demarre_le,
    bootMs,
  });

  // REGLE : on ne relance QUE ce qui est relancable. Un arret volontaire
  // n'est jamais rattrape - sinon l'utilisateur ne pourrait plus eteindre.
  if (!classement.relancable) {
    return { action: "rien", raison: "arret volontaire", nature: classement.nature };
  }

  // Bornes strictes : arret DEFINITIF plutot que boucle infinie.
  const relances = e.relances ?? 0;
  // un redemarrage machine ne compte pas dans les relances consecutives :
  // sinon un PC redemarre trois fois epuiserait le budget sans qu'aucune
  // panne ne se soit produite.
  const compte = classement.compteDansRelances !== false;
  if (compte && relances >= MAX_RELANCES) {
    const alerte =
      `Roster est tombe ${relances} fois de suite. La sentinelle ARRETE de le relancer : ` +
      `s'acharner masquerait la panne. Une intervention est necessaire.`;
    // POSE A LA TRANSITION, pas a chaque tour. `avis_neuf` remonte a la boucle
    // pour qu'elle n'ecrive au journal que le passage a l'abandon - le reste
    // du temps l'etat est toujours vrai, il n'est simplement plus une
    // nouvelle. C'est la difference entre une alerte et du bruit.
    const avisNeuf = poserAvisAbandon({
      pose_le: new Date(maintenant).toISOString(),
      relances,
      nature: classement.nature,
      // CE QUI TOURNAIT quand il est tombe : sans ca, celui qui arrive apres
      // ne peut pas attribuer la chute a une version.
      arbre: e.arbre ?? null,
      texte: alerte,
      // Le geste qui sort de l'abandon, ecrit ICI parce que c'est le seul
      // endroit qu'on est sur de relire : l'avis doit dire quoi faire, pas
      // seulement que ca va mal.
      pour_sortir:
        "Ouvrir la page de la sentinelle (port de sa config, jeton dans " +
        "~/.roster-sentinelle/secret) et demander « Demarrer ». Rien ne le fera tout seul.",
    });
    return {
      action: "abandon",
      raison: `arret definitif apres ${relances} relances`,
      nature: classement.nature,
      alerte,
      avis_neuf: avisNeuf,
    };
  }

  const at = new Date(maintenant).toISOString();
  const nouvelEtat = {
    ...e,
    dernier_arret: { at, nature: classement.nature },
    relances: compte ? relances + 1 : relances,
    historique: [
      ...(e.historique ?? []),
      { evt: classement.nature, at, relance: compte ? relances + 1 : null },
    ].slice(-50),
  };
  ecrireEtat(nouvelEtat);
  const r = demarrer({ spawnFn });
  return {
    action: "relance",
    tentative: relances + 1,
    sur: MAX_RELANCES,
    delai_prochaine_ms: DELAI_BASE_MS * Math.pow(2, relances),
    nature: classement.nature,
    ...r,
  };
}

// ---------- page d'etat (servie par la sentinelle, donc vivante quand Roster est mort) ----------

export function secret() {
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(SECRET_FILE)) {
    fs.writeFileSync(SECRET_FILE, crypto.randomBytes(24).toString("hex") + "\n", {
      mode: 0o600,
    });
  }
  return fs.readFileSync(SECRET_FILE, "utf8").trim();
}

/**
 * Traite une requete. Le routeur n'accepte QUE les 4 actions de la liste
 * blanche : tout le reste est refuse, y compris une action inconnue.
 * Aucun parametre n'est interprete comme une commande.
 */
export function traiterAction(action, { fourniSecret, spawnFn, killFn } = {}) {
  if (fourniSecret !== secret()) {
    return { code: 401, body: { erreur: "secret invalide" } };
  }
  if (!ACTIONS.includes(action)) {
    return {
      code: 403,
      body: {
        erreur: `action refusee: "${action}"`,
        autorisees: ACTIONS,
        note:
          "la sentinelle n'execute aucune commande arbitraire. Elle ne " +
          "connait que ces quatre actions, sans parametre.",
      },
    };
  }
  if (action === "etat") return { code: 200, body: etat() };
  if (action === "demarrer") return { code: 200, body: demarrer({ spawnFn }) };
  if (action === "arreter") return { code: 200, body: arreter({ killFn }) };
  if (action === "code-agir") return { code: 200, body: ouvrirCodeAgir() };
  return { code: 200, body: redemarrer({ spawnFn, killFn }) };
}

/** Echappement minimal : cette page compose des messages systeme. */
const ech = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function pageHtml(e) {
  const badge = e.roster === "en-marche" ? "EN MARCHE" : "ARRETE";
  const codeAgir = codeAgirEnCours();
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Roster - sentinelle</title>
<style>body{font:16px system-ui;margin:0;padding:24px;background:#111;color:#eee}
h1{font-size:18px;margin:0 0 16px}.b{display:inline-block;padding:6px 12px;border-radius:6px;font-weight:600}
.on{background:#16341f;color:#7ee2a8}.off{background:#3a1a1a;color:#ff9c9c}
button{font:inherit;padding:14px 20px;margin:8px 8px 0 0;border:0;border-radius:8px;background:#2a2a2a;color:#eee}
ul{padding-left:18px;color:#aaa;font-size:14px}
.code{font:700 26px ui-monospace,Menlo,monospace;letter-spacing:.12em;margin:8px 0 4px;color:#7ee2a8}
.ec{margin:16px 0;padding:12px 14px;border:1px solid #f24405;background:#2a1410;color:#ffd9cc;font-size:14px;line-height:1.5}
.ec details{margin-top:8px}.ec summary{cursor:pointer;color:#ff9c9c}
.ec ul{color:#c9b6b0;font-size:12px;word-break:break-all}
.ec__note{margin:8px 0 0;color:#c9b6b0;font-size:12px}</style>
<h1>Roster</h1><p><span class="b ${e.roster === "en-marche" ? "on" : "off"}">${badge}</span></p>
<p>${e.depuis ? `depuis ${new Date(e.depuis).toLocaleString("fr-FR")}` : "arrete"}</p>
${e.abandonne ? `<p class="b off">relances abandonnees - intervention necessaire</p>` : ""}
${e.arret_volontaire_en_cours ? `<p>arret volontaire : la sentinelle ne relancera pas</p>` : ""}
${
  // UN GESTE QUI ECHOUE SE VOIT ICI. Il est rendu avec ce qui a ete cherche :
  // "pnpm introuvable" sans dire ou oblige a deviner, et c'est ce que Matteo
  // a vecu le 31/07. On echappe : la raison vient d'un message systeme, donc
  // d'une chaine qu'on ne compose pas.
  e.dernier_echec
    ? `<div class="ec"><strong>Le dernier lancement a echoue</strong><br>${ech(e.dernier_echec.raison)}
${
  e.dernier_echec.cherche?.length
    ? `<details><summary>chemins essayes (${e.dernier_echec.cherche.length})</summary><ul>${e.dernier_echec.cherche
        .map((c) => `<li>${ech(c)}</li>`)
        .join("")}</ul></details>`
    : ""
}
<p class="ec__note">La sentinelle, elle, est toujours debout - c'est pour ca que vous lisez ceci.</p></div>`
    : ""
}
<form method="post"><button name="a" value="redemarrer">Redemarrer</button>
<button name="a" value="demarrer">Demarrer</button>
<button name="a" value="arreter">Arreter</button></form>
<h2 style="font-size:15px">Autoriser un telephone a AGIR</h2>
<p class="ec__note" style="margin:0 0 8px">Un telephone appaire peut LIRE. Pour qu'il puisse aussi
agir - allumer, eteindre, decider - saisissez ce code dans Berlioz sur le telephone.
Il vaut ${Math.round(CODE_AGIR_VALIDITE_MS / 60000)} min et ne sert qu'UNE fois.</p>
${
  codeAgir
    ? `<p class="code">${ech(codeAgir.code)}</p><p class="ec__note">expire ${new Date(
        codeAgir.expire_le
      ).toLocaleTimeString("fr-FR")}</p>`
    : ""
}
<form method="post"><button name="a" value="code-agir">${codeAgir ? "Emettre un autre code" : "Emettre un code"}</button></form>
<h2 style="font-size:15px">Historique</h2><ul>${(e.historique ?? [])
    .slice(-8)
    .reverse()
    .map((h) => `<li>${h.evt} - ${new Date(h.at).toLocaleString("fr-FR")}</li>`)
    .join("")}</ul>`;
}

export function creerServeur() {
  const s = secret();
  return http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");

    /**
     * VIVACITE, sans secret et en lecture seule.
     *
     * Pourquoi cette porte existe : la coquille mobile est servie par Roster.
     * Quand Roster tombe, elle doit pouvoir demander a QUELQU'UN D'AUTRE si
     * le poste repond encore - sinon elle ne peut que deviner, et le 22/07
     * elle devinait faux ("le poste est eteint" alors qu'il repondait).
     *
     * Pourquoi c'est acceptable sans secret : la reponse ne dit rien de plus
     * que ce que revele deja une tentative de connexion - Roster tourne, ou
     * non. Aucune donnee de travail, aucun historique, aucun pid. Les
     * ACTIONS (demarrer, arreter, redemarrer) restent derriere le secret,
     * elles. Meme choix que `/api/etat` cote mobile, seul point lisible sans
     * appairage, et pour la meme raison.
     */
    if (url.pathname === "/api/vivant") {
      const e = etat();
      res.writeHead(req.method === "OPTIONS" ? 204 : 200, {
        "content-type": "application/json",
        // La coquille est servie par une AUTRE origine (Roster, port 8792).
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, OPTIONS",
      });
      if (req.method === "OPTIONS") return res.end();
      return res.end(
        JSON.stringify({
          roster: e.roster,
          depuis: e.depuis,
          dernier_arret: e.dernier_arret,
          abandonne: e.abandonne,
          // L'AVIS PART AVEC L'ETAT. Le drapeau `abandonne` etait deja
          // transporte jusqu'a la coquille mobile et n'y etait pas LU : elle
          // affichait le meme ecran que la sentinelle s'acharne encore ou
          // qu'elle ait renonce - deux situations opposees pour celui qui
          // regarde son telephone. Un ecrivain sans lecteur, le motif que ce
          // depot nomme lui-meme. On envoie donc de quoi le dire.
          abandon: e.avis_abandon?.actif ? e.avis_abandon : null,
        })
      );
    }

    const fourni = url.searchParams.get("s") ?? req.headers["x-sentinelle"];
    if (fourni !== s) {
      res.writeHead(401, { "content-type": "text/plain" });
      return res.end("secret requis");
    }
    if (req.method === "POST") {
      let body = "";
      req.on("data", (d) => (body += d));
      return req.on("end", () => {
        const action = new URLSearchParams(body).get("a");
        const r = traiterAction(action, { fourniSecret: s });
        res.writeHead(r.code === 200 ? 303 : r.code, {
          location: `/?s=${s}`,
          "content-type": "application/json",
        });
        res.end(r.code === 200 ? "" : JSON.stringify(r.body));
      });
    }
    if (url.pathname === "/api/etat") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(etat()));
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(pageHtml(etat()));
  });
}

// demarrage direct (pas en import de test)
if (process.argv[1] && process.argv[1].endsWith("sentinel.mjs")) {
  const cfg = lireConfig();
  const srv = creerServeur();
  srv.listen(cfg.port, () => {
    console.log(`sentinelle : http://localhost:${cfg.port}/?s=${secret()}`);
  });
  setInterval(() => {
    const r = surveiller();
    // UN ABANDON DEJA SIGNALE N'EST PLUS UNE NOUVELLE. L'etat reste vrai a
    // chaque tour, mais le reecrire toutes les 5 secondes transformait
    // l'alerte en bruit - mesure du 03/08, 13:45 a 13:48 sans interruption.
    // L'avis, lui, est pose une fois et il attend sur le disque.
    if (r.action === "abandon" && r.avis_neuf === false) return;
    if (r.action !== "rien") console.log(JSON.stringify(r));
  }, 5000).unref?.();
}
