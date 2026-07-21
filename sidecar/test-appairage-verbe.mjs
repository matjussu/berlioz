// Vecteur APPAIRAGE - le chemin humain.
//
// Le mecanisme d'appairage etait deja implemente ET teste (MOB6/MOB7), mais
// `ouvrirAppairage()` n'etait appelee QUE par les tests : aucun geste reel ne
// pouvait afficher un code, donc aucun telephone ne pouvait s'appairer. Un
// mecanisme correct et injoignable - "il manque le verbe, pas la donnee".
//
// Ce vecteur couvre la LECTURE D'ETAT que l'ecran consomme, et surtout la
// regle qui protege la recette : un code qui ne peut plus aboutir n'est
// JAMAIS rendu a l'affichage. Un code perime laisse a l'ecran ferait echouer
// un appairage sans que personne ne comprenne pourquoi.
//
// Usage : node test-appairage-verbe.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ouvrirAppairage,
  etatAppairage,
  appairer,
  appareilAutorise,
  CODE_VALIDITE_MS,
} from "./src/mobile/pairing.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-appairage-"));

try {
  // A1 : avant tout geste, il n'y a RIEN a montrer. L'ecran ne doit pas
  // inventer un appairage en attente.
  {
    const e = etatAppairage(WS);
    check(
      e.ouvert === false && e.code === null && e.appareils.length === 0,
      "A1: sans geste, aucun appairage en cours et aucun code affichable"
    );
  }

  // A2 : le verbe ouvre un appairage et rend de quoi l'afficher.
  {
    const e = etatAppairage(WS, { maintenant: Date.now() });
    ouvrirAppairage(WS);
    const apres = etatAppairage(WS);
    check(apres.ouvert === true, "A2: apres ouverture, un appairage est en cours");
    check(
      typeof apres.code === "string" && /^[A-Z2-9]{3}-[A-Z2-9]{3}$/.test(apres.code),
      `A2: un code lisible et saisissable est rendu (${apres.code})`
    );
    check(
      Boolean(apres.expire_le) && new Date(apres.expire_le) > new Date(),
      "A2: son expiration est rendue, dans le futur - l'ecran peut l'afficher"
    );
    check(e.ouvert === false, "A2: ...et rien n'etait ouvert avant le geste");
  }

  // A3 : LA REGLE QUI PROTEGE LA RECETTE. Un code expire n'est plus rendu -
  // l'ecran ne PEUT donc pas afficher un code mort, meme s'il relit tard.
  {
    ouvrirAppairage(WS);
    const futur = Date.now() + CODE_VALIDITE_MS + 1000;
    const e = etatAppairage(WS, { maintenant: futur });
    check(e.ouvert === false, "A3: passe l'expiration, plus aucun appairage en cours");
    check(e.code === null, "A3: le code expire n'est PAS rendu a l'affichage");
    check(e.fini === "expire", "A3: la raison est nommee (expire), pas un simple vide");
  }

  // A4 : un code consomme n'est plus rendu non plus, et la raison DIFFERE -
  // "utilise" est un succes, "expire" est un echec ; les raconter pareil
  // tromperait l'utilisateur.
  {
    const ouvert = ouvrirAppairage(WS);
    const r = appairer(WS, { code: ouvert.code, appareil: { nom: "tel de test" } });
    check(r.ok === true, "A4: le code ouvert permet REELLEMENT d'appairer un appareil");
    const e = etatAppairage(WS);
    check(e.ouvert === false && e.code === null, "A4: une fois consomme, le code n'est plus affiche");
    check(e.fini === "utilise", "A4: la raison distingue 'utilise' (succes) de 'expire' (echec)");
    check(
      e.appareils.length === 1 && e.appareils[0].nom === "tel de test",
      "A4: l'appareil appaire apparait dans l'etat"
    );
    check(
      !("jeton_hash" in (e.appareils[0] ?? {})),
      "A4: l'empreinte du jeton n'est JAMAIS exposee dans l'etat"
    );
    check(
      appareilAutorise(WS, r.jeton) !== null,
      "A4: le jeton rendu au telephone l'autorise reellement"
    );
  }

  // A5 : FALSIFICATION. Un code expire ne doit rien ouvrir - sinon toute la
  // fenetre de validite serait decorative. On rejoue un vrai appairage APRES
  // expiration et on exige un refus.
  {
    const ouvert = ouvrirAppairage(WS);
    const futur = Date.now() + CODE_VALIDITE_MS + 1000;
    const r = appairer(WS, { code: ouvert.code, appareil: { nom: "trop tard" }, maintenant: futur });
    check(r.ok === false && /expire/i.test(r.raison), `A5 (falsification): un code expire n'ouvre RIEN (${r.raison})`);
  }

  // A6 : FALSIFICATION de A4 - l'usage unique. Rejouer le meme code dans sa
  // fenetre doit echouer, sinon un code intercepte servirait deux fois.
  {
    const ouvert = ouvrirAppairage(WS);
    appairer(WS, { code: ouvert.code, appareil: { nom: "premier" } });
    const r = appairer(WS, { code: ouvert.code, appareil: { nom: "second" } });
    check(r.ok === false && /utilise/i.test(r.raison), `A6 (falsification): un code deja consomme est refuse (${r.raison})`);
  }

  // A7 : ouvrir un nouvel appairage REMPLACE le precedent. Deux codes vivants
  // en meme temps rendraient l'ecran impossible a lire ("lequel est le bon ?").
  {
    const un = ouvirSafe();
    const deux = ouvirSafe();
    const e = etatAppairage(WS);
    check(e.code === deux, "A7: le dernier code ouvert remplace le precedent");
    const r = appairer(WS, { code: un, appareil: { nom: "ancien code" } });
    check(r.ok === false, "A7: l'ancien code ne vaut plus rien");
  }
} finally {
  fs.rmSync(WS, { recursive: true, force: true });
}

function ouvirSafe() {
  return ouvrirAppairage(WS).code;
}

console.log(
  echecs === 0 ? "\nAPPAIRAGE : A1-A7 = PASS (a sec)" : `\nAPPAIRAGE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
