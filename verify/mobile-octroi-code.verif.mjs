// Vecteur OCTROI DU DROIT D'AGIR PAR CODE DE SENTINELLE.
//
// Arbitrage Matteo du 31/07 a 14h42, option B. Le droit d'AGIR ne s'accordait
// que depuis l'interface bureau, laquelle ne peut pas s'ouvrir sans ecran : sur
// une installation comme la sienne, le second niveau etait inatteignable par
// tout chemin.
//
// LA FORME RETENUE, ET SA RAISON. Le second niveau ne peut pas s'accorder par
// une route du MEME systeme de jetons - classee action elle exige deja ce
// qu'elle accorde, classee lecture tout appareil appaire se l'accorderait. Il
// fallait une SECONDE asymetrie, d'une autre nature. La sentinelle en porte
// deja une : la possession de son secret, hors du systeme de jetons du mobile.
// L'autorite existait, elle etait mal cablee.
//
// CE QUE CE VECTEUR EXIGE, et les deux derniers points sont ceux que Jarvis a
// poses comme conditions :
//   C1  un appareil appaire NE PEUT PAS agir avant l'echange (sinon la route
//       aurait annule le second niveau au lieu de le servir) ;
//   C2  le code emis par la sentinelle l'accorde ;
//   C3  le MEME code, rejoue, est REFUSE - usage unique ;
//   C4  un code EXPIRE est refuse ;
//   C5  un code invente est refuse ;
//   C6  la sentinelle n'ecrit rien dans le workspace de Berlioz.
//
// Usage : node verify/mobile-octroi-code.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeCheck, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

// SENTINEL_DIR pose AVANT l'import : le module lit son dossier au chargement.
const SENT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-octroi-sent-"));
process.env.SENTINEL_DIR = SENT_DIR;
const S = await import(path.join(RACINE, "sentinelle/sentinel.mjs"));

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ouvrirAppairage, appairer, appareilAutorise, accorderAgir, appareilPeutAgir } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-octroi-ws-"));
ensureProject(WS, "atelier", { name: "Atelier" });

/**
 * L'ECHANGE : LA MEME FONCTION QUE LA PRODUCTION, pas une copie.
 *
 * Un premier jet de ce vecteur RECOPIAIT la mecanique, parce que le
 * superviseur ne s'importe pas depuis un test (il ouvre des canaux et attend
 * stdin). Il aurait alors mesure sa propre copie - la doublure aurait porte la
 * garantie, et une inversion de condition cote production serait restee verte.
 * La mecanique a donc ete sortie dans `sidecar/src/mobile/octroi.mjs`, et les
 * deux appelants passent par elle.
 */
const { reclamerAgirAvecCode } = await import(path.join(RACINE, "sidecar/src/mobile/octroi.mjs"));
const reclamerAgir = ({ code, jeton }) =>
  reclamerAgirAvecCode(WS, { code, jeton, dirSentinelle: SENT_DIR });

const port = await freePort(4691);
const srv = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => listProjects(WS),
  digest: (slug) => buildDigest(WS, slug, { withGit: false }),
  etatAgents: () => [],
  eteindreAgent: (slug) => ({ slug }),
  reclamerAgir,
  sentinelleUrl: null,
});
try {
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;
  const { code: codeAppairage } = ouvrirAppairage(WS);
  const app = appairer(WS, { code: codeAppairage, appareil: { nom: "telephone de vecteur" } });

  const reclamer = (code) =>
    fetch(`${BASE}/api/agir/reclamer`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-roster-appareil": app.jeton },
      body: JSON.stringify({ code }),
    }).then(async (r) => ({ statut: r.status, corps: await r.json() }));

  // ---------- C1 : APPAIRE NE VEUT PAS DIRE AUTORISE A AGIR ----------
  check(!appareilPeutAgir(WS, app.jeton), "C1: un appareil appaire ne peut PAS agir (le second niveau tient)");
  const gesteAvant = await fetch(`${BASE}/api/agent/eteindre`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-roster-appareil": app.jeton },
    body: JSON.stringify({ agent: "x" }),
  });
  check(gesteAvant.status === 403, `C1: et un geste lui est refuse (${gesteAvant.status})`);

  // ---------- C5 : un code invente est refuse ----------
  const invente = await reclamer("AGIR-ZZZZ-ZZZZ");
  check(
    invente.statut === 403 && /aucun code|invalide/i.test(invente.corps.raison ?? ""),
    `C5: sans code emis, une invention est refusee (${invente.statut} ${invente.corps.raison})`
  );

  // ---------- C2 : LE CODE DE LA SENTINELLE ACCORDE ----------
  const emis = S.ouvrirCodeAgir();
  check(/^AGIR-/.test(emis.code), `C2: le code est prefixe AGIR- (vocabulaire distinct de l'appairage) : ${emis.code}`);
  const faux = await reclamer("AGIR-AAAA-BBBB");
  check(faux.statut === 403, `C5: un code qui n'est pas celui emis est refuse (${faux.corps.raison})`);

  const ok = await reclamer(emis.code);
  check(ok.statut === 200 && ok.corps.ok === true, `C2: le bon code accorde le droit d'agir (${JSON.stringify(ok.corps)})`);
  check(Boolean(appareilPeutAgir(WS, app.jeton)), "C2: et l'appareil peut desormais AGIR - effet reel, pas un message");
  const gesteApres = await fetch(`${BASE}/api/agent/eteindre`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-roster-appareil": app.jeton },
    body: JSON.stringify({ agent: "x" }),
  });
  check(gesteApres.status === 200, `C2: le geste qui etait refuse passe maintenant (${gesteApres.status})`);

  // ---------- C3 : USAGE UNIQUE ----------
  const rejeu = await reclamer(emis.code);
  check(
    rejeu.statut === 403 && /deja utilise/i.test(rejeu.corps.raison ?? ""),
    `C3: le MEME code rejoue est REFUSE - un code a usage unique qui resservirait serait un etat qui survit a son evenement (${rejeu.corps.raison})`
  );

  // ---------- C4 : EXPIRATION ----------
  const perime = S.ouvrirCodeAgir({ maintenant: Date.now() - 10 * 60_000 });
  check(
    S.codeAgirEnCours() === null,
    "C4: la sentinelle ne rend plus un code expire (elle ne l'affiche pas)"
  );
  const rExpire = await reclamer(perime.code);
  check(
    rExpire.statut === 403 && /expire/i.test(rExpire.corps.raison ?? ""),
    `C4: et Berlioz le REFUSE, en nommant l'expiration (${rExpire.corps.raison})`
  );

  // ---------- C6 : LA SENTINELLE N'ECRIT RIEN CHEZ BERLIOZ ----------
  const chezElle = fs.readdirSync(SENT_DIR).sort();
  check(
    chezElle.includes("code-agir.json"),
    `C6: elle ecrit le code dans SON dossier (${chezElle.join(", ")})`
  );
  const chezLui = fs.readdirSync(path.join(WS, "services", "mobile")).sort();
  check(
    chezLui.includes("codes-agir.json") && chezLui.includes("appareils.json"),
    `C6: et c'est BERLIOZ qui tient la consommation et les appareils (${chezLui.join(", ")})`
  );
  const empreinteVisible = fs
    .readFileSync(path.join(WS, "services", "mobile", "codes-agir.json"), "utf8")
    .includes(emis.code);
  check(
    !empreinteVisible,
    "C6: le registre de consommation garde une EMPREINTE, pas le code en clair"
  );
} finally {
  await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(SENT_DIR, { recursive: true, force: true });
}

done();
