// Le ciel de l'accueil : l'heure, et les cartes Aujourd'hui, Emails et Notes, avec
// les classes de l'app actuelle. L'agenda et les emails attendent leur connexion.

import { useState, type CSSProperties } from "react";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { etatCiel, variablesCiel } from "@/lib/ciel.mjs";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import { formatDateLongue, libelleFuseau } from "@/lib/tableau-de-bord.mjs";
import type { Note } from "./types";

const AGENDA = "https://calendar.google.com/calendar/u/0/r";
const BOITE = "https://mail.google.com/mail/u/0/#inbox";

export type GestesNotes = {
  ajouter: (texte: string) => Promise<boolean>;
  cocher: (id: string) => void;
  retirer: (id: string) => void;
};

function Entete({ titre, lien, url, filet }: { titre: string; lien?: string; url?: string; filet?: boolean }) {
  return (
    <div className={`rk-ciel-entete${filet ? " rk-ciel-entete--filet" : ""}`}>
      <h2 className="rk-libelle-fort">{titre}</h2>
      {lien && url && (
        <button type="button" onClick={() => void ouvrirDehors(url)} className="rk-ciel-lien">
          {lien}
        </button>
      )}
    </div>
  );
}

function Notes({ notes, gestes }: { notes: Note[] | null; gestes: GestesNotes }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const fermer = () => {
    setOuvert(false);
    setTexte("");
  };
  const ajouter = async () => {
    const t = texte.trim();
    if (t && (await gestes.ajouter(t))) setTexte("");
  };
  return (
    <section aria-label="Notes" className="rk-ciel-carte rk-ombre-dure rk-ciel-carte--notes">
      <Entete titre={notes ? `Notes · ${notes.length}` : "Notes"} />
      {!notes?.length ? (
        <p className="rk-ciel-vide">{notes ? "Aucune note" : "Notes indisponibles."}</p>
      ) : (
        <ul className="rk-ciel-notes">
          {notes.map((n) => (
            <li key={n.id} data-note={n.id} className="rk-note" data-fait={n.fait ? "" : undefined}>
              <button
                type="button"
                role="checkbox"
                aria-checked={n.fait}
                aria-label={n.texte}
                onClick={() => gestes.cocher(n.id)}
                className="rk-note-case"
              />
              <span className="rk-note-texte" title={n.texte}>
                {n.texte}
              </span>
              <button type="button" aria-label={`Retirer : ${n.texte}`} onClick={() => gestes.retirer(n.id)} className="rk-note-suppr">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {notes && (
        <div className="rk-ciel-pied">
          {!ouvert ? (
            <button type="button" onClick={() => setOuvert(true)} className="rk-ciel-fantome">
              + Nouvelle tâche
            </button>
          ) : (
            <form
              className="v2-composeur"
              onSubmit={(e) => {
                e.preventDefault();
                void ajouter();
              }}
              onKeyDown={(e) => e.key === "Escape" && fermer()}
            >
              <input
                autoFocus
                className="rk-champ min-w-0 flex-1"
                placeholder="Intitulé…"
                aria-label="Intitulé de la note"
                value={texte}
                onChange={(e) => setTexte(e.target.value)}
              />
              <button type="submit" disabled={!texte.trim()} className="rk-btn rk-btn-mini flex-none">
                Ajouter
              </button>
              <button type="button" onClick={fermer} aria-label="Fermer" className="rk-note-suppr">
                ×
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

export function Ciel({ hh, mm, t, notes, gestes }: { hh: string; mm: string; t: number; notes: Note[] | null; gestes: GestesNotes }) {
  const visible = useFenetreVisible();
  const etat = etatCiel(new Date(t).getHours());
  return (
    <section
      aria-label="Tableau du jour"
      data-ciel={etat}
      data-cache={visible ? undefined : ""}
      className="rk-ciel"
      style={variablesCiel(etat) as CSSProperties}
    >
      <div aria-hidden className="rk-ciel-couche rk-ciel-etoiles" />
      <div aria-hidden className="rk-ciel-couche rk-ciel-nuages-2" />
      <div aria-hidden className="rk-ciel-couche rk-ciel-nuages-1" />
      <div className="rk-ciel-rangee">
        <div className="rk-ciel-horloge">
          <div className="rk-ciel-heure rk-ombre-texte-dure">
            {hh}
            <span className="rk-ciel-deux-points">:</span>
            {mm}
          </div>
          <div className="rk-ciel-puce rk-ciel-date">{formatDateLongue(t)}</div>
          <div className="rk-ciel-puce rk-ciel-fuseau">{libelleFuseau(t)}</div>
        </div>
        <section aria-label="Aujourd'hui" className="rk-ciel-carte rk-ombre-dure">
          <Entete titre="Aujourd'hui" lien="Planning →" url={AGENDA} />
          <p className="rk-ciel-vide v2-jour-vide">Agenda non connecté.</p>
          <Entete filet titre="Emails" lien="Boîte →" url={BOITE} />
          <p className="rk-ciel-vide v2-jour-vide">Non connecté.</p>
        </section>
        <Notes notes={notes} gestes={gestes} />
      </div>
    </section>
  );
}
