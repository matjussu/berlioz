// Vecteur REPLI HONNETE - ce que le telephone dit quand Roster se tait.
//
// Mesure du 22/07 (docs/NON-VERIFIE.md, ligne 6d) : Roster arrete, poste
// ALLUME, et la page affirmait "le poste est eteint ou injoignable". Une
// affirmation fausse sur le monde, sur l'ecran dont la seule raison d'etre
// est justement de distinguer ces deux cas. La cause : le repli du client
// concluait `poste-eteint` des que l'appel echouait.
//
// Ce vecteur exerce la CONDITION REELLE et rien d'autre : un vrai serveur
// mobile, une vraie page chargee, puis le serveur meurt et le port refuse
// pour de bon. Aucun mock de fetch, aucun stub d'etat - c'est precisement
// l'environnement qui desactivait le chemin qui a masque le defaut, et la
// meme erreur ne sera pas refaite ici.
//
// DEPUIS LE LOT 3, ce vecteur couvre le cas RESIDUEL : la sentinelle repond
// et affirme que Roster tourne, alors que cette page ne le joint pas. On ne
// peut alors rien conclure - ni "arrete" ni "poste eteint" - donc l'ecran
// dit exactement ca et propose de reessayer. Les deux autres etats (6c et
// 6d) sont devenus des MESURES et vivent dans verify/sentinelle-6d.verif.mjs.
//
// Usage : node verify/repli-injoignable.verif.mjs [--racine=<repo>]
// L'option --racine sert au REJEU sur le commit fautif : on pointe le meme
// scenario vers une version anterieure du code et on exige qu'il ROUGISSE.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeCheck, launchPage, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const arg = process.argv.find((a) => a.startsWith("--racine="));
const RACINE = arg ? path.resolve(arg.slice("--racine=".length)) : path.join(ICI, "..");

const { check, done } = makeCheck();
console.log(`racine testee : ${RACINE}\n`);

// Le serveur est importe DEPUIS la racine testee : sa coquille statique est
// resolue par rapport a son propre fichier, donc pointer une autre racine
// sert la page de cette racine-la. C'est ce qui rend le rejeu possible.
const { creerServeurMobile } = await import(
  path.join(RACINE, "sidecar/src/mobile/server.mjs")
);

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-repli-"));
const port = await freePort(4471);
// Sentinelle STUB, qui affirme que Roster tourne. C'est le seul cas ou
// "injoignable" subsiste depuis le lot 3 : le poste dit que Roster est
// debout, et pourtant cette page ne le joint pas. On ne peut alors rien
// conclure d'autre que "reessayez" - et surtout pas "le poste est eteint".
//
// Elle tourne sur SON port : une vraie sentinelle est peut-etre installee
// sur ce poste, et un vecteur qui l'interrogerait mesurerait autre chose.
const portSent = await freePort(4771);
const stub = http.createServer((req, res) => {
  res.writeHead(200, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
  });
  res.end(JSON.stringify({ roster: "en-marche", depuis: null }));
});
await new Promise((r) => stub.listen(portSent, "127.0.0.1", r));
let s;
let srv;

/** Le port refuse-t-il vraiment la connexion ? (mesure, pas supposition) */
const portRefuse = () =>
  new Promise((resolve) => {
    const sock = net.connect({ host: "127.0.0.1", port });
    sock.on("connect", () => {
      sock.destroy();
      resolve(false);
    });
    sock.on("error", () => resolve(true));
  });

