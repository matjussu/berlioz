// « Launch an agent » : un agent pour une mission, qui s'ouvre aussitôt, ou un agent que
// l'on garde, à qui il faut un nom et un dossier.

import { useEffect, useRef, useState } from "react";
import { surEchap } from "./clavier";
import { CreerAgent, type Neuf } from "./CreerAgent";
import type { Service } from "./useService";

export function Lancer({ service, onMission, onCreer, onFermer }: {
  service: Service;
  onMission: () => void;
  onCreer: (a: Neuf) => Promise<string | null>;
  onFermer: () => void;
}) {
  const [garder, setGarder] = useState(false);
  const cadre = useRef<HTMLElement>(null);
  // La liste a pu être descendue : le panneau s'ouvre au-dessus d'elle.
  useEffect(() => {
    cadre.current?.scrollIntoView({ block: "nearest" });
    cadre.current?.querySelector("button")?.focus();
  }, []);
  return (
    <section ref={cadre} aria-label="Launch an agent" data-lancer={garder ? "persistant" : "choix"} onKeyDown={surEchap(onFermer)} className="v2-lancer">
      {garder ? (
        <>
          <p>A permanent agent</p>
          <CreerAgent service={service} type="persistant" onCreer={onCreer} onAnnuler={onFermer} />
        </>
      ) : (
        <div className="v2-deux-choix">
          <button type="button" data-action="lancer-mission" onClick={onMission}>
            <strong>For a mission</strong>
            <span>Opens right away. Tell it what to do in its terminal. When the mission is over, it leaves this page.</span>
          </button>
          <button type="button" data-action="lancer-persistant" onClick={() => setGarder(true)}>
            <strong>A permanent agent</strong>
            <span>It has a name and a folder of its own, and stays on this page even when it is off.</span>
          </button>
        </div>
      )}
    </section>
  );
}
