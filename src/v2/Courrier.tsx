// Les messages d'un agent : ce qu'il envoie, ce qu'il reçoit, ce que Berlioz a refusé,
// et ce qui n'est pas arrivé.

import { useLayoutEffect, useRef, useState } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { nomParmi } from "./agents";
import { entre, moment, nomCourrier } from "./mission";
import type { FicheAgent, LigneCourrier } from "./types";

/** Ce qu'un message replié montre. */
const LIGNES = 4;

/** Le message entier, replié au-delà de quatre lignes. */
function Texte({ ligne, qui, onDepli }: { ligne: LigneCourrier; qui: string; onDepli?: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [long, setLong] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  /** Le haut du message au moment du clic. */
  const avant = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const mesurer = () => setLong(el.scrollHeight > LIGNES * parseFloat(getComputedStyle(el).lineHeight) + 1);
    mesurer();
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ligne]);
  // Le message garde son haut où il était ; replié depuis sa fin, son haut revient dans la vue.
  useLayoutEffect(() => {
    const panneau = ref.current!.closest(".v2-panneau");
    if (avant.current === null || !panneau) return;
    const haut = ref.current!.parentElement!.getBoundingClientRect().top;
    const voulu = ouvert ? avant.current : Math.max(avant.current, panneau.getBoundingClientRect().top + 8);
    avant.current = null;
    panneau.scrollTop += haut - voulu;
    onDepli?.();
  }, [ouvert]);
  return (
    <>
      <span ref={ref} data-replie={ouvert ? undefined : ""} className="v2-courrier-texte">{(ligne.texte ?? ligne.debut).trimEnd()}</span>
      {ligne.coupe && (ouvert || !long) && <span data-coupe="" className="v2-courrier-coupe">Too long: Berlioz didn't keep the rest.</span>}
      {long && (
        <button
          type="button"
          aria-expanded={ouvert}
          aria-label={`${ouvert ? "show less" : "show all"}, message ${qui}`}
          onClick={() => {
            avant.current = ref.current!.parentElement!.getBoundingClientRect().top;
            setOuvert(!ouvert);
          }}
          className="v2-lien v2-courrier-depli"
        >
          {ouvert ? "show less" : "show all"}
        </button>
      )}
    </>
  );
}

export function ListeCourrier({ lignes, agents, onDepli }: { lignes: LigneCourrier[]; agents: FicheAgent[]; onDepli?: () => void }) {
  const { t } = useHeureMinute();
  return (
    <ul className="v2-datees">
      {lignes.map((l) => (
        // Pas le rang : dans l'onglet Mission, il change à chaque message, et un autre se retrouverait déplié.
        <li key={`${l.heure} ${l.de} ${l.vers} ${l.debut}`} data-courrier data-refuse={l.refuse ? "" : undefined} data-pas-parti={!l.refuse && !l.remis ? "" : undefined}>
          <span className="v2-quand">{moment(l.heure, t)}</span>
          <span className="min-w-0">
            <span className="v2-courrier-tete">
              {nomCourrier(l.de, agents)} <span aria-hidden>→</span><span className="sr-only">to</span> {nomCourrier(l.vers, agents)}
              {l.refuse ? (
                <span className="v2-refuse">Refused by Berlioz</span>
              ) : (
                !l.remis && <span className="v2-pas-parti">Not delivered</span>
              )}
            </span>
            <Texte ligne={l} qui={`from ${nomCourrier(l.de, agents)} to ${nomCourrier(l.vers, agents)}, ${moment(l.heure, t)}`} onDepli={onDepli} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Courrier({ agent, agents, lignes: toutes, avec, onTous }: {
  agent: string;
  agents: FicheAgent[];
  lignes: LigneCourrier[] | null;
  /** Ne montrer que l'échange avec cet agent. */
  avec: string | null;
  onTous: () => void;
}) {
  const lignes = avec && toutes ? toutes.filter((l) => entre(l, agent, avec)) : toutes;
  const ref = useRef<HTMLDivElement>(null);
  const n = lignes?.length ?? 0;
  // Le dernier message est en bas, comme dans une conversation : on s'y tient, sauf
  // si l'utilisateur est remonté lire.
  const colle = useRef(true);
  useLayoutEffect(() => {
    if (ref.current && colle.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [n]);
  // Les messages changent de hauteur en se repliant, ou avec la largeur de la fiche : même règle.
  useLayoutEffect(() => {
    const liste = ref.current?.firstElementChild;
    if (!liste) return;
    const ro = new ResizeObserver(() => {
      if (ref.current && colle.current) ref.current.scrollTop = ref.current.scrollHeight;
    });
    ro.observe(liste);
    return () => ro.disconnect();
  }, [n > 0]);
  const reste = () => (ref.current ? ref.current.scrollHeight - ref.current.scrollTop - ref.current.clientHeight : 0);
  const filtre = avec && (
    <p className="v2-filtre">
      <span>Between {nomParmi(agents, agent)} and {nomParmi(agents, avec)}</span>
      <button type="button" onClick={onTous} className="v2-lien">
        all messages
      </button>
    </p>
  );
  if (!lignes || n === 0) {
    return (
      <>
        {filtre}
        <div className="v2-bientot">
          {lignes ? "No messages yet." : "Messages aren't available."}
        </div>
      </>
    );
  }
  return (
    <>
    {filtre}
    <div
      ref={ref}
      role="region"
      aria-label="Messages"
      tabIndex={0}
      className="v2-panneau v2-courrier"
      onScroll={() => (colle.current = reste() < 24)}
    >
      <ListeCourrier lignes={lignes} agents={agents} onDepli={() => (colle.current = reste() < 1)} />
    </div>
    </>
  );
}
