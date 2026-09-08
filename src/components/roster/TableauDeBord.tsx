// TABLEAU DE BORD DE L'ACCUEIL - en tete de la home, au-dessus du registre des
// agents (ordre 2026-09-08).
//
// ETAT DES BLOCS. Horloge : reelle (horloge epinglable, deterministe sous verif).
// Notes : fonctionnelles + persistantes (lot 2, moteur WORKSPACE/notes.json).
// Aujourd'hui + mode Evenement : Google Agenda reel (lot 3, OAuth desktop, scope
// calendar.events). Emails : Gmail reel en LECTURE SEULE (lot 4, gmail.readonly
// greffe sur le meme consentement OAuth) - derniers mails de la boite.
//
// STYLE : charte Berlioz existante, INTACTE (quatre couleurs, rayon 0, aucune
// ombre, une seule famille mono). Le look violet/pixel des maquettes est la
// direction de la REFONTE globale a venir, pas de cet interim (arbitrage Matteo
// du 08/09) : on ne touche pas index.css.
//
// TRANSPOSITION DESKTOP : bandeau HORIZONTAL [ horloge | aujourd'hui | notes |
// emails ], flex-none tout en haut de l'accueil, au-dessus du registre.

import { useEffect, useState } from "react";
import { agentHost, type Note, type AgendaEvent, type Courriel } from "@/lib/agentHost";
import { formatClock } from "@/lib/format";
import { maintenant } from "@/lib/horloge";
import {
  formatDateLongue,
  formatHeureMinute,
  libelleFuseau,
} from "@/lib/tableau-de-bord.mjs";

// Les emails ne sont plus du placeholder depuis le lot 4 : ils viennent de Gmail
// (lecture seule) via useGmail + ColonneEmails plus bas. Le type Courriel est
// importe d'agentHost. Regle 11 : on ecrit "-" et pas le cadratin des maquettes.

// --- Agenda Google (lot 3) : etat de connexion + events reels, via le moteur. -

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

/**
 * L'horloge de tete : HH:MM a la minute. Isolee dans son propre composant pour
 * que seule elle se repeigne. Le rendu ne change qu'au passage de la minute.
 * `maintenant()` rend l'heure reelle en usage et l'instant epingle sous harnais ;
 * `data-horloge` marque le seul noeud non deterministe pour qu'une baseline le masque.
 */
