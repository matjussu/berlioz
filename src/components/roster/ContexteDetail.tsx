// Panneau de DÉTAIL du contexte (Lot 4, détail-au-clic). S'ouvre au clic sur la
// cellule Contexte de la barre d'état. Principe verrouillé : l'essentiel reste
// visible (le pourcentage), le détail apparaît au clic - on n'encombre pas la
// barre.
//
// Il ne MESURE rien : il PROJETTE ce que Lot 3 a déjà mesuré. La répartition
// façon /context vient de getContextUsage (context.usage_detail), les compteurs
// de st.usage. Toute la logique de sélection - et ses garanties "mesuré, jamais
// fabriqué", "cache lu et créé séparés" - vit dans les sélecteurs purs
// contexte-detail.mjs et barre-etat.mjs, testés sans visuel. Ici, l'affichage.
//
// FORME 1q + 1r (refonte V7, lot 2c ; maquette `detailHTML`) : le damier (une
// case = la fenêtre divisée par 50) et sa légende, puis les compteurs en cadrans
// ; le coût seul a droit à l'orange. Il s'ouvre DANS la fiche, au-dessus de la
// barre (maquette `.ap-detail`), et non plus en surimpression : à 480 px de
// large, une surimpression de 320 px masquait le fil qu'elle décrivait.
// Rien de l'ancien détail ne se perd : toutes les catégories, les outils MCP et
// les fichiers de mémoire restent dépliables sous le damier.

import type { RefObject } from "react";
import { repartitionContexte } from "@/lib/contexte-detail.mjs";
import { compteursSession, damierContexte } from "@/lib/barre-etat.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatTokens, formatCout, formatDuree } from "@/lib/format";
import { NonMesure } from "./NonMesure";
import type { ObservedState } from "@/lib/agentHost";

/** Levier regle 9 (lot 2c) : cache lu et cache cree confondus en une somme. */
const SABOTE_CACHE = uiSabotaged("cache-lu-cree-confondus");

function Ligne({ nom, tokens, sous }: { nom: string; tokens: number; sous?: string }) {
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
  const rep = repartitionContexte(context, { sabote: uiSabotaged("contexte-detail-invente") });
  const damier = damierContexte({ repartition: rep, fenetre: context?.window ?? null });
  const compteurs = compteursSession(usage, { sabote: SABOTE_CACHE });
  const titre = [
    "Contexte",
    context?.total_tokens != null && context?.window != null
      ? `${formatTokens(context.total_tokens)} / ${formatTokens(context.window)}`
      : null,
    damier ? `1 carré = ${formatTokens(damier.unite)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div ref={refBloc} role="region" aria-label="Détail du contexte" data-surface="contexte-detail" className="rk-detail">
      <div className="rk-detail-titre">{titre}</div>
      {damier ? (
        <div className="rk-detail-ligne">
          <div data-damier aria-hidden="true" className="rk-damier">
            {damier.cases.map((p, i) => (
              <i key={i} data-case={p} />
            ))}
          </div>
          <div className="rk-legende">
            {damier.legende.map((l) => (
              <div key={l.nom} data-legende={l.nom} className="rk-legende-ligne" title={l.detail?.join(", ")}>
                <span className="rk-pastille" data-pastille={l.pastille} />
                <span className="min-w-0 truncate">{l.nom}</span>
                <span className="rk-legende-tokens tabular-nums">{formatTokens(l.tokens)}</span>
                <span className="rk-legende-pct tabular-nums">{l.pct} %</span>
              </div>
            ))}
            <div data-legende="libre" className="rk-legende-ligne rk-legende-ligne--libre">
              <span className="rk-pastille" data-pastille="libre" />
              <span>Libre</span>
              <span className="rk-legende-tokens tabular-nums">{formatTokens(damier.libre.tokens)}</span>
              <span className="rk-legende-pct tabular-nums">{damier.libre.pct} %</span>
            </div>
          </div>
        </div>
      ) : (
        <NonMesure quoi="Répartition du contexte" />
      )}

      {rep && (
        <details className="rk-detail-plus">
          <summary className="rk-libelle-fin cursor-pointer">Toutes les catégories, outils MCP et mémoire</summary>
          <div className="mt-2 flex flex-col divide-y divide-rk-line text-[12px] text-rk-mid">
            <div className="pb-1.5">
              {rep.categories.map((c) => (
                <Ligne key={c.name} nom={c.name} tokens={c.tokens} />
              ))}
            </div>
            {rep.mcpTools.length > 0 ? (
              <div className="py-1.5">
                <div className="rk-libelle-fin mb-1">Outils MCP</div>
                {rep.mcpTools.map((t) => (
                  <Ligne key={`${t.serverName}/${t.name}`} nom={t.name} sous={t.serverName} tokens={t.tokens} />
                ))}
              </div>
            ) : null}
            {rep.memoryFiles.length > 0 ? (
              <div className="py-1.5">
                <div className="rk-libelle-fin mb-1">Mémoire</div>
                {rep.memoryFiles.map((f) => (
                  <Ligne key={f.path} nom={f.path} sous={f.type} tokens={f.tokens} />
                ))}
              </div>
            ) : null}
          </div>
        </details>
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
