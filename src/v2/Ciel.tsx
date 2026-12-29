// Le ciel de l'accueil : l'heure, et les cartes Aujourd'hui, Emails et Notes, avec
// les classes de l'app actuelle.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { etatCiel, variablesCiel } from "@/lib/ciel.mjs";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import { formatDateLongue, libelleFuseau, plageCreneau, statutCreneau } from "@/lib/tableau-de-bord.mjs";
import { focusPerdu, useRetour } from "./clavier";
import { jour } from "./projets-lecture";
import type { Agenda, Aujourdhui, Emails, Note, SourceDuJour } from "./types";

const AGENDA = "https://calendar.google.com/calendar/u/0/r";
const BOITE = "https://mail.google.com/mail/u/0/#inbox";

export type GestesNotes = {
  ajouter: (texte: string) => Promise<boolean>;
  cocher: (id: string) => void;
  retirer: (id: string) => void;
};

function Entete({ titre, lien, url, filet }: { titre: ReactNode; lien?: string; url?: string; filet?: boolean }) {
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

/** Ce qu'une source a rendu, ou pourquoi il n'y a rien. Une erreur s'ajoute à la dernière lecture. */
function Source({ etat, absent, avis, t, onConnecter, children }: {
  /** undefined : pas encore de réponse du service. */
  etat: SourceDuJour | undefined;
  absent: string;
  /** Pourquoi le service n'a pas répondu, ou null. */
  avis: string | null;
  t: number;
  onConnecter: () => void;
  children: ReactNode;
}) {
  if (!etat) return avis ? <p role="alert" className="rk-ciel-vide v2-jour-erreur">{avis}</p> : <p className="rk-ciel-vide v2-jour-vide" />;
  if (!etat.connecte)
    return (
      <p className="rk-ciel-vide v2-jour-vide">
        {absent}{" "}
        <button type="button" data-action="connecter" onClick={onConnecter} className="v2-lien">
          connecter
        </button>
      </p>
    );
  return (
    <>
      {etat.erreur && (
        <p role="alert" className="rk-ciel-vide v2-jour-erreur">
          {etat.lu ? `Pas relu depuis ${jour(etat.lu, t)}` : "Pas encore lu"} : {etat.erreur}
        </p>
      )}
      {etat.lu ? children : !etat.erreur && <p className="rk-ciel-vide v2-jour-vide">Lecture en cours…</p>}
    </>
  );
}

function Creneaux({ agenda, t }: { agenda: Agenda; t: number }) {
  if (!agenda.connecte) return null;
  if (agenda.evenements.length === 0) return <p className="rk-ciel-vide v2-jour-vide">Rien aujourd'hui.</p>;
  return (
    <ul className="rk-ciel-creneaux">
      {agenda.evenements.map((e) => {
        const creneau = { debut: e.debut, fin: e.fin, tout_le_jour: e.journee };
        const statut = statutCreneau(creneau, t);
        return (
          <li key={`${e.debut} ${e.titre}`} data-creneau={e.titre} data-statut={statut} className="rk-creneau">
            <span className="rk-creneau-plage">{plageCreneau(creneau)}</span>
            <span className="rk-creneau-titre" title={[e.titre, e.lieu].filter(Boolean).join(", ")}>
              {e.titre}
              {e.lieu && <span className="v2-creneau-lieu"> · {e.lieu}</span>}
            </span>
            {statut === "en-cours" && <span className="rk-creneau-tag">En cours</span>}
          </li>
        );
      })}
    </ul>
  );
}

function Boite({ emails, t }: { emails: Emails; t: number }) {
  if (!emails.connecte) return null;
  if (emails.derniers.length === 0) return <p className="rk-ciel-vide v2-jour-vide">Aucun email.</p>;
  return (
    <ul className="rk-ciel-mails">
      {emails.derniers.map((m, i) => (
        <li key={`${i} ${m.heure} ${m.objet}`} data-email={m.objet} data-lu={m.lu ? "" : undefined} className="rk-mail">
          <span role="img" aria-label={m.lu ? "lu" : "non lu"} className={`rk-mail-point${m.lu ? " rk-mail-point--lu" : ""}`} />
          <span className="min-w-0" title={`${m.de} : ${m.objet}`}>
            <span className="rk-mail-de">{m.de}</span>
            <span className="rk-mail-sujet">{m.objet}</span>
          </span>
          <span className="rk-mail-heure">{m.heure && jour(m.heure, t)}</span>
        </li>
      ))}
    </ul>
  );
}

const nonLus = (n: number) => (n === 0 ? "tout est lu" : n === 1 ? "1 non lu" : `${n} non lus`);

function Notes({ notes, gestes }: { notes: Note[] | null; gestes: GestesNotes }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const nouvelle = useRetour<HTMLButtonElement>(ouvert);
  // Une note retirée emporte son bouton.
  const n = notes?.length ?? 0;
  const avant = useRef(n);
  useEffect(() => {
    if (n < avant.current && focusPerdu()) nouvelle.current?.focus();
    avant.current = n;
  }, [n, nouvelle]);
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
            <button ref={nouvelle} type="button" onClick={() => setOuvert(true)} className="rk-ciel-fantome">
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

export function Ciel({ hh, mm, t, aujourdhui, avis, notes, gestes, onConnecter }: {
  hh: string;
  mm: string;
  t: number;
  /** undefined : pas encore de réponse du service. */
  aujourdhui: Aujourdhui | undefined;
  /** Pourquoi il n'a pas répondu, ou depuis quand il ne répond plus. */
  avis: string | null;
  notes: Note[] | null;
  gestes: GestesNotes;
  onConnecter: () => void;
}) {
  const { agenda, emails } = aujourdhui ?? {};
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
          {aujourdhui && avis && <p role="alert" className="rk-ciel-vide v2-jour-erreur">{avis}</p>}
          <Source etat={agenda} absent="Agenda non connecté." avis={avis} t={t} onConnecter={onConnecter}>
            {agenda && <Creneaux agenda={agenda} t={t} />}
          </Source>
          <Entete
            filet
            titre={
              <>
                Emails
                {emails?.connecte && emails.non_lus !== null && <span data-non-lus={emails.non_lus}> · {nonLus(emails.non_lus)}</span>}
              </>
            }
            lien="Boîte →" url={BOITE}
          />
          <Source etat={emails} absent="Non connecté." avis={avis} t={t} onConnecter={onConnecter}>
            {emails && <Boite emails={emails} t={t} />}
          </Source>
        </section>
        <Notes notes={notes} gestes={gestes} />
      </div>
    </section>
  );
}
