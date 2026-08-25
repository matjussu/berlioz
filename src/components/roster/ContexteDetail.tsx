// Panneau de DÉTAIL du contexte (Lot 4, détail-au-clic). S'ouvre au clic sur la
// jauge de la barre d'état. Principe verrouillé : l'essentiel reste visible (la
// jauge), le détail apparaît au clic - on n'encombre pas la barre.
//
// Il ne MESURE rien : il PROJETTE ce que Lot 3 a déjà mesuré. La répartition
// façon /context vient de getContextUsage (context.usage_detail), le résumé de
// session de st.usage. Toute la logique de sélection - et sa garantie
// "mesuré, jamais fabriqué" - vit dans le sélecteur pur contexte-detail.mjs,
// testé sans visuel. Ici, seul l'affichage.

import { repartitionContexte, resumeUsage } from "@/lib/contexte-detail.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatTokens, formatCout, formatDuree } from "@/lib/format";
import { NonMesure } from "./NonMesure";
import type { ObservedState } from "@/lib/agentHost";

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

function Cellule({ libelle, valeur }: { libelle: string; valeur: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="rk-libelle-fin">{libelle}</span>
      <span className="tabular-nums text-rk-strong">{valeur}</span>
    </div>
  );
}

export function ContexteDetail({
  context,
  usage,
}: {
  context: ObservedState["context"] | undefined;
  usage: ObservedState["usage"] | undefined;
}) {
  // Le levier est INJECTÉ (uiSabotage est localStorage-only) : le sélecteur pur
  // reste testable en node, la garantie "jamais fabriqué" vit dans le vecteur.
  const rep = repartitionContexte(context, { sabote: uiSabotaged("contexte-detail-invente") });
  const resume = resumeUsage(usage);

  return (
    <div
      role="dialog"
      aria-label="Détail du contexte"
      data-surface="contexte-detail"
      className="absolute bottom-full left-0 z-50 mb-2 max-h-[60vh] w-80 overflow-y-auto rounded-sm border border-rk-rule bg-rk-footer p-4 text-[12px] text-rk-mid shadow-[0_-6px_24px_rgba(0,0,0,0.35)]"
    >
      <div className="rk-libelle-fort mb-2">Répartition du contexte</div>
      {rep ? (
        <div className="flex flex-col divide-y divide-rk-line">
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
      ) : (
        <NonMesure quoi="Répartition" />
      )}

      <div className="rk-libelle-fort mt-3 mb-2 border-t border-rk-rule pt-3">Session</div>
      {resume ? (
        <div className="grid grid-cols-2 gap-x-5 gap-y-1">
          <Cellule libelle="Entrée" valeur={formatTokens(resume.tokens_in)} />
          <Cellule libelle="Sortie" valeur={formatTokens(resume.tokens_out)} />
          <Cellule libelle="Cache" valeur={formatTokens(resume.cache)} />
          <Cellule libelle="Coût" valeur={formatCout(resume.cout_usd)} />
          <Cellule libelle="Tours" valeur={String(resume.tours)} />
          <Cellule libelle="Durée" valeur={formatDuree(resume.duree_ms)} />
        </div>
      ) : (
        <NonMesure quoi="Session" />
      )}
    </div>
  );
}
