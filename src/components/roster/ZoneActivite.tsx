// ZONE D'ACTIVITE (refonte chat, lot C). Ce que fait l'agent MAINTENANT, SORTI
// du fil et docke en pied de panneau, entre le fil et la barre d'etat. Le fil ne
// porte plus que des messages (Conversation.tsx) ; ici vivent l'etat courant,
// l'historique des outils du tour, l'appel a decision et la file d'approbations.
//
// TOUT EST MESURE (regle 13). Rien n'est inventé : `busy`, `current_tool` et
// `shells.running` viennent de l'observabilite du moteur ; la duree du tour est
// datee par debutTourValide (garde anti faux-vert : non datable -> NonMesure,
// jamais 0:00) ; "ecrit" se lit sur le dernier message EN FLUX (le meme !done qui
// allume le curseur du fil), pas sur une supposition. L'argument et la duree d'un
// outil TERMINE ne sont pas mesures (le reducteur ne garde que {id, nom, termine},
// arbitrage du 11/09) : on ne les affiche plus du tout, plutot qu'en "non mesure"
// partout (retrait demande au lot C ; le composant NonMesure sert encore, ici pour
// le texte d'une commande, et ailleurs dans l'app).
//
// FORME (maquette Main.dc.html `.act` et EtatsRetenu.dc.html) : un gutter lateral
// d'encre qui respire, ORANGE PLEIN quand une commande tourne ; une icone d'etat
// orange (barres = reflechit, terminal = commande/outil, crayon = ecrit) ; un gros
// compteur en Archivo Black (la duree du tour) ; le carre d'un outil est ORANGE
// PLEIN en cours, ENCRE PLEIN termine (plus de hachure, retour Matteo).

import type { ReactNode } from "react";
import type { ChatMessage } from "@/hooks/useRoster";
import type { ApprovalEntry, ObservedState } from "@/lib/agentHost";
import { formatDuree, formatDureeHorloge } from "@/lib/format";
import { etatActivite, debutTourValide } from "@/lib/fil-enrichi.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { useMaintenant } from "@/hooks/useMaintenant";
import { NonMesure } from "./NonMesure";

type Genre = "reflechit" | "commande" | "ecrit" | "outil";

/** Les trois glyphes de la maquette, aux tracés exacts (EtatsRetenu.dc.html). Un
 *  outil non-bash reprend le terminal : c'est "execute quelque chose", le verbe
 *  (le nom de l'outil) porte la précision. L'orange ne vient QUE d'une commande. */
function IconeActivite({ genre }: { genre: Genre }) {
  if (genre === "reflechit") {
    // Barres d'egaliseur, statiques (une capture doit etre deterministe).
    return (
      <svg className="rk-act-ico" viewBox="0 0 18 18" aria-hidden="true">
        <rect className="rk-act-eq" x="1" y="4" width="3" height="10" />
        <rect className="rk-act-eq" x="7.5" y="4" width="3" height="10" />
        <rect className="rk-act-eq" x="14" y="4" width="3" height="10" />
      </svg>
    );
  }
  if (genre === "ecrit") {
    return (
      <svg className="rk-act-ico" viewBox="0 0 24 24" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
        <path d="M4 20l1-4L16 5l3 3L8 19l-4 1z" />
      </svg>
    );
  }
  // commande / outil : le terminal.
  return (
    <svg className="rk-act-ico" viewBox="0 0 24 24" strokeLinecap="square" aria-hidden="true">
      <path d="M5 7l5 5-5 5M12 17h7" />
    </svg>
  );
}

