// LANCEMENT DU MOTEUR - contrat selectionne par plateforme au build.
//
// (Ex `wsl-wake.mjs`, renomme au lot 1 du portage macOS v1 - spec Jarvis du
// 22/09/2026. Le contenu Windows-WSL est INCHANGE ; on ajoute l'hote macOS.)
//
// HISTORIQUE (Lot 3.1b migration Windows-native, fix du reap). PREMIER JET
// (3.1) : l'app "reveillait" le moteur en DETACHE via
// `wsl.exe -e bash -lc "setsid nohup node dev-bridge.mjs &"` puis oubliait le
// process. MESURE (29/08, reproduite headless) : FAUX - WSL2 sans systemd reap
// le process-tree de l'invocation au RETOUR de wsl.exe. FIX (decision Matteo
// "Go A") : moteur = CYCLE DE VIE DE L'APP, enfant MANAGE en avant-plan, sans
// setsid/nohup/`&` : la commande ne RETOURNE pas, donc rien a reaper ; le moteur
// vit tant que l'app tient son handle et meurt quand l'app le tue.
//
// PORTAGE macOS (lot 1). Le moteur (dev-bridge WS 8790) est le meme ; seule la
// facon de le LANCER change avec la plateforme :
//   - windows-wsl (defaut) : `wsl.exe -e bash -lc "<script>"` - `-e` execute une
//     commande, `-lc` shell de LOGIN (charge nvm -> `node` resolu).
//   - macos : `/bin/zsh -lc "<script>"` - pas de WSL. Le `-lc` (shell de login)
//     charge nvm/Homebrew dans le PATH : une app GUI macOS lancee par le Finder
//     N'HERITE PAS du PATH du terminal (risque documente, NON mesure ici faute
//     de Mac - spec Jarvis portage Mac v1 du 22/09/2026). `<script>` est
//     identique aux deux hotes : `cd <repo> && exec node dev-bridge.mjs`.
//
// Module PUR (aucune dep Tauri/window) : importe par agentHost.ts ET par son
// vecteur, source unique de la commande, pour que le test garde qu'elle MATCHE
// la capacite Tauri (src-tauri/capabilities/default.json). Une derive ferait
// rejeter le lancement par le scope EN SILENCE.

// Echappe tous les metacaracteres regex : une chaine LITTERALE -> motif qui ne
// matche QU'ELLE-MEME.
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Contrat de lancement pour un hote donne. Fonction PURE (pas de lecture d'env)
 * pour que le vecteur puisse exercer chaque hote et l'hote inconnu.
 *
 * @param {"windows-wsl"|"macos"} hote
 * @param {string} repo  Emplacement du depot (chemin cote hote).
 * @returns {{ENGINE_SCRIPT:string, ENGINE_REF:string, ENGINE_CMD:string, ENGINE_ARGS:string[], ENGINE_VALIDATOR:string}}
 */
export function contratLanceur(hote = "windows-wsl", repo = "~/projets/berlioz") {
  // `exec node` remplace le shell par node : le child EST le moteur, le tuer le
  // tue directement. STT et bind sont poses par dev-bridge.mjs (Lot 1), pas ici.
  const ENGINE_SCRIPT = `cd ${repo} && exec node sidecar/src/dev-bridge.mjs`;
  // LE VALIDATOR DE LA CAPACITE = match LITTERAL EXACT de ENGINE_SCRIPT, ancre.
  // PAS de `.*` (lecon secu du 3.1) : ENGINE_SCRIPT est une constante statique du
  // build, le scope Tauri ne doit autoriser QUE cette chaine exacte. default.json
  // doit porter EXACTEMENT cette valeur ; le vecteur garde l'egalite (derive -> rouge).
  const ENGINE_VALIDATOR = "^" + escapeRegex(ENGINE_SCRIPT) + "$";

  if (hote === "windows-wsl") {
    return {
      ENGINE_SCRIPT,
      ENGINE_REF: "wsl-engine",
      ENGINE_CMD: "wsl.exe",
      ENGINE_ARGS: ["-e", "bash", "-lc", ENGINE_SCRIPT],
      ENGINE_VALIDATOR,
    };
  }
  if (hote === "macos") {
    return {
      ENGINE_SCRIPT,
      ENGINE_REF: "macos-engine",
      ENGINE_CMD: "/bin/zsh",
      ENGINE_ARGS: ["-lc", ENGINE_SCRIPT],
      ENGINE_VALIDATOR,
    };
  }
  // Valeur inconnue = ERREUR au chargement, pas de repli silencieux (regle de
  // l'ordre) : un build mal parametre doit echouer fort, pas lancer un moteur
  // par une commande qu'aucune capacite n'autorise.
  throw new Error(
    `VITE_BERLIOZ_HOTE inconnu: "${hote}" (attendu "windows-wsl" | "macos")`
  );
}

// Selection au BUILD. import.meta.env est injecte par Vite ; sous node (vecteur)
// il est undefined -> defaut windows-wsl + depot ~/projets/berlioz, donc les
// exports valent EXACTEMENT les valeurs Windows d'aujourd'hui (temoin (a)).
const ENV = import.meta.env ?? {};
const HOTE = ENV.VITE_BERLIOZ_HOTE || "windows-wsl";
const REPO = ENV.VITE_BERLIOZ_REPO || "~/projets/berlioz";

const CONTRAT = contratLanceur(HOTE, REPO);

export const ENGINE_SCRIPT = CONTRAT.ENGINE_SCRIPT;
export const ENGINE_REF = CONTRAT.ENGINE_REF;
export const ENGINE_CMD = CONTRAT.ENGINE_CMD;
export const ENGINE_ARGS = CONTRAT.ENGINE_ARGS;
export const ENGINE_VALIDATOR = CONTRAT.ENGINE_VALIDATOR;
