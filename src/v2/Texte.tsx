// Le texte écrit par un agent : gras, code et listes, rien d'autre. Tout passe en
// texte React, jamais en HTML.

const MORCEAUX = /(\*\*[^*]+\*\*|`[^`]+`)/;

export function EnLigne({ children }: { children: string }) {
  return children.split(MORCEAUX).map((m, i) =>
    m.startsWith("**") && m.length > 4 ? (
      <strong key={i}>{m.slice(2, -2)}</strong>
    ) : m.startsWith("`") && m.length > 2 ? (
      <code key={i}>{m.slice(1, -1)}</code>
    ) : (
      m
    ),
  );
}

export function Lignes({ children }: { children: string }) {
  return children
    .split("\n")
    .filter((l) => l.trim())
    .map((l, i) => {
      const puce = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/.exec(l);
      return (
        <p key={i} className={puce ? "v2-puce-texte" : undefined}>
          <EnLigne>{puce ? puce[1] : l}</EnLigne>
        </p>
      );
    });
}
