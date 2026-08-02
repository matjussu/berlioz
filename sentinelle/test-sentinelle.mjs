// Sentinelle : vecteurs RES1-RES7. Suite A SEC.
//
// Aucun process reel n'est lance : spawn et kill sont injectes. Aucun
// service systeme n'est installe - nos sessions tournent sur cette machine.
// Usage : SENTINEL_DIR=<tmp> node test-sentinelle.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "sentinelle-"));
process.env.SENTINEL_DIR = DIR;
process.env.SENTINEL_MAX = "3";

const S = await import("./sentinel.mjs");

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// faux process : on simule des pid vivants sans rien lancer
let pidSeq = 900000;
const vivants = new Set();
const fauxSpawn = () => {
  const pid = ++pidSeq;
  vivants.add(pid);
  return { pid, unref() {} };
};
const fauxKill = (pid) => vivants.delete(pid);
// on remplace la detection de vie par notre registre
const vraiVivant = S.vivant;
const patchVivant = () => {
  // node ne permet pas de reassigner un export ; on simule en tuant le pid
  // dans l'etat quand il n'est plus "vivant" selon notre registre.
};
patchVivant();
void vraiVivant;

const ecrireEtat = (e) =>
  fs.writeFileSync(path.join(DIR, "etat.json"), JSON.stringify(e, null, 2));
const lire = () => JSON.parse(fs.readFileSync(path.join(DIR, "etat.json"), "utf8"));

