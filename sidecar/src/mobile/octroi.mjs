// OCTROI DU DROIT D'AGIR PAR CODE DE SENTINELLE.
//
// POURQUOI CE MODULE EXISTE PLUTOT QU'UN BLOC DANS supervisor.mjs. Ce fichier
// est ne d'un defaut du vecteur qui devait le prouver : le superviseur ne
// s'importe pas depuis un test (il ouvre des canaux et attend stdin), donc le
// premier jet du vecteur RECOPIAIT la mecanique de l'echange. Il aurait alors
// mesure sa propre copie - "la doublure porte la garantie", et un renommage ou
// une inversion de condition cote production serait reste vert.
//
// La mecanique vit donc ICI, et les deux appelants - le superviseur et le
// vecteur - passent par la meme fonction.
//
// LE SENS DE LECTURE EST UNE PROPRIETE, PAS UN DETAIL. Berlioz LIT le dossier
// de la sentinelle ; la sentinelle ne lit rien de Berlioz, ne connait aucun
// appareil et ne sait pas ce qu'est un jeton mobile. Elle a emis un secret de
// plus sur sa page, c'est tout. L'inverse - une sentinelle qui ecrirait un
// droit dans ce workspace - lui donnerait une raison de connaitre l'etat de ce
// qu'elle sauve, et c'est exactement ce que son independance interdit.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { appareilAutorise, accorderAgir } from "./pairing.mjs";

/** Le dossier de la sentinelle, meme convention qu'elle. */
export function dossierSentinelle(env = process.env) {
  return env.SENTINEL_DIR || path.join(os.homedir(), ".roster-sentinelle");
}

/** Ou Berlioz se souvient des codes consommes. Chez LUI, jamais chez elle. */
export function registreCodes(workspaceDir) {
  return path.join(workspaceDir, "services", "mobile", "codes-agir.json");
}

/**
 * Echange un code contre le droit d'agir, pour l'appareil qui porte `jeton`.
 *
 * L'USAGE UNIQUE EST TENU ICI, pas chez la sentinelle : un code consomme est
 * inscrit dans le workspace de Berlioz, sous forme d'EMPREINTE - le code en
 * clair n'a aucune raison de rester sur le disque une fois brule. Un code a
 * usage unique qui resservirait serait un etat qui survit a son evenement,
 * motif deja paye quatre fois sur ce projet.
 *
 * LE DROIT ACCORDE EST PERMANENT, et ce n'est pas un relachement. Une borne
 * temporelle protege d'un telephone vole qui garderait le droit ; or ce meme
 * telephone porte le lien de secours, donc il peut se re-emettre un code quand
 * il veut. Borner ne couterait qu'a l'utilisateur legitime sans rien retirer a
 * l'attaquant : ce serait du theatre. La revocation reelle est DOUBLE et elle
 * est documentee - revoquer l'appareil retire lecture ET action, faire tourner
 * le secret de la sentinelle retire le pouvoir de se re-accorder.
 */
export function reclamerAgirAvecCode(
  workspaceDir,
  { code, jeton, dirSentinelle = dossierSentinelle(), maintenant = Date.now() }
) {
  let emis;
  try {
    emis = JSON.parse(fs.readFileSync(path.join(dirSentinelle, "code-agir.json"), "utf8"));
  } catch {
    return { ok: false, raison: "aucun code n'a ete emis par la sentinelle" };
  }

  const propre = String(code ?? "").trim().toUpperCase();
  if (!propre) return { ok: false, raison: "code requis" };
  if (propre !== String(emis.code).toUpperCase()) return { ok: false, raison: "code invalide" };
  if (new Date(emis.expire_le).getTime() <= maintenant)
    return { ok: false, raison: "code expire : en emettre un autre depuis la sentinelle" };

  const registre = registreCodes(workspaceDir);
  let consommes = [];
  try {
    consommes = JSON.parse(fs.readFileSync(registre, "utf8")).consommes ?? [];
  } catch {
    /* premier usage : pas de registre encore */
  }
  const empreinte = createHash("sha256").update(propre).digest("hex");
  if (consommes.some((c) => c.empreinte === empreinte))
    return { ok: false, raison: "code deja utilise : il ne sert qu'une fois" };

  const appareil = appareilAutorise(workspaceDir, jeton);
  if (!appareil) return { ok: false, raison: "appareil inconnu" };
  const r = accorderAgir(workspaceDir, appareil.id, { maintenant, permanent: true });
  if (!r.ok) return { ok: false, raison: r.raison };

  // CONSOMMATION ECRITE APRES l'octroi reussi : un code brule sur un octroi
  // qui echoue serait perdu pour rien, et l'utilisateur devrait en redemander
  // un sans comprendre pourquoi.
  fs.mkdirSync(path.dirname(registre), { recursive: true });
  fs.writeFileSync(
    registre,
    JSON.stringify(
      {
        consommes: [
          ...consommes,
          { empreinte, le: new Date(maintenant).toISOString(), appareil: appareil.id },
        ].slice(-50),
      },
      null,
      2
    ) + "\n"
  );
  return { ok: true, agir_illimite: true, appareil: appareil.nom ?? appareil.id };
}
