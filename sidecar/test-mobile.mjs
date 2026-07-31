// Vue mobile : vecteurs MOB1-MOB5. Suite A SEC, aucun reseau reel.
// Usage : node test-mobile.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ouvrirAppairage,
  appairer,
  appareilAutorise,
  listerAppareils,
  revoquer,
  codeValide,
} from "./src/mobile/pairing.mjs";
import { etatSysteme, creerServeurMobile } from "./src/mobile/server.mjs";
import { EXPOSE } from "./src/mobile/expose.mjs";
import { STATUS, STATUS_VALUES } from "../src/lib/status-agent.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-mobile-"));
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// ---------- MOB1 : REMPLACE (22/07) ----------
//
// MOB1 portait MOB-LECTURE : "aucune route d'ecriture n'existe". Une garantie
// par NON-EXISTENCE, la forme la plus solide qui soit - et devenue FAUSSE le
// jour ou les quatre gestes a distance ont ete livres. On ne garde pas un
// vecteur qui affirme le contraire du code : il rougirait pour de bonnes
// raisons, on le "reparerait" en le vidant, et il finirait par ne plus rien
// dire tout en ayant l'air de veiller.
//
// La propriete vit desormais dans test-mobile-cloture.mjs sous MOB-CLOTURE :
// "tout ce qui est expose est classe, et rien d'autre n'est joignable".
// Succession tracee dans docs/SUCCESSIONS.md.
//
// Ce qui RESTE vrai ici, et qu'on continue d'exiger : le serveur mobile
// n'ecrit aucun fichier de travail par lui-meme. Les gestes passent par les
// verbes du bureau, ce serveur est un transport.
{
  const src = fs.readFileSync(new URL("./src/mobile/server.mjs", import.meta.url), "utf8");
  check(
    !/writeFileSync|appendFileSync|rmSync|unlinkSync|renameSync/.test(src),
    "MOB1: le serveur n'a AUCUNE primitive d'ecriture de fichier (il transporte, il n'agit pas)"
  );
  check(
    EXPOSE.every((e) => typeof e.handler === "string" && e.handler.length > 0),
    "MOB1: chaque entree du manifeste nomme son handler (cloture verifiee au demarrage)"
  );
}

// ---------- MOB2 : aucune donnee sans appairage ----------
{
  const r = ouvrirAppairage(WS);
  check(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(r.code), "MOB2: code court et saisissable");
  check(codeValide(WS) === true, "MOB2: code valide juste apres affichage");

  check(appareilAutorise(WS, "jeton-invente") === null, "MOB2: un jeton invente n'autorise rien");
  check(appareilAutorise(WS, null) === null, "MOB2: absence de jeton n'autorise rien");
  check(appareilAutorise(WS, "") === null, "MOB2: jeton vide n'autorise rien");

  const mauvais = appairer(WS, { code: "AAA-AAA", appareil: { nom: "faux" } });
  check(mauvais.ok === false, "MOB2: un mauvais code est refuse");
  check(listerAppareils(WS).length === 0, "MOB2: aucun appareil autorise apres echec");

  const bon = appairer(WS, { code: r.code, appareil: { nom: "iPhone Matteo" } });
  check(bon.ok === true && typeof bon.jeton === "string", "MOB2: appairage reussi, jeton emis");
  check(appareilAutorise(WS, bon.jeton) !== null, "MOB2: le jeton autorise l'appareil");

  // le jeton n'est jamais stocke en clair
  const brut = fs.readFileSync(
    path.join(WS, "services", "mobile", "appareils.json"),
    "utf8"
  );
  check(!brut.includes(bon.jeton), "MOB2: le jeton n'est PAS stocke en clair (hash seul)");
}

