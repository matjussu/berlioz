// Un fichier que Berlioz a désigné, lu dans un panneau. En lecture seule.

import { useEffect, useRef } from "react";
import { taille } from "./capot-lecture";
import { court } from "./chemin";
import type { Fichier } from "./types";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

export function Lecture({ chemin, service, onFermer }: { chemin: string; service: Service; onFermer: () => void }) {
  const { valeur: f, erreur } = useLecture<Fichier>(service, "fichier.lire", JSON.stringify({ chemin }));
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
            Fermer
          </button>
        </header>
        {erreur ? <p role="alert" className="v2-vide">{erreur}</p> : <pre tabIndex={0}>{f?.texte}</pre>}
        {f?.tronque && <p className="v2-lecture-fin">Le fichier est trop long : seul son début est montré.</p>}
      </div>
    </dialog>
  );
}
