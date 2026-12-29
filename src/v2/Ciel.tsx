// Le ciel de l'accueil : l'heure, la carte d'Aujourd'hui et des Emails, celle des Notes.
// Chaque liste montre trois lignes et défile.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { etatCiel } from "@/lib/ciel.mjs";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import { libelleFuseau, statutCreneau } from "@/lib/tableau-de-bord.mjs";
import { focusPerdu, useRetour } from "./clavier";
import { jourNomme, plage } from "./dates";
import { jour } from "./projets-lecture";
import { styleCiel } from "./trame";
import type { Agenda, Aujourdhui, Emails, Note, SourceDuJour } from "./types";

const AGENDA = "https://calendar.google.com/calendar/u/0/r";
const BOITE = "https://mail.google.com/mail/u/0/#inbox";

export type GestesNotes = {
  ajouter: (texte: string) => Promise<boolean>;
  cocher: (id: string) => void;
  retirer: (id: string) => void;
};

function Entete({ titre, lien, url, children }: { titre: ReactNode; lien?: string; url?: string; children?: ReactNode }) {
  return (
    <div className="rk-ciel-entete">
      <h2 className="rk-libelle-fort">{titre}</h2>
      {children}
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
          connect
        </button>
      </p>
    );
  return (
    <>
      {etat.erreur && (
        <p role="alert" className="rk-ciel-vide v2-jour-erreur">
          {etat.lu ? `Not updated since ${jour(etat.lu, t)}.` : "Not read yet."} {etat.erreur}
        </p>
      )}
      {etat.lu ? children : !etat.erreur && <p className="rk-ciel-vide v2-jour-vide">Reading…</p>}
    </>
  );
}

function Creneaux({ agenda, t }: { agenda: Agenda; t: number }) {
  const liste = useRef<HTMLUListElement>(null);
  const evenements = agenda.connecte ? agenda.evenements : [];
  // Trois lignes visibles : la liste s'ouvre sur ce qui est en cours ou vient, pas sur le matin déjà passé.
  const suivant = evenements.findIndex((e) => !e.journee && Date.parse(e.fin) > t);
  useEffect(() => {
    const ligne = liste.current?.children[suivant > 2 ? suivant : 0] as HTMLElement | undefined;
    if (ligne) liste.current!.scrollTop = ligne.offsetTop;
  }, [suivant]);
  if (!agenda.connecte) return null;
  if (evenements.length === 0) return <p className="rk-ciel-vide v2-jour-vide">Nothing today.</p>;
  return (
    <ul ref={liste} className="rk-ciel-creneaux">
      {evenements.map((e) => {
        const creneau = { debut: e.debut, fin: e.fin, tout_le_jour: e.journee };
        const statut = statutCreneau(creneau, t);
        return (
          <li key={`${e.debut} ${e.titre}`} data-creneau={e.titre} data-statut={statut} className="rk-creneau">
            <span className="rk-creneau-plage">{plage(e)}</span>
            <span className="rk-creneau-titre" title={[e.titre, e.lieu].filter(Boolean).join(", ")}>
              {e.titre}
              {e.lieu && <span className="v2-creneau-lieu"> · {e.lieu}</span>}
            </span>
            {statut === "en-cours" && <span className="rk-creneau-tag">Now</span>}
          </li>
        );
      })}
    </ul>
  );
}

function Boite({ emails, t }: { emails: Emails; t: number }) {
  if (!emails.connecte) return null;
  if (emails.derniers.length === 0) return <p className="rk-ciel-vide v2-jour-vide">No emails.</p>;
  return (
    <ul className="rk-ciel-mails">
      {emails.derniers.map((m, i) => (
        <li key={`${i} ${m.heure} ${m.objet}`} data-email={m.objet} data-lu={m.lu ? "" : undefined} className="rk-mail">
          <span role="img" aria-label={m.lu ? "read" : "unread"} className={`rk-mail-point${m.lu ? " rk-mail-point--lu" : ""}`} />
          <span className="min-w-0" title={`${m.de}: ${m.objet}`}>
            <span className="rk-mail-de">{m.de}</span>
            <span className="rk-mail-sujet">{m.objet}</span>
          </span>
          <span className="rk-mail-heure">{m.heure && jour(m.heure, t)}</span>
        </li>
      ))}
    </ul>
  );
}

const nonLus = (n: number) => (n === 0 ? "all read" : `${n} unread`);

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
      <Entete titre={notes ? `Notes · ${notes.length}` : "Notes"}>
        {notes && (
          <button ref={nouvelle} type="button" data-action="nouvelle-note" aria-label="New note" title="New note" disabled={ouvert} onClick={() => setOuvert(true)} className="v2-plus">
            +
          </button>
        )}
      </Entete>
      {ouvert && (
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
            placeholder="Your note…"
            aria-label="Text of the note"
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
          />
          <button type="submit" disabled={!texte.trim()} className="rk-btn rk-btn-mini flex-none">
            Add
          </button>
          <button type="button" onClick={fermer} aria-label="Close" className="rk-note-suppr">
            ×
          </button>
        </form>
      )}
      {!notes?.length ? (
        <p className="rk-ciel-vide">{notes ? "No notes" : "Notes aren't available."}</p>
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
              <button type="button" aria-label={`Remove: ${n.texte}`} onClick={() => gestes.retirer(n.id)} className="rk-note-suppr">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Ciel({ grand, hh, mm, t, aujourdhui, avis, notes, gestes, onConnecter }: {
  /** Le grand ciel, ou le bandeau quand la liste des agents a besoin de la place. */
  grand: boolean;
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
      aria-label="Your day"
      data-ciel={etat}
      data-cache={visible ? undefined : ""}
      data-grand={grand ? "" : undefined}
      className="rk-ciel"
      style={styleCiel(etat) as CSSProperties}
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
          <div className="rk-ciel-puce rk-ciel-date">{jourNomme(new Date(t))} {new Date(t).getFullYear()}</div>
          <div className="rk-ciel-puce rk-ciel-fuseau">{libelleFuseau(t)}</div>
        </div>
        <div className="rk-ciel-carte rk-ombre-dure v2-jour">
          <section aria-label="Today">
            <Entete titre="Today" lien="Calendar →" url={AGENDA}>
              {agenda?.connecte && (
                // Il demandera l'événement à l'agent principal : le service n'a pas encore de verbe pour ça.
                <button type="button" data-action="nouvel-evenement" aria-label="New event" title="Adding an event isn't possible yet" disabled className="v2-plus">
                  +
                </button>
              )}
            </Entete>
            {aujourdhui && avis && <p role="alert" className="rk-ciel-vide v2-jour-erreur">{avis}</p>}
            <Source etat={agenda} absent="Calendar not connected." avis={avis} t={t} onConnecter={onConnecter}>
              {agenda && <Creneaux agenda={agenda} t={t} />}
            </Source>
          </section>
          <section aria-label="Emails">
            <Entete
              titre={
                <>
                  Emails
                  {emails?.connecte && emails.non_lus !== null && <span data-non-lus={emails.non_lus}> · {nonLus(emails.non_lus)}</span>}
                </>
              }
              lien="Inbox →" url={BOITE}
            />
            <Source etat={emails} absent="Not connected." avis={avis} t={t} onConnecter={onConnecter}>
              {emails && <Boite emails={emails} t={t} />}
            </Source>
          </section>
        </div>
        <Notes notes={notes} gestes={gestes} />
      </div>
    </section>
  );
}
