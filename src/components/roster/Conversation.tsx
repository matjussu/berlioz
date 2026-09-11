// Fil de conversation. Les messages viennent tous du moteur (chat.stream) ou de
// la saisie locale de l'utilisateur ; aucun message decoratif.
//
// C'EST LA PREMIERE DES TROIS ZONES DE PROSE LONGUE, et la plus lue. Le
// tout-monospace est un parti pris assume (arbitrage du 25/07), pris en
// connaissance de son cout : la mono fatigue sur la prose. La compensation
// n'est donc pas optionnelle ici - corps 13,5 px au lieu de 12, interligne 1,7,
// et colonne bloquee vers 70 caracteres. C'est la largeur de colonne qui compte
// le plus : une reponse d'agent qui court sur 1400 px de fenetre en monospace
// est illisible, quelle que soit la taille du texte.

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { ChatMessage } from "@/hooks/useRoster";
import type { ObservedState } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { debutTourValide } from "@/lib/fil-enrichi.mjs";
import { tailleLisible } from "@/lib/chat-outbound.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { ActiviteEnCours } from "./ActiviteEnCours";

/** Leviers regle 9 de l'ancrage (lot 2b), un par mecanisme : sans l'observation
 *  de la hauteur, le fil ne suit plus que les messages ; sans l'intention lue au
 *  mouvement, notre propre defilement tardif coupe l'ancrage (le defaut de main). */
const SABOTE_ANCRAGE = uiSabotaged("ancrage-ignore-activite");
const SABOTE_INTENTION = uiSabotaged("ancrage-intention-par-distance");

// POSITIONS DE LECTURE, PAR AGENT ET HORS DU COMPOSANT.
//
// Changer d'agent REMONTE `AgentPane` (`key={agent.slug}`), donc ce composant
// est demonte et remonte. Une position gardee dans un `useRef` mourrait avec
// lui : on revenait sur un agent dont on avait remonte le fil et on atterrissait
// en bas. C'est le defaut du lot 1 - ce qui a ete dit devient inaccessible -
// sous une autre forme, et PIRE : le fil defilant, on peut y retourner a la
// main, donc personne ne le signale jamais.
//
// Une Map de module survit au remontage sans faire remonter l'etat jusqu'a
// `useRoster`, ou une position de defilement n'a rien a faire : ce n'est pas
// une donnee du produit, c'est un etat de vue.
//
// Elle N'EST PAS purgee quand un agent disparait. Le cout est une entree de
// quelques octets par agent jamais revu ; la purger demanderait de savoir
// quand un agent est supprime, donc de cabler cette Map au cycle de vie des
// agents pour economiser une poignee d'octets.
const positionsLecture = new Map<string, { top: number; enBas: boolean }>();

// Icone micro : trait simple, currentColor, idiome mono/industriel du fil (pas
// d'emoji, regle de sobriete). Purement decorative -> aria-hidden.
function IconeMicro() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="mt-[3px] size-[15px] flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="square"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}

