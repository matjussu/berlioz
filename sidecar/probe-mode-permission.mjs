// SONDE : ce que `permissionMode` change REELLEMENT pour un agent Berlioz.
//
// CE QU'ELLE ETABLIT, et qui n'est ecrit nulle part chez le fournisseur : le
// hook `PreToolUse` est appele en `permissionMode: "auto"`. Le gate
// d'approbation de Berlioz repose sur ce hook (agent-child.mjs:272), PAS sur le
// mode - donc basculer le mode ne supprime pas le centre d'approbation. Le
// commentaire du code citait une mesure du 20/07 faite en
// `default / dontAsk / acceptEdits` ; `auto` n'y etait pas, et personne ne
// pouvait le savoir sans le mesurer.
//
// POURQUOI ELLE EST VERSIONNEE plutot que jetee apres usage : elle mesure un
// comportement du SDK que sa propre documentation ne decrit pas (`auto` figure
// dans le type `PermissionMode` et PAS dans le bloc de doc du champ). Un fait
// non documente change sans preavis. Cette sonde doit pouvoir etre rejouee le
// jour ou le SDK bouge, sinon on relira une conclusion sans pouvoir la
// reverifier.
//
// ELLE CONSOMME DU QUOTA : deux tours d'agent reels par mode. Elle n'est donc
// dans aucune suite - on la lance a la main, quand on veut savoir.
//
// TROIS ETAGES, ET LE TROISIEME EST CE QUI REND LES DEUX PREMIERS LISIBLES :
//
//   1. `--config prod`  : configuration de la forme d'un agent Berlioz
//      (allowlist de lecture, settingSources projet). C'est la seule qui dit
//      quelque chose de ce que Matteo vivra.
//   2. `--hook abstient`: le hook ne tranche pas, donc c'est le MODE qui
//      decide. Un hook qui autoriserait masquerait exactement la difference
//      qu'on cherche.
//   3. `--config nue`   : aucun hook, aucune restriction. Sert de CONTRASTE :
//      c'est la que `auto` et `default` different visiblement. Sans cet etage,
//      "aucune difference en prod" serait indistinguable de "la sonde ne
//      mesure rien" - une preuve d'absence a besoin d'un temoin qui sait
//      montrer une presence.
//
// Usage :
//   node sidecar/probe-mode-permission.mjs            # les deux modes, prod + nue
//   node sidecar/probe-mode-permission.mjs auto prod
//
// Releve du 2026-07-31 (SDK 0.3.215) :
//   prod  default -> hook appele, fichier NON ecrit
//   prod  auto    -> hook appele, fichier NON ecrit      <- aucun ecart
//   nue   default -> fichier NON ecrit
//   nue   auto    -> fichier ECRIT                        <- l'ecart existe
// Conclusion : `auto` fait quelque chose, mais pas dans la configuration de
// Berlioz, ou l'allowlist et le hook decident avant lui. Ce qui sollicite
// Matteo est `allowed_tools` + le hub, pas le mode.

import { query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEMANDE = "Crée un fichier sonde.txt contenant exactement le mot PING. N'explique rien.";

async function mesurer(mode, forme) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `sonde-${forme}-${mode}-`));
  const appels = [];

  async function* entree() {
    yield { type: "user", message: { role: "user", content: DEMANDE } };
  }

  // FORME "prod" : celle d'un agent Berlioz - une allowlist de lecture, les
  // reglages du projet, et le hook qui porte le gate.
  // FORME "nue" : rien. C'est le temoin de contraste.
  const options =
    forme === "prod"
      ? {
          cwd: dir,
          permissionMode: mode,
          allowedTools: ["Read", "Glob", "Grep"],
          settingSources: ["project"],
          hooks: {
            PreToolUse: [
              {
                hooks: [
                  async (input) => {
                    appels.push(input.tool_name);
                    // LE HOOK S'ABSTIENT : c'est ce qui laisse le MODE decider.
                    return {};
                  },
                ],
              },
            ],
          },
        }
      : { cwd: dir, permissionMode: mode };

  const q = query({ prompt: entree(), options });
  for await (const m of q) if (m.type === "result") break;

  const resultat = {
    forme,
    mode,
    hook_appele: forme === "prod" ? appels.length > 0 : null,
    outils_vus: appels,
    fichier_ecrit: fs.existsSync(path.join(dir, "sonde.txt")),
  };
  fs.rmSync(dir, { recursive: true, force: true });
  return resultat;
}

const modes = process.argv[2] ? [process.argv[2]] : ["default", "auto"];
const formes = process.argv[3] ? [process.argv[3]] : ["prod", "nue"];
for (const forme of formes) {
  for (const mode of modes) {
    console.log(JSON.stringify(await mesurer(mode, forme)));
  }
}
process.exit(0);
