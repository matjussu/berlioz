// TABLEAU DE BORD DE L'ACCUEIL - en tete de la home, au-dessus du registre des
// agents (ordre 2026-09-08, lot 1 "socle visuel").
//
// CE QUI EST VIVANT, CE QUI EST PLACEHOLDER. Seule l'horloge est reelle (heure
// de la machine, via l'horloge epinglable pour rester deterministe sous le
// harnais de verif). Le planning, les notes et les emails sont du PLACEHOLDER :
// donnees demo, controles INERTES. Les lots 2 a 4 les cablent (notes locales
// persistantes, OAuth Agenda, lecture Gmail). Aucun branchement de donnees ici.
//
// STYLE : charte Berlioz existante, INTACTE (quatre couleurs, rayon 0, aucune
// ombre, une seule famille mono). Les maquettes Claude Design (hero violet, deco
// pixel, chiffres creme, ombre portee) sont la direction de la REFONTE globale a
// venir, pas de cet interim (arbitrage Matteo du 08/09) : on n'y touche pas
// index.css. On garde donc la STRUCTURE des maquettes, pas leur peau.
//
// TRANSPOSITION DESKTOP. Les maquettes sont en portrait mobile (blocs empiles),
// le chantier est desktop-only : on transpose en un bandeau HORIZONTAL
//   [ horloge | aujourd'hui | notes | emails ]
// pose en flex-none tout en haut de l'accueil, au-dessus du registre.

import { useEffect, useState } from "react";
import { agentHost, type Note } from "@/lib/agentHost";
import { maintenant } from "@/lib/horloge";
import {
  formatDateLongue,
  formatHeureMinute,
  libelleFuseau,
} from "@/lib/tableau-de-bord.mjs";

// --- Donnees DEMO (placeholder lot 1), remplacees par du reel en lot 2-4. -----
// Regle 11 : on ecrit "-" et pas le cadratin que montrent les maquettes.

type Evenement = { horaire: string; titre: string; categorie: string };
const EVENEMENTS: Evenement[] = [
  { horaire: "10:00-11:00", titre: "RDV - point alternance", categorie: "VISIO" },
  { horaire: "14:00-15:30", titre: "Kiné", categorie: "CABINET" },
  { horaire: "20:00", titre: "Resto - Ella", categorie: "PERSO" },
];

// Les NOTES ne sont plus du placeholder depuis le lot 2 : elles viennent du
// moteur (WORKSPACE/notes.json) via les verbes notes.* et vivent dans l'etat de
// ColonneNotes. Le type Note est importe d'agentHost.

type Courriel = {
  expediteur: string;
  sujet: string;
  heure: string;
  nonLu: boolean;
};
const EMAILS: Courriel[] = [
  {
    expediteur: "EDF",
    sujet: "Votre nouveau contrat d'électricité et vos échéances 2026",
    heure: "14:32",
    nonLu: true,
  },
  {
    expediteur: "Dauphine-PSL",
    sujet: "Calendrier M2 ID - rentrée et soutenances",
    heure: "11:07",
    nonLu: true,
  },
  {
    expediteur: "FFF",
    sujet: "Convocation - match de dimanche",
    heure: "Hier",
    nonLu: false,
  },
];

/**
 * L'horloge de tete : HH:MM a la minute. Isolee dans son propre composant pour
 * que seule elle se repeigne (le reste du tableau est statique). Le rendu ne
 * change qu'au passage de la minute : repeindre a la seconde serait soixante
 * fois plus de rendus pour un affichage identique (meme raison que la pendule de
 * BarreHaute). `maintenant()` rend l'heure reelle en usage et l'instant epingle
 * sous harnais, donc les captures de verif restent deterministes ; `data-horloge`
 * marque le seul noeud non deterministe pour qu'une baseline puisse le masquer.
 */