// CORPS d'une bulle entrante, par nature. Le texte (ou une bulle user locale
// sans kind) garde le rendu d'origine ; vocal et photo ont leur forme propre.
// Erreurs JAMAIS muettes (regle 9) : un STT rate affiche "transcription
// impossible", une image ratee "image indisponible" - un etat visible, pas un
// vide.
function corpsUtilisateur(m: ChatMessage) {
  const cadre = "rk-prose rk-prose-fort max-w-[62ch] border border-rk-line bg-rk-user px-4 py-2.5";

  if (m.kind === "voice") {
    const t = m.transcription;
    return (
      <div className={`${cadre} flex items-start gap-3 text-left`}>
        <IconeMicro />
        <div className="min-w-0 flex-1">
          {(!t || t.state === "pending") && (
            <span className="text-rk-dim">transcription en cours</span>
          )}
          {t?.state === "done" && <span className="whitespace-pre-wrap">{t.text}</span>}
          {t?.state === "error" && (
            <span className="text-rk-dim">transcription impossible</span>
          )}
        </div>
      </div>
    );
  }

  if (m.kind === "photo") {
    const media = m.media;
    return (
      <div className={`${cadre} flex flex-col gap-2 text-left`}>
        {media?.state === "ready" && (
          <img
            src={media.dataUri}
            alt={m.text || "photo reçue"}
            className="max-h-[320px] w-auto max-w-full border border-rk-line"
          />
        )}
        {(!media || media.state === "pending") && (
          <div className="flex h-[160px] w-full items-center justify-center border border-rk-line text-[12px] text-rk-dim">
            chargement de l'image
          </div>
        )}
        {media?.state === "error" && (
          <div className="flex h-[80px] w-full items-center justify-center border border-rk-line text-[12px] text-rk-dim">
            image indisponible
          </div>
        )}
        {m.text && <span className="whitespace-pre-wrap">{m.text}</span>}
      </div>
    );
  }

  // Texte (defaut) : rendu d'origine, aligne a droite.
  //
  // DEPLI DE LA CONSIGNE INTEGRALE (option B, 10/09). Une bulle posee par le
  // moteur affiche un resume court ; ce qui est REELLEMENT parti a l'agent
  // reste consultable dessous. Sans ce depli, le fil ne dirait plus qu'un
  // resume compose ailleurs - et cette surface refuse partout ailleurs de
  // parler a la place du moteur.
  //
  // `<details>` natif : ni etat, ni JS, et il s'ouvre au clavier. Le depli est
  // FERME par defaut, c'est tout l'objet de l'arbitrage - le pave ne doit pas
  // etre la tant qu'on ne l'a pas demande.
  return (
    <div className={cadre}>
      {m.text}
      {m.consigne && (
        <details data-consigne-depli className="mt-2.5 border-t border-rk-line pt-2">
          <summary className="rk-libelle-fin cursor-pointer text-rk-dim transition-colors hover:text-rk-bright">
            Consigne envoyée
          </summary>
          <div
            data-consigne-integrale
            className="mt-2 text-[12px] whitespace-pre-wrap text-rk-dim"
          >
            {m.consigne}
          </div>
        </details>
      )}
    </div>
  );
}

// MEDIA SORTANT (agent -> canal, 09/09). Le pendant de `corpsUtilisateur`, cote
// agent. Le fil ne montrait qu'une moitie de conversation : ce que Matteo
// envoyait s'affichait, ce que l'agent envoyait non.
//
// TROIS ETATS, ET L'ECHEC COMPTE AUTANT QUE LA VIGNETTE. `pending` ne dit pas
// "envoye", il dit "en cours" : afficher une vignette avant confirmation ferait
// mentir l'ecran comme la trace mentait le 09/09. `error` porte la RAISON, la
// ou un refus ne vivait jusqu'ici que dans sent.jsonl, invisible.
//
// Image -> vignette (le connecteur a ses octets, taille bornee par le magasin).
// Document -> chip nom + taille, SANS apercu : un fichier peut peser 50 Mo et
// ne traverse jamais vers l'ecran. Un PNG envoye par CHEMIN est un document,
// donc un chip : c'est ce qui est reellement parti (octets exacts, pas une
// photo recompressee), et l'ecran doit dire ce qui est parti.
function corpsMediaSortant(m: ChatMessage) {
  const cadre = "rk-prose max-w-[62ch] border border-rk-line px-4 py-2.5";
  const media = m.media;

  if (media?.state === "error") {
    return (
      <div className={`${cadre} flex flex-col gap-1 text-left`} data-etat="error">
        <span className="text-rk-dim">
          {m.kind === "document" ? "fichier non envoyé" : "image non envoyée"}
          {media.nom ? ` — ${media.nom}` : ""}
        </span>
        {media.erreur && <span className="text-[12px] text-rk-dim">{media.erreur}</span>}
      </div>
    );
  }

  if (media?.state === "pending") {
    return (
      <div className={`${cadre} text-left text-rk-dim`} data-etat="pending">
        envoi en cours{media.nom ? ` — ${media.nom}` : ""}
      </div>
    );
  }

  // state === "sent"
  if (m.kind === "photo") {
    return (
      <div className={`${cadre} flex flex-col gap-2 text-left`} data-etat="sent">
        {media?.dataUri ? (
          <img
            src={media.dataUri}
            alt={m.text || "image envoyée"}
            className="max-h-[320px] w-auto max-w-full border border-rk-line"
          />
        ) : (
          // Envoi confirme mais vignette absente : on le DIT plutot que
          // d'afficher un cadre vide qu'on prendrait pour un chargement.
          <span className="text-rk-dim">image envoyée (aperçu indisponible)</span>
        )}
        {m.text && <span className="whitespace-pre-wrap">{m.text}</span>}
      </div>
    );
  }

  return (
    <div className={`${cadre} flex flex-col gap-1 text-left`} data-etat="sent">
      <span className="flex items-baseline gap-2">
        <span className="whitespace-pre-wrap">{media?.nom ?? "fichier"}</span>
        {tailleLisible(media?.taille) && (
          <span className="text-[12px] text-rk-dim">{tailleLisible(media?.taille)}</span>
        )}
      </span>
      {m.text && <span className="whitespace-pre-wrap text-rk-dim">{m.text}</span>}
    </div>
  );
}

