// SURVEILLANCE DU DOCUMENT OUVERT (lot 2a). Remplace le polling front du lot 1d
// par un evenement moteur `project.asset.changed`. Un SEUL watcher a la fois :
// celui du document ouvert. Mesures dans `docs/mesures/lot2-phase0/`.
//
// NON-RECURSIF, SUR LE DOSSIER DU DOCUMENT (correction mesuree du 2026-09-06).
// La conception Phase 0 disait "recursif sur la racine du projet" : la mesure
// isolee (mesure2-fswatch) montrait le recursif OK. Mais la SEQUENCE reelle l'a
// dementie (diag-rename) : un fs.watch RECURSIF cesse de voir un fichier apres
// qu'il a ete remplace par un rename - or l'ecriture atomique de Berlioz EST un
// temp+rename, ce qui aveuglerait ensuite le watcher a toute ecriture externe
// (exactement le cas conflit). Un watch NON-RECURSIF sur le DOSSIER survit au
// remplacement d'inode (diag-nonrecursive : 1 evenement par ecriture, in-place
// comme rename). On surveille donc le dossier du document ouvert, et on n'emet
// que pour CE fichier - la detection de conflit porte sur le document ouvert, pas
// sur tout le projet (le grain projet reste `project.changed`).
//
// DEBOUNCE 300 ms (mesure S2). ORIGINE : on relit le fichier, on prend son
// empreinte, et on la compare a la DERNIERE ecriture Berlioz sur ce chemin (memo
// tenu par le supervisor) - egal = "berlioz" (sa propre sauvegarde, l'ecran
// l'ignore), different = "externe" (un agent a ecrit, l'ecran alerte).
import fs from "node:fs";
import path from "node:path";
import { readProject, racineProjet } from "./model.mjs";
import { estAssetScanne } from "./scan.mjs";
import { empreinte } from "./empreinte.mjs";
import { sabotaged } from "../sabotage.mjs";

const DEBOUNCE_MS = 300;

/**
 * @param {object} deps
 * @param {(params:{slug:string,path:string,hash:string,origine:"berlioz"|"externe"})=>void} deps.emit
 * @param {Map<string,string>} deps.berliozWrites  chemin absolu -> empreinte de la derniere ecriture Berlioz
 */
export function createAssetWatcher({ emit, berliozWrites }) {
  let watcher = null;
  let slug = null;
  let cible = null; // chemin absolu du document surveille
  let base = null; // basename du document surveille
  let timer = null;

  function onEvent(_evtype, filename) {
    // On ne surveille QUE le document ouvert (dossier non-recursif : les autres
    // fichiers du dossier peuvent aussi declencher, on les ignore).
    if (!cible || filename !== base) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      let buf;
      try {
        buf = fs.readFileSync(cible);
      } catch {
        // Disparu entre l'evenement et la lecture (lot 2c). Une disparition est
        // toujours EXTERNE (Berlioz ne supprime pas ses assets ; son propre rename
        // laisse toujours la cible en place). On emet hash:null origine externe pour
        // que l'ecran affiche "disparu" (comme au 1c), sans inventer de contenu.
        emit({ slug, path: cible, hash: null, origine: "externe" });
        return;
      }
      const hash = empreinte(buf);
      // Levier asset-origine-toujours-berlioz : la comparaison d'empreinte est
      // court-circuitee, tout passe "berlioz" -> un externe est mal etiquete.
      const origine =
        !sabotaged("asset-origine-toujours-berlioz") && berliozWrites.get(cible) !== hash
          ? "externe"
          : "berlioz";
      emit({ slug, path: cible, hash, origine });
    }, DEBOUNCE_MS);
  }

  return {
    /**
     * Arme le watcher sur le DOSSIER du document `assetPath` du projet `slug`.
     * Remplace tout watcher en cours. Le chemin doit etre un asset valide du projet.
     */
    arm(workspaceDir, s, assetPath) {
      this.disarm();
      const racine = racineProjet(readProject(workspaceDir, s));
      const abs = path.resolve(String(assetPath ?? ""));
      if (!estAssetScanne(racine, abs)) {
        return { ok: false, reason: "chemin a surveiller invalide (pas un asset du projet)" };
      }
      slug = s;
      cible = abs;
      base = path.basename(abs);
      watcher = fs.watch(path.dirname(abs), onEvent); // NON-recursif : survit au temp+rename
      return { ok: true, recursive: false };
    },
    /** Desarme : ferme le watcher ET annule un debounce en attente. */
    disarm() {
      if (watcher) {
        watcher.close();
        watcher = null;
      }
      clearTimeout(timer);
      timer = null;
      slug = null;
      cible = null;
      base = null;
    },
    armed() {
      return watcher !== null;
    },
  };
}
