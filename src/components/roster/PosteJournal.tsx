// SURFACE ACTIONS MACHINE (Lot 4). Panneau LECTURE SEULE du journal du poste de
// travail : les actions machine des agents (web, fenetres, saisie ciblee, shell).
//
// La liste vient du DISQUE (poste-journal.ndjson), reemise ENTIERE par le moteur
// a chaque action (event poste.journal) - l'ecran = le disque, aucune derivation
// cote front (meme regle que l'intendance / le planning). Aucune action
// d'ecriture : ce panneau ne fait que MONTRER. Le pixel n'est pas teste ici
// (temoin visuel = recette Matteo) ; la garantie "l'ecran = le disque" est
// falsifiee cote moteur (test-poste-surface, levier poste-journal-ecran-vide).

import type { LignePosteEcran } from "@/lib/agentHost";
import { AgentAvatar } from "./AgentAvatar";

function classeStatut(s: string): string {
  if (s === "ok") return "text-emerald-400";
  if (s === "echec") return "text-red-400";
  if (s === "en-cours") return "text-amber-400"; // geste commence, resultat pas encore ecrit (fusion Point 4)
  return "text-rk-dim"; // inconnu
}

function heure(ts: string | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function PosteJournal({ lignes, onClose }: { lignes: LignePosteEcran[]; onClose: () => void }) {
  return (
    <div
      data-surface="poste-journal"
      className="absolute inset-0 z-20 flex items-center justify-center bg-rk-voile p-8"
    >
      <div className="flex max-h-[80vh] w-[640px] flex-col overflow-hidden border border-rk-line bg-rk-panel">
        <div className="flex flex-none items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[12px] font-bold uppercase tracking-[0.18em] text-rk-bright">
            Actions machine{lignes.length > 0 ? ` (${lignes.length})` : ""}
          </span>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="text-[18px] leading-none text-rk-faint transition-colors hover:text-rk-bright"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {lignes.length === 0 ? (
            <p className="rk-libelle-fin px-1 py-2">Aucune action machine depuis le démarrage.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {lignes
                .slice()
                .reverse()
                .map((l, i) => (
                  <li
                    key={`${l.ts ?? ""}-${i}`}
                    className="flex items-center gap-2 border border-rk-line px-3 py-2 text-[12px]"
                    data-agent={l.agent}
                    data-statut={l.statut}
                  >
                    <AgentAvatar slug={l.agent} taille={14} etat="actif" />
                    <span className="flex-none truncate text-[10px] font-bold uppercase tracking-[0.05em] text-rk-dim">
                      {l.agent}
                    </span>
                    <span className="flex-none font-mono text-rk-bright">{l.geste}</span>
                    {l.cible ? <span className="min-w-0 truncate text-rk-dim">{l.cible}</span> : null}
                    <span
                      className={["ml-auto flex-none text-[10px] uppercase tracking-[0.05em]", classeStatut(l.statut)].join(
                        " ",
                      )}
                    >
                      {l.statut}
                    </span>
                    {l.ts ? <span className="flex-none text-[10px] text-rk-dim">{heure(l.ts)}</span> : null}
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
