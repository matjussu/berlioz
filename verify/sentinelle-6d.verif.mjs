// Vecteur 6d : "Roster est arrete, mais le poste repond".
//
// C'est l'ecran que la ligne 6d du registre decrit depuis deux jours et que
// personne n'avait jamais vu. Mesure du 22/07 : il etait INATTEIGNABLE par
// construction (le diagnostic passait par un serveur porte par Roster) et,
// pire, la page affirmait "le poste est eteint" alors que le poste
// repondait.
//
// Ce vecteur exerce la chaine reelle, sans rien simuler :
//   1. une vraie sentinelle ecoute sur 8791 ;
//   2. un vrai serveur mobile sert la coquille ;
//   3. le telephone charge la page, tout va bien ;
//   4. ROSTER MEURT - le port refuse pour de bon ;
//   5. la page interroge la sentinelle EN DIRECT et doit afficher 6d.
//
// Puis on eteint aussi la sentinelle et on exige 6c : "ni l'un ni l'autre ne
// repond". La difference entre 6c et 6d devient une MESURE et non une
// devinette - c'etait tout l'enjeu.
//
// Usage : node verify/sentinelle-6d.verif.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeCheck, launchPage, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

// Espace jetable pour la sentinelle : elle ne touchera pas celui de Matteo.
const DIR_SENT = fs.mkdtempSync(path.join(os.tmpdir(), "roster-sent-"));
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-6d-"));

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));

const portMobile = await freePort(4571);
// La sentinelle du vecteur tourne sur SON port, pas sur le 8791 du poste :
// une sentinelle est peut-etre deja installee ici (c'est meme le but du
// lot), et un vecteur qui lui marcherait dessus mesurerait autre chose que
// ce qu'il croit.
const portSent = await freePort(4671);
let sentinelle;
let srv;
let s;

const refuse = (port) =>
  new Promise((resolve) => {
    const sock = net.connect({ host: "127.0.0.1", port });
    sock.on("connect", () => {
      sock.destroy();
      resolve(false);
    });
    sock.on("error", () => resolve(true));
  });

