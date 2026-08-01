// FICHE D'UN ORDRE - tout ce que le bus sait de lui.
//
// La chronologie est le coeur de cette fiche : envoye, accuse, bloque,
// debloque, livre, clos. Chaque etape porte SON horodatage, et une etape qui
// n'a pas eu lieu n'est pas affichee en gris - elle est absente. Une
// chronologie qui montrerait les six etapes toujours, dont quatre eteintes,
// suggererait un parcours obligatoire qui n'existe pas.
//
// LE GESTE DE CLOTURE VIT ICI. Le moteur sait que l'agent a livre ; il ne peut
// pas savoir que l'humain a regarde et considere l'affaire finie. C'est le seul
// endroit ou ce geste a un sens, parce que c'est le seul ou on vient de lire ce
// que l'agent a rendu.

import type { OrderView } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { NonMesure } from "./NonMesure";
import { libelleProjet } from "@/lib/non-classe.mjs";

function Etape({ libelle, at, motif }: { libelle: string; at: string | null; motif?: string | null }) {
  if (!at) return null;
  return (
    <div className="grid grid-cols-[130px_1fr] items-baseline gap-4 border-b border-rk-line py-2.5">
      <span className="rk-libelle">{libelle}</span>
      <span className="min-w-0">
        <span className="text-[12.5px] text-rk-text">{formatRelative(at)}</span>
        {motif && <span className="rk-prose mt-1 block text-[12px]">{motif}</span>}
      </span>
    </div>
  );
}