// ---------- MOB3 : ce serveur ne peut dire qu'UNE chose ----------
{
  // CHANGEMENT DE RESPONSABILITE (22/07). Ce serveur interrogeait la
  // sentinelle et relayait sa reponse. C'etait le defaut de fond de 6d : le
  // diagnostic "Roster arrete" passait par un composant porte par Roster,
  // mort dans le seul cas qu'il devait couvrir. En branchant enfin la
  // sentinelle, ce relais s'est meme mis a annoncer "Roster est arrete" sur
  // une page servie par un Roster vivant.
  //
  // Desormais : s'il repond, Roster tourne. Point. Les trois etats degrades
  // sont diagnostiques par la COQUILLE, qui interroge la sentinelle en
  // direct - et c'est verify/sentinelle-6d.verif.mjs qui les couvre, sur un
  // vrai navigateur, avec une vraie sentinelle et un vrai Roster qu'on tue.
  const sansSentinelle = await etatSysteme({ sentinelleUrl: null });
  const avecSentinelle = await etatSysteme({ sentinelleUrl: "http://x/api/vivant" });
  check(
    sansSentinelle.etat === "en-marche" && avecSentinelle.etat === "en-marche",
    "MOB3: repondre EST la mesure - ce serveur ne dit jamais que Roster est arrete"
  );
  check(
    sansSentinelle.peut_relancer === false && avecSentinelle.peut_relancer === false,
    "MOB3: il ne propose aucune action a distance, il n'en a aucune"
  );
  check(
    sansSentinelle.diagnostic_secours === "indisponible",
    "MOB3: sans sentinelle, il DIT que le diagnostic de secours manquera"
  );
  check(
    avecSentinelle.diagnostic_secours === "sentinelle configuree",
    "MOB3: avec sentinelle, il annonce que la coquille saura trancher"
  );
  const eteint = sansSentinelle, arrete = avecSentinelle, ok = avecSentinelle;

  // jamais d'ecran vide : les trois etats portent une information
  for (const e of [eteint, arrete, ok]) {
    check(
      typeof e.etat === "string" && e.etat.length > 0,
      `MOB3: l'etat "${e.etat}" est toujours nomme, jamais vide`
    );
  }
}

// ---------- MOB4 : code a USAGE UNIQUE et perissable ----------
{
  const r = ouvrirAppairage(WS);
  const un = appairer(WS, { code: r.code, appareil: { nom: "premier" } });
  check(un.ok === true, "MOB4: premiere saisie acceptee");
  const deux = appairer(WS, { code: r.code, appareil: { nom: "second" } });
  check(deux.ok === false, "MOB4: SECONDE saisie du meme code refusee");
  check(deux.raison === "code deja utilise", "MOB4: la raison est explicite");

  // code affiche mais jamais saisi : il perime
  const vieux = ouvrirAppairage(WS, { maintenant: Date.now() - 3 * 86_400_000 });
  check(
    codeValide(WS, { maintenant: Date.now() }) === false,
    "MOB4: un code vieux de 3 jours ne vaut plus rien"
  );
  const tard = appairer(WS, {
    code: vieux.code,
    appareil: { nom: "tardif" },
    maintenant: Date.now(),
  });
  check(tard.ok === false && tard.raison === "code expire", "MOB4: saisie tardive refusee");
}

// ---------- MOB5 : revocation depuis le bureau ----------
{
  const r = ouvrirAppairage(WS);
  const a = appairer(WS, { code: r.code, appareil: { nom: "a-revoquer" } });
  check(appareilAutorise(WS, a.jeton) !== null, "MOB5: appareil autorise");
  const cible = listerAppareils(WS).find((x) => x.nom === "a-revoquer");
  revoquer(WS, cible.id);
  check(appareilAutorise(WS, a.jeton) === null, "MOB5: apres revocation, le jeton ne vaut plus rien");
  const apres = listerAppareils(WS).find((x) => x.id === cible.id);
  check(apres.revoque === true, "MOB5: l'appareil reste VISIBLE, marque revoque");
  check(Boolean(apres.revoque_le), "MOB5: la date de revocation est tracee");
}

// ---------- Habillage separe de la logique ----------
{
  const pub = new URL("./src/mobile/public/", import.meta.url).pathname;
  check(fs.existsSync(path.join(pub, "style.css")), "HABILLAGE: une feuille de style unique");
  check(fs.existsSync(path.join(pub, "manifest.json")), "HABILLAGE: manifest pour l'ecran d'accueil");
  const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
  const script = html.slice(html.indexOf("<script"));
  check(
    !/style\s*=|\.style\.|#[0-9a-f]{6}|font-size|padding:/i.test(script),
    "HABILLAGE: AUCUNE regle de style dans le comportement - le rehabillage ne touchera pas la logique"
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(pub, "manifest.json"), "utf8"));
  check(manifest.display === "standalone", "HABILLAGE: affichage plein ecran (ressemble a une app)");
}