function HorlogeTete() {
  const [t, setT] = useState(() => maintenant());
  useEffect(() => {
    const id = setInterval(() => {
      setT((prev) => {
        const now = maintenant();
        // Meme minute -> on rend la valeur precedente : React ne re-rend pas.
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
            a 4,65:1) : la seule etincelle de couleur, comme la pendule de la
            barre haute. Le vermillon d'aplat en texte tomberait a 2,92:1. */}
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

/** AUJOURD'HUI : les evenements du jour (placeholder). "Planning ->" est un
 *  lien de navigation, inerte en lot 1, rendu en attenue (pas de vermillon : il
 *  n'attend pas encore d'action). */
function ColonnePlanning() {
  return (
    <div className="flex min-w-0 flex-col border-r border-rk-line">
      <EnteteColonne titre="Aujourd'hui" droite="Planning →" />
      {EVENEMENTS.map((e) => (
        <div
          key={e.horaire + e.titre}
          className="grid grid-cols-[auto_1fr_auto] items-center gap-4 border-b border-rk-line px-5 py-2.5"
        >
          <span className="text-[12px] font-bold text-rk-text tabular-nums">
            {e.horaire}
          </span>
          <span className="truncate text-[13px] text-rk-text">{e.titre}</span>
          <span className="rk-libelle">{e.categorie}</span>
        </div>
      ))}
    </div>
  );
}

/** NOTES : to-dos locaux, FONCTIONNELS et PERSISTANTS depuis le lot 2. La liste
 *  vient du moteur (WORKSPACE/notes.json via notes.list) et se met a jour en push
 *  (notes.changed) a chaque mutation : l'ecran = le disque. Ajout, coche et
 *  suppression passent par les verbes notes.*. Le mode Evenement du toggle est
 *  INERTE (il depend de l'OAuth Agenda, lot 3), signale en attenue. */
function ColonneNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [intitule, setIntitule] = useState("");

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
    // Push : le moteur reemet la liste entiere a chaque mutation. supervisor.ready
    // couvre une (re)connexion tardive du pont (le premier charger() a pu partir
    // avant que l'hote soit pret).
    const off = agentHost.onEvent((ev) => {
      if (ev.event === "notes.changed") setNotes(ev.params.notes ?? []);
      else if (ev.event === "supervisor.ready") charger();
    });
    return () => {
      vivant = false;
      off();
    };
  }, []);

  const ajouter = () => {
    const t = intitule.trim();
    if (!t) return;
    setIntitule("");
    // La liste se met a jour via l'evenement notes.changed pousse par le moteur.
    void agentHost.request("notes.add", { texte: t }).catch(() => {});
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
      {/* Formulaire d'ajout. Mode NOTE fonctionnel ; mode EVENEMENT INERTE - il
          depend de l'OAuth Agenda (lot 3), signale en attenue + "(lot 3)". */}
      <div className="mt-auto flex flex-col gap-2.5 border-t border-rk-line px-5 py-3">
        <div className="flex items-center gap-3">
          <input
            className="rk-champ min-w-0 flex-1"
            placeholder="Intitulé…"
            value={intitule}
            onChange={(e) => setIntitule(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") ajouter();
            }}
            aria-label="Intitulé de la note"
          />
          <button
            type="button"
            onClick={ajouter}
            disabled={!intitule.trim()}
            className="rk-btn rk-btn-mini flex-none"
          >
            Ajouter
          </button>
        </div>
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 flex-none bg-rk-accent" />
            <span className="rk-libelle">Note</span>
          </span>
          {/* EVENEMENT : inerte au lot 2 (cable au lot 3 avec l'Agenda). Non
              cliquable, attenue, et dit pourquoi. */}
          <span
            className="flex items-center gap-1.5"
            title="Disponible au lot 3 (Agenda Google)"
          >
            <span aria-hidden className="h-2.5 w-2.5 flex-none border border-rk-line" />
            <span className="rk-libelle text-rk-mute">Événement</span>
            <span className="rk-libelle-fin text-rk-mute">(lot 3)</span>
          </span>
        </span>
      </div>
    </div>
  );
}

/** EMAILS : apercu de la boite (placeholder). La pastille vermillon marque un
 *  message NON LU - quelque chose qui attend une action, le critere meme du
 *  vermillon dans la charte. Le decompte, lui, est une valeur passive et reste
 *  neutre. "Boite ->" est un lien inerte en lot 1. */
function ColonneEmails() {
  const nonLus = EMAILS.filter((e) => e.nonLu).length;
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-5 py-3">
        <span className="rk-libelle-fort">
          Emails <span className="text-rk-dim">· {nonLus} non lus</span>
        </span>
        <span className="rk-libelle">Boîte →</span>
      </div>
      {EMAILS.map((m) => (
        <div
          key={m.expediteur + m.sujet}
          className="grid grid-cols-[auto_1fr_auto] items-start gap-3 border-b border-rk-line px-5 py-2.5"
        >
          {m.nonLu ? (
            <span
              aria-label="Non lu"
              className="mt-1 h-2.5 w-2.5 flex-none bg-rk-accent"
            />
          ) : (
            <span
              aria-hidden
              className="mt-1 h-2.5 w-2.5 flex-none border border-rk-line"
            />
          )}
          <span className="min-w-0">
            <span
              className={`block truncate text-[12px] font-bold ${
                m.nonLu ? "text-rk-text" : "text-rk-dim"
              }`}
            >
              {m.expediteur}
            </span>
            <span className="block truncate text-[12px] text-rk-dim">
              {m.sujet}
            </span>
          </span>
          <span className="rk-libelle-fin flex-none tabular-nums">{m.heure}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Le tableau de bord de l'accueil. Bandeau horizontal, flex-none, pose tout en
 * haut de la home. Lot 1 : socle visuel, donnees placeholder, controles inertes.
 */
export function TableauDeBord() {
  return (
    <section
      data-surface="tableau-de-bord"
      className="grid flex-none grid-cols-[260px_1.3fr_1fr_1.3fr] border-b border-rk-line"
    >
      <HorlogeTete />
      <ColonnePlanning />
      <ColonneNotes />
      <ColonneEmails />
    </section>
  );
}