export function FicheOrdre({
  ordre,
  aval,
  onFermer,
  onClore,
  onRouvrir,
}: {
  ordre: OrderView;
  /** Les ordres qui attendent celui-ci, deja resolus par le moteur. */
  aval: OrderView[];
  onFermer: () => void;
  onClore: (order_id: string) => void;
  onRouvrir: (order_id: string) => void;
}) {
  return (
    <div
      data-surface="fiche-ordre"
      className="rk-fade fixed inset-0 z-50 flex items-center justify-center bg-rk-voile p-8"
      onClick={onFermer}
    >
      <div
        className="rk-scale-in flex max-h-full w-[680px] flex-col overflow-hidden border border-rk-rule bg-rk-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Ordre ${ordre.order_id}`}
      >
        <div className="flex flex-none items-start justify-between gap-4 border-b border-rk-rule px-6 py-4">
          <div className="min-w-0">
            <div className="rk-libelle-fin">{ordre.order_id}</div>
            <div className="mt-1 text-[14px] leading-[1.4] font-semibold text-rk-bright">
              {ordre.title}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <span className="rk-libelle">{ordre.from} vers {ordre.to}</span>
              <span className="rk-libelle">priorité {ordre.priority}</span>
              {/* `libelleProjet` rend la valeur reservee INVISIBLE : meme si ce
                  bloc oubliait le cas, la chaine technique ne pourrait pas
                  atteindre l'ecran. Le test l'interdit explicitement. */}
              {libelleProjet(ordre.project) === null ? (
                <span className="rk-libelle">non rattaché à un projet</span>
              ) : (
                <span className="rk-libelle">projet {libelleProjet(ordre.project)}</span>
              )}
            </div>
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="rk-btn-3 rk-btn-mini flex-none">
            Fermer
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <div className="rk-libelle mb-2">Chronologie</div>
          <Etape libelle="Envoyé" at={ordre.dispatched_at} />
          <Etape libelle="Accusé" at={ordre.acked_at} />
          <Etape libelle="Bloqué" at={ordre.blocked?.at ?? null} motif={ordre.blocked?.reason ?? null} />
          <Etape libelle="Livré" at={ordre.done_at} motif={ordre.summary} />
          <Etape libelle="Clos" at={ordre.clos?.at ?? null} motif={ordre.clos?.note ?? null} />

          <div className="rk-libelle mt-6 mb-2">Échéance</div>
          <div className="text-[12.5px] text-rk-text">
            {ordre.deadline ?? <NonMesure quoi="Échéance" />}
          </div>

          <div className="rk-libelle mt-6 mb-2">
            Ordres à l'arrêt derrière celui-ci{ordre.aval_bloque > 0 ? ` · ${ordre.aval_bloque}` : ""}
          </div>
          {/* LA CONTREPARTIE DE « LES DEPENDANCES NE TIENNENT PAS COMPTE DE LA
              CLOTURE ». Sans cette phrase, un ordre clos dont l'aval reste
              compte a l'arret produit exactement le blocage silencieux qu'on
              vient de remonter ailleurs : l'ecran dirait fini, et trois ordres
              attendraient sans que rien ne le dise. */}
          {ordre.clos && ordre.aval_bloque > 0 && (
            <p className="rk-prose mb-2 text-[12px]">
              Cet ordre est clos, et son aval reste bloqué : clore n'est pas livrer, et le bus ne
              peut pas prouver que ce qu'il attendait a été fait.
            </p>
          )}
          {ordre.aval_bloque === 0 ? (
            <p className="rk-prose text-[12px]">Aucun ordre n'attend celui-ci.</p>
          ) : (
            <div className="flex flex-col">
              {aval.map((o) => (
                <div key={o.order_id} className="flex items-baseline gap-3 border-b border-rk-line py-2">
                  <span className="rk-libelle-fin w-[190px] flex-none truncate">{o.order_id}</span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-rk-text">{o.title}</span>
                  <span className="rk-libelle-fin flex-none">{o.to}</span>
                </div>
              ))}
            </div>
          )}

          {/* Un cycle est une ERREUR DE DISPATCH, pas une donnee : il se
              montre, il ne se corrige pas en silence. */}
          {ordre.cycle && (
            <div className="mt-4 border border-rk-line border-l-[3px] border-l-rk-accent px-4 py-3">
              <div className="rk-libelle-fort text-rk-accent-txt">Dépendance circulaire</div>
              <p className="rk-prose mt-1.5 text-[12px]">
                Ces ordres s'attendent mutuellement, aucun ne peut avancer : {ordre.cycle.join(" puis ")}.
                C'est une erreur de dispatch, à corriger à l'émission.
              </p>
            </div>
          )}
          {ordre.amont_inconnu.length > 0 && (
            <div className="mt-4 border border-rk-line px-4 py-3">
              <div className="rk-libelle">Amont inconnu du bus</div>
              <p className="rk-prose mt-1.5 text-[12px]">
                Cet ordre déclare attendre {ordre.amont_inconnu.join(", ")}, que le bus n'a jamais
                vu. On ne peut pas prouver qu'ils sont livrés : ils sont donc comptés comme
                bloquants.
              </p>
            </div>
          )}
        </div>

        {/* LE GESTE DE CLOTURE, OFFERT QUEL QUE SOIT L'ETAT (arbitrage Matteo
            du 01/08, 11h58).

            IL ETAIT GATE sur `status === "done"`, et le motif ecrit ici etait
            « clore un ordre en cours n'aurait aucun sens ». Matteo a tranche
            l'inverse, et sa definition remplace ce motif : clore veut dire
            « je considere que c'est fini », c'est SON geste et non une
            consequence mecanique de ce qu'un agent a declare. C'est reversible,
            puisque rouvrir est expose avec.

            LA REGLE CHANGE ICI POUR LES DEUX SURFACES. Ce n'est pas un mobile
            qui deroge : deux surfaces qui ne s'accordent pas sur la
            DISPONIBILITE d'un geste, c'est la divergence qu'on a reparee le
            matin meme sur `clos`.

            CE QUE LE GATE PROTEGEAIT SANS QUE CE SOIT ECRIT : il rendait
            `clos ⊆ done` vrai par construction. Trois calculs en dependaient
            sans tester `clos` - les deux listes d'alerte, corrigees le meme
            jour, et les dependances, qui ne le sont PAS et ne doivent pas
            l'etre. */}
        <div className="flex flex-none items-center gap-3 border-t border-rk-rule px-6 py-3.5">
          {ordre.clos ? (
            <>
              <span className="rk-libelle flex-1">Clos {formatRelative(ordre.clos.at)}.</span>
              <button type="button" onClick={() => onRouvrir(ordre.order_id)} className="rk-btn-3">
                Rouvrir
              </button>
            </>
          ) : (
            <>
              <span className="rk-prose flex-1 text-[12px]">
                {ordre.status === "done"
                  ? "Livré par l'agent. La clôture dit que vous avez regardé et que c'est intégré."
                  : "Clore dit que vous considérez l'affaire finie, quoi qu'en dise le bus. Réversible."}
              </span>
              <button type="button" onClick={() => onClore(ordre.order_id)} className="rk-btn">
                Marquer clos
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
