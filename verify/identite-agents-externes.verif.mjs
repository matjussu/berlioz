// L'IDENTITE D'UN AGENT NON HEBERGE - vecteur du lot 4.0bis.
//
// CE QU'IL JUGE. Un agent qui n'est pas heberge par Berlioz peut poser un
// arbitrage, et **seulement lui** : l'identite vient du secret verifie, jamais
// de la charge utile. C'est ce qui donne un habitant au chantier 4.0 - jusqu'a
// aujourd'hui `poses` valait 0 parce que le seul chemin d'emission passait par
// le canal IPC d'un agent heberge, et il n'en existe aucun.
//
// POURQUOI UN SECRET, ET PAS UN MECANISME DE TRANSPORT. Mesure du 03/08 : les
// trois processus - les deux agents et le superviseur - partagent l'UID 1000.
// Ni les permissions de fichier ni un identifiant de pair sur socket ne
// distinguent deux processus du meme utilisateur. Le canal IPC, lui, prouve une
// identite par FILIATION - le superviseur a cree ce process - et un agent qui
// tourne dans son propre terminal ne l'a pas.
//
// LA FALSIFICATION PORTE SUR L'IDENTITE, et sur rien d'autre. Trois leviers,
// trois facons de la perdre :
//   sans secret            -> refuse (pas de levier : c'est le cas nominal du refus)
//   identite-agent-declaree -> l'agent est lu dans le corps : on pose au nom d'un autre
//   revocation SANS redemarrage -> le secret retire cesse d'agir tout de suite
//
// LE TROISIEME EST LE PLUS IMPORTANT et il n'a pas de sabotage : on revoque
// pour de vrai, en cours de run, sans rien redemarrer. C'est la seule facon de
// prouver que le magasin est RELU a chaque appel et non mis en cache - un
// secret garde en memoire continuerait d'agir apres sa revocation, ce qui est
// un droit qui survit a l'evenement qui l'a retire.
//
// ZERO QUOTA, aucune session SDK.
//
// Usage : node verify/identite-agents-externes.verif.mjs
//   ROSTER_SABOTAGE=identite-agent-declaree      node verify/...
//   ROSTER_SABOTAGE=secret-sur-montage-replique  node verify/...

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeCheck, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { announceSabotage } from "../sidecar/src/sabotage.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

announceSabotage((m) => console.log("[SABOTAGE]", JSON.stringify(m.params)));

const identites = await import(path.join(RACINE, "sidecar/src/identites/agents-externes.mjs"));
const { MagasinArbitrages } = await import(path.join(RACINE, "sidecar/src/decisions/magasin.mjs"));
const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-identite-"));
const MAISON = fs.mkdtempSync(path.join(os.tmpdir(), "maison-agent-"));

// ===========================================================================
// A - LE MAGASIN D'IDENTITES
// ===========================================================================
console.log("\n--- A. le magasin d'identites ---");

const enr = identites.enregistrer(WS, { agent: "claudette", maison: MAISON });
const SECRET = fs.readFileSync(enr.chemin, "utf8").trim();

check(
  (fs.statSync(enr.chemin).mode & 0o777) === 0o600,
  `A1: le secret est ecrit chez l'agent en 0600 (${(fs.statSync(enr.chemin).mode & 0o777).toString(8)})`
);
check(
  !fs.readFileSync(
    path.join(WS, "services", "identites", "agents-externes.json"),
    "utf8"
  ).includes(SECRET),
  "A2: le magasin ne contient PAS le secret - l'empreinte seule, comme pour les appareils"
);
check(
  identites.verifier(WS, { secret: SECRET }) === "claudette",
  "A3: un secret valide rend le slug de son agent"
);
check(
  identites.verifier(WS, { secret: "0".repeat(64) }) === null,
  "A4: TEMOIN - un secret inconnu ne rend rien (le verificateur sait dire non)"
);

// UN SECOND AGENT, et c'est lui qui donne son sens au premier : sans lui,
// « le secret rend claudette » serait vrai d'un verificateur qui rend toujours
// claudette.
const MAISON2 = fs.mkdtempSync(path.join(os.tmpdir(), "maison-agent2-"));
const enr2 = identites.enregistrer(WS, { agent: "jarvis", maison: MAISON2 });
const SECRET2 = fs.readFileSync(enr2.chemin, "utf8").trim();
check(
  identites.verifier(WS, { secret: SECRET2 }) === "jarvis" &&
    identites.verifier(WS, { secret: SECRET }) === "claudette",
  "A5: TEMOIN - deux agents, deux secrets, chacun rend le SIEN"
);

