// Les fiches ouvertes, à droite de l'accueil, qui se resserre pour leur faire place : une lue, les autres repliées en
// bande. Seule la fiche lue s'attache à son terminal ; le service garde les
// autres, elles retrouvent leur historique en se dépliant.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { AgentAvatar } from "@/components/roster/AgentAvatar";
import { FOND_VISIBLE, LARGEUR_MIN, disposition, type Dock as EtatDock } from "@/lib/dock-agents.mjs";
import { FicheAgent, type Demande } from "./FicheAgent";
import { PuceEtat, cadreAvatar } from "./PuceEtat";
import type { Service } from "./useService";
import type { FicheAgent as Agent } from "./types";

const PAS_CLAVIER = 16;

export function Dock({
  dock,
  largeur,
  agents,
  service,
  demande,
  onOuvrir,
  onFermer,
  onLargeur,
}: {
  dock: EtatDock;
  largeur: number;
  agents: Agent[];
  service: Service;
  demande: Demande | null;
  onOuvrir: (nom: string) => void;
  onFermer: (nom: string) => void;
  onLargeur: (l: number) => void;
}) {
  const refDock = useRef<HTMLElement>(null);
  const [dispo, setDispo] = useState(() => window.innerWidth);
  const [entre, setEntre] = useState(false);
  const [enGlisse, setEnGlisse] = useState(false);
  const glisse = useRef<{ x: number; w: number } | null>(null);

  const fiches = dock.ouverts.flatMap((nom) => agents.find((a) => a.nom === nom) ?? []);
  const lue = fiches.find((a) => a.nom === dock.lue) ?? fiches[fiches.length - 1];
  const ouvert = fiches.length > 0;

  useLayoutEffect(() => {
    const suivre = () => setDispo(refDock.current?.parentElement?.clientWidth ?? window.innerWidth);
    suivre();
    window.addEventListener("resize", suivre);
    return () => window.removeEventListener("resize", suivre);
  }, [ouvert]);

  useEffect(() => {
    if (!ouvert) return setEntre(false);
    const id = requestAnimationFrame(() => setEntre(true));
    return () => cancelAnimationFrame(id);
  }, [ouvert]);

  if (!lue) return null;
  // Seule, une fiche pouvait prendre presque toute la fenêtre : l'accueil garde ici la
  // même place qu'avec plusieurs, de quoi lire un nom et un état.
  const D = disposition({ n: fiches.length, largeur, dispo });
  const reste = fiches.length === 1 ? Math.max(LARGEUR_MIN, dispo - FOND_VISIBLE) : Infinity;
  const L = { ...D, lue: Math.min(D.lue, reste), total: Math.min(D.total, reste), maxLue: Math.min(D.maxLue, reste) };
  const borner = (w: number) => Math.round(Math.min(L.maxLue, Math.max(LARGEUR_MIN, w)));

  const saisir = (e: PointerEvent<HTMLDivElement>) => {
    glisse.current = { x: e.clientX, w: L.lue };
    e.currentTarget.setPointerCapture(e.pointerId);
    setEnGlisse(true);
    e.preventDefault();
  };
  const bouger = (e: PointerEvent<HTMLDivElement>) => {
    if (glisse.current) onLargeur(borner(glisse.current.w + glisse.current.x - e.clientX));
  };
  const lacher = () => {
    glisse.current = null;
    setEnGlisse(false);
  };
  const auClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    const pas = { ArrowLeft: PAS_CLAVIER, ArrowRight: -PAS_CLAVIER }[e.key];
    if (!pas) return;
    e.preventDefault();
    onLargeur(borner(L.lue + pas));
  };

  return (
    <aside
      ref={refDock}
      aria-label="Fiches d'agent"
      data-ouvert={entre ? "" : undefined}
      data-glisse={enGlisse ? "" : undefined}
      className="rk-dock v2-dock"
      style={{ width: L.total }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Largeur de la fiche"
        aria-valuemin={LARGEUR_MIN}
        aria-valuemax={L.maxLue}
        aria-valuenow={L.lue}
        tabIndex={0}
        className="rk-dock-poignee"
        onPointerDown={saisir}
        onPointerMove={bouger}
        onPointerUp={lacher}
        onPointerCancel={lacher}
        onKeyDown={auClavier}
      />
      {fiches.map((a) =>
        a === lue ? (
          <section key={a.nom} data-fiche={a.nom} aria-label={`Fiche de ${a.nom}`} className="rk-fiche" style={{ width: L.lue }}>
            <div className="rk-fiche-contenu" style={{ width: L.lue }}>
              <FicheAgent
                agent={a}
                agents={agents}
                service={service}
                demande={demande}
                onOuvrir={onOuvrir}
                onFermer={() => onFermer(a.nom)}
              />
            </div>
          </section>
        ) : (
          <section key={a.nom} data-bande={a.nom} className="rk-fiche" style={{ width: L.bande }}>
            <button
              type="button"
              title={`Déplier ${a.nom}`}
              onClick={() => onOuvrir(a.nom)}
              className={L.compacte ? "rk-bande rk-bande--compacte" : "rk-bande"}
            >
              <AgentAvatar slug={a.nom} taille={L.compacte ? 32 : 40} etat={cadreAvatar(a.etat)} />
              {!L.compacte && <span className="rk-bande-nom">{a.nom}</span>}
              <PuceEtat etat={a.etat} />
            </button>
          </section>
        ),
      )}
    </aside>
  );
}