function HorlogeTete() {
  const [t, setT] = useState(() => maintenant());
  useEffect(() => {
    const id = setInterval(() => {
      setT((prev) => {
        const now = maintenant();
        return Math.floor(now / 60000) === Math.floor(prev / 60000) ? prev : now;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);
  const { hh, mm } = formatHeureMinute(t);
  return (
    <div className="flex flex-none flex-col justify-center border-r border-rk-line px-7 py-6">
      <div
        data-horloge
        className="text-5xl leading-none font-bold tracking-[-0.03em] text-rk-bright tabular-nums"
      >
        {hh}
        {/* Deux-points en vermillon de TEXTE (assombri pour le papier clair, AA
            a 4,65:1) : la seule etincelle de couleur, comme la pendule de la barre haute. */}
        <span className="text-rk-accent-txt">:</span>
        {mm}
      </div>
      <div className="mt-4 text-[12px] font-bold tracking-[0.16em] text-rk-text tabular-nums">
        {formatDateLongue(t)}
      </div>
      <div className="rk-libelle mt-1.5">{libelleFuseau(t)}</div>
    </div>
  );
}

/** En-tete de colonne : titre fort a gauche, lien ou decompte attenue a droite. */
function EnteteColonne({ titre, droite }: { titre: string; droite?: string }) {
  return (
    <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-5 py-3">
      <span className="rk-libelle-fort">{titre}</span>
      {droite ? <span className="rk-libelle">{droite}</span> : null}
    </div>
  );
}

/** AUJOURD'HUI : les evenements REELS du jour (Google Agenda, lot 3). Selon l'etat
 *  de connexion : chargement, connecte (events ou "rien"), ou non-connecte /
 *  expire / erreur avec un bouton de connexion (une action -> vermillon via .rk-btn). */
function ColonnePlanning({ agenda }: { agenda: Agenda }) {
  const { etat, events, connecter } = agenda;
  return (
    <div className="flex min-w-0 flex-col border-r border-rk-line">
      <EnteteColonne titre="Aujourd'hui" droite={etat === "connected" ? "Agenda →" : undefined} />
      <div className="min-h-0 flex-1">
        {etat === "chargement" ? (
          <div className="rk-libelle px-5 py-3">statut en cours…</div>
        ) : etat === "connected" ? (
          events.length === 0 ? (
            <div className="px-5 py-2.5 text-[13px] text-rk-mute">Rien aujourd'hui</div>
          ) : (
            events.map((e) => (
              <div
                key={e.id}
                className="grid grid-cols-[auto_1fr] items-center gap-4 border-b border-rk-line px-5 py-2.5"
              >
                <span className="text-[12px] font-bold text-rk-text tabular-nums">
                  {e.tout_le_jour ? "jour" : formatClock(e.debut)}
                </span>
                <span className="truncate text-[13px] text-rk-text">{e.titre}</span>
              </div>
            ))
          )
        ) : (
          <div className="flex flex-col items-start gap-2 px-5 py-4">
            <span className="text-[13px] text-rk-dim">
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
        )}
      </div>
    </div>
  );
}

/** NOTES + EVENEMENTS. Les notes (to-dos locaux) sont fonctionnelles depuis le lot
 *  2 (moteur, WORKSPACE/notes.json). Le toggle NOTE / EVENEMENT decide ce que
 *  "Ajouter" fait : une note locale, ou un EVENT dans Google Agenda (lot 3). En mode
 *  Evenement, l'intitule s'accompagne d'une date et d'une heure ; agenda non connecte
 *  -> "Ajouter" lance d'abord la connexion. */
function ColonneNotes({ agenda }: { agenda: Agenda }) {
  const [notes, setNotes] = useState<Note[]>([]);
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
    <div className="flex min-w-0 flex-col border-r border-rk-line">
      <EnteteColonne titre={`Notes · ${notes.length}`} />
      <div className="max-h-[168px] min-h-0 overflow-y-auto">
        {notes.length === 0 ? (
          <div className="px-5 py-2.5 text-[13px] text-rk-mute">Aucune note</div>
        ) : (
          notes.map((n) => (
            <div
              key={n.id}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-rk-line px-5 py-2.5"
            >
              {/* Case carree (rayon 0). Cochee = pleine encre : le geste primaire
                  est en encre, pas en vermillon (charte). */}
              <button
                type="button"
                role="checkbox"
                aria-checked={n.fait}
                aria-label={`${n.fait ? "Decocher" : "Cocher"} : ${n.texte}`}
                onClick={() =>
                  void agentHost.request("notes.toggle", { id: n.id }).catch(() => {})
                }
                className="flex-none"
              >
                <span
                  className={`block h-4 w-4 border border-rk-rule ${n.fait ? "bg-rk-text" : ""}`}
                />
              </button>
              <span
                className={`truncate text-[13px] ${
                  n.fait ? "text-rk-dim line-through" : "text-rk-text"
                }`}
              >
                {n.texte}
              </span>
              {/* Suppression : une action, donc vermillon au survol. */}
              <button
                type="button"
                aria-label={`Supprimer : ${n.texte}`}
                onClick={() =>
                  void agentHost.request("notes.remove", { id: n.id }).catch(() => {})
                }
                className="flex-none px-1 text-[15px] leading-none text-rk-dim transition-colors hover:text-rk-accent-txt"
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>
      {/* Formulaire d'ajout : le toggle decide note locale (lot 2) ou event Agenda
          (lot 3). En mode Evenement : date + heure. */}
      <div className="mt-auto flex flex-col gap-2.5 border-t border-rk-line px-5 py-3">
        <div className="flex items-center gap-3">
          <input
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
          <div className="flex items-center gap-3">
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
        {/* Toggle NOTE / EVENEMENT : les deux cliquables (lot 3). Le carre plein
            vermillon marque le mode actif. */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setMode("note")}
            aria-pressed={!evenement}
            className="flex items-center gap-1.5"
          >
            <span
              className={`h-2.5 w-2.5 flex-none border border-rk-line ${!evenement ? "bg-rk-accent" : ""}`}
            />
            <span className="rk-libelle">Note</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("evenement")}
            aria-pressed={evenement}
            className="flex items-center gap-1.5"
          >
            <span
              className={`h-2.5 w-2.5 flex-none border border-rk-line ${evenement ? "bg-rk-accent" : ""}`}
            />
            <span className="rk-libelle">Événement</span>
          </button>
          {evenement && agenda.etat !== "connected" && (
            <span className="rk-libelle-fin text-rk-mute">connexion requise</span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Etat de connexion Google (PARTAGE avec l'agenda) + derniers mails, cables sur le
 *  moteur. gmail.list rend { etat, mails, nonLus } ; agenda.changed (connexion
 *  commune) declenche un re-tirage. LECTURE SEULE, aucun token ne remonte ici. */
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

/** EMAILS : apercu REEL de la boite (Gmail lecture seule, lot 4). La pastille
 *  vermillon marque un NON LU (quelque chose qui attend une action) ; le decompte
 *  reste neutre. La connexion est PARTAGEE avec l'agenda -> pas de second bouton :
 *  quand non connecte, on renvoie a la connexion du bloc Aujourd'hui. */
function ColonneEmails({ gmail }: { gmail: Gmail }) {
  const { etat, mails, nonLus } = gmail;
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-5 py-3">
        <span className="rk-libelle-fort">
          Emails
          {etat === "connected" ? <span className="text-rk-dim"> · {nonLus} non lus</span> : null}
        </span>
        <span className="rk-libelle">Boîte →</span>
      </div>
      {etat === "chargement" ? (
        <div className="rk-libelle px-5 py-3">statut en cours…</div>
      ) : etat === "connected" ? (
        mails.length === 0 ? (
          <div className="px-5 py-2.5 text-[13px] text-rk-mute">Aucun mail</div>
        ) : (
          mails.map((m) => (
            <div
              key={m.id}
              className="grid grid-cols-[auto_1fr_auto] items-start gap-3 border-b border-rk-line px-5 py-2.5"
            >
              {m.nonLu ? (
                <span aria-label="Non lu" className="mt-1 h-2.5 w-2.5 flex-none bg-rk-accent" />
              ) : (
                <span aria-hidden className="mt-1 h-2.5 w-2.5 flex-none border border-rk-line" />
              )}
              <span className="min-w-0">
                <span
                  className={`block truncate text-[12px] font-bold ${
                    m.nonLu ? "text-rk-text" : "text-rk-dim"
                  }`}
                >
                  {m.expediteur}
                </span>
                <span className="block truncate text-[12px] text-rk-dim">{m.sujet}</span>
              </span>
              <span className="rk-libelle-fin flex-none tabular-nums">{m.heure}</span>
            </div>
          ))
        )
      ) : (
        <div className="px-5 py-4 text-[13px] text-rk-dim">
          {etat === "needs-auth"
            ? "Session Google expirée."
            : etat === "erreur"
              ? "Gmail indisponible."
              : "Non connecté."}
          <div className="rk-libelle-fin mt-1 text-rk-mute">Connexion via le bloc Aujourd'hui.</div>
        </div>
      )}
    </div>
  );
}

/**
 * Le tableau de bord de l'accueil. Bandeau horizontal, flex-none, en tete de la
 * home. Horloge + notes + agenda + emails, tous reels (chantier dashboard complet).
 */
export function TableauDeBord() {
  const agenda = useAgenda();
  const gmail = useGmail();
  return (
    <section
      data-surface="tableau-de-bord"
      className="grid flex-none grid-cols-[260px_1.3fr_1fr_1.3fr] border-b border-rk-line"
    >
      <HorlogeTete />
      <ColonnePlanning agenda={agenda} />
      <ColonneNotes agenda={agenda} />
      <ColonneEmails gmail={gmail} />
    </section>
  );
}
