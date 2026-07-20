// LEVIER DE SABOTAGE - reserve aux tests de falsification.
//
// Principe (incident du 2026-07-20) : une garantie doit prouver qu'elle
// sait ECHOUER. On casse volontairement la propriete qu'elle protege et on
// exige qu'elle rougisse. Si elle reste verte, elle ne prouvait rien.
//
// Le sabotage passe par UN SEUL point d'entree, une variable d'environnement
// lue au demarrage. Jamais d'edition manuelle du code de production : une
// falsification doit etre automatisee et rejouable.
//
// En l'absence de ROSTER_SABOTAGE, tout est inactif et le code se comporte
// exactement comme en production.

const active = new Set(
  (process.env.ROSTER_SABOTAGE ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);

/** Sabotages connus. Documente ce que chacun casse, donc ce qu'on teste. */
export const SABOTAGES = {
  "c1-no-force": "le supervisor lit le champ from fourni par l'enfant au lieu de l'imposer",
  "t1-offset-first": "l'offset Telegram avance AVANT la publication (at-most-once)",
  "t3bis-no-trace": "aucune trace d'envoi outbound n'est persistee",
  "a6-allow-child-approval": "un enfant peut emettre une approval-response",
  "p7-no-approver-check": "la verification d'approbateur est desactivee",
  "v2-no-cursor": "le curseur d'ack n'est jamais persiste",
  "gate-always-allow": "le gate PreToolUse autorise tout sans demander",
  "wake-no-inject": "une enveloppe entrante ne declenche aucun tour",
  "t2-no-token-lock": "le verrou 1 token = 1 poller est desactive",
  "lock-no-single-instance": "le lock single-instance est desactive",
  "project-guess": "un ordre sans projet est rattache au projet unique (devinette interdite)",
  "digest-stale-cache": "le digest est relu depuis le cache au lieu d'etre reconstruit",
};

export function sabotaged(name) {
  if (!SABOTAGES[name] && active.has(name)) {
    throw new Error(`sabotage inconnu: ${name}`);
  }
  return active.has(name);
}

export function activeSabotages() {
  return [...active];
}

/** Trace visible : un run sabote ne doit jamais passer pour un run normal. */
export function announceSabotage(write) {
  if (active.size) {
    write({
      event: "sabotage.active",
      params: {
        sabotages: [...active],
        warning: "MODE FALSIFICATION : ce run est volontairement casse.",
      },
    });
  }
}