// ---------- MOB6 coquille servie, donnees toujours gardees ----------
{
  // La page doit s'afficher sur un telephone PAS ENCORE appaire (c'est elle
  // qui demande le code). Mais elle ne doit porter aucune donnee.
  const srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [{ slug: "p", name: "P" }],
    digest: () => ({ orders: [], blockers: [] }),
    etatAgents: () => [],
    // CANARI DISTINCTIF, et il l'est devenu le 31/07. Il valait "secret" -
    // un mot ordinaire du francais, que la coquille s'est mise a employer
    // legitimement en expliquant la rotation du jeton de la sentinelle. Le
    // controle rougissait alors sur du TEXTE D'INTERFACE au lieu d'une fuite
    // de donnee. Un canari doit etre un mot que personne n'ecrira par hasard :
    // sinon on finit par elargir le controle pour epargner sa propre phrase,
    // et on epargne du meme coup la fuite qui lui ressemble.
    apercuAsset: () => ({ mode: "text", text: "CANARI-DONNEE-DE-TRAVAIL" }),
  });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;

  const page = await fetch(`${base}/`);
  const html = await page.text();
  check(page.status === 200, "MOB6: la coquille est servie sans appairage");
  check(
    /class="/.test(html) && !/CANARI-DONNEE-DE-TRAVAIL/.test(html),
    "MOB6: la coquille ne transporte AUCUNE donnee de travail"
  );
  const css = await fetch(`${base}/style.css`);
  check(css.status === 200, "MOB6: la feuille de style est servie");

  // La garde de donnees reste entiere : sans jeton, rien ne sort.
  const projets = await fetch(`${base}/api/projets`);
  check(projets.status === 401, "MOB6: les donnees restent refusees sans appairage");
  const asset = await fetch(`${base}/api/asset?slug=p&chemin=/etc/passwd`);
  check(asset.status === 401, "MOB6: l'apercu d'asset est garde par l'appairage");

  // Aucun chemin construit depuis l'URL : la traversee n'a pas de prise.
  const traversee = await fetch(`${base}/../../../../etc/passwd`);
  check(
    traversee.status !== 200 || !/root:/.test(await traversee.text()),
    "MOB6: aucune traversee de repertoire possible sur la coquille"
  );
  await new Promise((r) => srv.close(r));
}

