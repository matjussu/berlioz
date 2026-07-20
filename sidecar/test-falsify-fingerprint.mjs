// Falsification de la garantie I3 : "l'import ne modifie jamais un setup".
//
// C'est LE test qui aurait revele le defaut du 20/07 en trois secondes :
// on modifie un octet dans un setup bac a sable et on EXIGE que l'empreinte
// le detecte. Une empreinte qui ne bronche pas ne prouve rien.
//
// Contient aussi la garde anti-preuve-degeneree : une preuve portant sur
// zero element doit ECHOUER, pas passer.
//
// Bac a sable uniquement : aucun chemin de production n'est touche.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  fingerprint,
  fingerprintSetup,
  assertProves,
  EMPTY_SHA256,
} from "./src/import/safety.mjs";

const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), "roster-falsify-"));
const setup = path.join(SANDBOX, "setup");
fs.mkdirSync(path.join(setup, ".claude", "skills", "s1"), { recursive: true });
fs.writeFileSync(path.join(setup, "CLAUDE.md"), "# Agent\n\nInstructions.\n");
fs.writeFileSync(path.join(setup, ".claude", "settings.json"), '{"model":"x"}\n');
fs.writeFileSync(
  path.join(setup, ".claude", "skills", "s1", "SKILL.md"),
  "---\nname: s1\n---\nfais un truc\n"
);

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// ---------- 1. l'empreinte detecte-t-elle une modification ? ----------
{
  // fichier isole a la RACINE du setup (le cas exact qui echouait : le
  // digest valait celui de la chaine vide, donc toute modification passait)
  const before = fingerprintSetup(setup).digest;
  const p = path.join(setup, "CLAUDE.md");
  const original = fs.readFileSync(p, "utf8");
  fs.writeFileSync(p, original + "x"); // UN octet
  const after = fingerprintSetup(setup).digest;
  check(before !== after, "un octet ajoute a CLAUDE.md est DETECTE");
  // PORTEE EXACTE, mesuree et non supposee : l'empreinte inclut le mtime,
  // elle detecte donc une reecriture meme a contenu identique - c'est bien
  // "non touche" qui est prouve, pas seulement "contenu inchange".
  //
  // LIMITE REELLE, documentee et NON assertee : deux ecritures separees de
  // moins d'une milliseconde peuvent partager le meme mtime et se
  // confondre. Irrealiste pour un import (qui lit, copie, puis re-mesure),
  // mais vrai.
  //
  // Pourquoi le test ne reecrit PAS simplement le fichier ici (correction
  // du 20/07, signalee par Jarvis apres 3 rejeux : OK, OK, FAIL) : faire
  // une ASSERTION sur une reecriture immediate revient a dependre de
  // l'ordonnancement. Le test devenait instable - un vert qui pouvait etre
  // rouge sans que rien ne change ne prouve rien, et c'est d'autant plus
  // grave ici que ce fichier teste l'outil qui garantit nos garanties.
  // On force donc un mtime explicitement different, a contenu strictement
  // identique : la propriete "l'empreinte capture le mtime, pas seulement
  // le contenu" est alors verifiee de facon deterministe.
  fs.writeFileSync(p, original);
  check(fs.readFileSync(p, "utf8") === original, "contenu restaure a l'identique");
  const st = fs.statSync(p);
  const plusUneSeconde = new Date(st.mtimeMs + 1000);
  fs.utimesSync(p, plusUneSeconde, plusUneSeconde);
  check(
    fs.readFileSync(p, "utf8") === original,
    "contenu toujours identique apres changement de mtime"
  );
  check(
    fingerprintSetup(setup).digest !== before,
    "mtime modifie a CONTENU IDENTIQUE detecte : la garantie porte sur 'non touche', pas seulement sur 'contenu inchange'"
  );
  // et une modification de contenu, meme d'un octet, reste detectee
  fs.writeFileSync(p, original.replace("Instructions", "Instruction"));
  check(
    fingerprintSetup(setup).digest !== before,
    "un octet de contenu different est detecte, meme a taille egale"
  );
  fs.writeFileSync(p, original);
}
{
  // fichier de config isole
  const before = fingerprintSetup(setup).digest;
  const p = path.join(setup, ".claude", "settings.json");
  const original = fs.readFileSync(p, "utf8");
  fs.writeFileSync(p, '{"model":"y"}\n');
  check(fingerprintSetup(setup).digest !== before, "settings.json modifie est DETECTE");
  fs.writeFileSync(p, original);
}
{
  // fichier dans un sous-dossier
  const before = fingerprintSetup(setup).digest;
  const p = path.join(setup, ".claude", "skills", "s1", "SKILL.md");
  fs.appendFileSync(p, "\n");
  check(fingerprintSetup(setup).digest !== before, "skill modifiee est DETECTEE");
}
{
  // ajout et suppression de fichier
  const before = fingerprintSetup(setup).digest;
  const p = path.join(setup, ".claude", "skills", "s1", "NEW.md");
  fs.writeFileSync(p, "nouveau\n");
  check(fingerprintSetup(setup).digest !== before, "fichier AJOUTE est detecte");
  fs.unlinkSync(p);
  check(fingerprintSetup(setup).digest === before, "suppression ramene a l'etat initial");
}

// ---------- 2. garde anti-preuve-degeneree ----------
{
  // un fichier ne doit JAMAIS valoir le digest de la chaine vide
  const fp = fingerprint(path.join(setup, "CLAUDE.md"));
  check(fp.files === 1, "un fichier isole compte pour 1 element");
  check(
    fp.digest !== EMPTY_SHA256,
    "l'empreinte d'un fichier n'est pas le digest de la chaine vide"
  );
}
{
  // assertProves refuse une preuve qui ne porte sur rien
  let threw = false;
  try {
    assertProves({ files: 0, digest: EMPTY_SHA256 }, "preuve vide");
  } catch {
    threw = true;
  }
  check(threw, "assertProves REFUSE une preuve portant sur 0 element");

  threw = false;
  try {
    assertProves({ files: 3, digest: EMPTY_SHA256 }, "digest degenere");
  } catch {
    threw = true;
  }
  check(threw, "assertProves REFUSE le digest de la chaine vide");

  threw = false;
  try {
    assertProves(fingerprintSetup(setup), "preuve reelle");
  } catch {
    threw = true;
  }
  check(!threw, "assertProves ACCEPTE une preuve reelle");
}
{
  // comparer un objet avec lui-meme ne prouve rien : la garde doit exiger
  // deux mesures distinctes dans le temps
  const a = fingerprintSetup(setup);
  check(
    a.digest === fingerprintSetup(setup).digest,
    "deux mesures successives sans modification concordent"
  );
}

// ---------- 3. un dossier vide ou absent ne passe pas pour une preuve ----------
{
  const vide = path.join(SANDBOX, "vide");
  fs.mkdirSync(vide, { recursive: true });
  const fp = fingerprint(vide);
  let threw = false;
  try {
    assertProves(fp, "dossier vide");
  } catch {
    threw = true;
  }
  check(threw, "un dossier VIDE ne constitue pas une preuve");

  const absent = fingerprint(path.join(SANDBOX, "nexiste-pas"));
  check(absent.absent === true, "un chemin absent est signale comme tel");
  threw = false;
  try {
    assertProves(absent, "chemin absent");
  } catch {
    threw = true;
  }
  check(threw, "un chemin ABSENT ne constitue pas une preuve");
}

fs.rmSync(SANDBOX, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nFALSIFICATION I3 + garde anti-preuve-degeneree : PASS"
    : `\nFALSIFICATION I3 : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
