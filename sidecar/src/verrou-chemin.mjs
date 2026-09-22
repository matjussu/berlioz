// CHEMIN DU VERROU SINGLE-INSTANCE (portable).
//
// Le verrou du superviseur est un socket de domaine Unix. Historiquement, son
// nom vivait dans l'espace ABSTRAIT (un NUL de tete, `\0roster-workspace-<sha>`)
// - pratique parce que le noyau le libere seul a la mort du process, mais
// Linux-only : `listen` sur un nom commencant par NUL echoue sur macOS, et le
// superviseur n'y demarre pas. Portage macOS v1 (spec Jarvis du 22/09/2026,
// lot 2) : on passe a un socket de FICHIER, portable partout. Le prix, assume
// ici : un fichier survit a un crash, il faut donc reprendre l'orphelin
// (interrogation + unlink) cote acquisition - cf. supervisor.mjs.
//
// sun_path : longueur max du chemin d'un socket Unix, TERMINATEUR NUL COMPRIS.
//   - Linux  = 108 octets. Mesure sur ce poste le 22/09/2026 :
//     /usr/include/x86_64-linux-gnu/sys/un.h:32, `char sun_path[108]`.
//   - macOS   = 104 octets. Documente (Apple `sys/un.h`, `char sun_path[104]`) ;
//     NON mesure ici, faute de Mac - assume par la spec.
// On retient la borne la plus STRICTE (macOS) partout : un chemin qui tient sur
// macOS tient sur Linux. Pas de branche par plateforme (regle de l'ordre : le
// socket de fichier est portable, `process.platform` n'a rien a decider ici).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

/** Longueur max d'un chemin de socket, NUL compris (borne macOS). */
export const LIMITE_SUN_PATH = 104;

/**
 * Chemin du socket de verrou pour un espace de travail.
 *
 * Cas nominal : `<workspace>/supervisor.sock`. Le socket vit DANS le workspace,
 * donc deux chemins menant au meme dossier le partagent - le noyau resout le
 * chemin jusqu'au meme inode. C'est pourquoi, pour ce cas, `realpathSync` n'est
 * pas ce qui garantit le partage.
 *
 * Cas de REPLI (chemin trop long pour `sun_path`) : `os.tmpdir()/roster-<sha16>.sock`,
 * ou <sha16> derive du chemin REEL. ICI `realpathSync` est indispensable : la cle
 * est un hash, donc sans normalisation `/a` et un lien symbolique vers `/a`
 * hacheraient deux sockets distincts et deux instances demarreraient cote a cote
 * (verrou defait). On garde donc la derivation par realpath - c'est ce cas qui la
 * justifie, pas le cas nominal.
 *
 * @param {string} workspace
 * @param {{limite?: number}} [opts]
 * @returns {{chemin: string, replie: boolean, raison?: string}}
 */
export function cheminVerrou(workspace, { limite = LIMITE_SUN_PATH } = {}) {
  let reel = workspace;
  try {
    reel = fs.realpathSync(workspace);
  } catch {
    /* dossier pas encore cree : le chemin fourni fait foi */
  }

  const direct = path.join(reel, "supervisor.sock");
  if (Buffer.byteLength(direct) < limite) {
    return { chemin: direct, replie: false };
  }

  const sha = createHash("sha256").update(reel).digest("hex").slice(0, 16);
  return {
    chemin: path.join(os.tmpdir(), `roster-${sha}.sock`),
    replie: true,
    raison: "sun_path",
  };
}
