// Vecteur CABLAGE DE PRODUCTION de la vue mobile.
//
// LE TROU QU'IL FERME. Les vecteurs mobiles existants (mobile-projets-ui,
// mobile-aucun-projet-ui) appellent `creerServeurMobile` eux-memes, en lui
// passant un workspace qu'ils viennent de fabriquer par mkdtempSync. Ils
// prouvent donc que la page rend le workspace QU'ON LUI DONNE. Ils ne disent
// rien de QUEL workspace la production lui donne - et c'est exactement la que
// se tenait le defaut constate par Matteo le 31/07 a 09h48 : un telephone qui
// annonce "aucun projet" pendant que la machine en porte plusieurs.
//
// Un cinquieme vecteur sur un workspace temporaire aurait reproduit ce trou a
// l'identique, en plus joli. Celui-ci prend donc le chemin inverse : il ne
// monte RIEN lui-meme. Il lance le VRAI superviseur (`sidecar/src/supervisor.mjs`)
// comme un processus, lui parle par son protocole JSON-lines, et lui demande
// `mobile.start`. Tout ce qui designe le workspace, cable `listerProjets` et
// choisit l'hote est donc execute par le code de production, pas par le
// vecteur.
//
// CE QUI EST SOUS TEST, PRECISEMENT : `supervisor.mjs:76`
//   const WORKSPACE = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
// C'est la branche par DEFAUT qu'on exerce - celle qui tourne chez Matteo.
// Le vecteur ne pose donc PAS ROSTER_WORKSPACE : il deplace HOME. Ce faisant
// il mesure aussi, au lieu de le supposer, que `os.homedir()` suit bien $HOME
// sur cette plateforme (controle C1) - une hypothese sur laquelle tout le
// reste du vecteur repose.
//
// POURQUOI IL NE TOUCHE PAS AU VRAI ~/AgentDesk. Un appairage ECRIT la liste
// des appareils autorises. Exercer la production sur le workspace reel
// ajouterait un telephone fantome a l'installation de Matteo. Un harnais ne
// modifie pas l'etat de l'utilisateur : on deplace HOME, la production s'y
// installe entierement, et le disque reel n'est jamais touche.
//
// Usage : node verify/mobile-cablage-production.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { launchPage, makeCheck, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const { ensureProject } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));

/**
 * Un superviseur REEL, avec son propre HOME, pilote par son protocole.
 *
 * On ne lui passe pas ROSTER_WORKSPACE : c'est justement la designation par
 * defaut qu'on veut voir a l'oeuvre.
 */
function lancerSuperviseur(homeDir) {
  const env = { ...process.env, HOME: homeDir };
  delete env.ROSTER_WORKSPACE;
  const sup = spawn("node", [path.join(RACINE, "sidecar/src/supervisor.mjs")], {
    cwd: RACINE,
    stdio: ["pipe", "pipe", "pipe"],
    env,
  });
  const attentes = new Map();
  let id = 0;
  let tampon = "";
  sup.stdout.on("data", (d) => {
    tampon += String(d);
    let i;
    while ((i = tampon.indexOf("\n")) >= 0) {
      const ligne = tampon.slice(0, i).trim();
      tampon = tampon.slice(i + 1);
      if (!ligne) continue;
      let msg;
      try {
        msg = JSON.parse(ligne);
      } catch {
        continue; // evenement non-JSON : ignore, ce n'est pas notre canal
      }
      const a = attentes.get(msg.id);
      if (a) {
        attentes.delete(msg.id);
        msg.ok ? a.resoudre(msg.result) : a.rejeter(new Error(msg.error?.message ?? "erreur"));
      }
    }
  });
  const appeler = (method, params = {}) =>
    new Promise((resoudre, rejeter) => {
      const n = ++id;
      attentes.set(n, { resoudre, rejeter });
      sup.stdin.write(JSON.stringify({ id: n, method, params }) + "\n");
      setTimeout(() => {
        if (attentes.delete(n)) rejeter(new Error(`timeout sur ${method}`));
      }, 30_000);
    });
  return { sup, appeler, arreter: () => sup.kill("SIGTERM") };
}

