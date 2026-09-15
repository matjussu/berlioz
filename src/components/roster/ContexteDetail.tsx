// Panneau de DÉTAIL du contexte (Lot 4, détail-au-clic). S'ouvre au clic sur la
// cellule Contexte de la barre d'état. Principe verrouillé : l'essentiel reste
// visible (le pourcentage), le détail apparaît au clic - on n'encombre pas la
// barre.
//
// Il ne MESURE rien : il PROJETTE ce que Lot 3 a déjà mesuré. La répartition
// vient de getContextUsage (context.usage_detail), les compteurs de st.usage.
// Toute la décision - et ses garanties « mesuré, jamais fabriqué », « les
// différées hors du total », « une catégorie inconnue s'écrit », « cache lu et
// créé séparés » - vit dans les sélecteurs purs contexte-detail.mjs et
// barre-etat.mjs, testés sans visuel. Ici, l'affichage.
//
// FORME /context (ordre 2026-09-15-2053, sous-lot C). Le damier 1q est retiré :
// la vue reprend celle du CLI - titre « Fenêtre de contexte » avec l'occupé, la
// fenêtre et le pourcentage mesurés ; une barre segmentée (les petites catégories
// groupées sous « Autres ») ; une ligne par catégorie, TOUTES, les différées à part
// et « non compté » ; puis les outils MCP, les agents personnalisés et les
// fichiers mémoire, dépliables. Les compteurs 1r ne changent pas. Il s'ouvre DANS
// la fiche, au-dessus de la barre, et défile au besoin (borné à 55 %).

import type { ReactNode, RefObject } from "react";
import { vueContexte, type LigneContexte, type SectionContexte } from "@/lib/contexte-detail.mjs";
import { compteursSession } from "@/lib/barre-etat.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatTokens, formatCout, formatDuree } from "@/lib/format";
import { NonMesure } from "./NonMesure";
import type { ObservedState } from "@/lib/agentHost";

/** Levier regle 9 (lot 2c) : cache lu et cache cree confondus en une somme. */
const SABOTE_CACHE = uiSabotaged("cache-lu-cree-confondus");

/** Leviers regle 9 de la vue (Lot 4, puis sous-lot C), injectes dans vueContexte. */
const LEVIERS_VUE = {
  inventee: uiSabotaged("contexte-detail-invente"),
  differesComptes: uiSabotaged("contexte-differes-comptes"),
  inconnueAvalee: uiSabotaged("contexte-categorie-inconnue-avalee"),
};

/** Une decimale, comme le CLI (« 45,9 % »). */
const PCT = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function LigneCategorie({ l }: { l: LigneContexte }) {
  return (
    <div data-ligne-ctx={l.nom} className={l.differee ? "rk-ctx-ligne rk-ctx-ligne--differee" : "rk-ctx-ligne"}>
      <span className="rk-pastille" data-pastille={l.texture} aria-hidden="true" />
      <span className="rk-ctx-nom">{l.nom}</span>
      <span className="rk-ctx-tokens tabular-nums">{formatTokens(l.tokens)}</span>
      <span className="rk-ctx-pct tabular-nums">
        {/* Une differee est HORS du total (le SDK l'exclut) : elle n'a pas de part. */}
        {l.differee ? "non compté" : l.pct == null ? <NonMesure quoi="Part de la fenêtre" /> : `${PCT.format(l.pct)} %`}
      </span>
    </div>
  );
}

function Element({ nom, sous, tokens }: { nom: string; sous?: string; tokens: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-[3px]">
      <span className="min-w-0 truncate text-rk-text">
        {nom}
        {sous ? <span className="ml-2 rk-libelle-fin">{sous}</span> : null}
      </span>
      <span className="flex-none tabular-nums text-rk-strong">{formatTokens(tokens)}</span>
    </div>
  );
}

function Depliable<T>({ cle, titre, section, children }: { cle: string; titre: string; section: SectionContexte<T> | null; children: ReactNode }) {
  // Un champ que getContextUsage n'a pas rendu (ou vide) n'a pas de section : jamais « 0 ».
  if (!section) return null;
  return (
    <details data-depliable={cle} className="rk-ctx-depliable">
      <summary className="rk-ctx-resume">
        <span className="rk-ctx-nom">{titre}</span>
        <span className="rk-ctx-tokens tabular-nums">{formatTokens(section.tokens)}</span>
        <span data-nombre className="rk-ctx-pct tabular-nums">
          {section.nombre}
        </span>
      </summary>
      <div className="rk-ctx-elements">{children}</div>
    </details>
  );
}