try {
  // ---------- la sentinelle, sur SON port fixe (celui que la coquille interroge)
  fs.writeFileSync(
    path.join(DIR_SENT, "config.json"),
    JSON.stringify({ argv: ["true"], cwd: DIR_SENT, port: portSent, observer_seulement: true }) + "\n"
  );
  sentinelle = spawn("node", [path.join(RACINE, "sentinelle/sentinel.mjs")], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, SENTINEL_DIR: DIR_SENT },
  });
  await new Promise((r) => {
    const t = setTimeout(r, 6000);
    sentinelle.stdout.on("data", (d) => {
      if (String(d).includes("sentinelle")) {
        clearTimeout(t);
        r();
      }
    });
  });

  // La porte de vivacite doit repondre SANS secret : c'est la condition pour
  // qu'un telephone puisse s'en servir.
  const vivant = await fetch(`http://127.0.0.1:${portSent}/api/vivant`).then((r) => r.json());
  check(
    vivant.roster === "arrete",
    `S1: la sentinelle repond sans secret et dit que Roster est arrete (${vivant.roster})`
  );

  // ---------- le serveur mobile, comme en vrai
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [],
    digest: () => ({}),
    etatAgents: () => [],
    sentinelleUrl: `http://127.0.0.1:${portSent}/api/vivant`,
  });
  await new Promise((r) => srv.listen(portMobile, "127.0.0.1", r));

  s = await launchPage({ device: "mobile" });
  await s.page.goto(`http://127.0.0.1:${portMobile}`, { waitUntil: "networkidle" });
  // L'adresse de la sentinelle doit AVOIR ETE inscrite dans la page : sans
  // elle, la coquille retomberait sur le port conventionnel et ce vecteur
  // interrogerait la sentinelle du poste au lieu de la sienne.
  const meta = await s.page.getAttribute('meta[name="roster-sentinelle"]', "content");
  check(
    meta === `http://127.0.0.1:${portSent}`,
    `S2: la page porte l'adresse de SA sentinelle (${meta})`
  );
  const avant = await s.page.evaluate(() => document.body.innerText);
  check(
    !/Berlioz ne répond pas|hors ligne/i.test(avant),
    "S2: Roster vivant -> aucun ecran degrade (l'instrument part du bon etat)"
  );

  // ---------- L'EVENEMENT : Roster meurt, la sentinelle reste
  await new Promise((r) => srv.close(r));
  srv = null;
  check(await refuse(portMobile), "S3: le port de Berlioz REFUSE (condition reelle, mesuree)");
  check(!(await refuse(portSent)), "S3: la sentinelle, elle, repond toujours");

  await s.page.waitForFunction(
    () => /Berlioz ne répond pas|hors ligne|Impossible de joindre/i.test(document.body.innerText),
    null,
    { timeout: 30000 }
  );
  const ecran6d = await s.page.evaluate(() => document.body.innerText);

  check(
    /Berlioz ne répond pas/.test(ecran6d),
    "S4 (6d): l'ecran dit que ROSTER ne repond pas - pas que le poste est eteint"
  );
  check(
    /le poste répond/i.test(ecran6d),
    "S4 (6d): il affirme que le poste REPOND, ce qui est vrai et mesure"
  );
  check(
    !/le poste est éteint ou injoignable/i.test(ecran6d),
    "S4 (6d): il n'affirme plus le contraire (le mensonge du 22/07)"
  );
  /**
   * S4-RENVOI, reformule le 31/07 apres MESURE.
   *
   * Ce controle exigeait qu'un lien `a.bouton` soit offert ici. Il etait vert,
   * et ce qu'il gardait ne fonctionnait pas : le lien pointait
   * `<origine sentinelle>/` SANS le secret, et la sentinelle repond 401
   * "secret requis" sur cette route. Mesure du 31/07 :
   *   GET http://127.0.0.1:8791/           -> 401
   *   GET http://127.0.0.1:8791/api/vivant -> 200
   * Le controle apparaissait donc exactement quand Berlioz tombait, et ouvrait
   * une page qui refuse. Compter un lien ne mesure pas ou il mene.
   *
   * Et il ne peut pas etre repare ICI : cet ecran s'affiche quand Berlioz est
   * mort, or c'est Berlioz qui detient le secret. La seule chose vraie a dire
   * a cet instant est ou le lien se trouve DEJA. Le geste utile a donc ete
   * deplace la ou il est possible - l'ecran des agents, pendant que tout
   * repond (`/api/sentinelle/lien`, vecteur mobile-refonte, controles R1-R3).
   */
  check(
    /favori/i.test(ecran6d),
    "S4 (6d): l'ecran renvoie au lien de secours deja mis en favori"
  );
  check(
    (await s.page.locator("a.bouton").count()) === 0,
    "S4 (6d): et il n'offre plus de porte qui refuse (le lien nu repondait 401)"
  );
  await s.page.screenshot({ path: "verify/captures/6d-roster-arrete.png" });

  // ---------- 6c : on eteint AUSSI la sentinelle
  sentinelle.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 1500));
  check(await refuse(portSent), "S5: la sentinelle ne repond plus non plus");
  await s.page.click("#reverifier").catch(() => {});
  await s.page.waitForFunction(
    () => /éteint ou injoignable/i.test(document.body.innerText),
    null,
    { timeout: 30000 }
  );
  const ecran6c = await s.page.evaluate(() => document.body.innerText);
  check(
    /Ni Berlioz ni la sentinelle ne répondent/i.test(ecran6c),
    "S5 (6c): l'ecran distingue ce cas-ci du precedent, et dit ce qu'il a constate"
  );
  await s.page.screenshot({ path: "verify/captures/6c-poste-eteint.png" });

  const parasites = s.consoleErrors.filter(
    (e) => !/ERR_CONNECTION_REFUSED|Failed to fetch|load resource|CORS/i.test(e)
  );
  check(parasites.length === 0, `S6: aucune erreur console inattendue (${parasites.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) await new Promise((r) => srv.close(r));
  if (sentinelle) sentinelle.kill("SIGKILL");
  fs.rmSync(DIR_SENT, { recursive: true, force: true });
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
