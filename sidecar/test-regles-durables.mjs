// Vecteur REGLES DURABLES : accorder, voir, revoquer - et surtout, PROUVER
// que la revocation a un effet.
//
// La regle du lot (Matteo, 22/07) : jamais de regle durable sans son
// gouvernail. Une permission qu'on ne peut pas retrouver ni retirer est une
// permission qu'on a perdue.
//
// LE POINT DUR EST R4. Une regle absente d'une liste ne prouve RIEN : c'est
// exactement le motif du fichier de verrou qui survivait a son proprietaire,
// et celui de l'ecran mobile qui affirmait un poste eteint. On ne demande
// donc pas "la liste est-elle vide", on redemande L'ACTION et on exige que
// le moteur la remette en file. La cessation de l'effet, pas l'absence dans
// un affichage.
//
// Usage : node test-regles-durables.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApprovalHub } from "./src/approval/hub.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-regles-"));
const AGENT = "agent-test";
fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });

const hub = new ApprovalHub({
  dir: path.join(WS, "services", "hub"),
  workspaceDir: WS,
  bus: { publish: () => {} },
  publishInternal: () => {},
  emit: () => {},
});

const DEMANDE = {
  agent: AGENT,
  tool: "Bash",
  target: "ls -la",
  title: "lister un dossier",
  context: null,
  cwd: WS,
  risk: "low",
};
const regles = () => hub.readRules(AGENT).rules ?? [];

try {
  // ---------- R0 : le compteur a vide ----------
  check(regles().length === 0, "R0: aucune regle au depart, le compteur rend zero");

  // ---------- R1 : sans regle, l'action se DEMANDE ----------
  const d1 = hub.request({ ...DEMANDE });
  check(
    d1.auto !== true && Boolean(d1.approval_id),
    "R1: sans regle, l'action part en file d'attente"
  );

  // ---------- R2 : accorder une regle durable ----------
  hub.decide({ approval_id: d1.approval_id, decision: "approved", by: "ui", scope: "always" });
  const apresOctroi = regles();
  check(apresOctroi.length === 1, "R2: la regle EXISTE apres un octroi durable");
  // Falsification demandee : une regle accordee INVISIBLE dans la liste est
  // un echec. C'est la meme lecture qui sert l'ecran (approval.rules).
  check(
    typeof apresOctroi[0]?.rule === "string" && apresOctroi[0].rule.length > 0,
    "R2: elle est VISIBLE et nommee dans la liste que lit l'ecran"
  );
  check(
    Boolean(apresOctroi[0]?.created_at),
    "R2: elle porte sa date d'octroi - une permission sans age ne se juge pas"
  );
  const laRegle = apresOctroi[0].rule;

  // ---------- R3 : L'EFFET ----------
  const d2 = hub.request({ ...DEMANDE });
  check(
    d2.auto === true && d2.decision === "approved",
    "R3: la meme action est desormais auto-approuvee - la regle FAIT quelque chose"
  );
  check(
    (regles()[0]?.uses ?? 0) >= 1,
    "R3: l'usage est compte, donc l'auto-approbation est tracee"
  );

  // ---------- R4 : LA CESSATION DE L'EFFET ----------
  const r = hub.revokeRule(AGENT, laRegle);
  check(r.revoked === true, "R4: la revocation se declare faite");
  const d3 = hub.request({ ...DEMANDE });
  check(
    d3.auto !== true && Boolean(d3.approval_id),
    "R4: LA MEME ACTION EST DE NOUVEAU DEMANDEE - l'effet a cesse"
  );

  // ---------- R5 : elle ne survit nulle part ----------
  check(regles().length === 0, "R5: la regle a disparu de la liste");
  const fichier = path.join(WS, "agents", AGENT, "allowrules.json");
  const brut = fs.existsSync(fichier) ? fs.readFileSync(fichier, "utf8") : "";
  check(
    !brut.includes(laRegle),
    "R5: elle ne survit pas non plus SUR LE DISQUE (pas de reste qui reviendrait au redemarrage)"
  );
  // Un hub tout neuf, qui ne partage aucune memoire avec le precedent, doit
  // lui aussi la redemander. Sans ce controle, une regle encore en cache
  // passerait inapercue.
  const hub2 = new ApprovalHub({
    dir: path.join(WS, "services", "hub"),
    workspaceDir: WS,
    bus: { publish: () => {} },
    publishInternal: () => {},
    emit: () => {},
  });
  const d4 = hub2.request({ ...DEMANDE });
  check(
    d4.auto !== true,
    "R5: un moteur redemarre a froid la redemande aussi - rien ne l'a ressuscitee"
  );

  // ---------- R6 : le compteur sait dire autre chose que zero ----------
  // Sans ce controle, R4 et R5 passeraient au vert meme si la lecture des
  // regles etait cassee et rendait toujours une liste vide.
  hub.decide({ approval_id: d3.approval_id, decision: "approved", by: "ui", scope: "always" });
  check(
    regles().length === 1,
    "R6: le compteur remonte a 1 - il mesure vraiment, il ne rend pas zero par principe"
  );

  // ---------- R7 : "une fois" ne cree JAMAIS de regle ----------
  hub.revokeRule(AGENT, regles()[0].rule);
  const d5 = hub.request({ ...DEMANDE });
  hub.decide({ approval_id: d5.approval_id, decision: "approved", by: "ui", scope: "once" });
  check(
    regles().length === 0,
    "R7: un octroi 'une fois' ne laisse aucune regle derriere lui"
  );
} finally {
  fs.rmSync(WS, { recursive: true, force: true });
}

console.log(echecs === 0 ? "\nTOUT VERT" : `\n${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
