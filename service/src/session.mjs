// Le demarrage avec la session de l'utilisateur : une unite systemd sous Linux, un agent launchd sur Mac.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const UNITE = "berlioz.service";
const AGENT = "eu.berlioz.service";

// Guillemets de systemd : la barre, le guillemet, les specificateurs (%) et, dans ExecStart, les variables ($).
const cite = (t, commande = false) => `"${String(t).replace(/[\\"]/g, "\\$&").replaceAll("%", "%%").replaceAll("$", commande ? "$$$$" : "$")}"`;
const xml = (t) => String(t).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// L'unite ne porte aucune valeur : la commande `berlioz` lit celles de `launcher.conf`. La session du bureau
// a souvent un autre PATH, et parfois un autre HOME. Mesure du 29/12/2026 : son HOME menait a un autre
// `.claude`, dont la connexion avait expire, et chaque agent s'ouvrait sur « Login expired ».
// Les commentaires de l'unite se lisent par `berlioz session show` : ils sont en anglais. `OOMPolicy`, essaye le 29/12/2026
// dans une unite bornee : avec le defaut de systemd (stop), un agent tue faute de memoire arretait tout.
export function uniteSystemd({ commande }) {
  return `[Unit]
Description=Berlioz, the service that runs your agents
StartLimitIntervalSec=120
StartLimitBurst=5

[Service]
# systemd refuses a program whose path holds a quote or a dollar sign; as an argument, it accepts it.
ExecStart=/bin/sh ${cite(commande, true)} service
Restart=on-failure
RestartSec=5
# 2: a service already runs on this folder, or the port is taken. Trying again would change nothing.
RestartPreventExitStatus=2
# The service closes its agents itself; anything left after it is stopped.
KillMode=mixed
# An agent, or a program it started, killed for lack of memory stops neither the service nor the other agents.
OOMPolicy=continue
TimeoutStopSec=20

[Install]
WantedBy=default.target
`;
}

export function agentLaunchd({ commande, dossier }) {
  const chaine = (t) => `<string>${xml(t)}</string>`;
  const journal = chaine(path.join(path.resolve(dossier), "service.log"));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${chaine(AGENT)}
  <key>ProgramArguments</key><array>${chaine(commande)}${chaine("service")}</array>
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
export function gestesSession({ dossier, commande = process.env.BERLIOZ_COMMANDE, systeme = process.platform, personnel = os.homedir(), lancer = (c, a) => execFileSync(c, a, { stdio: ["ignore", "ignore", "pipe"] }) }) {
  const mac = systeme === "darwin";
  if (!mac && systeme !== "linux") throw new Error("Berlioz can only start at login on Linux and on a Mac.");
  if (!commande) throw new Error("Install Berlioz first. Then the berlioz command can make it start at login.");
  // Sous Linux, l'unite reste dans le dossier de l'installation et systemd recoit son chemin : il pose
  // lui-meme le lien la ou il lit ses unites, qui n'est pas ici quand le bureau a un autre HOME.
  const fichier = mac ? path.join(personnel, "Library", "LaunchAgents", `${AGENT}.plist`)
    : path.join(path.dirname(path.dirname(commande)), UNITE);
  const contenu = (mac ? agentLaunchd : uniteSystemd)({ commande, dossier });
  const systemctl = (...a) => { if (!mac) lancer("systemctl", ["--user", ...a]); };
  return {
    fichier, contenu,
    posee: () => fs.existsSync(fichier),
    poser() {
      fs.mkdirSync(path.dirname(fichier), { recursive: true });
      fs.writeFileSync(fichier, contenu, { mode: 0o600 });
      // Sur Mac, le fichier suffit : launchd le lit a l'ouverture de la session.
      try {
        systemctl("enable", fichier);
      } catch (e) {
        fs.rmSync(fichier);
        throw new Error(`systemd refused to start Berlioz at login: ${String(e.stderr || e.message).trim()}`);
      }
      return { texte: "Berlioz will start when you log in." };
    },
    // Le service qui tourne n'est pas arrete : c'est le geste « arreter ».
    retirer() {
      if (!fs.existsSync(fichier)) return { texte: "Berlioz doesn't start when you log in." };
      systemctl("disable", UNITE);
      fs.rmSync(fichier);
      return { texte: "Berlioz will no longer start when you log in." };
    },
  };
}