export function ZoneActivite({
  observed,
  messages,
  toolTrace = [],
  pending = null,
  approvals = [],
  approvalCard = null,
  attenteOutil = null,
}: {
  observed?: ObservedState;
  messages: ChatMessage[];
  toolTrace?: { id: string; name: string; done: boolean }[];
  /** La demande en tete de file (approvals[0]) : le tour est suspendu dessus. */
  pending?: ApprovalEntry | null;
  /** Toute la file : sa longueur au-dela de 1 = des demandes EN FILE derriere. */
  approvals?: ApprovalEntry[];
  /** La carte de decision, montee par AgentPane (elle porte onDecide + le canal). */
  approvalCard?: ReactNode;
  /** L'outil de la demande en attente (ApprovalEntry.tool), nomme sur la ligne. */
  attenteOutil?: string | null;
}) {
  const now = useMaintenant(1000);
  const et = etatActivite(observed, messages, {
    sabote: uiSabotaged("reflechit-ment"),
    saboteEcrit: uiSabotaged("ecrit-lu-comme-reflechit"),
  });
  const shells = et.shells;
  const courant = observed?.current_tool;

  const aActivite = et.busy || shells.length > 0;
  const aOutils = toolTrace.length > 0;
  const aAttente = !!pending;
  const enFile = approvals.length > 1;

  // Rien a montrer : ni travail, ni outils du tour, ni decision en attente. On
  // ne dock pas une zone vide (meme regle que l'ancien ActiviteEnCours).
  if (!aActivite && !aOutils && !aAttente) return null;

  // UNE COMMANDE TOURNE = l'orange (le gutter et le compteur). Un outil non-bash
  // ou "reflechit"/"ecrit" restent a l'encre.
  const commande = shells.length > 0;
  let genre: Genre = "reflechit";
  let verbe = "Réfléchit";
  if (commande) {
    genre = "commande";
    verbe = "Commande";
  } else if (et.outil) {
    genre = "outil";
    verbe = et.outil.name;
  } else if (et.ecrit) {
    genre = "ecrit";
    verbe = "Écrit";
  }

  const dureeDepuis = (iso: string | null | undefined) =>
    iso ? formatDuree(Math.max(0, now - Date.parse(iso))) : null;
  const tourDebut = debutTourValide(messages);
  const dureeTour = tourDebut ? formatDureeHorloge(now - Date.parse(tourDebut)) : null;

  return (
    <div data-zone-activite data-surface="activite-en-cours" className="rk-zone-activite">
      <span
        aria-hidden="true"
        className="rk-act-gutter"
        data-commande={commande ? "" : undefined}
        data-repos={!aActivite ? "" : undefined}
      />
      <div className="rk-act-corps">
        {aActivite && (
          <div className="rk-act-etat" data-etat={genre}>
            <IconeActivite genre={genre} />
            <span className="rk-act-verbe">{verbe}</span>
            <span className="rk-act-compteur" data-commande={commande ? "" : undefined}>
              {dureeTour ? (
                // Duree du tour EN DIRECT, m:ss (Archivo Black, maquette).
                <span className="tabular-nums">{dureeTour}</span>
              ) : (
                // Garde anti faux-vert : un tour qu'on ne sait pas dater n'a pas de duree.
                <NonMesure quoi="Durée du tour" />
              )}
            </span>
          </div>
        )}

        {/* UNE COMMANDE QUI TOURNE : bloc d'encre, son texte et sa duree en direct.
            Le texte peut ne pas etre mesure : il le DIT (non mesuré), il ne montre
            pas un "$" nu. */}
        {shells.map((s) => {
          const d = dureeDepuis(s.started_at);
          return (
            <div key={s.id} data-shell className="rk-bash">
              <span aria-hidden="true" className="flex-none">$</span>
              {s.command ? (
                <span className="min-w-0 truncate">{s.command}</span>
              ) : (
                <NonMesure quoi="Texte de la commande" />
              )}
              {d && <span className="rk-bash-duree tabular-nums">{d}</span>}
            </div>
          );
        })}

        {/* HISTORIQUE DES OUTILS DU TOUR, repliable et ferme par defaut. Chaque
            outil : carre ORANGE PLEIN en cours / ENCRE PLEIN termine, et le nom.
            Duree en direct pour l'outil courant seulement ; rien pour un outil
            termine (sa duree n'est pas mesurée, et on ne l'ecrit plus en "non
            mesuré" partout - retrait lot C). */}
        {aOutils && (
          // Ouvert par defaut (maquette Main.dc.html) ; repliable a la main.
          <details open className="rk-act-outils">
            <summary className="rk-act-outils-tete">Outils du tour · {toolTrace.length}</summary>
            <div className="rk-act-outils-liste">
              {toolTrace.map((t) => {
                const estCourant = !t.done && courant && courant.id === t.id;
                const direct = estCourant
                  ? formatDuree(Math.max(0, now - Date.parse(courant.started_at)))
                  : null;
                return (
                  <div
                    key={t.id}
                    data-trace-outil
                    data-etat={t.done ? "termine" : "en-cours"}
                    className="rk-fade rk-outil"
                  >
                    <span aria-hidden="true" className={t.done ? "rk-carre-ok" : "rk-carre-cours"} />
                    <span className="text-rk-text">{t.name}</span>
                    {direct ? (
                      <span className="rk-outil-duree tabular-nums">{direct}</span>
                    ) : (
                      !t.done && <span className="rk-outil-duree">en cours</span>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        )}

        {/* ATTEND VOTRE ACCORD : le tour est REELLEMENT suspendu sur la carte qui
            suit. On NOMME l'outil (ApprovalEntry.tool) : une demande que le hub ne
            classe pas n'a ni nature ni commande, et rien d'autre ne dirait lequel
            attend. C'est ici que Matteo decide (la carte porte les boutons). */}
        {pending && (
          <>
            <div className="rk-act-attente" data-etat="attente" data-outil={attenteOutil ?? undefined}>
              <span>Attend votre accord{attenteOutil ? ` · ${attenteOutil}` : ""}</span>
            </div>
            {approvalCard}
            {/* EN FILE : les autres demandes derriere la premiere. Mesure = la
                longueur de la file, portee par AgentPane. */}
            {enFile && (
              <div className="rk-act-file" data-etat="en-file">
                <span aria-hidden="true" className="rk-act-file-point" />
                <span>
                  En file · {approvals.length - 1} autre{approvals.length - 1 > 1 ? "s" : ""} demande
                  {approvals.length - 1 > 1 ? "s" : ""}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