/** Appairage par la VRAIE route HTTP, celle que la page emploie. */
async function appairerParHttp(base, code) {
  const r = await fetch(`${base}/api/appairage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, nom: "telephone de vecteur" }),
  });
  return r.json();
}

const HOME_PLEIN = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-home-plein-"));
const HOME_VIDE = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-home-vide-"));

// La machine PORTE des projets. On les depose la ou la production ira les
// chercher toute seule - sous $HOME/AgentDesk - et nulle part ailleurs.
ensureProject(path.join(HOME_PLEIN, "AgentDesk"), "atelier-du-son", { name: "Atelier du son" });
ensureProject(path.join(HOME_PLEIN, "AgentDesk"), "cartes-postales", { name: "Cartes postales" });
// Le temoin de contraste : un projet qui existe sur le disque mais HORS du
// chemin designe. Il ne doit jamais apparaitre. Sans lui, "la page montre les
// deux projets" pourrait etre vrai par accident (une page qui listerait tout
// ce qu'elle trouve passerait aussi).
ensureProject(path.join(HOME_PLEIN, "PasLeWorkspace"), "hors-champ", { name: "Hors champ" });

// Le second poste ne porte AUCUN projet : son $HOME/AgentDesk est vide.
fs.mkdirSync(path.join(HOME_VIDE, "AgentDesk", "projects"), { recursive: true });

let plein = null;
let vide = null;
let s = null;
try {
  // ======================= PHASE 1 : LA MACHINE PORTE DES PROJETS ==========
  plein = lancerSuperviseur(HOME_PLEIN);
  const portPlein = await freePort(4611);
  const etat = await plein.appeler("mobile.start", { port: portPlein, host: "127.0.0.1" });
  check(etat?.ecoute === true, `P0: le superviseur reel a monte l'ecoute mobile (ecoute=${etat?.ecoute})`);
  const BASE = `http://127.0.0.1:${portPlein}`;

  // ---------- C1 : la DESIGNATION a bien resolu sous le HOME donne ----------
  // Ce controle n'est pas decoratif : tout le vecteur repose sur l'hypothese
  // que `os.homedir()` suit $HOME. On la MESURE, par l'effet - le superviseur
  // ecrit la conf mobile dans SON workspace, et on regarde ou elle atterrit.
  const confAttendue = path.join(HOME_PLEIN, "AgentDesk", "mobile.json");
  check(
    fs.existsSync(confAttendue),
    `C1: la production a designe $HOME/AgentDesk (mobile.json attendu en ${confAttendue})`
  );

  // ---------- P1 : la garde tient, meme sur le cablage reel ----------
  const sans = await fetch(`${BASE}/api/projets`);
  check(sans.status === 401, `P1: sans appairage, les donnees repondent 401 (recu ${sans.status})`);

  // ---------- P2 : appairage par le chemin de production ----------
  const { code } = await plein.appeler("mobile.appairage.ouvrir");
  check(Boolean(code), "P2: le superviseur reel emet un code d'appairage");
  const rep = await appairerParHttp(BASE, code);
  check(rep?.ok === true, `P2: l'appairage aboutit par la vraie route HTTP (${rep?.raison ?? "ok"})`);

  // ---------- P3 : LE CONTROLE QUI PORTE LE LOT ----------
  // La page voit les projets QUE LA MACHINE CONTIENT, sans que le vecteur
  // n'ait designe le workspace nulle part.
  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: rep.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });
  const vus = await s.page
    .waitForFunction(
      () => {
        const t = document.body.innerText;
        return t.includes("Atelier du son") && t.includes("Cartes postales");
      },
      { timeout: 20_000 }
    )
    .then(() => true)
    .catch(() => false);
  const ecran = await s.page.evaluate(() => document.body.innerText);
  check(
    vus,
    "P3: la page voit les projets que LA MACHINE porte, par le cablage de production seul"
  );
  check(
    !ecran.includes("Aucun projet"),
    "P3: et elle n'annonce pas un vide (le defaut du 31/07 ne se reproduit pas)"
  );
  check(
    !ecran.includes("Hors champ"),
    "P3: un projet hors du chemin designe n'apparait PAS (la page suit la designation, pas le disque)"
  );
  await s.page.screenshot({ path: "verify/captures/mobile-cablage-production.png" });
  check(s.consoleErrors.length === 0, `P3: 0 erreur console (${s.consoleErrors.join(" | ")})`);
  await s.close();
  s = null;

  // ======================= PHASE 2 : LE CONTROLE DE CONTRASTE =============
  // Meme cablage de production, machine SANS projet. L'ecran vide doit
  // apparaitre - et surtout, le controle P3 doit etre capable de rougir : si
  // la page affichait "Atelier du son" ici aussi, elle le tiendrait d'ailleurs
  // que du workspace, et P3 ne prouverait rien.
  vide = lancerSuperviseur(HOME_VIDE);
  const portVide = await freePort(4613);
  await vide.appeler("mobile.start", { port: portVide, host: "127.0.0.1" });
  const BASE_VIDE = `http://127.0.0.1:${portVide}`;
  const { code: code2 } = await vide.appeler("mobile.appairage.ouvrir");
  const rep2 = await appairerParHttp(BASE_VIDE, code2);
  check(rep2?.ok === true, "P4: appairage du second poste (celui qui ne porte rien)");

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: rep2.jeton } });
  await s.page.goto(BASE_VIDE, { waitUntil: "networkidle" });
  const videAffiche = await s.page
    .waitForFunction(() => document.body.innerText.includes("Aucun projet"), { timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
  const ecran2 = await s.page.evaluate(() => document.body.innerText);
  check(videAffiche, "P4: une machine sans projet affiche bien l'etat vide");
  check(
    !ecran2.includes("Atelier du son") && !ecran2.includes("Cartes postales"),
    "P4: et les projets de l'AUTRE poste n'y apparaissent pas - P3 sait donc rougir"
  );
  await s.close();
  s = null;

  // ======================= PHASE 3 : UN REFUS N'EST PAS UN VIDE ===========
  // LE DEFAUT DU 31/07, REJOUE. Le telephone de Matteo affichait "Aucun projet
  // configuré sur cette machine" pendant que la machine en portait. Le
  // mecanisme : `api()` rendait le corps JSON QUEL QUE SOIT le statut, donc un
  // 401 arrivait au rendu comme un objet non-tableau, et l'ecran des projets
  // concluait au vide. Un refus s'affichait comme une absence.
  //
  // On le rejoue sur le cablage reel : appareil appaire, projets bien
  // presents, puis le jeton est REVOQUE par le verbe du moteur. La page doit
  // dire qu'elle n'est plus autorisee. Si elle annonce un vide, c'est le
  // defaut du 31/07, et ce controle est ce qui le fait rougir.
  const { listerAppareils, revoquer } = await import(
    path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
  );
  const WS_PLEIN = path.join(HOME_PLEIN, "AgentDesk");
  const appareils = listerAppareils(WS_PLEIN);
  check(appareils.length === 1, `P5: un appareil appaire avant revocation (${appareils.length})`);
  revoquer(WS_PLEIN, appareils[0].id);

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: rep.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });
  const ditRefus = await s.page
    .waitForFunction(() => /n'est plus autorisé|non appairé/i.test(document.body.innerText), {
      timeout: 20_000,
    })
    .then(() => true)
    .catch(() => false);
  const ecran3 = await s.page.evaluate(() => document.body.innerText);
  check(ditRefus, "P5: jeton revoque -> la page DIT que l'appareil n'est plus autorise");
  check(
    !ecran3.includes("Aucun projet"),
    "P5: et elle n'annonce PAS un vide - un refus n'est pas une absence (defaut du 31/07)"
  );
} finally {
  if (s) await s.close();
  if (plein) plein.arreter();
  if (vide) vide.arreter();
  fs.rmSync(HOME_PLEIN, { recursive: true, force: true });
  fs.rmSync(HOME_VIDE, { recursive: true, force: true });
}

done();