// ---------- RES4 : liste blanche STRICTE (le plus sensible) ----------
{
  const s = S.secret();
  /**
   * LA LISTE LITTERALE, ECRITE ICI, et pas un simple compte.
   *
   * Elle valait `ACTIONS.length === 4`. Un compte se met a jour sans qu'on
   * regarde CE QU'ON A AJOUTE : le 31/07 une cinquieme action est arrivee
   * (`code-agir`), et un `=== 5` aurait passe sans que personne relise la
   * nouvelle entree. Or c'est la liste la plus sensible du programme - celle
   * qui borne ce qu'un porteur du secret peut declencher.
   *
   * L'attendu est donc ECRIT ICI, en toutes lettres, et non relu du module :
   * sinon la liste se comparerait a elle-meme. Ajouter une action fait rougir
   * ce controle, et c'est voulu - on veut que quelqu'un dise oui a chaque
   * elargissement de cette surface.
   */
  check(
    JSON.stringify([...S.ACTIONS].sort()) ===
      JSON.stringify(["arreter", "code-agir", "demarrer", "etat", "redemarrer"]),
    `RES4: la liste blanche est EXACTEMENT celle attendue (recu: ${S.ACTIONS.join(", ")})`
  );
  check(
    !S.ACTIONS.some((a) => /exec|shell|run|cmd|eval/i.test(a)),
    "RES4: aucune action d'execution generique"
  );

  for (const tentative of [
    "exec",
    "run",
    "shell",
    "eval",
    "demarrer; rm -rf /",
    "../../etc/passwd",
    "",
    null,
  ]) {
    const r = S.traiterAction(tentative, { fourniSecret: s });
    check(r.code === 403, `RES4: action refusee -> ${JSON.stringify(tentative)}`);
  }
  const r = S.traiterAction("etat", { fourniSecret: "mauvais-secret" });
  check(r.code === 401, "RES4: secret invalide refuse");

  // AUCUNE primitive d'execution de chaine dans le source.
  //
  // VOLONTAIREMENT BETE : ce motif rougit meme sur une MENTION en commentaire,
  // et c'est arrive le 02/08 en documentant pourquoi on n'appelle pas le
  // binaire git. La tentation est alors de l'affiner - ignorer les commentaires
  // - et c'est exactement ce qu'il ne faut pas faire : une garde qu'on retaille
  // pour la faire passer a cesse de garder quoi que ce soit. On reformule le
  // commentaire.
  const src = fs.readFileSync(new URL("./sentinel.mjs", import.meta.url), "utf8");
  check(!/\bexec\(|execSync|shell:\s*true/.test(src), "RES4: pas d'exec ni de shell:true");
  check(/shell:\s*false/.test(src), "RES4: spawn explicitement sans shell");
}

// ---------- RES5 : arret volontaire -> AUCUNE relance ----------
{
  ecrireEtat({ pid: 999999, demarre_le: new Date().toISOString(), historique: [], relances: 0 });
  S.poserIntentionArret("utilisateur");
  const r = S.surveiller({ spawnFn: fauxSpawn });
  check(r.action === "rien", "RES5: aucune relance apres un arret volontaire");
  check(r.raison === "arret volontaire", "RES5: la raison est explicite");
  check(
    S.arretVolontaireDemande() === true,
    "RES5: l'intention est bien detectee comme valide"
  );
}

// ---------- RES6 : INTENTION PERIMEE (cas 1 de Jarvis) ----------
{
  // une intention vieille de 3 jours ne doit plus valoir
  fs.writeFileSync(
    path.join(DIR, "arret-demande"),
    JSON.stringify({ par: "utilisateur", at: new Date(Date.now() - 3 * 86_400_000).toISOString() })
  );
  check(
    S.arretVolontaireDemande() === false,
    "RES6: une intention vieille de 3 jours est PERIMEE, elle ne vaut rien"
  );
  // donc un vrai plantage est bien detecte malgre le fichier residuel
  ecrireEtat({ pid: 999998, demarre_le: new Date().toISOString(), historique: [], relances: 0 });
  const r = S.surveiller({ spawnFn: fauxSpawn });
  check(
    r.action === "relance",
    "RES6: un plantage reel n'est PAS masque par une intention perimee"
  );
  check(r.nature === "plantage", "RES6: classe en plantage");

  // et l'intention est CONSOMMEE au demarrage
  S.poserIntentionArret("utilisateur");
  check(fs.existsSync(path.join(DIR, "arret-demande")), "RES6: intention posee");
  ecrireEtat({ pid: null, demarre_le: null, historique: [], relances: 0 });
  S.demarrer({ spawnFn: fauxSpawn });
  check(
    !fs.existsSync(path.join(DIR, "arret-demande")),
    "RES6: l'intention est CONSOMMEE au demarrage, elle ne survit pas"
  );
}

// ---------- RES7 : REDEMARRAGE MACHINE (cas 2 de Jarvis) ----------
{
  const maintenant = Date.now();
  const bootIlYA10min = maintenant - 10 * 60_000;
  // Roster avait ete demarre AVANT le boot : ce n'est pas un plantage
  const c = S.classerArret({
    intentionPresente: false,
    demarreLe: new Date(bootIlYA10min - 3600_000).toISOString(),
    bootMs: bootIlYA10min,
  });
  check(c.nature === "redemarrage-machine", "RES7: classe en redemarrage machine, pas en plantage");
  check(c.relancable === true, "RES7: on relance quand meme (bon comportement)");
  check(
    c.compteDansRelances === false,
    "RES7: mais il ne compte PAS dans les relances consecutives"
  );

  // un vrai plantage APRES le boot reste un plantage
  const c2 = S.classerArret({
    intentionPresente: false,
    demarreLe: new Date(bootIlYA10min + 60_000).toISOString(),
    bootMs: bootIlYA10min,
  });
  check(c2.nature === "plantage", "RES7: un arret posterieur au boot reste un plantage");

  // l'historique ne ment pas : le compteur n'est pas gonfle par des reboots
  ecrireEtat({
    pid: 999997,
    demarre_le: new Date(bootIlYA10min - 3600_000).toISOString(),
    historique: [],
    relances: 0,
  });
  const r = S.surveiller({ maintenant, spawnFn: fauxSpawn, bootMs: bootIlYA10min });
  check(r.nature === "redemarrage-machine", "RES7: la surveillance le classe correctement");
  check(
    lire().relances === 0,
    "RES7: le compteur de relances n'est PAS incremente - l'historique ne ment pas"
  );
}

// ---------- RES3 : bornes strictes, ARRET DEFINITIF ----------
{
  ecrireEtat({
    pid: null,
    demarre_le: new Date().toISOString(),
    historique: [],
    relances: 3,
  });
  const r = S.surveiller({ spawnFn: fauxSpawn });
  check(r.action === "abandon", "RES3: arret definitif apres 3 relances");
  check(/ARRETE de le relancer/.test(r.alerte), "RES3: une alerte explicite est produite");
  check(
    /intervention est necessaire/.test(r.alerte),
    "RES3: l'alerte dit ce qu'il faut faire"
  );
  check(
    /masquerait la panne/.test(r.alerte),
    "RES3: la raison de l'abandon est dite - s'acharner masque la panne"
  );
}

// ---------- RES1 : etat accessible quand Roster est mort ----------
{
  ecrireEtat({ pid: null, demarre_le: null, dernier_arret: null, historique: [], relances: 0 });
  const e = S.etat();
  check(e.roster === "arrete", "RES1: l'etat rapporte Roster arrete");
  check(typeof e.historique === "object", "RES1: l'historique reste consultable");
  // la page est servie par la sentinelle, donc vivante quand Roster est mort
  const s = S.secret();
  const r = S.traiterAction("etat", { fourniSecret: s });
  check(r.code === 200 && r.body.roster === "arrete", "RES1: page d'etat disponible");
}

// ---------- RES2 : redemarrage depuis la page, et trace ----------
{
  ecrireEtat({ pid: null, demarre_le: null, historique: [], relances: 0 });
  const s = S.secret();
  const r = S.traiterAction("redemarrer", { fourniSecret: s, spawnFn: fauxSpawn, killFn: fauxKill });
  check(r.code === 200, "RES2: redemarrage accepte");
  check(r.body.demarre === true, "RES2: Roster est relance");
  const h = lire().historique.map((x) => x.evt);
  check(h.includes("demarrage"), "RES2: le demarrage est trace");
  check(h.includes("arret-volontaire"), "RES2: l'arret prealable est trace");
}

// ---------- Installation : PREPAREE, jamais executee ----------
{
  const dirInstall = new URL("./install/", import.meta.url).pathname;
  check(fs.existsSync(dirInstall), "INSTALL: le dossier de preparation existe");
  const fichiers = fs.readdirSync(dirInstall);
  check(fichiers.some((f) => f.endsWith(".md")), "INSTALL: documentation presente");
  check(
    fichiers.some((f) => f.includes("systemd") || f.endsWith(".service")),
    "INSTALL: gabarit de service fourni"
  );
  // Le 22/07, l'installation a ete FAITE : sans sentinelle vivante, la vue
  // mobile ne peut pas distinguer "poste eteint" de "Roster arrete", et la
  // ligne 6d du registre reste ouverte. Ce controle a donc change de sens -
  // il exigeait l'absence, il exige desormais la reversibilite.
  check(
    fichiers.includes("installer.sh") && fichiers.includes("desinstaller.sh"),
    "INSTALL: installation ET desinstallation scriptees (rien qu'on ne sache defaire)"
  );
  // Une unite ne doit jamais etre posee ailleurs que chez l'utilisateur :
  // aucun service SYSTEME, aucun droit root.
  check(
    !fs.existsSync("/etc/systemd/system/roster-sentinelle.service"),
    "INSTALL: aucune unite installee au niveau SYSTEME (utilisateur uniquement)"
  );
}


// ---------- RES8 : LA TRACE DE CE QUI A ETE LANCE (02/08) ----------
//
// LE DEFAUT QU'ELLE FERME. La sentinelle relance Berlioz depuis l'arbre de
// travail principal, donc n'importe quelle branche montee pour une verification
// part en production au relevement suivant. Quatre relevements les 01-02/08,
// declenches par les verifications elles-memes ; le second incident n'a
// necessite AUCUN geste humain. Sans trace, un relevement pendant une
// verification est indetectable apres coup, meme en le cherchant.
//
// CE QUE CETTE TRACE N'EST PAS : une reparation. Elle rend le fait attribuable,
// elle ne reduit pas la fenetre - seul un arbre de production separe le ferait,
// et c'est un arbitrage.
{
  const depot = fs.mkdtempSync(path.join(os.tmpdir(), "faux-depot-"));
  fs.mkdirSync(path.join(depot, ".git", "refs", "heads"), { recursive: true });
  fs.writeFileSync(path.join(depot, ".git", "HEAD"), "ref: refs/heads/une-branche\n");
  fs.writeFileSync(
    path.join(depot, ".git", "refs", "heads", "une-branche"),
    "0123456789abcdef0123456789abcdef01234567\n"
  );

  const v = S.releverArbre(depot);
  check(
    v?.branche === "une-branche" && v?.sha === "0123456",
    `RES8: l'arbre est relu SANS le binaire git (${v?.branche} ${v?.sha})`
  );
  check(
    typeof v?.portee === "string" && /non commitees/.test(v.portee),
    "RES8: le releve porte SA PROPRE LIMITE - le commit d'origine n'est pas l'etat exact du code"
  );

  // REFERENCE EMPAQUETEE : une branche qui n'a pas bouge depuis un `gc` n'a pas
  // de fichier a elle. L'oublier rendrait null sur un depot lisible, et ce null
  // se lirait comme une panne.
  const empaquete = fs.mkdtempSync(path.join(os.tmpdir(), "faux-depot-pack-"));
  fs.mkdirSync(path.join(empaquete, ".git"), { recursive: true });
  fs.writeFileSync(path.join(empaquete, ".git", "HEAD"), "ref: refs/heads/rangee\n");
  fs.writeFileSync(
    path.join(empaquete, ".git", "packed-refs"),
    "# pack-refs with: peeled fully-peeled sorted\nfedcba9876543210fedcba9876543210fedcba98 refs/heads/rangee\n"
  );
  check(
    S.releverArbre(empaquete)?.sha === "fedcba9",
    "RES8: une reference EMPAQUETEE est lue elle aussi"
  );

  // NE LEVE JAMAIS. Un surveillant qui meurt en voulant DECRIRE est pire que
  // l'absence de description : c'est le seul processus qui doit rester debout.
  let leve = false;
  let sansGit = "non evalue";
  try {
    sansGit = S.releverArbre(path.join(depot, "il-n-y-a-rien-ici"));
  } catch {
    leve = true;
  }
  check(!leve && sansGit === null, "RES8: un arbre illisible rend null, il ne leve pas");

  // TEMOIN NEGATIF : `null` doit rester distinguable d'une valeur. Sans lui,
  // « ca n'a pas leve » serait vrai d'une fonction qui rend toujours null.
  check(
    S.releverArbre(depot) !== null,
    "RES8: TEMOIN - la meme fonction rend une valeur sur un arbre lisible"
  );

  // ET LA TRACE ARRIVE DANS L'ETAT, au spawn, sans etage supplementaire.
  ecrireEtat({ pid: null, demarre_le: null, historique: [], relances: 0 });
  const r = S.demarrer({
    config: { argv: ["node", "-e", ""], cwd: depot, port: 8791 },
    spawnFn: fauxSpawn,
  });
  const etat = lire();
  check(
    etat.arbre?.branche === "une-branche" && r.arbre?.sha === "0123456",
    `RES8: l'etat porte ce qui a ete lance (${etat.arbre?.branche} ${etat.arbre?.sha})`
  );
  const derniere = etat.historique[etat.historique.length - 1];
  check(
    derniere?.evt === "demarrage" && derniere?.arbre?.branche === "une-branche",
    "RES8: l'HISTORIQUE le porte aussi - c'est lui qui rend un relevement attribuable apres coup"
  );

  // ET LA ROUTE L'EXPOSE, pas seulement le fichier.
  //
  // C'est l'assertion qui manquait, et son absence a coute une conclusion
  // fausse dans l'heure : le champ etait ecrit dans `etat.json` et absent de la
  // projection de `etat()`, dont les cles sont litterales. Un lecteur de la
  // route au niveau de tete obtenait `null` et en concluait que le lot n'etait
  // pas en vigueur. « Ecrit dans le fichier » et « lisible par ce qui le sert »
  // sont deux mesures, et seule la seconde interesse un appelant.
  const vu = S.etat();
  check(
    "arbre" in vu,
    "RES8: la ROUTE expose le champ au niveau de tete, pas seulement le fichier"
  );

  // ET ELLE EN REND LA VALEUR QUAND ROSTER VIT. Le faux spawn rend un pid qui
  // n'est pas un vrai processus, donc `vivant()` est faux et la projection
  // nullifie - une assertion qui accepterait ce null passerait aussi bien sur
  // un champ jamais peuple. On relance donc avec un pid REELLEMENT vivant (le
  // notre) pour que le cas positif soit exerce.
  ecrireEtat({ pid: null, demarre_le: null, historique: [], relances: 0 });
  S.demarrer({
    config: { argv: ["node", "-e", ""], cwd: depot, port: 8791 },
    spawnFn: () => ({ pid: process.pid, unref() {} }),
  });
  const vivantVu = S.etat();
  check(
    vivantVu.arbre?.branche === "une-branche" && vivantVu.arbre?.sha === "0123456",
    `RES8: la route rend la VALEUR quand Roster vit (${JSON.stringify(vivantVu.arbre)})`
  );

  // TEMOIN INVERSE : sur un Roster mort, le champ se tait plutot que d'annoncer
  // ce qui tournait avant. Un etat qui survit a l'evenement qu'il decrit se lit
  // « voila ce qui tourne » sur ce qui ne tourne plus.
  ecrireEtat({ ...lire(), pid: 999999999 });
  check(
    S.etat().arbre === null,
    "RES8: TEMOIN - sur un Roster mort, le champ se tait au lieu de decrire un passe"
  );

  fs.rmSync(depot, { recursive: true, force: true });
  fs.rmSync(empaquete, { recursive: true, force: true });
}

fs.rmSync(DIR, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nSENTINELLE : RES1-RES8 + installation = PASS (a sec, aucun process reel)"
    : `\nSENTINELLE : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
