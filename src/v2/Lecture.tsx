// Un fichier que Berlioz a désigné, lu dans un panneau. En lecture seule.

import { useEffect, useRef } from "react";
import { taille } from "./capot-lecture";
import { court } from "./chemin";
import { morceaux } from "./prose";
import type { Fichier, ImageArtefact } from "./types";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

/** Ce que `artefact.image` sait rendre ; le reste se lit en texte. */
export const IMAGE = /\.(?:png|jpe?g|gif|webp)$/i;
/** Ce qui s'écrit en phrases, et se lit dans la police de lecture. */
const PROSE = /\.(?:md|txt)$/i;

export function Lecture({ chemin, service, onFermer }: { chemin: string; service: Service; onFermer: () => void }) {
  const { valeur: f, erreur } = useLecture<Fichier | ImageArtefact>(service, IMAGE.test(chemin) ? "artefact.image" : "fichier.lire", JSON.stringify({ chemin }));
  const cadre = useRef<HTMLDialogElement>(null);
  useEffect(() => cadre.current?.showModal(), []);
  return (
    <dialog
      ref={cadre}
      data-lecture={chemin}
      aria-label={chemin.split("/").pop()}
      onClose={onFermer}
      onClick={(e) => e.target === cadre.current && cadre.current?.close()}
      className="v2-lecture"
    >
      <div>
        <header>
          <div className="min-w-0">
            <h2>{chemin.split("/").pop()}</h2>
            <p title={chemin}>
              {court(chemin)}
              {f && ` · ${taille(f.taille)}`}
            </p>
          </div>
          <button type="button" onClick={() => cadre.current?.close()} className="rk-btn-2">
            Close
          </button>
        </header>
        {erreur ? <p role="alert" className="v2-vide">{erreur}</p> : f && "base64" in f ? (
          <div className="v2-lecture-image">
            <img src={`data:${f.type};base64,${f.base64}`} alt={f.nom} />
          </div>
        ) : f && !f.texte ? (
          <p className="v2-vide">This file is empty.</p>
        ) : (
          <pre tabIndex={0}>{f && (PROSE.test(chemin) ? morceaux(f.texte).map((m, i) => (m.fixe ? <code key={i}>{m.texte}</code> : m.texte)) : <code>{f.texte}</code>)}</pre>
        )}
        {f && "tronque" in f && f.tronque && <p className="v2-lecture-fin">This file is too long. Only its beginning is shown.</p>}
      </div>
    </dialog>
  );
}
