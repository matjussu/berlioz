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
//
// FORME 1a EN BULLES (refonte V7, lot 2b ; maquette berlioz-panneaux.js,
// `render`) : vous a droite en encre pleine, l'agent a gauche sur feuille
// bordee, l'echange entre agents a droite en double cadre, les outils en marge
// filetee, "reflechit" et "attend votre accord" en ligne. Chaque bulle porte
// son heure et son canal : Telegram, bureau, ou le moteur quand c'est lui qui
// l'a composee. RIEN D'INVENTE : l'argument et la duree d'un outil termine ne
// sont pas gardes (le reducteur ne retient que {id, nom, termine}) et s'ecrivent
// "non mesure" ; un echange entre agents n'a pas de corps (le bus n'en porte
// pas) et le dit.

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { ChatMessage } from "@/hooks/useRoster";
import type { ObservedState } from "@/lib/agentHost";
import { formatClock, formatDuree, formatRelative } from "@/lib/format";
import { debutTourValide } from "@/lib/fil-enrichi.mjs";
import { tailleLisible } from "@/lib/chat-outbound.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { useMaintenant } from "@/hooks/useMaintenant";
import { ActiviteEnCours } from "./ActiviteEnCours";
import { NonMesure } from "./NonMesure";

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

/** L'egaliseur fige d'un vocal (maquette `MEQS`) : il dit "c'est un son". */
function EgaliseurFixe() {
  return (
    <span aria-hidden="true" className="rk-meq rk-meq--fixe mt-[5px]">
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/** Le canal d'origine d'un message que vous avez envoye : Telegram, le bureau,
 *  ou le moteur quand c'est lui qui l'a compose (C6, 10/09). */
function Canal({ m }: { m: ChatMessage }) {
  if (m.source?.channel === "telegram") return <span className="rk-fil-tag">via Telegram</span>;
  if (m.source?.channel === "moteur") {
    // Le libelle arrive DEJA RESOLU (chat-consigne.mjs) - le vocabulaire des
    // origines n'a pas a vivre ici en plus.
    return (
      <span data-provenance="moteur" className="rk-fil-tag">
        {m.source.via}
      </span>
    );
  }
  // Sans source : c'est la saisie de cette fenetre. Le fil du bureau ne recoit
  // aucun message du telephone (aucune porte, mesure du 11/09).
  return <span className="rk-fil-tag">bureau</span>;
}

// CORPS d'une bulle entrante, par nature. Le texte (ou une bulle user locale
// sans kind) garde le rendu d'origine ; vocal et photo ont leur forme propre.
// Erreurs JAMAIS muettes (regle 9) : un STT rate affiche "transcription
// impossible", une image ratee "image indisponible" - un etat visible, pas un
// vide.
function corpsUtilisateur(m: ChatMessage) {
  const bulle = m.source?.channel === "moteur" ? "rk-bulle-moteur" : "rk-bulle-moi";
  const cadre = `${bulle} rk-prose max-w-[62ch]`;

  if (m.kind === "voice") {
    const t = m.transcription;
    return (
      <div className={`${cadre} flex items-start gap-3`}>
        <EgaliseurFixe />
        <div className="min-w-0 flex-1">
          {(!t || t.state === "pending") && <span className="rk-fil-attenue">transcription en cours</span>}
          {t?.state === "done" && <span className="whitespace-pre-wrap">{t.text}</span>}
          {t?.state === "error" && <span className="rk-fil-attenue">transcription impossible</span>}
        </div>
      </div>
    );
  }

  if (m.kind === "photo") {
    const media = m.media;
    return (
      <div className={`${cadre} flex flex-col gap-2`}>
        {media?.state === "ready" && (
          <img
            src={media.dataUri}
            alt={m.text || "photo reçue"}
            className="max-h-[320px] w-auto max-w-full border border-rk-line"
          />
        )}
        {(!media || media.state === "pending") && (
          <div className="rk-fil-attenue flex h-[160px] w-full items-center justify-center border border-current text-[12px]">
            chargement de l'image
          </div>
        )}
        {media?.state === "error" && (
          <div className="rk-fil-attenue flex h-[80px] w-full items-center justify-center border border-current text-[12px]">
            image indisponible
          </div>
        )}
        {m.text && <span className="whitespace-pre-wrap">{m.text}</span>}
      </div>
    );
  }

  // Texte (defaut).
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
          <div data-consigne-integrale className="mt-2 text-[12px] whitespace-pre-wrap text-rk-dim">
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
// ou un refus ne vivait jusqu'ici que dans sent.jsonl, invisible. C'est la
// bulle d'echec d'envoi du fil (spec lot 2) ; celle d'un TEXTE que vous envoyez
// n'existe pas, le reducteur ne marque pas d'echec (manque nomme au BACKLOG).
//
// Image -> vignette (le connecteur a ses octets, taille bornee par le magasin).
// Document -> chip nom + taille, SANS apercu : un fichier peut peser 50 Mo et
// ne traverse jamais vers l'ecran. Un PNG envoye par CHEMIN est un document,
// donc un chip : c'est ce qui est reellement parti (octets exacts, pas une
// photo recompressee), et l'ecran doit dire ce qui est parti.
function corpsMediaSortant(m: ChatMessage) {
  const cadre = "rk-bulle-agent rk-prose max-w-[62ch]";
  const media = m.media;

  if (media?.state === "error") {
    return (
      <div className={`${cadre} flex flex-col gap-1`} data-etat="error">
        <span className="text-rk-accent-txt">
          {m.kind === "document" ? "fichier non envoyé" : "image non envoyée"}
          {media.nom ? ` : ${media.nom}` : ""}
        </span>
        {media.erreur && <span className="text-[12px] text-rk-dim">{media.erreur}</span>}
      </div>
    );
  }

  if (media?.state === "pending") {
    return (
      <div className={`${cadre} text-rk-dim`} data-etat="pending">
        envoi en cours{media.nom ? ` : ${media.nom}` : ""}
      </div>
    );
  }

  // state === "sent"
  if (m.kind === "photo") {
    return (
      <div className={`${cadre} flex flex-col gap-2`} data-etat="sent">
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
    <div className={`${cadre} flex flex-col gap-1`} data-etat="sent">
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

// BULLE D'ECHANGE ENTRE AGENTS (Lot 7 ; V2 corps au lot A, refonte chat
// 2026-09-17). Un event bus.message projete dans le fil des deux agents
// concernes : qui a ecrit a qui, quel type, quand, ET LE CORPS de l'echange.
// Le bus PORTE un payload (transite verbatim, mesure au gate du 17/09) : on rend
// `peer.texte` en prose et `peer.image` en indicateur par ref (les octets ne
// traversent jamais le bus, cf agent-input.mjs). Forme V2 : cadre simple + barre
// relais orange a gauche, qui remplace le double cadre "non mesure" d'avant -
// dont le commentaire "le bus ne le transporte pas" etait FAUX, corrige au meme
// changement (regle 13). Un payload sans texte ni image (type structure, ping)
// ne rend que l'en-tete : on n'invente aucun corps. Une image REJETEE a l'entree
// reste VISIBLE (regle 9). Les noms sont resolus a la capture. `data-role` /
// `data-direction` rendent la nature et le sens ciblables par un instrument.
function BulleTraficImage({ img }: { img: { ref: string } | { error: string; detail?: string } }) {
  if ("error" in img) {
    return (
      <span className="rk-a2a-image" data-etat="error">
        image non transmise : {img.error}
        {img.detail ? ` (${img.detail})` : ""}
      </span>
    );
  }
  return (
    <span className="rk-a2a-image" data-etat="ref">
      image transmise <span className="rk-a2a-image-ref">{img.ref}</span>
    </span>
  );
}

function BulleTrafic({ m }: { m: ChatMessage }) {
  const p = m.peer;
  if (!p) return null;
  const texte = p.texte ?? "";
  const img = p.image;
  const aCorps = texte.length > 0 || !!img;
  return (
    <div data-role="peer" data-direction={p.direction} className="rk-fade rk-fil-a2a">
      <div className="rk-fil-meta rk-a2a-meta">
        <span>
          {p.fromNom} <span aria-hidden="true" className="rk-a2a-fleche">→</span> {p.toNom}
        </span>
        <span aria-hidden="true" className="rk-a2a-sep">·</span>
        <span className="rk-libelle-fin">{p.type}</span>
        <span aria-hidden="true" className="rk-a2a-sep">·</span>
        <span title={formatRelative(m.at)}>{formatClock(m.at)}</span>
      </div>
      {aCorps && (
        <div className="rk-bulle-a2a" data-a2a-corps="1">
          {texte && <span className="whitespace-pre-wrap">{texte}</span>}
          {img && <BulleTraficImage img={img} />}
        </div>
      )}
    </div>
  );
}

// LES OUTILS DU TOUR, EN MARGE (maquette `.fa-tools`). Ce qui est MESURE : le
// nom, l'etat (carre plein termine, carre hachure en cours), et la duree EN
// DIRECT de l'outil courant (`observed.current_tool.started_at`). Ce qui ne
// l'est pas, et s'ecrit comme tel : l'argument de chaque outil et la duree d'un
// outil termine - le reducteur ne garde que {id, nom, termine} (useRoster.ts,
// arbitrage du 11/09 : le reducteur ne bouge pas pendant la refonte). Le texte
// d'une commande bash, lui, est mesure : il s'affiche dans son bloc d'encre
// (ActiviteEnCours). Composant a part pour que l'horloge d'une seconde ne
// redessine que lui, pas tout le fil.
function TraceOutils({
  toolTrace,
  courant,
}: {
  toolTrace: { id: string; name: string; done: boolean }[];
  courant: { id: string; name: string; started_at: string } | null | undefined;
}) {
  const now = useMaintenant(1000);
  if (toolTrace.length === 0) return null;
  return (
    <div className="rk-fil-outils">
      {toolTrace.map((t) => {
        const direct =
          !t.done && courant && courant.id === t.id
            ? formatDuree(Math.max(0, now - Date.parse(courant.started_at)))
            : null;
        return (
          <div key={t.id} data-trace-outil data-etat={t.done ? "termine" : "en-cours"} className="rk-fade rk-outil">
            <span aria-hidden="true" className={t.done ? "rk-carre-ok" : "rk-carre-cours"} />
            <span className="text-rk-text">{t.name}</span>
            <NonMesure quoi="Argument de l'outil" />
            <span className="rk-outil-duree">
              {direct ? (
                <span className="tabular-nums">{direct}</span>
              ) : t.done ? (
                <NonMesure quoi="Durée de l'outil" />
              ) : (
                "en cours"
              )}
            </span>
          </div>
        );
      })}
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
  attenteOutil = null,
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
  /** L'outil de la demande d'accord en attente, lu dans la demande elle-meme
   *  (`ApprovalEntry.tool`). La cellule Outil de la barre de juillet le disait ;
   *  la barre 1n ne l'a plus (lot 2c), et la carte ne le nomme pas. */
  attenteOutil?: string | null;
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
  // carte de decision. Or la trace d'outils et la commande en cours
  // (`ActiviteEnCours`) grandissent pendant le tour sans qu'aucun message ne
  // change : sans cette observation, 104 px sous le bord en plein tour (vecteur
  // de defilement, temoin `ancrage-ignore-activite`, 11/09). On observe donc la
  // HAUTEUR du contenu : s'il grandit alors qu'on etait en bas, on suit.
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
    // La FENETRE du fil aussi (lot 2c) : le detail du contexte s'ouvre dans la
    // fiche, au-dessus de la barre, et la retrecit ; colle en bas, on y reste.
    ro.observe(fil);
    return () => ro.disconnect();
  }, [agentSlug, vide]);

  if (vide) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <p className="rk-prose text-center">Écrivez à {agentName} pour démarrer la conversation.</p>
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
      // Marges de la maquette (`.ap-fil`, 18 px sur 16) : a la largeur d'une
      // fiche, les 48 px de juillet mangeaient un quart de la colonne.
      className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-[18px]"
    >
      <div ref={colonneRef} className="mx-auto mt-auto flex w-full max-w-[76ch] flex-col gap-[14px]">
        {messages.map((m, i) =>
          m.role === "peer" ? (
            // Trafic agent->agent (Lot 7) : ni vous ni l'agent.
            <BulleTrafic key={i} m={m} />
          ) : m.role === "user" ? (
            // Ce que VOUS avez ecrit (ou ce que le moteur a compose pour vous,
            // en tirets). `data-role` : ce qui rend les deux natures
            // DISTINGUABLES a un instrument. Sans lui, un vecteur qui cherche une
            // phrase dans la conversation ne peut pas savoir QUI l'a dite - et
            // une assertion qui cherchait la reponse attendue dans toute la
            // surface se satisfaisait de l'echo de sa propre question (mesure du
            // 01/08). `data-kind` : meme lecon pour vocal/photo.
            <div key={i} data-role="user" data-kind={m.kind ?? "text"} className="rk-rise rk-fil-moi">
              <div className="rk-fil-meta">
                <span>Vous</span>
                <span title={formatRelative(m.at)}>{formatClock(m.at)}</span>
                <Canal m={m} />
              </div>
              {corpsUtilisateur(m)}
            </div>
          ) : (
            <div
              key={i}
              data-role="agent"
              data-kind={m.sortant ? m.kind : undefined}
              data-sortant={m.sortant ? "1" : undefined}
              className="rk-rise rk-fil-agent"
            >
              <div className="rk-fil-meta">
                <span>{agentName}</span>
                <span title={formatRelative(m.at)}>{formatClock(m.at)}</span>
                {m.sortant && m.source?.channel === "telegram" && (
                  // Ce media est parti sur Telegram, il n'a pas ete produit dans l'app.
                  <span className="rk-fil-tag">vers Telegram</span>
                )}
              </div>
              {m.sortant ? (
                corpsMediaSortant(m)
              ) : (
                <div className="rk-bulle-agent rk-prose rk-prose-fort whitespace-pre-wrap">
                  {m.text}
                  {!m.done && (
                    // Curseur de flux : un carre plein qui bat, idiome du
                    // monospace. En encre : un agent qui ecrit n'attend rien de
                    // moi, donc pas d'orange.
                    <span className="rk-blink ml-1 inline-block size-[9px] translate-y-[1px] bg-rk-rule" />
                  )}
                </div>
              )}
            </div>
          ),
        )}
        <TraceOutils toolTrace={toolTrace} courant={observed?.current_tool} />
        {/* ACTIVITÉ EN COURS (Lot 6) : réfléchit / outil + durée du tour en
            direct, et les commandes bash le temps qu'elles tournent. La durée du
            tour est gardée contre le faux-vert (debutTourValide). */}
        <ActiviteEnCours observed={observed} tourDebut={debutTourValide(messages)} agentName={agentName} />
        {approvalCard && (
          // ATTEND VOTRE ACCORD (maquette `wait`) : le tour est suspendu sur la
          // carte qui suit, et le fil le dit avant elle. Il NOMME l'outil (lot
          // 2c) : une demande que le hub ne classe pas ("other") n'a sur la carte
          // ni nature ni commande, et rien d'autre ne dirait lequel attend.
          <div className="rk-reflechit rk-reflechit--attente" data-etat="attente" data-outil={attenteOutil ?? undefined}>
            <span>Attend votre accord{attenteOutil ? ` · ${attenteOutil}` : ""}</span>
            <span aria-hidden="true" className="rk-reflechit-trait" />
          </div>
        )}
        {approvalCard}
      </div>
    </div>
  );
}
