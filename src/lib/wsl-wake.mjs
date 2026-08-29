// WAKE DU MOTEUR EN WSL (Lot 3.1 migration Windows-native).
//
// L'app Windows (chemin B, transport WS) doit pouvoir REVEILLER le moteur quand
// il n'est pas up : elle lance `wsl.exe -e bash -lc "<script detache>"`. Le
// script demarre le dev-bridge (supervisor + couche WS) DETACHE dans WSL
// (setsid + nohup + &), pour qu'il survive au retour de wsl.exe, a la fermeture
// de l'app, ET a toute session Claude - c'est ce detachement qui rend le prod
// durable (mesure du 29/08 : les kills de la demo ne frappaient que la tache de
// fond Claude ; un moteur hors session y echappe).
//
// Module PUR (aucune dependance Tauri/window) : importe par agentHost.ts ET par
// son vecteur, pour qu'un seul endroit definisse la commande et que le test
// garde qu'elle MATCHE la capacite Tauri (src-tauri/capabilities/default.json).
// Une derive entre cette commande et le validator de la capacite ferait
// rejeter le wake par le scope, EN SILENCE - le vecteur wsl-wake.test.mjs
// l'attrape.

// Emplacement WSL du depot chez Matteo (= convention machine, ~/projets/berlioz)
// et journal du moteur reveille. Constantes assumees, pas devinees : chemins de
// la machine cible, cites dans docs/CONCEPTION-lot3-launcher-cutover.md.
export const WAKE_SCRIPT =
  "cd ~/projets/berlioz && setsid nohup node sidecar/src/dev-bridge.mjs </dev/null >>~/AgentDesk/prod.log 2>&1 &";

// Nom de reference de la commande dans la capacite Tauri (Command.create(REF)).
export const WAKE_REF = "wsl-wake";

// La commande reelle : wsl.exe -e bash -lc "<script>". `-e` execute une
// commande, `-lc` = shell de LOGIN (charge nvm -> `node` resolu, sinon le wake
// echouerait a trouver node, meme classe de piege que le PATH MSVC au build).
export const WAKE_CMD = "wsl.exe";
export const WAKE_ARGS = ["-e", "bash", "-lc", WAKE_SCRIPT];