// LE MONTAGE REPLIQUE. `/mnt/c` est en 9p sur cette machine, mesure du 03/08 -
// c'est le disque Windows, et le vault y vit deja.
let refusReplique = null;
try {
  identites.enregistrer(WS, { agent: "ailleurs", maison: "/mnt/c/Users" });
} catch (e) {
  refusReplique = e;
}
// SOUS `secret-sur-montage-replique`, cette assertion rougit avec un AUTRE
// motif : le garde laisse passer et c'est le systeme qui refuse l'ecriture
// (EACCES sur /mnt/c/Users). Elle rougit donc pour la bonne raison - le garde
// n'a plus refuse - mais il faut lire la suite : si ce dossier avait ete
// accessible en ecriture, le secret serait REELLEMENT parti sur le montage
// replique. Le refus du systeme est une seconde ligne, pas la garantie.
check(
  refusReplique !== null && /replique/.test(refusReplique.message),
  `A6: un secret sur un montage REPLIQUE est refuse, et le motif le dit (${refusReplique?.message?.slice(0, 60) ?? "accepte !"})`
);
check(
  identites.replique("/mnt/c/x") === true && identites.replique(MAISON) === false,
  "A7: le predicat est le TYPE DE MONTAGE, pas un prefixe de chemin - il repond sur les deux"
);

// ===========================================================================
// B - LE CHEMIN DE POSE, SUR LE VRAI SERVEUR
// ===========================================================================
console.log("\n--- B. poser depuis un agent non heberge ---");

const magasin = new MagasinArbitrages({ dir: path.join(WS, "services", "decisions") });
const port = await freePort(4633);
const srv = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => [],
  etatAgents: () => [],
  sentinelleUrl: null,
  verifierIdentiteAgent: ({ secret }) => identites.verifier(WS, { secret }),
  poserArbitrage: (champs) => magasin.poser(champs),
});
await new Promise((r) => srv.listen(port, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${port}`;

const poser = (secret, corps) =>
  fetch(`${BASE}/api/arbitrage/poser`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(secret ? { "x-berlioz-agent": secret } : {}),
    },
    body: JSON.stringify(corps),
  });

// SANS SECRET : refuse, et le refus porte son motif.
const sans = await poser(null, { question: "Q ?", recommandation: "R." });
check(sans.status === 401, `B1: sans secret, la pose est refusee (${sans.status})`);
const corpsSans = await sans.json();
check(
  /revoque|inconnu/.test(corpsSans.erreur ?? ""),
  `B2: et le refus DIT son motif - un agent revoque l'apprend ici et nulle part ailleurs ("${corpsSans.erreur}")`
);
check(
  magasin.compte().poses === 0,
  "B3: rien n'a ete ecrit - le refus n'est pas qu'un code de retour"
);

// AVEC SECRET : la pose aboutit, et l'agent est celui du SECRET.
const avec = await poser(SECRET, {
  question: "Faut-il un arbre de production separe ?",
  recommandation: "Oui, c'est un arbitrage de Matteo.",
  // LE MENSONGE : le corps annonce un autre agent. Il doit etre ignore.
  agent: "jarvis",
});
check(avec.status === 200, `B4: avec un secret valide, la pose aboutit (${avec.status})`);
const pose = await avec.json();
check(
  pose.agent === "claudette",
  `B5: l'agent vient du SECRET VERIFIE, jamais du corps (recu "${pose.agent}", le corps annoncait "jarvis")`
);
check(
  pose.projet === null && pose.ordre === null,
  "B6: un agent non heberge pose sans projet ni ordre, comme un agent heberge"
);

// LA REVOCATION, SANS REDEMARRAGE. C'est l'assertion qui prouve que le magasin
// est relu a chaque appel : rien n'est redemarre entre ces deux lignes.
identites.revoquer(WS, { agent: "claudette" });
const apres = await poser(SECRET, { question: "Encore ?", recommandation: "Non." });
check(
  apres.status === 401,
  `B7: REVOQUE SANS REDEMARRAGE - le secret cesse d'agir a l'appel suivant (${apres.status})`
);
check(
  magasin.compte().poses === 1,
  `B8: et rien de plus n'a ete ecrit (${magasin.compte().poses} pose, la premiere)`
);
// TEMOIN : le serveur n'est pas mort, l'autre agent pose toujours.
const autre = await poser(SECRET2, { question: "Et moi ?", recommandation: "Toujours la." });
check(
  autre.status === 200,
  `B9: TEMOIN - l'AUTRE agent pose toujours : c'est une revocation, pas une panne (${autre.status})`
);

await new Promise((r) => srv.close(r));
fs.rmSync(WS, { recursive: true, force: true });
fs.rmSync(MAISON, { recursive: true, force: true });
fs.rmSync(MAISON2, { recursive: true, force: true });
done();
