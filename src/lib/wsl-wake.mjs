// LANCEMENT DU MOTEUR EN WSL (Lot 3.1b migration - fix du reap).
//
// PREMIER JET (3.1) : l'app "reveillait" le moteur en DETACHE via
// `wsl.exe -e bash -lc "setsid nohup node dev-bridge.mjs &"` puis oubliait le
// process, en pariant qu'il survivait hors session. MESURE (29/08, reproduite
// headless) : FAUX - WSL2 sans systemd reap le process-tree de l'invocation au
// RETOUR de wsl.exe ; setsid+nohup n'y echappent pas (log meme pas cree). La
// "durabilite hors session" etait contredite par le reap.
//
// FIX (decision Matteo "Go A", relayee par Jarvis) : moteur = CYCLE DE VIE DE
// L'APP, parite avec le chemin A stdio (qui tenait deja le sidecar comme enfant
// et le tuait a la fermeture). On lance le moteur en AVANT-PLAN comme ENFANT
// MANAGE : `wsl.exe -e bash -lc "cd <repo> && exec node dev-bridge.mjs"`. Pas de
// setsid, pas de nohup, pas de `&` : la commande ne RETOURNE pas, donc rien a
// reaper ; le moteur vit tant que l'app tient son handle, et meurt quand l'app
// le tue (fermeture). Mesure headless du 29/08 : tuer le front wsl.exe libere le
// port -> le node fronte meurt (kill-on-close propage ; no-orphelin definitif
// verifie live cote Windows). Transport reste WS ; ce child ne sert qu'au CYCLE
// DE VIE. "Rouvrir l'app relance le moteur" remplace "survie independante".
//
// Module PUR (aucune dep Tauri/window) : importe par agentHost.ts ET par son
// vecteur, source unique de la commande, pour que le test garde qu'elle MATCHE
// la capacite Tauri (src-tauri/capabilities/default.json). Une derive ferait
// rejeter le lancement par le scope EN SILENCE.

// Emplacement WSL du depot (convention machine, ~/projets/berlioz). `exec node`
// remplace le bash par node : le child wsl.exe EST le moteur, le tuer le tue
// directement. STT WSL-side et bind sont poses par dev-bridge.mjs (Lot 1), pas
// ici.
export const ENGINE_SCRIPT = "cd ~/projets/berlioz && exec node sidecar/src/dev-bridge.mjs";

// Nom de reference dans la capacite Tauri (Command.create(REF)).
export const ENGINE_REF = "wsl-engine";

// La commande reelle : wsl.exe -e bash -lc "<script>". `-e` execute une
// commande, `-lc` = shell de LOGIN (charge nvm -> `node` resolu).
export const ENGINE_CMD = "wsl.exe";
export const ENGINE_ARGS = ["-e", "bash", "-lc", ENGINE_SCRIPT];

// Echappe tous les metacaracteres regex : une chaine LITTERALE -> motif qui ne
// matche QU'ELLE-MEME.
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// LE VALIDATOR DE LA CAPACITE = match LITTERAL EXACT de ENGINE_SCRIPT, ancre.
// PAS de `.*` (lecon secu du 3.1) : ENGINE_SCRIPT est une constante statique,
// le scope Tauri ne doit autoriser QUE cette chaine exacte. default.json doit
// porter EXACTEMENT cette valeur ; le vecteur garde l'egalite (derive -> rouge).
export const ENGINE_VALIDATOR = "^" + escapeRegex(ENGINE_SCRIPT) + "$";
