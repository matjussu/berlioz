// PALETTE DE COMMANDES (design 5b). S'ouvre en tapant "/" dans la zone de
// saisie, au-dessus d'elle.
//
// REGLE TENUE ICI : les commandes listees sont celles que la SESSION expose
// reellement (`slash_commands_names`, mesure du message system/init), jamais
// une liste ecrite en dur. La maquette montre /clear /compact /cost
// /changelog ; les reprendre telles quelles proposerait des commandes qui
// n'existent peut-etre pas, et l'utilisateur croirait a une commande cassee.
//
// Corollaire assume : pour un agent qui n'a jamais tourne, on ne connait
// AUCUNE commande - on le dit, au lieu d'afficher une liste plausible.
//
// Les descriptions ne sont affichees que si le SDK en fournit une. On n'en
// invente pas : une description approximative sur une commande qui agit
// serait pire qu'une absence de description.

import { useEffect, useMemo, useRef, useState } from "react";

export interface Commande {
  name: string;
  description: string | null;
}

export function CommandPalette({
  commandes,
  saisie,
  mesureAbsente,
  onExecuter,
  onFermer,
}: {
  commandes: Commande[];
  saisie: string; // texte courant, commence par "/"
  mesureAbsente: boolean;
  onExecuter: (nom: string) => void;
  onFermer: () => void;
}) {
  const filtre = saisie.replace(/^\//, "").toLowerCase();
  const resultats = useMemo(
    () => commandes.filter((c) => c.name.toLowerCase().startsWith(filtre)),
    [commandes, filtre],
  );
  const [curseur, setCurseur] = useState(0);
  const listeRef = useRef<HTMLDivElement>(null);

  useEffect(() => setCurseur(0), [filtre]);

  // Navigation clavier : la palette prend la main sur les fleches et Entree
  // tant qu'elle est ouverte, exactement comme l'annonce son pied de page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onFermer();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setCurseur((c) => Math.min(c + 1, Math.max(resultats.length - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setCurseur((c) => Math.max(c - 1, 0));
      } else if (e.key === "Enter" && resultats.length > 0) {
        e.preventDefault();
        onExecuter(resultats[curseur].name);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [resultats, curseur, onExecuter, onFermer]);

  useEffect(() => {
    listeRef.current?.querySelector('[data-actif="true"]')?.scrollIntoView({ block: "nearest" });
  }, [curseur]);

  return (
    <div className="rk-scale-in absolute bottom-16 left-0 z-20 w-[560px] overflow-hidden rounded-xl border border-[#2c2c2c] bg-[#171717] shadow-[0_16px_48px_rgba(0,0,0,.55)]">
      <div className="flex items-baseline justify-between border-b border-[#222] px-4 py-2.5">
        <span className="text-[11px] tracking-[0.08em] text-rk-faint">COMMANDES</span>
        <span className="text-[11px] text-rk-ghost">
          {mesureAbsente
            ? "aucune mesure"
            : `${resultats.length} résultat${resultats.length > 1 ? "s" : ""}`}
        </span>
      </div>

      {mesureAbsente ? (
        // Rien de MESURE : on l'explique au lieu de proposer une liste
        // plausible qui echouerait a l'execution.
        <p className="px-4 py-3 text-[12.5px] leading-relaxed text-rk-faint">
          Les commandes disponibles sont fournies par la session elle-même. Elles apparaîtront
          après le premier démarrage de cet agent.
        </p>
      ) : resultats.length === 0 ? (
        <p className="px-4 py-3 text-[12.5px] text-rk-faint">Aucune commande ne correspond.</p>
      ) : (
        <div ref={listeRef} className="flex max-h-72 flex-col overflow-y-auto p-1.5">
          {resultats.map((c, i) => {
            const actif = i === curseur;
            return (
              <button
                key={c.name}
                type="button"
                data-actif={actif}
                onMouseEnter={() => setCurseur(i)}
                onClick={() => onExecuter(c.name)}
                className={[
                  "relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
                  actif ? "bg-[#242424]" : "hover:bg-white/[0.03]",
                ].join(" ")}
              >
                {actif && (
                  <span className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-rk-accent" />
                )}
                <span
                  className={`w-[110px] flex-none font-mono text-[13px] ${actif ? "text-rk-bright" : "text-rk-mid"}`}
                >
                  /<span className="text-rk-accent">{c.name.slice(0, filtre.length)}</span>
                  {c.name.slice(filtre.length)}
                </span>
                <span className="flex-1 truncate text-[12.5px] text-rk-dim">
                  {c.description ?? ""}
                </span>
                {actif && <span className="font-mono text-[11px] text-rk-ghost">↵</span>}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex gap-4 border-t border-[#222] px-4 py-2 text-[11px] text-rk-ghost">
        <span>↑↓ naviguer</span>
        <span>↵ exécuter</span>
        <span>esc fermer</span>
      </div>
    </div>
  );
}
