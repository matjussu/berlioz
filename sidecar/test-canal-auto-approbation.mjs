// Vecteur AUTO-APPROBATION DU PROPRIETAIRE (lot 2A, 22/09, ordre 2026-09-22-0955).
//
// A la creation d'un canal par tap, le proprietaire (le compte AUTHENTIFIE qui a
// confirme le deep link sur le bot manager, `managed_bot.user`) est appaire
// d'office : servi sans etape manuelle, et approbateur de ses actions d'agent.
// La garantie de securite (regle 9) : un chat qui n'est PAS le proprietaire reste
// soumis au default-deny du pairing - il n'est ni auto-approuve ni servi.
//
// DEUX niveaux d'assertion :
//  - DATA (independant du levier) : l'auto-approbation ecrit le proprietaire dans
//    chats + approvers, et LUI SEUL. Un inconnu n'apparait jamais dans chats.
//  - GATE (falsifiable) : isPaired sert le proprietaire, PAS l'inconnu.
//
// FALSIFICATION : ROSTER_SABOTAGE=canal-sert-inconnu node test-canal-auto-approbation.mjs
//   -> isPaired rend true pour n'importe quel chat -> "un inconnu n'est pas servi"
//   ROUGIT (et elle seule : les assertions DATA et isApprover restent vertes, ce qui
//   prouve que le levier casse le GATE, pas l'auto-approbation ni l'approbation d'action).
//
// Usage : node sidecar/test-canal-auto-approbation.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-auto-approb-"));
const owner = { id: 111, first_name: "Alice", last_name: "Martin" };
const inconnu = { id: 222, first_name: "Eve" };

try {
  const c = new TelegramConnector({ dir: WS, slug: "t", agent: "a" });

  // ---------- avant : rien n'est appaire (check DATA, insensible au levier : c'est
  // le GATE que le levier casse, pas le contenu de l'allowlist) ----------
  check(Object.keys(c.allowlist.chats).length === 0, "A0: avant l'auto-approbation, aucun chat n'est appaire (etat connu)");

  const res = c.autoApprouverProprietaire(owner);

  // ---------- DATA (independant du levier) : le proprietaire, et lui seul ----------
  check(!!c.allowlist.chats["111"], "T1: le proprietaire est appaire (present dans chats)");
  check(c.allowlist.chats["111"]?.proprietaire === true, "T1: son entree porte la marque proprietaire");
  check(c.allowlist.chats["111"]?.name === "Alice Martin", "T1: le nom vient du compte authentifie, jamais code en dur");
  check((c.allowlist.approvers ?? []).includes(111), "T1: le proprietaire devient approbateur de ses actions d'agent");
  check(!c.allowlist.chats["222"], "T1: un inconnu N'EST PAS appaire (absent de chats)");
  check(res?.proprietaire === true, "T1: la methode rend l'entree creee");

  // ---------- GATE (falsifiable par canal-sert-inconnu) ----------
  check(c.isPaired(111) === true, "T2: le proprietaire est SERVI (isPaired)");
  check(
    c.isPaired(222) === false,
    "T2: un INCONNU n'est pas servi (default-deny)  <-- ROUGIT sous canal-sert-inconnu"
  );
  // isApprover a son PROPRE levier (p7-no-approver-check), pas canal-sert-inconnu :
  // ces deux-la restent vertes sous le levier de ce vecteur, ce qui le rend discriminant.
  check(c.isApprover(111) === true, "T2: le proprietaire peut approuver les actions d'agent");
  check(c.isApprover(222) === false, "T2: un inconnu ne peut pas approuver les actions d'agent");

  // ---------- user invalide -> no-op sur ----------
  const WS2 = fs.mkdtempSync(path.join(os.tmpdir(), "roster-auto-approb2-"));
  const c2 = new TelegramConnector({ dir: WS2, slug: "t2", agent: "a" });
  check(
    c2.autoApprouverProprietaire(null) === null && c2.autoApprouverProprietaire({}) === null,
    "T3: un user absent ou sans id -> no-op (rend null)"
  );
  check(Object.keys(c2.allowlist.chats).length === 0, "T3: aucun chat cree sur un user invalide");
  fs.rmSync(WS2, { recursive: true, force: true });

  console.log(echecs === 0 ? "\ntest-canal-auto-approbation : TOUT VERT" : `\ntest-canal-auto-approbation : ${echecs} echec(s)`);
} finally {
  fs.rmSync(WS, { recursive: true, force: true });
}

process.exit(echecs ? 1 : 0);