try {
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [],
    digest: () => ({}),
    etatAgents: () => [],
    sentinelleUrl: `http://127.0.0.1:${portSent}/api/vivant`,
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const base = `http://127.0.0.1:${port}`;

  s = await launchPage({ device: "mobile" });

  // ---------- S0 : l'instrument doit etre VERT avant l'evenement ----------
  // Sans ce controle, une page cassee des le depart afficherait l'ecran
  // degrade pour une toute autre raison et le vecteur passerait au vert en
  // ne prouvant rien. Une preuve qui ne sait pas distinguer l'avant de
  // l'apres ne prouve rien.
  await s.page.goto(base, { waitUntil: "networkidle" });
  // innerText, PAS textContent : textContent ramene aussi le source du
  // <script> de la page, dans lequel les mots "eteint" et "hors ligne"
  // figurent en clair. Un premier jet du vecteur a rougi la-dessus - il
  // lisait le code au lieu de lire l'ecran.
  const avant = await s.page.evaluate(() => document.body.innerText);
  check(
    !/Impossible de joindre Berlioz|hors ligne|éteint/i.test(avant),
    "S0: serveur VIVANT -> aucun ecran degrade (l'instrument part du bon etat)"
  );
  check(avant.trim().length > 0, "S0: la page a bien rendu quelque chose");

  // ---------- L'EVENEMENT : le serveur meurt pour de bon ----------
  await new Promise((r) => srv.close(r));
  srv = null;
  check(await portRefuse(), "S1: le port REFUSE la connexion (condition reelle, mesuree)");

  // ---------- S2 : la page se rattrape toute seule ----------
  // On ne force rien : c'est le rafraichissement periodique de la page qui
  // declenche l'appel qui echoue. Le vrai chemin, pas un raccourci de test.
  await s.page.waitForFunction(
    () => /Impossible de joindre Berlioz|hors ligne|éteint/i.test(document.body.innerText),
    null,
    { timeout: 30000 }
  );
  const apres = await s.page.evaluate(() => document.body.innerText);

  check(
    /Impossible de joindre Berlioz/.test(apres),
    "S2: l'ecran nomme ce qu'il constate - Berlioz ne repond plus"
  );
  // On cible l'AFFIRMATION, pas le mot. Le nouveau message contient lui aussi
  // "le poste est éteint" - dans "impossible de dire si le poste est éteint
  // OU si Roster seul s'est arrêté", qui est exactement l'inverse d'une
  // affirmation. Un premier jet du vecteur rougissait dessus : la regle de
  // correspondance ne distinguait pas dire de mentionner.
  //
  // Le rejeu a aussi corrige une SECONDE naivete. J'avais ajoute un controle
  // sur la phrase "le poste est éteint ou injoignable" : il est reste VERT
  // sur le code fautif. Capture de l'ecran fautif, mot pour mot :
  //   "Vos agents sont hors ligne\nVérifier à nouveau"
  // Le repli ne posait AUCUN message (l'objet du catch n'en portait pas) :
  // le mensonge tenait entierement dans le TITRE. Un controle qui ne peut
  // pas rougir sur le vecteur qu'il pretend couvrir gonfle le compte de
  // verts sans rien prouver - il a donc ete retire plutot que garde pour
  // faire nombre. La phrase serveur, elle, releve d'un autre vecteur.
  check(
    !/Vos agents sont hors ligne/i.test(apres),
    "S2: le titre n'affirme plus que les agents sont hors ligne (le mensonge du 22/07)"
  );
  check(
    /vient de redémarrer|Réessayez/i.test(apres),
    "S2: il dit ce qu'il sait - le poste affirme Berlioz debout, la page ne le joint pas"
  );
  check(
    !/le poste est éteint ou injoignable/i.test(apres),
    "S2: et il n'affirme surtout pas que le poste est eteint"
  );
  check(
    (await s.page.locator("#reverifier").count()) === 1,
    "S2: un geste de sortie existe - Verifier a nouveau"
  );
  check(
    (await s.page.locator(".etat-plein__voyant--inconnu").count()) === 1,
    "S2: le voyant distingue visuellement l'indetermine des deux autres etats"
  );

  // "0 erreur console" serait ici un critere FAUX : le serveur est mort, le
  // navigateur DOIT signaler un refus de connexion. Ce qu'on exige, c'est
  // qu'il n'y ait rien d'AUTRE - pas d'exception non rattrapee derriere.
  const parasites = s.consoleErrors.filter((e) => !/ERR_CONNECTION_REFUSED|Failed to fetch|load resource/i.test(e));
  check(parasites.length === 0, `S3: aucune erreur console autre que le refus de connexion (${parasites.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) await new Promise((r) => srv.close(r));
  await new Promise((r) => stub.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
