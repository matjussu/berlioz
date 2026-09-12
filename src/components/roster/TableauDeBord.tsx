// TABLEAU DE BORD DE L'ACCUEIL - le CIEL de la maquette V7 (refonte, lot 1a).
//
// C'etait un bandeau horizontal [ horloge | aujourd'hui | notes | emails ] a la
// charte de juillet (ordre 2026-09-08). C'est desormais la rangee haute de
// `berlioz-home.html` (zone 3, l.787-892) : une FENETRE polychrome en bandes
// franches, qui suit l'heure du poste (lib/ciel.mjs), avec la grande horloge, la
// carte "Aujourd'hui" (agenda + emails) et la carte "Notes". La porte
// `data-surface="tableau-de-bord"` ne bouge pas : c'est elle que les vecteurs
// tiennent.
//
// LES DONNEES NE CHANGENT PAS DE SOURCE. Agenda Google (agenda.events,
// agenda.create), Gmail en lecture seule (gmail.list), notes du moteur
// (notes.*) : les hooks sont ceux du chantier du 08/09, intouches. Ce lot change
// la FORME, pas un geste - l'inventaire avant / apres est dans la PR.
//
// CE QUI BOUGE, ET CE QUI S'ARRETE. Les nuages derivent (90 s et 140 s, design
// system 7) et s'arretent sous `prefers-reduced-motion` (CSS) comme quand la
// fenetre est cachee (`data-cache`). L'etat du ciel et le statut des creneaux
// se recalculent au rythme de l'horloge, la meme que la barre haute et le rideau.

import { useEffect, useState, type CSSProperties } from "react";
import { agentHost, type Note, type AgendaEvent, type Courriel } from "@/lib/agentHost";
import { etatCiel, variablesCiel } from "@/lib/ciel.mjs";
import {
  formatDateLongue,
  libelleFuseau,
  plageCreneau,
  statutCreneau,
} from "@/lib/tableau-de-bord.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useHeureMinute } from "./Horloge";

/** Lu une fois, comme tous les leviers (uiSabotage.ts). */
const CIEL_SABOTE = uiSabotaged("ciel-toujours-jour");

/** La boite de reception Gmail, ouverte dans le navigateur du poste. */
const BOITE_GMAIL = "https://mail.google.com/mail/u/0/#inbox";

/**
 * L'agenda Google, ouvert dans le navigateur du poste (retouche du 12/09/2026,
 * point 2 de l'ordre de Matteo). "Planning ->" ouvrait l'onglet Planning DE
 * BERLIOZ ; il ouvre desormais calendar.google.com dehors, exactement comme
 * "Boite ->" ouvre Gmail - ce sont les deux gestes de la meme carte, et ils
 * menaient a deux endroits de nature differente.
 *
 * AUCUN GESTE N'EST PERDU (D7) : l'onglet Planning de Berlioz reste dans la
 * barre du haut, ou il a toujours ete, et c'est la seule porte qu'il ait jamais
 * eue en propre. La prop `onVoirPlanning` qui portait ce lien a donc ete retiree
 * de la chaine RosterWindow -> Accueil -> TableauDeBord au meme commit : une
 * prop optionnelle devenue morte ne leve aucune erreur, elle attend juste d'etre
 * recablee par erreur.
 */
const AGENDA_GOOGLE = "https://calendar.google.com/calendar/u/0/r";

/** Ouvre une adresse dans le navigateur du systeme (bureau) ; hors bureau
 *  (navigateur de dev, verification), un nouvel onglet. */
