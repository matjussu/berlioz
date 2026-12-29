// Le demarrage avec la session de l'utilisateur : une unite systemd sous Linux, un agent launchd sur Mac.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PROGRAMME } from "./gestes.mjs";

const UNITE = "berlioz.service";
const AGENT = "eu.berlioz.service";

// Guillemets de systemd : la barre, le guillemet, les specificateurs (%) et, dans ExecStart, les variables ($).
const cite = (t, commande = false) => `"${String(t).replace(/[\\"]/g, "\\$&").replaceAll("%", "%%").replaceAll("$", commande ? "$$$$" : "$")}"`;
const xml = (t) => String(t).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Le PATH et le dossier personnel du moment ou l'utilisateur pose le demarrage sont gardes : la session du
// bureau peut en avoir d'autres. Mesure du 29/12/2026 : son HOME menait a un autre `.claude`, dont la
// connexion avait expire, et chaque agent s'ouvrait sur « Login expired ».
const variables = ({ dossier, port, env }) => ({
  HOME: env.HOME || os.homedir(), PATH: env.PATH, ...(env.CLAUDE_CONFIG_DIR ? { CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR } : {}),
  BERLIOZ_DOSSIER: path.resolve(dossier), BERLIOZ_PORT: String(port),
  ...(env.BERLIOZ_FENETRE ? { BERLIOZ_FENETRE: path.resolve(env.BERLIOZ_FENETRE) } : {}),
});

export function uniteSystemd(o) {
  return `[Unit]
Description=Berlioz, le service des agents
StartLimitIntervalSec=120
StartLimitBurst=5

[Service]
ExecStart=${cite(process.execPath, true)} ${cite(PROGRAMME, true)}
${Object.entries(variables(o)).map(([k, v]) => `Environment=${cite(`${k}=${v}`)}`).join("\n")}
Restart=on-failure
RestartSec=5
# 2 : un service tourne deja sur ce dossier, ou le port est pris. Insister n'y changerait rien.
RestartPreventExitStatus=2
# Le service ferme lui-meme ses agents ; ce qui resterait apres lui est arrete.
KillMode=mixed
TimeoutStopSec=20

[Install]
WantedBy=default.target
`;
}

export function agentLaunchd(o) {
  const chaine = (t) => `<string>${xml(t)}</string>`;
  const journal = chaine(path.join(path.resolve(o.dossier), "service.log"));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${chaine(AGENT)}
  <key>ProgramArguments</key><array>${chaine(process.execPath)}${chaine(PROGRAMME)}</array>
  <key>EnvironmentVariables</key><dict>
${Object.entries(variables(o)).map(([k, v]) => `    <key>${k}</key>${chaine(v)}`).join("\n")}
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ExitTimeOut</key><integer>20</integer>
  <key>StandardOutPath</key>${journal}
  <key>StandardErrorPath</key>${journal}
</dict>
</plist>
`;
}

// `lancer` et `systeme` se remplacent dans les tests : rien n'est pose sur la machine qui les joue.
export function gestesSession({ dossier, port, env = process.env, systeme = process.platform, personnel = os.homedir(), lancer = (c, a) => execFileSync(c, a, { stdio: ["ignore", "ignore", "pipe"] }) }) {
  const mac = systeme === "darwin";
  if (!mac && systeme !== "linux") throw new Error("le démarrage avec la session n'existe que sous Linux et sur Mac");
  const fichier = mac ? path.join(personnel, "Library", "LaunchAgents", `${AGENT}.plist`)
    : path.join(env.XDG_CONFIG_HOME || path.join(personnel, ".config"), "systemd", "user", UNITE);
  const contenu = (mac ? agentLaunchd : uniteSystemd)({ dossier, port, env });
  return {
    fichier, contenu,
    posee: () => fs.existsSync(fichier),
    poser() {
      fs.mkdirSync(path.dirname(fichier), { recursive: true });
      fs.writeFileSync(fichier, contenu, { mode: 0o600 });
      // Sur Mac, le fichier suffit : launchd le lit a l'ouverture de la session.
      if (!mac) { lancer("systemctl", ["--user", "daemon-reload"]); lancer("systemctl", ["--user", "enable", UNITE]); }
      return { texte: `Berlioz démarrera avec ta session (${fichier}).` };
    },
    // Le service qui tourne n'est pas arrete : c'est le geste « arreter ».
    retirer() {
      if (!fs.existsSync(fichier)) return { texte: "Berlioz ne démarre pas avec ta session." };
      if (!mac) lancer("systemctl", ["--user", "disable", UNITE]);
      fs.rmSync(fichier);
      if (!mac) lancer("systemctl", ["--user", "daemon-reload"]);
      return { texte: "Berlioz ne démarrera plus avec ta session." };
    },
  };
}