function Compteur({ cle, libelle, valeur, cout = false }: { cle: string; libelle: string; valeur: string; cout?: boolean }) {
  return (
    <div data-compteur={cle} className={cout ? "rk-compteur rk-compteur--cout" : "rk-compteur"}>
      <span className="rk-compteur-k">{libelle}</span>
      <span className="rk-compteur-v">{valeur}</span>
    </div>
  );
}

export function ContexteDetail({
  context,
  usage,
  refBloc,
}: {
  context: ObservedState["context"] | undefined;
  usage: ObservedState["usage"] | undefined;
  refBloc?: RefObject<HTMLDivElement | null>;
}) {
  // Les leviers sont INJECTÉS (uiSabotage est localStorage-only) : les sélecteurs
  // purs restent testables en node, les garanties vivent dans leurs vecteurs.
  const vue = vueContexte(context, LEVIERS_VUE);
  const compteurs = compteursSession(usage, { sabote: SABOTE_CACHE });
  const autres = vue?.segments.find((s) => s.membres);
  const occupe =
    vue?.total != null && vue.fenetre != null
      ? `${formatTokens(vue.total)} / ${formatTokens(vue.fenetre)}${vue.percent != null ? ` (${Math.round(vue.percent)} %)` : ""}`
      : null;
  const titre = ["Fenêtre de contexte", occupe].filter(Boolean).join(" · ");

  return (
    <div ref={refBloc} role="region" aria-label="Détail du contexte" data-surface="contexte-detail" className="rk-detail">
      <div className="rk-detail-titre">{titre}</div>
      {vue ? (
        <>
          {vue.segments.length > 0 && (
            <>
              <div data-barre-ctx aria-hidden="true" className="rk-ctx-barre">
                {vue.segments.map((s) => (
                  <i
                    key={s.nom}
                    data-segment={s.nom}
                    data-texture={s.texture}
                    title={`${s.nom} · ${formatTokens(s.tokens)}`}
                    // Largeur PROPORTIONNELLE aux tokens (flex-basis 0, aucune bordure
                    // par segment) : la barre est une mesure, pas une decoration.
                    style={{ flexGrow: s.tokens }}
                  />
                ))}
              </div>
              {autres && (
                <div data-autres className="rk-ctx-autres">
                  Autres : {autres.membres?.join(", ")}
                </div>
              )}
            </>
          )}
          <div data-liste-ctx className="rk-ctx-liste">
            {vue.lignes.map((l) => (
              <LigneCategorie key={`${l.nom}${l.differee ? "-d" : ""}`} l={l} />
            ))}
          </div>
          <Depliable cle="outils-mcp" titre="Outils MCP" section={vue.outilsMcp}>
            {vue.outilsMcp?.elements.map((t) => (
              <Element
                key={`${t.serverName}/${t.name}`}
                nom={t.name}
                sous={t.isLoaded === false ? `${t.serverName} · non chargé` : t.serverName}
                tokens={t.tokens}
              />
            ))}
          </Depliable>
          <Depliable cle="agents" titre="Agents personnalisés" section={vue.agents}>
            {vue.agents?.elements.map((a) => (
              <Element key={`${a.source}/${a.agentType}`} nom={a.agentType} sous={a.source} tokens={a.tokens} />
            ))}
          </Depliable>
          <Depliable cle="memoire" titre="Fichiers mémoire" section={vue.memoire}>
            {vue.memoire?.elements.map((f) => (
              <Element key={f.path} nom={f.path} sous={f.type} tokens={f.tokens} />
            ))}
          </Depliable>
        </>
      ) : (
        <NonMesure quoi="Répartition du contexte" />
      )}

      {compteurs ? (
        <div className="rk-compteurs">
          <Compteur cle="entree" libelle="Entrée" valeur={formatTokens(compteurs.entree)} />
          <Compteur cle="sortie" libelle="Sortie" valeur={formatTokens(compteurs.sortie)} />
          <Compteur cle="tours" libelle="Tours" valeur={String(compteurs.tours)} />
          <Compteur cle="cache-lu" libelle="Cache lu" valeur={formatTokens(compteurs.cache_lu)} />
          <Compteur cle="cache-cree" libelle="Cache créé" valeur={formatTokens(compteurs.cache_cree)} />
          <Compteur cle="duree" libelle="Durée cumulée" valeur={formatDuree(compteurs.duree_ms)} />
          {/* "Cumulé", pas "de la conversation" : la remise à zéro de ce cumul
              à chaque session n'a pas été examinée (state.mjs, NON_EXAMINES). */}
          <Compteur cle="cout" libelle="Coût cumulé" valeur={formatCout(compteurs.cout_usd)} cout />
        </div>
      ) : (
        <div className="mt-3">
          <NonMesure quoi="Compteurs de session" />
        </div>
      )}
    </div>
  );
}
