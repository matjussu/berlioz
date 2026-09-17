// RENDU DE LA REPONSE D'AGENT EN MARKDOWN (refonte chat, lot B, 2026-09-17).
//
// La bulle agent rendait `m.text` brut ; elle rend desormais le Markdown que les
// modeles emettent. L'arbre vient du parseur PUR (lib/markdown-agent.mjs), et ce
// composant se contente de le mapper sur des elements React - donc React ECHAPPE
// tout texte par construction : un `<script>` dans la reponse d'agent s'affiche
// comme du texte, il ne devient jamais un element. C'est la garantie "aucune
// injection", et elle est STRUCTURELLE : on ne l'obtient pas par un nettoyage
// qu'on pourrait oublier, mais parce que le seul texte injecte passe par les
// enfants JSX. Les deux leviers ci-dessous la rendent FALSIFIABLE (regle 9).
//
// TROIS LEVIERS (uiSabotage, inertes en prod ou la cle localStorage n'existe pas) :
//   - `markdown-non-rendu` : on retombe sur le texte BRUT (l'etat d'avant le lot B).
//     Le vecteur qui exige des titres/listes structures doit alors ROUGIR.
//   - `markdown-echappement-desarme` : on rend le texte via dangerouslySetInnerHTML
//     au lieu des enfants JSX. Le `<img onerror>` / `<script>` de la reponse
//     devient alors un vrai element, et le vecteur qui exige "aucun element
//     executable" doit ROUGIR. C'est le mode de regression le plus probable
//     (adopter un rendu HTML sans echappement) : le levier le rejoue.
//   - `markdown-lien-schema-non-filtre` : passe au parseur, un `[x](javascript:)`
//     redevient une ancre cliquable (falsification portee par le parseur).

import { useMemo } from "react";
import type { Bloc, NoeudInline } from "@/lib/markdown-agent.mjs";
import { analyserMarkdown } from "@/lib/markdown-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";

const NON_RENDU = uiSabotaged("markdown-non-rendu");
const ECHAPPEMENT_DESARME = uiSabotaged("markdown-echappement-desarme");
const SCHEMA_NON_FILTRE = uiSabotaged("markdown-lien-schema-non-filtre");

/** Un lien externe s'ouvre hors de la surface et ne fuit pas de referent. */
const REL_LIEN = "noreferrer noopener nofollow";

function rendreInline(noeuds: NoeudInline[]): React.ReactNode {
  return noeuds.map((n, i) => {
    switch (n.type) {
      case "texte":
        return <span key={i}>{n.valeur}</span>;
      case "gras":
        return <strong key={i}>{rendreInline(n.contenu)}</strong>;
      case "italique":
        return <em key={i}>{rendreInline(n.contenu)}</em>;
      case "code":
        return (
          <code key={i} className="rk-md-code">
            {n.valeur}
          </code>
        );
      case "lien":
        // Schema refusé (href null) : on garde le libelle, PAS l'ancre. Un
        // javascript: ne devient donc jamais cliquable.
        if (n.href === null) return <span key={i}>{rendreInline(n.contenu)}</span>;
        return (
          <a key={i} className="rk-md-lien" href={n.href} target="_blank" rel={REL_LIEN}>
            {rendreInline(n.contenu)}
          </a>
        );
      default:
        return null;
    }
  });
}

function rendreBloc(bloc: Bloc, i: number): React.ReactNode {
  switch (bloc.type) {
    case "titre":
      // Un titre DANS un fil : role/aria-level plutot qu'un <h1-6> natif, qui
      // polluerait le plan de la page (le fil est un role="log"). Mono GRAS +
      // filet de separation par la classe (jamais Archivo Black, reserve au chrome).
      return (
        <div key={i} className={`rk-md-titre rk-md-titre-${bloc.niveau}`} role="heading" aria-level={bloc.niveau}>
          {rendreInline(bloc.contenu)}
        </div>
      );
    case "paragraphe":
      return (
        <p key={i} className="rk-md-p">
          {rendreInline(bloc.contenu)}
        </p>
      );
    case "liste": {
      const items = bloc.items.map((it, j) => <li key={j}>{rendreInline(it)}</li>);
      return bloc.ordonnee ? (
        <ol key={i} className="rk-md-liste rk-md-liste-num">
          {items}
        </ol>
      ) : (
        <ul key={i} className="rk-md-liste">
          {items}
        </ul>
      );
    }
    case "bloc-code":
      return (
        <pre key={i} className="rk-md-bloc" data-langue={bloc.langue ?? undefined}>
          <code>{bloc.code}</code>
        </pre>
      );
    case "separateur":
      return <hr key={i} className="rk-md-filet" />;
    default:
      return null;
  }
}

/**
 * Le corps d'une bulle agent entrante, rendu en Markdown. `enCours` ajoute le
 * curseur de flux (un carre plein qui bat) tant que la reponse n'est pas close.
 */
export function MessageMarkdown({ texte, enCours }: { texte: string; enCours: boolean }) {
  const blocs = useMemo(() => analyserMarkdown(texte, { schemaNonFiltre: SCHEMA_NON_FILTRE }), [texte]);

  const curseur = enCours ? (
    // Curseur de flux : en encre, un agent qui ecrit n'attend rien de moi.
    <span className="rk-blink ml-1 inline-block size-[9px] translate-y-[1px] bg-rk-rule" />
  ) : null;

  // LEVIER (falsification) : on retombe sur le texte BRUT d'avant le lot B.
  if (NON_RENDU) {
    return (
      <div className="rk-bulle-agent rk-prose rk-prose-fort whitespace-pre-wrap">
        {texte}
        {curseur}
      </div>
    );
  }

  // LEVIER (falsification) : rendu du texte en HTML SANS echappement. Inerte en
  // prod ; sous ce levier, une injection de la reponse d'agent devient un vrai
  // element, et le vecteur d'injection rougit.
  if (ECHAPPEMENT_DESARME) {
    return (
      <div className="rk-bulle-agent rk-prose rk-prose-fort rk-md">
        <div dangerouslySetInnerHTML={{ __html: texte }} />
        {curseur}
      </div>
    );
  }

  return (
    <div className="rk-bulle-agent rk-prose rk-prose-fort rk-md">
      {blocs.map((b, i) => rendreBloc(b, i))}
      {curseur}
    </div>
  );
}
