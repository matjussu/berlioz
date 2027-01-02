// Les fiches ouvertes, par-dessus la droite de la page, qui ne bouge pas : une lue, les autres repliées en
// bande. Seule la fiche lue s'attache à son terminal ; le service garde les
// autres, elles retrouvent leur historique en se dépliant.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { FOND_VISIBLE, LARGEUR_MIN, disposition, type Dock as EtatDock } from "./lib/dock-agents";
import { FicheAgent, type Demande } from "./FicheAgent";
import { nomDe } from "./agents";
import { Avatar } from "./Avatar";
import { seTermine } from "./mission";
import { PuceEtat } from "./PuceEtat";
import type { Service } from "./useService";
import type { FicheAgent as Agent } from "./types";

const PAS_CLAVIER = 16;

/** Ce que prennent `n` fiches sur une page large de `dispo`. Seule, une fiche pouvait prendre presque toute la
 *  fenêtre : la page garde ici la même place qu'avec plusieurs, de quoi lire un nom. */
export function places(n: number, largeur: number, dispo: number) {
  const D = disposition({ n, largeur, dispo });
  const reste = n === 1 ? Math.max(LARGEUR_MIN, dispo - FOND_VISIBLE) : Infinity;
  return { ...D, lue: Math.min(D.lue, reste), total: Math.min(D.total, reste), maxLue: Math.min(D.maxLue, reste) };
}

export function Dock({
  dock,
  largeur,
  agents,
  service,
  demande,
  onOuvrir,
  onFermer,
  onLargeur,
  onLue,
}: {
  dock: EtatDock;
  largeur: number;
  agents: Agent[];
  service: Service;
  demande: Demande | null;
  onOuvrir: (nom: string) => void;
  onFermer: (nom: string) => void;
  onLargeur: (l: number) => void;
  onLue: (d: Demande) => void;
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
  const L = places(fiches.length, largeur, dispo);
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
      aria-label="Agent panels"
      data-ouvert={entre ? "" : undefined}
      data-glisse={enGlisse ? "" : undefined}
      className="rk-dock v2-dock"
      style={{ width: L.total }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Panel width"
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
          <section key={a.nom} data-fiche={a.nom} aria-label={`Panel of ${nomDe(a)}`} className="rk-fiche" style={{ width: L.lue }}>
            <div className="rk-fiche-contenu" style={{ width: L.lue }}>
              <FicheAgent
                agent={a}
                agents={agents}
                service={service}
                demande={demande}
                onOuvrir={onOuvrir}
                onFermer={() => onFermer(a.nom)}
                onLue={onLue}
              />
            </div>
          </section>
        ) : (
          <section key={a.nom} data-bande={a.nom} className="rk-fiche" style={{ width: L.bande }}>
            <button
              type="button"
              title={`Expand ${nomDe(a)}`}
              onClick={() => onOuvrir(a.nom)}
              className={L.compacte ? "rk-bande rk-bande--compacte" : "rk-bande"}
            >
              <Avatar nom={a.nom} taille={L.compacte ? 32 : 40} agent={a} />
              {!L.compacte && <span className="rk-bande-nom">{nomDe(a)}</span>}
              <PuceEtat agent={a} enCloture={seTermine(a.nom, service)} />
            </button>
          </section>
        ),
      )}
    </aside>
  );
}