async function ouvrirDehors(url: string) {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

// --- Agenda Google (lot 3 du 08/09) : etat de connexion + events reels. -----

type EtatAgenda = "chargement" | "connected" | "absent" | "needs-auth" | "erreur";

/**
 * Etat de l'agenda + events du jour, cables sur le moteur. agenda.events rend
 * { etat, events } ; agenda.changed (connexion, creation, deconnexion, expiration)
 * declenche un re-tirage. Aucun token ne remonte ici, seulement des etats.
 */
function useAgenda() {
  const [etat, setEtat] = useState<EtatAgenda>("chargement");
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  useEffect(() => {
    let vivant = true;
    const charger = () =>
      agentHost
        .request<{ etat: EtatAgenda; events: AgendaEvent[] }>("agenda.events")
        .then((r) => {
          if (!vivant) return;
          setEtat(r.etat);
          setEvents(r.events ?? []);
        })
        .catch(() => {
          if (vivant) setEtat("erreur");
        });
    charger();
    const off = agentHost.onEvent((ev) => {
      if (ev.event === "agenda.changed" || ev.event === "supervisor.ready") charger();
    });
    return () => {
      vivant = false;
      off();
    };
  }, []);

  const connecter = async () => {
    const r = await agentHost
      .request<{ url?: string; erreur?: string }>("agenda.connect")
      .catch(() => null);
    if (r?.url) {
      // Ouvre le consentement dans le navigateur Windows (webview Tauri). Hors
      // bureau (navigateur/verif), l'import echoue sans casser : l'etat reste ce
      // qu'il est. Le passage a "connected" arrive via agenda.changed quand le
      // loopback (WSL) capte le code.
      try {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(r.url);
      } catch {
        /* pas de bureau (navigateur / verif) */
      }
    }
  };

  const creerEvenement = (intitule: string, date: string, heure: string) =>
    agentHost.request("agenda.create", { intitule, date, heure }).catch(() => {});

  return { etat, events, connecter, creerEvenement };
}
type Agenda = ReturnType<typeof useAgenda>;

// --- Gmail (lot 4 du 08/09) : connexion PARTAGEE avec l'agenda, lecture seule. -

type EtatGmail = "chargement" | "connected" | "absent" | "needs-auth" | "erreur";
function useGmail() {
  const [etat, setEtat] = useState<EtatGmail>("chargement");
  const [mails, setMails] = useState<Courriel[]>([]);
  const [nonLus, setNonLus] = useState(0);
  useEffect(() => {
    let vivant = true;
    const charger = () =>
      agentHost
        .request<{ etat: EtatGmail; mails: Courriel[]; nonLus: number }>("gmail.list")
        .then((r) => {
          if (!vivant) return;
          setEtat(r.etat);
          setMails(r.mails ?? []);
          setNonLus(r.nonLus ?? 0);
        })
        .catch(() => {
          if (vivant) setEtat("erreur");
        });
    charger();
    const off = agentHost.onEvent((ev) => {
      if (ev.event === "agenda.changed" || ev.event === "supervisor.ready") charger();
    });
    return () => {
      vivant = false;
      off();
    };
  }, []);
  return { etat, mails, nonLus };
}
type Gmail = ReturnType<typeof useGmail>;

// --- La grande horloge -------------------------------------------------------

/**
 * La GRANDE HORLOGE du ciel (maquette l.796-800) : HH:MM en Archivo Black, a
 * l'ombre dure teintee par l'heure, la date longue et le fuseau REEL du poste
 * sur leurs puces sombres. `data-horloge` : le noeud non deterministe qu'une
 * capture de reference masque, et que le vecteur du tableau de bord lit.
 * `data-horloge-ciel` : la cible du vol du rideau de chargement.
 */
function HorlogeCiel({ hh, mm, t }: { hh: string; mm: string; t: number }) {
  return (
    <div className="rk-ciel-horloge">
      <div data-horloge data-horloge-ciel className="rk-ciel-heure rk-ombre-texte-dure">
        {hh}
        <span className="rk-ciel-deux-points">:</span>
        {mm}
      </div>
      <div className="rk-ciel-puce rk-ciel-date">{formatDateLongue(t)}</div>
      <div className="rk-ciel-puce rk-ciel-fuseau">{libelleFuseau(t)}</div>
    </div>
  );
}

// --- La carte "Aujourd'hui" : l'agenda, puis les emails ----------------------

function EnteteCarte({
  titre,
  filet = false,
  droite,
}: {
  titre: React.ReactNode;
  filet?: boolean;
  droite?: { libelle: string; geste: () => void };
}) {
  return (
    <div className={`rk-ciel-entete${filet ? " rk-ciel-entete--filet" : ""}`}>
      <span className="rk-libelle-fort">{titre}</span>
      {droite && (
        <button type="button" onClick={droite.geste} className="rk-ciel-lien">
          {droite.libelle}
        </button>
      )}
    </div>
  );
}

/** Les evenements REELS du jour, passe barre / en cours / a venir, recalcules au
 *  rythme de l'horloge. Selon l'etat de connexion : chargement, connecte (events
 *  ou "rien"), ou non connecte / expire / erreur avec le geste de connexion. */
function Creneaux({ agenda, t }: { agenda: Agenda; t: number }) {
  const { etat, events, connecter } = agenda;
  if (etat === "chargement") return <p className="rk-ciel-vide">statut en cours…</p>;
  if (etat !== "connected") {
    return (
      <div className="flex flex-col items-start gap-2 px-4 py-3">
        <span className="text-[12px] text-rk-dim">
          {etat === "needs-auth"
            ? "Session Google expirée."
            : etat === "erreur"
              ? "Agenda indisponible."
              : "Agenda non connecté."}
        </span>
        <button type="button" onClick={() => void connecter()} className="rk-btn rk-btn-mini">
          {etat === "needs-auth" ? "Reconnecter" : "Connecter Google Agenda"}
        </button>
      </div>
    );
  }
  if (events.length === 0) return <p className="rk-ciel-vide">Rien aujourd'hui</p>;
  return (
    <ul className="rk-ciel-creneaux">
      {events.map((e) => {
        const statut = statutCreneau(e, t);
        return (
          <li key={e.id} data-statut={statut} className="rk-creneau">
            <span className="rk-creneau-plage">{plageCreneau(e)}</span>
            <span className="rk-creneau-titre">{e.titre}</span>
            {statut === "en-cours" && <span className="rk-creneau-tag">En cours</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Apercu REEL de la boite (Gmail lecture seule). La pastille pleine marque un
 *  NON LU ; la connexion est partagee avec l'agenda, d'ou le renvoi au bloc
 *  Aujourd'hui quand elle manque. */
function Emails({ gmail }: { gmail: Gmail }) {
  const { etat, mails, nonLus } = gmail;
  return (
    <section aria-label="Emails">
      <EnteteCarte
        filet
        titre={
          <>
            Emails
            {etat === "connected" ? (
              <>
                {" · "}
                <span className="text-rk-accent-txt">{nonLus} non lus</span>
              </>
            ) : null}
          </>
        }
        droite={{ libelle: "Boîte →", geste: () => void ouvrirDehors(BOITE_GMAIL) }}
      />
      {etat === "chargement" ? (
        <p className="rk-ciel-vide">statut en cours…</p>
      ) : etat === "connected" ? (
        mails.length === 0 ? (
          <p className="rk-ciel-vide">Aucun mail</p>
        ) : (
          <ul className="rk-ciel-mails">
            {mails.map((m) => (
              <li key={m.id} className="rk-mail" data-lu={m.nonLu ? undefined : ""}>
                {m.nonLu ? (
                  <span aria-label="Non lu" className="rk-mail-point" />
                ) : (
                  <span aria-hidden className="rk-mail-point rk-mail-point--lu" />
                )}
                <span className="min-w-0">
                  <span className="rk-mail-de">{m.expediteur}</span>
                  <span className="rk-mail-sujet">{m.sujet}</span>
                </span>
                <span className="rk-mail-heure">{m.heure}</span>
              </li>
            ))}
          </ul>
        )
      ) : (
        <p className="rk-ciel-vide">
          {etat === "needs-auth"
            ? "Session Google expirée."
            : etat === "erreur"
              ? "Gmail indisponible."
              : "Non connecté."}
          <span className="rk-libelle-fin mt-1 block">Connexion via le bloc Aujourd'hui.</span>
        </p>
      )}
    </section>
  );
}

// --- La carte "Notes" ---------------------------------------------------------

/**
 * NOTES + EVENEMENTS. Les notes (store moteur, WORKSPACE/notes.json) se cochent
 * et se suppriment ; le composeur, REPLIE derriere "+ Nouvelle tache" comme dans
 * la maquette (l.872-889), ajoute une note locale ou un EVENEMENT dans Google
 * Agenda. Il reste ouvert apres un ajout (on en ajoute rarement une seule) et se
 * referme par "Fermer" ou Echap. Agenda non connecte -> "Ajouter" en mode
 * evenement lance d'abord la connexion.
 */
function CarteNotes({ agenda }: { agenda: Agenda }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [intitule, setIntitule] = useState("");
  const [mode, setMode] = useState<"note" | "evenement">("note");
  const [date, setDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [heure, setHeure] = useState("09:00");

  useEffect(() => {
    let vivant = true;
    const charger = () =>
      agentHost
        .request<Note[]>("notes.list")
        .then((n) => {
          if (vivant) setNotes(n ?? []);
        })
        .catch(() => {});
    charger();
    const off = agentHost.onEvent((ev) => {
      if (ev.event === "notes.changed") setNotes(ev.params.notes ?? []);
      else if (ev.event === "supervisor.ready") charger();
    });
    return () => {
      vivant = false;
      off();
    };
  }, []);

  const evenement = mode === "evenement";
  const fermer = () => {
    setOuvert(false);
    setIntitule("");
  };

  const soumettre = () => {
    const t = intitule.trim();
    if (!t) return;
    if (!evenement) {
      setIntitule("");
      void agentHost.request("notes.add", { texte: t }).catch(() => {});
      return;
    }
    // Mode evenement : creer dans l'agenda. Non connecte -> lancer la connexion.
    if (agenda.etat !== "connected") {
      void agenda.connecter();
      return;
    }
    setIntitule("");
    void agenda.creerEvenement(t, date, heure);
  };

  return (
    <section aria-label="Notes" className="rk-ciel-carte rk-ombre-dure rk-ciel-carte--notes">
      <EnteteCarte titre={`Notes · ${notes.length}`} />
      {notes.length === 0 ? (
        <p className="rk-ciel-vide">Aucune note</p>
      ) : (
        <ul className="rk-ciel-notes">
          {notes.map((n) => (
            <li key={n.id} className="rk-note" data-fait={n.fait ? "" : undefined}>
              {/* Case carree. Cochee = pleine ENCRE : c'est un fait, pas un geste
                  qui attend - l'orange reste a ce sur quoi on agit (ecart nomme
                  a la maquette, qui la remplit d'orange). */}
              <button
                type="button"
                role="checkbox"
                aria-checked={n.fait}
                aria-label={`${n.fait ? "Decocher" : "Cocher"} : ${n.texte}`}
                onClick={() => void agentHost.request("notes.toggle", { id: n.id }).catch(() => {})}
                className="rk-note-case"
              />
              <span className="rk-note-texte">{n.texte}</span>
              {/* La suppression n'est pas dans la maquette ; elle est dans
                  l'application, donc elle reste (D7 : aucun geste perdu). */}
              <button
                type="button"
                aria-label={`Supprimer : ${n.texte}`}
                onClick={() => void agentHost.request("notes.remove", { id: n.id }).catch(() => {})}
                className="rk-note-suppr"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="rk-ciel-pied">
        {!ouvert ? (
          <button type="button" onClick={() => setOuvert(true)} className="rk-ciel-fantome">
            + Nouvelle tâche
          </button>
        ) : (
          <div
            className="rk-ciel-composeur"
            onKeyDown={(e) => {
              if (e.key === "Escape") fermer();
            }}
          >
            <div className="flex items-center gap-2">
              <input
                autoFocus
                className="rk-champ min-w-0 flex-1"
                placeholder={evenement ? "Titre de l'événement…" : "Intitulé…"}
                value={intitule}
                onChange={(e) => setIntitule(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") soumettre();
                }}
                aria-label={evenement ? "Titre de l'événement" : "Intitulé de la note"}
              />
              <button
                type="button"
                onClick={soumettre}
                disabled={!intitule.trim()}
                className="rk-btn rk-btn-mini flex-none"
              >
                Ajouter
              </button>
            </div>
            {evenement && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  className="rk-champ min-w-0 flex-1"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  aria-label="Date de l'événement"
                />
                <input
                  type="time"
                  className="rk-champ flex-none"
                  value={heure}
                  onChange={(e) => setHeure(e.target.value)}
                  aria-label="Heure de l'événement"
                />
              </div>
            )}
            <div className="rk-ciel-options">
              <button
                type="button"
                onClick={() => setMode("note")}
                aria-pressed={!evenement}
                className="rk-ciel-choix"
              >
                <span className="rk-ciel-choix-case" />
                Note
              </button>
              <button
                type="button"
                onClick={() => setMode("evenement")}
                aria-pressed={evenement}
                className="rk-ciel-choix"
              >
                <span className="rk-ciel-choix-case" />
                Événement
              </button>
              {evenement && agenda.etat !== "connected" && (
                <span className="rk-libelle-fin">connexion requise</span>
              )}
              <button
                type="button"
                onClick={fermer}
                aria-label="Fermer le composeur"
                className="rk-ciel-fermer"
              >
                Fermer ×
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Le ciel de l'accueil. Ses deux liens de carte, "Planning ->" et "Boite ->",
 * ouvrent tous deux DEHORS depuis le 12/09 : l'agenda et la boite Google dans
 * le navigateur du poste (voir AGENDA_GOOGLE plus haut).
 */
export function TableauDeBord() {
  const agenda = useAgenda();
  const gmail = useGmail();
  const { hh, mm, t } = useHeureMinute();
  const visible = useFenetreVisible();
  const etat = etatCiel(new Date(t).getHours(), { sabote: CIEL_SABOTE });
  return (
    <section
      data-surface="tableau-de-bord"
      data-ciel={etat}
      data-cache={visible ? undefined : ""}
      className="rk-ciel"
      style={variablesCiel(etat) as CSSProperties}
    >
      <div aria-hidden className="rk-ciel-couche rk-ciel-etoiles" />
      <div aria-hidden className="rk-ciel-couche rk-ciel-nuages-2" />
      <div aria-hidden className="rk-ciel-couche rk-ciel-nuages-1" />
      <div className="rk-ciel-rangee">
        <HorlogeCiel hh={hh} mm={mm} t={t} />
        <section aria-label="Aujourd'hui" className="rk-ciel-carte rk-ombre-dure">
          <EnteteCarte
            titre="Aujourd'hui"
            droite={{ libelle: "Planning →", geste: () => void ouvrirDehors(AGENDA_GOOGLE) }}
          />
          <Creneaux agenda={agenda} t={t} />
          <Emails gmail={gmail} />
        </section>
        <CarteNotes agenda={agenda} />
      </div>
    </section>
  );
}