// ---------- MOB7 aucun controle mobile ne promet une action ----------
{
  // Defaut reel constate le 21/07 : le bouton "Relancer Roster" de l'ecran
  // 6d appelait rafraichir(). Le libelle promettait une relance que la vue
  // mobile ne peut PAS faire (elle n'a aucun pouvoir d'action en V1), sur
  // l'ecran dont c'est la seule raison d'etre. Interface qui ment.
  const pub = new URL("./src/mobile/public/", import.meta.url).pathname;
  const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
  const script = html.slice(html.indexOf("<script"));

  // L'invariant est "aucune ecriture sur les DONNEES DE TRAVAIL", et il ne
  // bouge pas. Une seule exception existe, et elle est nommee : l'appairage
  // (POST /api/appairage), qui n'ecrit QUE la liste d'appareils autorises -
  // c'est le serveur lui-meme qui le garantit, aucune autre route d'ecriture
  // n'existe cote serveur (MOB1). Ajoutee le 21/07 avec la saisie du code :
  // sans elle, l'ecran demandait un code sans offrir de le saisir.
  //
  // On ne relache donc PAS le test en supprimant la regle : on exige que
  // CHAQUE requete d'ecriture vise cette route precise. Une seconde ecriture,
  // vers n'importe quoi d'autre, ferait rougir ce vecteur.
  // MOB7-COHERENCE (reformule le 22/07 avec la livraison des quatre gestes).
  //
  // CE VECTEUR NE PROTEGE CONTRE RIEN, et il faut le lire ainsi.
  //
  // Un appelant hostile n'utilise pas cette page : il parle au serveur
  // directement. Une propriete portant sur les `fetch` du script client
  // decrit ce que NOTRE code fait, pas ce que le serveur accepte. La surface
  // d'ecriture est gardee cote serveur, par MOB-CLOTURE et MOB-AGIR, et par
  // eux seuls.
  //
  // Le danger serait de le livrer sous un vocabulaire de securite, a cote de
  // MOB-CLOTURE, dans la meme suite : il se lirait comme une seconde ligne de
  // defense qu'il n'est pas, et quelqu'un conclurait dans six mois que la
  // surface d'ecriture est verifiee des deux cotes - alors qu'un seul cote
  // peut la verifier. Une garantie dupliquee cote ecran rend son levier
  // aveugle.
  //
  // Ce qu'il attrape REELLEMENT, et qui vaut d'etre teste : une erreur de
  // DEV. Un ecran qui appelle une route supprimee, renommee, ou jamais
  // classee au manifeste. C'est le pendant client de "l'ecran manque, pas le
  // tuyau" - a l'autre bout.
  {
    const { EXPOSE } = await import("./src/mobile/expose.mjs");
    const classees = EXPOSE.map((e) => e.chemin);

    // On ne compte plus les `fetch` d'ecriture : la coquille concentre
    // desormais toute ecriture dans un emetteur unique, dont la CIBLE est un
    // parametre. Un detecteur qui cherche un litteral a cote du mot-cle
    // `method` ne voit alors plus rien - et il l'a prouve en declarant
    // l'emetteur orphelin.
    //
    // On mesure donc ce qui est reellement verifiable statiquement, et qui
    // couvre plus large : TOUT chemin /api/ que le script mentionne doit
    // exister au manifeste, lectures comprises. Un gabarit
    // (`/api/agent/${geste}`) est resolu par son prefixe.
    const mentions = [...new Set([...script.matchAll(/["'`](\/api\/[^"'`$\s?]*)/g)].map((m) => m[1]))];
    const orphelines = mentions.filter(
      (c) => !classees.some((k) => k === c || k.startsWith(c))
    );
    check(
      orphelines.length === 0,
      `MOB7-COHERENCE: chaque chemin /api/ mentionne par la coquille existe au manifeste ` +
        `(${mentions.length} mention(s), orpheline(s) : ${orphelines.join(", ") || "aucune"})`
    );
    // Une preuve portant sur zero element ne prouve rien : si le detecteur ne
    // voit plus aucune mention, c'est LUI qui a casse, pas le code qui s'est
    // purifie. Le seuil est nomme plutot que "> 0" - la coquille lit au moins
    // etat, projets, projet, agents, et ecrit vers appairage.
    check(
      mentions.length >= 5,
      `MOB7-COHERENCE: le detecteur voit encore les chemins de la coquille (${mentions.length}) - sinon il ne mesure plus rien`
    );
  }
  // Un controle qui parle de relance doit etre un LIEN (navigation vers la
  // sentinelle), jamais un <button> tenu par un gestionnaire local.
  /**
   * MOB7-PROMESSE, reformule le 31/07 - et la propriete ne bouge pas, c'est le
   * MONDE qui a bouge.
   *
   * L'assertion interdisait TOUT bouton portant "relanc", parce qu'a l'epoque
   * la vue mobile n'avait aucun pouvoir d'action : promettre une relance etait
   * forcement mentir. Depuis le 31/07 elle peut RELANCER UN CANAL - la route
   * existe, elle est branchee, et c'est le geste que Matteo a demande.
   *
   * Ce qui reste impossible, et le restera par construction, c'est de relancer
   * BERLIOZ depuis cette page : elle est servie PAR Berlioz. Un bouton qui le
   * promettrait mentirait sur l'ecran dont c'est justement la seule raison
   * d'etre.
   *
   * On interdit donc la PROMESSE IMPOSSIBLE, pas le mot. Elargir l'assertion a
   * "aucun bouton ne dit relancer" aurait interdit le geste legitime en meme
   * temps que le mensonge ; la retirer aurait laisse passer les deux.
   */
  const boutonsRelance = [...script.matchAll(/<button[^>]*>([^<]*[Rr]elanc[^<]*)</g)].map((m) =>
    m[1].trim()
  );
  check(
    !boutonsRelance.some((t) => /berlioz|roster/i.test(t)),
    `MOB7: aucun bouton ne promet de relancer BERLIOZ, ce que cette page ne peut pas faire (boutons trouves : ${
      boutonsRelance.join(" | ") || "aucun"
    })`
  );
  check(
    boutonsRelance.length > 0,
    `MOB7: et le detecteur voit bien les boutons de relance existants (${boutonsRelance.length}) - sinon il ne mesure plus rien`
  );
  /**
   * MOB7-RELANCE, reformule le 31/07 apres MESURE.
   *
   * L'assertion precedente exigeait qu'un LIEN "Relancer..." existe sur
   * l'ecran degrade. Elle etait verte, et ce qu'elle gardait ne marchait pas :
   * le lien pointait `<origine sentinelle>/` SANS le secret, et la sentinelle
   * repond 401 "secret requis" sur cette route (mesure du 31/07). Le controle
   * apparaissait donc exactement quand Berlioz tombait, et ouvrait une page
   * qui refuse. Un vert sur l'EXISTENCE d'un controle ne dit rien de son
   * ABOUTISSEMENT.
   *
   * La propriete gardee reste la meme - aucun controle ne promet ce que la vue
   * ne peut pas faire - mais elle porte desormais sur les deux moities du
   * chemin reel :
   *   1. l'ecran degrade ne propose plus de porte qui refuse ; il RENVOIE au
   *      lien de secours deja mis en favori, parce qu'a cet instant Berlioz
   *      est mort et ne peut plus rien donner ;
   *   2. le lien de secours, lui, est servi pendant que tout va bien, et c'est
   *      une NAVIGATION (<a href>), jamais un bouton tenu par un gestionnaire.
   */
  check(
    /mis en favori/i.test(script),
    "MOB7: l'ecran degrade renvoie au lien de secours au lieu d'une porte qui refuse"
  );
  check(
    /<a class="secours__url" href=/.test(script),
    "MOB7: le lien de secours est une NAVIGATION, pas une action locale"
  );
  // Et l'etat sert bien l'adresse de la sentinelle, sans son secret.
  // L'ORIGINE est desormais inscrite dans la COQUILLE au moment de la
  // servir (meta roster-sentinelle), puisque c'est elle qui interroge. Le
  // secret, lui, ne doit toujours JAMAIS en sortir.
  // On SERT reellement la page et on lit ce qui part sur le reseau : lire la
  // source du fichier ne prouverait rien de l'injection.
  const htmlServi = await (async () => {
    const srvT = creerServeurMobile({
      workspaceDir: WS,
      listerProjets: () => [],
      digest: () => ({}),
      etatAgents: () => [],
      sentinelleUrl: "http://192.168.1.20:7777/api/vivant?s=SECRET",
    });
    await new Promise((r) => srvT.listen(0, "127.0.0.1", r));
    const { port } = srvT.address();
    const t = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
    await new Promise((r) => srvT.close(r));
    return t;
  })();
  check(
    htmlServi.includes(String.raw`<meta name="roster-sentinelle" content="http://192.168.1.20:7777">`),
    "MOB7: la coquille porte l'ORIGINE de la sentinelle"
  );
  check(!htmlServi.includes("SECRET"), "MOB7: et jamais son secret");
  const etatServi = await etatSysteme({
    sentinelleUrl: "http://192.168.1.20:7777/api/vivant?s=SECRET",
  });
  check(
    !JSON.stringify(etatServi).includes("SECRET"),
    "MOB7: le secret de la sentinelle n'est JAMAIS expose a la vue mobile"
  );
}

// ---------- MOB8 : le CONTRAT d'etat matche aux DEUX bouts ----------
//
// Defaut du 23/07 : l'UI lisait `a.running` (inexistant), l'API emet `a.status`.
// Ce vecteur empeche la re-derive - il matche l'enum PRODUCTEUR (les valeurs
// que supervisor.mjs met dans status) au CONSOMMATEUR (etatAgent, le seul
// endroit du mobile qui interprete l'etat).
{
  const idx = fs.readFileSync(new URL("./src/mobile/public/index.html", import.meta.url), "utf8");

  // 1. Plus AUCUN `.running` cote mobile en CODE : le bug ne peut pas revenir
  //    en silence. On retire d'abord les commentaires - le JSDoc de etatAgent
  //    MENTIONNE `a.running` pour documenter le bug corrige, et cette mention
  //    est saine (elle empeche de le reintroduire par ignorance).
  const script = idx
    .slice(idx.indexOf("<script"))
    .replace(/\/\*[\s\S]*?\*\//g, "")   // blocs /* */ (dont les JSDoc)
    .replace(/(^|[^:])\/\/.*$/gm, "$1"); // lignes // (sans casser les URL http://)
  check(!/\.running\b/.test(script), "MOB8: l'UI mobile ne lit plus AUCUN champ `running` en code (contrat = status)");

  // 2. On evalue le VRAI etatAgent servi (pas une reimplementation) et on le
  //    confronte a chaque status que le PRODUCTEUR peut emettre.
  const m = script.match(/function etatAgent\(status\)\s*\{[\s\S]*?\n\}/);
  check(Boolean(m), "MOB8: etatAgent existe dans la coquille (contrat en un seul endroit)");
  // etatAgent s'indexe sur les constantes du contrat (STATUS.*). On l'evalue
  // avec STATUS injecte, exactement comme le navigateur qui importe le module -
  // on evalue le VRAI code servi, pas une reimplementation.
  // eslint-disable-next-line no-eval
  const fabrique = eval(`(function(STATUS){ return (${m[0].replace("function etatAgent", "function")}); })`);
  const etatAgent = fabrique(STATUS);

  // L'enum vient desormais de la SOURCE UNIQUE (le contrat), pas d'un grep des
  // litteraux du producteur : depuis le lot enum-status, supervisor.mjs importe
  // STATUS et n'a plus un seul litteral a greper. Le producteur, le mobile et ce
  // test lisent le MEME fichier - c'est ce qui rend le desaccord impossible.
  const enumProd = STATUS_VALUES;
  check(enumProd.length === 5, `MOB8: l'enum vient du contrat unique (${enumProd.join(", ")})`);

  // Chaque status producteur doit etre traite SAINEMENT - jamais un default
  // silencieux qui dirait "en marche" sur un arret ou l'inverse.
  const attendu = {
    starting: { enMarche: false, transitoire: true },
    idle: { enMarche: true, transitoire: false },
    working: { enMarche: true, transitoire: false },
    stopped: { enMarche: false, transitoire: false },
    error: { enMarche: false, transitoire: false },
  };
  for (const st of enumProd) {
    const e = etatAgent(st);
    check(
      e && e.enMarche === attendu[st].enMarche && e.transitoire === attendu[st].transitoire,
      `MOB8: status "${st}" -> enMarche=${e?.enMarche}, transitoire=${e?.transitoire} (attendu ${attendu[st].enMarche}/${attendu[st].transitoire})`
    );
  }

  // error NE COLLAPSE PAS dans stopped : libelle distinct (l'ecran ne cache
  // pas un plantage derriere "arrete", comme le bureau qui affiche "Erreur").
  check(
    etatAgent("error").libelle !== etatAgent("stopped").libelle,
    `MOB8: error a un libelle DISTINCT de stopped ("${etatAgent("error").libelle}" vs "${etatAgent("stopped").libelle}")`
  );

  // Un agent EN MARCHE propose "eteindre", un agent ARRETE propose "rallumer" -
  // le bouton ne ment plus sur ce qu'il declenche.
  check(etatAgent("idle").geste === "eteindre" && etatAgent("stopped").geste === "rallumer",
    "MOB8: le geste du bouton suit l'etat reel (idle->eteindre, stopped->rallumer)");

  // LE DEFAUT SILENCIEUX, prouve avec une valeur INCONNUE (deny-by-default du
  // mapping d'etat). Un status qu'aucun cas ne prevoit - un futur "zombie",
  // "paused" - ne doit PAS retomber sur "arrete"/"en marche" par defaut : ce
  // serait le mensonge silencieux qu'on vient de corriger, un cran plus loin.
  for (const inconnu of ["zombie", "paused", "", undefined]) {
    const e = etatAgent(inconnu);
    check(
      e && e.enMarche === false && !/^(arrêté|en marche)$/.test(e.libelle) && /inconnu/i.test(e.libelle),
      `MOB8: status inconnu "${inconnu}" -> "${e?.libelle}" (honnete, jamais "arrete"/"en marche" par defaut)`
    );
    check(e.geste === null, `MOB8: status inconnu "${inconnu}" n'offre AUCUN geste (on ne sait pas s'il tourne)`);
  }
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nVUE MOBILE : MOB1-MOB8 = PASS (a sec ; la cloture est portee par test-mobile-cloture.mjs)"
    : `\nVUE MOBILE : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
