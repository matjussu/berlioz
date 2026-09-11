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
    // A LA LARGEUR D'UNE FICHE (lot 2a, 480 px par defaut), une palette de
    // 560 px debordait sous le bord de la fiche et y etait rognee : elle prend
    // desormais la largeur du composeur, 560 px au plus (lot 2b).
    <div
      data-palette
      className="rk-scale-in absolute bottom-full left-0 z-20 mb-2 w-full max-w-[560px] overflow-hidden border border-rk-rule bg-rk-panel"
    >
      <div className="flex items-baseline justify-between border-b border-rk-line px-4 py-2.5">
        <span className="rk-libelle">Commandes</span>
        <span className="rk-libelle">
          {mesureAbsente
            ? "aucune mesure"
            : `${resultats.length} résultat${resultats.length > 1 ? "s" : ""}`}
        </span>
      </div>

      {mesureAbsente ? (
        // Rien de MESURE : on l'explique au lieu de proposer une liste
        // plausible qui echouerait a l'execution.
        <p className="rk-prose px-4 py-3">
          Les commandes disponibles sont fournies par la session elle-même. Elles apparaîtront
          après le premier démarrage de cet agent.
        </p>
      ) : resultats.length === 0 ? (
        <p className="rk-prose px-4 py-3">Aucune commande ne correspond.</p>
      ) : (
        <div ref={listeRef} className="flex max-h-72 flex-col overflow-y-auto">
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
                  "relative flex items-center gap-3 border-b border-rk-line px-4 py-2.5 text-left transition-colors",
                  actif ? "bg-rk-sel" : "hover:bg-rk-sel",
                ].join(" ")}
              >
                {/* Le filet de curseur est en encre : parcourir une liste
                    n'est pas encore agir. Le vermillon reste pour le fragment
                    deja saisi, qui dit ou en est le geste. */}
                {actif && <span className="absolute top-0 bottom-0 left-0 w-[3px] bg-rk-rule" />}
                <span
                  className={`w-[110px] flex-none text-[13px] ${actif ? "text-rk-bright" : "text-rk-mid"}`}
                >
                  /<span className="text-rk-accent-txt">{c.name.slice(0, filtre.length)}</span>
                  {c.name.slice(filtre.length)}
                </span>
                <span className="flex-1 truncate text-[12.5px] text-rk-dim">
                  {c.description ?? ""}
                </span>
                {actif && <span className="rk-libelle-fin">↵</span>}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex gap-5 border-t border-rk-line px-4 py-2.5">
        <span className="rk-libelle-fin">↑↓ naviguer</span>
        <span className="rk-libelle-fin">↵ exécuter</span>
        <span className="rk-libelle-fin">esc fermer</span>
      </div>
    </div>
  );
}
