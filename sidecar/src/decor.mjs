// LE DECOR.
//
// Definition : le decor est tout ce dont la mesure depend SANS etre le code
// mesure. Aujourd'hui ce sont des dependances installees ; demain ce sera un
// binaire externe, un daemon, une variable d'environnement, un port libre.
//
// REGLE (22/07, soir) : un decor casse EMPECHE la mesure, il ne la teinte
// jamais.
//
// Pourquoi cette formulation et pas "verifier que le SDK est la" : ce soir
// j'ai perdu 30 minutes de run et rendu un rapport alarmant a tort parce que
// le depot a deux arbres de dependances et qu'un seul etait lie. J'en ai
// d'abord tire la lecon sur l'EXEMPLAIRE qui m'avait mordu (verifier le SDK).
// C'est la classe qui compte : la prochaine fois, le decor prendra une autre
// forme, et un controle ecrit pour le SDK ne verra rien venir.
//
// Corollaire, moins evident : le releve doit dire CE QU'IL A VU, pas OUI ou
// NON. Un booleen relu dans trois semaines ne dit pas sur quel decor un vert
// archive a ete obtenu, et on redevient incapable de distinguer un vrai vert
// d'un vert de circonstance. Chemin effectivement resolu et version
// effectivement lue, a cote du SHA du code mesure.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Racine du decor de la suite sidecar : c'est son manifeste qui fait foi. */
export const RACINE_SIDECAR = path.join(__dirname, "..");

/**
 * Remonte depuis un fichier resolu jusqu'au package.json du paquet qui le
 * porte. On ne lit pas `<node_modules>/<nom>/package.json` en direct : avec
 * pnpm le vrai paquet vit dans .pnpm et c'est CE chemin la qu'il faut
 * consigner, pas le lien qui y mene.
 */
function paquetDe(fichierResolu, nom) {
  let dir = path.dirname(fichierResolu);
  for (let i = 0; i < 12; i++) {
    const manifeste = path.join(dir, "package.json");
    if (fs.existsSync(manifeste)) {
      try {
        const p = JSON.parse(fs.readFileSync(manifeste, "utf8"));
        if (p.name === nom) return { dir, version: p.version ?? "(sans version)" };
      } catch {
        /* manifeste illisible : on continue de remonter */
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * CONTROLE : toute dependance declaree au manifeste se resout reellement
 * depuis la racine consideree.
 *
 * On resout DEPUIS la racine (createRequire sur son manifeste) et pas depuis
 * ce fichier-ci : c'est le seul moyen de reproduire ce que vivent les tests
 * enfants, et c'est precisement ce qui avait diverge le 22/07 - la racine
 * resolvait, sidecar non.
 */
function controleDependances(racine) {
  const manifeste = path.join(racine, "package.json");
  const constats = [];
  const manques = [];

  if (!fs.existsSync(manifeste)) {
    return {
      nom: "dependances",
      exigence: "toute dependance declaree se resout depuis la racine",
      constats,
      manques: [`aucun manifeste lisible en ${racine}`],
    };
  }

  const declare = JSON.parse(fs.readFileSync(manifeste, "utf8")).dependencies ?? {};
  const noms = Object.keys(declare);

  // FORME DEGENEREE INTERDITE : un controle qui ne verifie rien ne doit pas
  // pouvoir se declarer satisfait. Zero element constate n'est pas une bonne
  // nouvelle, c'est un controle qui a perdu son objet.
  if (noms.length === 0) {
    return {
      nom: "dependances",
      exigence: "toute dependance declaree se resout depuis la racine",
      constats,
      manques: [`aucune dependance declaree en ${manifeste} : le controle porterait sur zero element`],
    };
  }

  const req = createRequire(manifeste);
  for (const nom of noms) {
    let resolu;
    try {
      resolu = req.resolve(nom);
    } catch (e) {
      manques.push(`${nom} : declaree au manifeste, non resolvable (${e.code ?? e.message})`);
      continue;
    }
    const paquet = paquetDe(resolu, nom);
    if (!paquet) {
      manques.push(`${nom} : resolu en ${resolu} mais paquet introuvable au-dessus`);
      continue;
    }
    constats.push({
      quoi: nom,
      attendu: declare[nom],
      resolu: paquet.dir,
      version: paquet.version,
    });
  }

  return {
    nom: "dependances",
    exigence: "toute dependance declaree se resout depuis la racine",
    constats,
    manques,
  };
}

/**
 * Les controles du decor, dans l'ordre ou ils sont consignes.
 *
 * Ajouter une forme de decor (binaire externe, daemon joignable, variable
 * d'environnement, port libre) = ajouter une entree ici. Elle heritera sans
 * rien changer d'autre du refus de demarrer et de la consignation au log.
 */
const CONTROLES = [controleDependances];

/**
 * @param {{racine?: string}} options racine injectable : c'est le levier qui
 *   permet de CASSER le decor pour de vrai dans un test, en pointant une
 *   racine reellement depourvue, plutot que de simuler un echec.
 */
export function releverDecor({ racine = RACINE_SIDECAR } = {}) {
  const controles = CONTROLES.map((c) => c(racine));
  const manques = controles.flatMap((c) => c.manques);
  return { racine, controles, manques, intact: manques.length === 0 };
}

/** Le releve tel qu'il doit apparaitre au log : ce qui a ete VU, pas un OK. */
export function formaterReleve(releve) {
  const lignes = [`DECOR : ${releve.intact ? "intact" : "CASSE"} (racine ${releve.racine})`];
  for (const c of releve.controles) {
    for (const k of c.constats) {
      lignes.push(`  ${c.nom} : ${k.quoi}@${k.version} (${k.attendu}) -> ${k.resolu}`);
    }
  }
  for (const m of releve.manques) lignes.push(`  MANQUE : ${m}`);
  return lignes.join("\n");
}
