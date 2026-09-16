// LE VAULT D'UN AGENT LECTEUR : un mcpvault stdio en --read-only, et rien d'autre.
//
// ORIGINE (ordre 2026-09-16-1350, PR 4). Le levier D servait aux lecteurs UN
// mcpvault --read-only partage derriere mcp-proxy (port 9810). Mesures du 16/09
// qui l'ont fait retirer : 114 232 Ko pour mcp-proxy et 81 032 Ko pour son
// mcpvault, permanents, pour AUCUN lecteur (un seul agent declare obsidian-vault,
// jarvis, et c'est l'ecrivain : il garde son stdio), 0 connexion etablie.
//
// CE QUI EST GARDE : l'ecrivain unique PAR CONSTRUCTION. Un agent qui n'est pas
// l'ecrivain designe ne recoit jamais le serveur qu'il a declare pour
// obsidian-vault : il recoit CELUI-CI, lance en --read-only (outils de mutation
// absents et mutation refusee, preuve de bout en bout dans
// sidecar/test-vault-readonly.mjs). Le serveur declare est REMPLACE, pas
// complete d'un drapeau : un --read-only ajoute a une commande inconnue ne
// garantirait rien.
//
// COUT : un mcpvault par lecteur VIVANT (81 Mo mesures sur celui de la prod le
// 16/09), au lieu de 195 Mo permanents.
//
// Les valeurs sont lues A L'APPEL : un test pose l'environnement avant.

/** Slug de l'agent qui ecrit le vault. Transmis par le superviseur a chaque fork. */
export function ecrivainVault() {
  return process.env.ROSTER_VAULT_WRITER || "jarvis";
}

/** Le serveur obsidian-vault d'un lecteur : commande connue, vault connu, --read-only. */
export function serveurVaultLecteur() {
  return {
    command: process.env.ROSTER_VAULT_BIN || "/home/matteo_linux/.nvm/versions/node/v22.22.1/bin/mcpvault",
    args: [process.env.ROSTER_VAULT_PATH || "/home/matteo_linux/obsidian-vault", "--read-only"],
  };
}