// BULLE TRAFIC AGENT->AGENT (Lot 7). Un event bus.message, projete dans le fil
// des deux agents concernes. Ce N'EST PAS une bulle de conversation : ni bloc
// user (droite), ni prose agent (gauche), mais une LIGNE META centree et sobre,
// qui dit "qui a ecrit a qui, quoi, quand" sans se confondre avec le dialogue.
// Aucun corps de texte : l'enveloppe bus n'en porte pas (NonMesure). Les noms
// sont ceux resolus a la capture. `data-role` / `data-direction` rendent la
// nature et le sens ciblables par un instrument sans lire le rendu.
function BulleTrafic({ m }: { m: ChatMessage }) {
  const p = m.peer;
  if (!p) return null;
  return (
    <div
      data-role="peer"
      data-direction={p.direction}
      className="rk-fade flex items-baseline justify-center gap-2 text-[12px] text-rk-dim"
    >
      <span className="text-rk-text">{p.fromNom}</span>
      <span aria-hidden="true">{"->"}</span>
      <span className="text-rk-text">{p.toNom}</span>
      <span className="rk-libelle-fin ml-1">{p.type}</span>
      <span className="rk-libelle-fin">{formatRelative(m.at)}</span>
    </div>
  );
}

export function Conversation({
  agentSlug,
  agentName,
  messages,
  observed,
  toolTrace = [],
  approvalCard = null,
}: {
  /** Identite STABLE du fil. `agentName` est un libelle, il peut changer sans
   *  que le fil change - la position se range donc par slug. */
  agentSlug: string;
  agentName: string;
  messages: ChatMessage[];
  /** Observabilite mesuree de l'agent (Lot 6) : alimente l'activite en cours
   *  (reflechit / outil / commandes bash) en bas du fil. */
  observed?: ObservedState;
  toolTrace?: { id: string; name: string; done: boolean }[];
  approvalCard?: ReactNode;
}) {
  const filRef = useRef<HTMLDivElement>(null);
  // La colonne des messages, dont on observe la HAUTEUR (ancrage, lot 2b).
  const colonneRef = useRef<HTMLDivElement>(null);
  // Derniere position vue : c'est le MOUVEMENT de la vue qui dit l'intention.
  const dernierTop = useRef(0);
  // Est-on colle au bas au moment ou le message arrive ? La reponse doit etre
  // prise AVANT que le DOM ne grandisse, donc dans le rendu et non dans
  // l'effet - une fois le noeud insere, `scrollHeight` a deja change et on ne
  // sait plus dire ou l'utilisateur regardait.
  //
  // A la premiere monte, elle vaut ce qu'elle valait quand on a QUITTE cet
  // agent : sans ca, revenir sur un fil remonte le collerait au bas au premier
  // message recu, alors qu'on etait en train d'y lire.
  const colleEnBas = useRef(positionsLecture.get(agentSlug)?.enBas ?? true);

  // RESTAURATION AVANT PEINTURE. `useLayoutEffect` et non `useEffect` : avec
  // ce dernier, le navigateur peint d'abord la position par defaut, et on voit
  // le fil sauter. Ici la position est posee avant que quoi que ce soit ne
  // s'affiche.
  useLayoutEffect(() => {
    const fil = filRef.current;
    if (!fil) return;
    const memo = positionsLecture.get(agentSlug);
    // Rien de memorise = premiere visite : on va en bas, qui est l'ancrage de
    // ce fil. Memorise = on rend la vue telle qu'on l'a laissee.
    fil.scrollTop = memo ? memo.top : fil.scrollHeight;
  }, [agentSlug]);

  useEffect(() => {
    const fil = filRef.current;
    if (!fil) return;
    // ANCRAGE CONDITIONNEL. On ne redescend que si l'utilisateur etait deja en
    // bas. Un ancrage inconditionnel rend la conversation illisible pendant
    // qu'un agent ecrit : la reponse arrive en dizaines de deltas, et chacun
    // arracherait la vue a ce qu'on est en train de relire plus haut. Le
    // defaut qu'on corrige est "on ne peut pas remonter" ; un ancrage force
    // le rejouerait sous une autre forme.
    if (!colleEnBas.current) return;
    // Le defilement suit la PREFERENCE DE MOUVEMENT du poste. Quelqu'un qui a
    // demande moins d'animation ne veut pas d'un defilement glissant a chaque
    // message qui arrive, et c'est ici qu'il y en avait le plus.
    //
    // Effet second, mesure le 26/07 : un defilement anime n'atterrit pas au
    // meme pixel d'une execution a l'autre. C'est ce qui faisait bouger trois
    // captures a chaque run, apres meme l'epinglage de l'horloge. La
    // correction d'accessibilite et la reproductibilite tombent du meme cote,
    // ce qui est plutot bon signe.
    const doux =
      typeof window !== "undefined" &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // On defile LE CONTENEUR, pas `scrollIntoView` sur une ancre : ce dernier
    // remonte a l'ancetre defilant le plus proche, quel qu'il soit, et
    // deplacerait aussi bien la page entiere le jour ou la chaine de mise en
    // page change. Ici la cible est nommee.
    fil.scrollTo({ top: fil.scrollHeight, behavior: doux ? "smooth" : "auto" });
    positionsLecture.set(agentSlug, { top: fil.scrollHeight, enBas: true });
  }, [messages, approvalCard, agentSlug]);

  // L'ANCRAGE SUIT AUSSI CE QUI POUSSE LE FIL SANS ETRE UN MESSAGE (lot 2b).
  // L'effet ci-dessus ne redescend qu'aux changements de `messages` et de la
  // carte de decision. Or la commande en cours (`ActiviteEnCours`, "$ ... 3 s"),
  // la trace d'outils et "reflechit" apparaissent APRES le dernier message :
  // colle en bas, on se retrouvait 181 px au-dessus du bord, et la ligne qui dit
  // ce que l'agent fait maintenant etait hors de vue (defilement-conversation,
  // "ancrage conserve", rouge sur le code de main, mesure du 11/09). On observe
  // donc la HAUTEUR du contenu : s'il grandit alors qu'on etait en bas, on suit.
  // L'ancrage reste conditionnel : si on lisait plus haut, rien ne bouge.
  const vide = messages.length === 0 && !approvalCard;
  useEffect(() => {
    const fil = filRef.current;
    const colonne = colonneRef.current;
    if (!fil || !colonne || SABOTE_ANCRAGE) return;
    const ro = new ResizeObserver(() => {
      if (!colleEnBas.current) return;
      const doux = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      fil.scrollTo({ top: fil.scrollHeight, behavior: doux ? "smooth" : "auto" });
      positionsLecture.set(agentSlug, { top: fil.scrollHeight, enBas: true });
    });
    ro.observe(colonne);
    return () => ro.disconnect();
  }, [agentSlug, vide]);

  if (messages.length === 0 && !approvalCard) {
    return (
      <div className="flex flex-1 items-center justify-center px-12">
        <p className="rk-prose text-center">
          Écrivez à {agentName} pour démarrer la conversation.
        </p>
      </div>
    );
  }

  return (
    // ANCRAGE BAS (decision de design) : les messages se collent au composer,
    // le vide se met en HAUT. `mt-auto` sur la colonne interne le fait quand la
    // conversation est courte, et devient sans effet des qu'elle deborde - donc
    // le defilement reste normal quand elle est pleine. `justify-end` sur le
    // conteneur defilant, lui, rognerait le haut une fois deborde.
    <div
      ref={filRef}
      data-fil="conversation"
      tabIndex={0}
      role="log"
      aria-label={`Conversation avec ${agentName}`}
      // `tabIndex` + `role="log"` : une zone qui defile doit etre atteignable
      // au clavier seul, sinon son contenu deborde est perdu pour qui ne
      // pointe pas. Le role annonce aussi aux lecteurs d'ecran que du texte
      // s'y ajoute au fil de l'eau.
      onScroll={(e) => {
        // TOLERANCE DE 64 px. Un "colle en bas" strict a l'egalite ne tient
        // pas : le defilement doux atterrit a un pixel pres, et les hauteurs
        // fractionnaires du rendu suffisent a le mettre en defaut. La marge
        // vaut environ une ligne de prose.
        const el = e.currentTarget;
        const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
        // L'INTENTION SE LIT AU MOUVEMENT, PAS A LA DISTANCE (lot 2b). Un
        // evenement de defilement arrive une image APRES le defilement qui l'a
        // cause, et le fil a pu grandir entre-temps. Sonde du 11/09 : notre
        // propre descente vers 2377 px est rapportee a 127 ms, quand le contenu
        // a deja pris 142 px ; lue a la distance, elle disait "il est remonte" et
        // l'ancrage se coupait tout seul (le rouge "ancrage conserve" de main).
        // On ne quitte donc le bas que si la VUE a monte : un fil qui grandit
        // sous elle ne dit rien de l'intention de celui qui lit.
        if (SABOTE_INTENTION) colleEnBas.current = distance <= 64;
        else if (distance <= 64) colleEnBas.current = true;
        else if (el.scrollTop < dernierTop.current - 1) colleEnBas.current = false;
        dernierTop.current = el.scrollTop;
        // On memorise A CHAQUE defilement, pas au demontage : un demontage
        // peut arriver sans que le composant ait la main (fermeture de la
        // fenetre, changement d'onglet), et une position sauvegardee trop tard
        // n'est jamais sauvegardee.
        positionsLecture.set(agentSlug, {
          top: el.scrollTop,
          enBas: colleEnBas.current,
        });
      }}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto px-12 py-6"
    >
      <div ref={colonneRef} className="mx-auto mt-auto flex w-full max-w-[76ch] flex-col gap-6">
        {messages.map((m, i) =>
          m.role === "peer" ? (
            // Trafic agent->agent (Lot 7) : ligne meta, ni user ni agent.
            <BulleTrafic key={i} m={m} />
          ) : m.role === "user" ? (
            // Ce que J'AI ecrit : encadre, aligne a droite, sur la surface de
            // puce. C'est le seul bloc que l'utilisateur reconnait comme sien,
            // et le filet suffit a le dire - pas besoin d'une bulle arrondie.
            // `data-role` : ce qui rend les deux natures DISTINGUABLES a un
            // instrument. Sans lui, un vecteur qui cherche une phrase dans la
            // conversation ne peut pas savoir QUI l'a dite - et une assertion
            // qui cherchait la reponse attendue dans toute la surface se
            // satisfaisait de l'echo de sa propre question (mesure du 01/08).
            // `data-kind` : meme leçon pour vocal/photo, un instrument doit
            // pouvoir cibler une bulle vocale sans lire son rendu.
            <div
              key={i}
              data-role="user"
              data-kind={m.kind ?? "text"}
              className="rk-rise flex flex-col items-end gap-1.5"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="rk-libelle-fin">Vous</span>
                {m.source?.channel === "telegram" && (
                  // Provenance discrete : le message vient de Telegram, pas de la
                  // saisie de l'app. Libelle fin, jamais une pastille criarde.
                  <span className="rk-libelle-fin text-rk-dim">via Telegram</span>
                )}
                {m.source?.channel === "moteur" && (
                  // MEME TRAITEMENT POUR CE QUE LE MOTEUR A COMPOSE (C6, 10/09).
                  // La consigne d'un import est un prompt technique que personne
                  // n'a tape : la rendre sans provenance l'attribuerait a Matteo.
                  // Le libelle arrive DEJA RESOLU (chat-consigne.mjs) - le
                  // vocabulaire des origines n'a pas a vivre ici en plus.
                  <span data-provenance="moteur" className="rk-libelle-fin text-rk-dim">
                    {m.source.via}
                  </span>
                )}
              </div>
              {corpsUtilisateur(m)}
            </div>
          ) : (
            <div
              key={i}
              data-role="agent"
              data-kind={m.sortant ? m.kind : undefined}
              data-sortant={m.sortant ? "1" : undefined}
              className="rk-rise flex flex-col gap-1.5"
            >
              <div className="flex items-baseline gap-3">
                <span className="rk-libelle-fin">{agentName}</span>
                <span className="rk-libelle-fin">{formatRelative(m.at)}</span>
                {m.sortant && m.source?.channel === "telegram" && (
                  // Meme libelle discret que cote entrant : ce media est parti
                  // sur Telegram, il n'a pas ete produit dans l'app.
                  <span className="rk-libelle-fin text-rk-dim">vers Telegram</span>
                )}
              </div>
              {m.sortant ? (
                corpsMediaSortant(m)
              ) : (
              <div className="rk-prose rk-prose-fort whitespace-pre-wrap">
                {m.text}
                {!m.done && (
                  // Curseur de flux : un carre plein qui bat, idiome du
                  // monospace. En encre : un agent qui ecrit n'attend rien de
                  // moi, donc pas de vermillon.
                  <span className="rk-blink ml-1 inline-block size-[9px] translate-y-[1px] bg-rk-rule" />
                )}
              </div>
              )}
            </div>
          ),
        )}
        {/* Trace des outils REELLEMENT appelés pendant le tour, noms reels.
            Les libelles lisibles du design sont de la mise en scene de
            maquette - on n'en invente pas. Le carre plein dit "termine", le
            carre creux dit "en cours" : la forme porte l'etat, pas la seule
            couleur. */}
        {toolTrace.length > 0 && (
          <div className="flex flex-col gap-2 border-l border-rk-line pl-4">
            {toolTrace.map((t) => (
              <div key={t.id} data-trace-outil className="rk-fade flex items-center gap-2.5 text-[12px] text-rk-dim">
                <span
                  className={[
                    "inline-block size-[7px] flex-none border border-rk-dim",
                    t.done ? "bg-rk-dim" : "bg-transparent",
                  ].join(" ")}
                />
                <span>{t.name}</span>
                <span className="rk-libelle-fin">{t.done ? "terminé" : "en cours"}</span>
              </div>
            ))}
          </div>
        )}
        {/* ACTIVITÉ EN COURS (Lot 6) : réfléchit / outil + durée du tour en
            direct, et les commandes bash le temps qu'elles tournent. La durée du
            tour est gardée contre le faux-vert (debutTourValide). */}
        <ActiviteEnCours observed={observed} tourDebut={debutTourValide(messages)} />
        {approvalCard}
      </div>
    </div>
  );
}
