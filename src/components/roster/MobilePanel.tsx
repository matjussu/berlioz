// VUE MOBILE - le chemin humain de l'appairage.
//
// Le mecanisme d'appairage existait et etait teste, mais aucun geste ne
// pouvait afficher un code : un telephone prenait 401 sur toute donnee, sans
// recours. Il manquait le verbe, pas la donnee. Ce panneau est ce verbe.
//
// Deux honnetetes tenues ici :
//
// 1. Un code qui ne peut plus aboutir n'est JAMAIS affiche. Le moteur ne le
//    rend meme plus (voir etatAppairage) et l'ecran ne le devine pas : passe
//    l'expiration, on montre pourquoi, pas un code mort. Un code perime
//    laisse a l'ecran ferait echouer un appairage sans que personne ne
//    comprenne - un etat qui survit a l'evenement qu'il decrit.
// 2. Un code SEUL ne suffit pas a joindre le poste : encore faut-il que
//    l'ecoute mobile soit active. On affiche donc l'etat REEL de l'ecoute,
//    mesure cote serveur. Montrer un code sans dire que rien n'ecoute
//    laisserait croire que le telephone peut se connecter.

import { useCallback, useEffect, useState } from "react";
import { agentHost } from "@/lib/agentHost";
import { uiSabotaged } from "@/lib/uiSabotage";

// Interface d'ecoute, decision d'exposition de Matteo (21/07) : reseau local.
// Sous WSL2 le poste n'a aucune interface du reseau local cote Linux ; on
// ecoute donc sur toutes les interfaces de la machine virtuelle, et c'est une
// redirection Windows qui expose le service au WiFi. Valeur ici plutot que
// codee dans le moteur : le moteur garde son defaut loopback, et l'ouverture
// reste un choix ECRIT par l'appelant.
const HOTE_ECOUTE = "0.0.0.0";

interface Appareil {
  id: string;
  nom: string;
  appaire_le: string;
  // Fenetre du droit d'AGIR TEMPOREL (accorde depuis le bureau), ISO ou
  // absent/null. C'est le moteur qui la pose (accorderAgir) et la relit :
  // l'ecran ne devine jamais, il affiche ce que le moteur rend.
  agir_jusqu_a?: string | null;
  // Droit d'AGIR PERMANENT, sans expiration (ordre Matteo 23/07). Exclusif du
  // temporel. Reste revocable et visible - l'UI dit "illimite", pas une fausse
  // echeance.
  agir_illimite?: boolean;
  revoque?: boolean;
}

interface EtatAppairage {
  ouvert: boolean;
  code: string | null;
  expire_le: string | null;
  fini: "utilise" | "expire" | null;
  appareils: Appareil[];
}

/** Detection Tailscale, MESUREE a chaque lecture (jamais mise en cache). */
interface EtatTailnet {
  present: boolean;
  up: boolean;
  ipv4: string | null;
  /** L'ecoute courante englobe-t-elle l'adresse tailnet de ce poste ? */
  couvert: boolean;
  raison: string | null;
  /** Commande a taper sur le poste quand il manque quelque chose. */
  guide: string | null;
}

interface EtatEcoute {
  ecoute: boolean;
  host: string | null;
  port: number | null;
  host_effectif?: string | null;
  port_effectif?: number | null;
  // CES DEUX CHAMPS ETAIENT ENVOYES PAR LE MOTEUR ET JETES PAR CE TYPE.
  // `mobile.status` les rend depuis toujours ; ne pas les declarer ici les
  // faisait disparaitre en silence - une donnee produite puis perdue, sans que
  // rien ne plante ni ne le signale.
  url_distante?: string | null;
  tailnet?: EtatTailnet | null;
}

/** Resultat de la sonde : l'adresse a ete COMPOSEE, voici ce qui est revenu. */
interface Joignable {
  etat: "repond" | "ne-repond-pas" | "non-mesure";
  code: number | null;
  url: string | null;
  raison: string | null;
  mesure_a: string;
}

/** Heure d'une mesure. Une mesure sans son heure se lit comme un etat courant :
 *  une reponse obtenue il y a dix minutes n'est pas une reponse maintenant. */
function heure(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "?"
    : d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** Temps restant, rendu lisible. `null` si la fenetre est passee. */
function restant(expireLe: string | null): string | null {
  if (!expireLe) return null;
  const ms = new Date(expireLe).getTime() - Date.now();
  if (ms <= 0) return null;
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}` : `${s} s`;
}

export function MobilePanel({ onClose }: { onClose: () => void }) {
  const [appairage, setAppairage] = useState<EtatAppairage | null>(null);
  const [ecoute, setEcoute] = useState<EtatEcoute | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [occupeEcoute, setOccupeEcoute] = useState(false);
  // Sonde d'accessibilite. `undefined` = jamais lancee, `null` = en cours.
  // Trois valeurs distinctes, parce que "pas encore demande" n'est pas "en
  // train de mesurer" et n'est surtout pas "ne repond pas".
  const [joignable, setJoignable] = useState<Joignable | null | undefined>(undefined);
  // Sert uniquement a re-rendre le compte a rebours chaque seconde.
  const [, tic] = useState(0);

  const relire = useCallback(async () => {
    try {
      const [a, e] = await Promise.all([
        agentHost.request<EtatAppairage>("mobile.appairage.etat"),
        agentHost.request<EtatEcoute>("mobile.status"),
      ]);
      setAppairage(a);
      setEcoute(e);
      setErreur(null);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    }
  }, []);

  // LA SONDE OUVRE UNE CONNEXION : elle n'a rien a faire dans la relecture
  // periodique. `relire()` tourne toutes les 5 s pour le compte a rebours de
  // l'appairage ; y greffer un aller-retour reseau ferait frapper le serveur
  // douze fois par minute pour une information qui ne bouge pas si vite. Elle
  // se lance a l'ouverture, et sur demande.
  const sonder = useCallback(async () => {
    setJoignable(null);
    // SABOTAGE : l'ecran n'appelle plus le verbe. Il affiche alors une adresse
    // qu'il n'a jamais composee - exactement le drapeau qu'on remplace.
    if (uiSabotaged("tailnet-sonde-debranchee")) return;
    try {
      setJoignable(await agentHost.request<Joignable>("mobile.joignable"));
    } catch (e) {
      // Un echec d'appel n'est pas un verdict sur l'adresse : c'est une
      // ignorance, et elle se dit comme telle.
      setJoignable({
        etat: "non-mesure",
        code: null,
        url: null,
        raison: String((e as Error)?.message ?? e),
        mesure_a: new Date().toISOString(),
      });
    }
  }, []);

  useEffect(() => {
    void relire();
    void sonder();
  }, [relire, sonder]);

  // Le compte a rebours est un affichage, pas une source de verite : c'est le
  // MOTEUR qui decide qu'un code est mort (il cesse de le rendre). On relit
  // donc l'etat a l'echeance au lieu de conclure nous-memes - et on relit
  // aussi regulierement, parce qu'un telephone peut consommer le code a tout
  // moment sans que le bureau en soit averti.
  useEffect(() => {
    const t = setInterval(() => {
      tic((n) => n + 1);
      if (appairage?.ouvert && !restant(appairage.expire_le)) void relire();
    }, 1000);
    const r = setInterval(() => void relire(), 5000);
    return () => {
      clearInterval(t);
      clearInterval(r);
    };
  }, [appairage, relire]);

  // Allumer / eteindre l'ecoute. L'hote n'est PAS code en dur : il vient du
  // choix d'exposition. Sous WSL le poste n'a aucune interface du reseau
  // local, donc on ecoute sur l'interface de la machine virtuelle et c'est
  // une redirection Windows qui rend le service joignable - d'ou l'etiquetage
  // separe des deux adresses a l'affichage.
  const basculerEcoute = async () => {
    setOccupeEcoute(true);
    try {
      if (ecoute?.ecoute) {
        await agentHost.request("mobile.stop");
      } else {
        await agentHost.request("mobile.start", { host: HOTE_ECOUTE });
      }
      // On ne suppose pas le resultat : on RELIT l'etat mesure. Et on
      // RE-SONDE : allumer ou eteindre l'ecoute change ce que l'adresse
      // repond, donc la mesure precedente vient de perimer.
      await relire();
      void sonder();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupeEcoute(false);
    }
  };

  // Octroi / retrait du droit d'AGIR pour un appareil appaire. Cables ENSEMBLE
  // (regle RulesPanel du 22/07 : jamais d'octroi sans pouvoir le reprendre -
  // sinon on distribue une permission qu'on ne sait plus retirer). On ne
  // suppose pas le resultat : on RELIT l'etat mesure par le moteur.
  const accorder = async (id: string, permanent = false) => {
    setOccupe(true);
    try {
      await agentHost.request("mobile.agir.accorder", {
        id,
        ...(permanent ? { permanent: true } : {}),
      });
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };
  const retirer = async (id: string) => {
    setOccupe(true);
    try {
      await agentHost.request("mobile.agir.retirer", { id });
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const ouvrir = async () => {
    setOccupe(true);
    try {
      setAppairage(await agentHost.request<EtatAppairage>("mobile.appairage.ouvrir"));
      setErreur(null);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const reste = restant(appairage?.expire_le ?? null);
  const codeVisible = appairage?.ouvert && appairage.code && reste;

  return (
    <div data-surface="vue-mobile" className="absolute inset-0 z-20 flex items-center justify-center bg-rk-voile p-8">
      <div className="flex w-[520px] flex-col overflow-hidden border border-rk-line bg-rk-panel">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">Vue mobile</span>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="text-[18px] leading-none text-rk-faint transition-colors hover:text-rk-bright"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-6 px-6 py-5">
          {/* ETAT DE L'ECOUTE - mesure, pas suppose. Sans ecoute, un code
              appaire ne sert a rien : le dire evite une recette qui echoue
              sans raison visible. */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Écoute</span>
              <button
                type="button"
                disabled={occupeEcoute || ecoute === null}
                onClick={basculerEcoute}
                className=" border border-rk-line px-3 py-1 text-[12px] text-rk-mid transition-colors hover:text-rk-bright disabled:text-rk-mute"
              >
                {occupeEcoute ? "…" : ecoute?.ecoute ? "Arrêter" : "Allumer"}
              </button>
            </div>
            {ecoute === null ? (
              <div className="text-[12.5px] text-rk-ghost">Lecture de l'état…</div>
            ) : ecoute.ecoute ? (
              <>
                {/* LIGNE 1 - la verite d'ecoute : ce que le serveur ecoute
                    REELLEMENT, port pris de l'adresse du socket. */}
                <div className=" text-[12.5px] text-rk-bright">
                  {ecoute.host_effectif ?? ecoute.host}:
                  {ecoute.port_effectif ?? ecoute.port}
                </div>
                <div className="text-[11px] text-rk-ghost">
                  adresse réellement en écoute, mesurée sur le serveur
                </div>
                {/* LIGNE 2 - distincte et etiquetee : l'adresse que le
                    telephone doit saisir peut differer de celle-ci, et elle ne
                    depend PAS de Berlioz. Sous WSL, le poste n'a aucune
                    interface du reseau local : ce qui rend le service
                    joignable est une redirection cote Windows, exterieure a
                    l'application. Les melanger sur une seule ligne
                    presenterait une supposition comme une mesure. */}
                {(ecoute.host_effectif ?? ecoute.host) !== "127.0.0.1" && (
                  <div className="mt-2 border border-rk-line bg-rk-field px-3 py-2">
                    {/* ETIQUETTE PRECISEE LE 31/07. Elle disait "a saisir sur
                        le telephone", et la section Acces distant en dessous dit
                        desormais la meme chose avec une adresse MESUREE. Deux
                        blocs portant la meme consigne, dont l'un est un gabarit
                        a trous, laissent choisir entre une adresse a deviner et
                        une adresse connue - en mettant la devinette en premier.
                        On dit donc de quel chemin il s'agit, et qu'ici Berlioz
                        ne connait pas l'adresse. */}
                    <div className="text-[11px] text-rk-ghost">
                      par le WiFi - adresse inconnue de Berlioz, elle dépend
                      d'une redirection externe (WSL)
                    </div>
                    <div className=" text-[12.5px] text-rk-mid">
                      http://&lt;adresse du poste sur le WiFi&gt;:
                      {ecoute.port_effectif ?? ecoute.port}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-[12.5px] text-rk-dim">
                Aucune écoute active : un téléphone ne peut pas encore joindre ce poste.
              </div>
            )}
          </div>

          {/* ACCES DISTANT - ce que cet ecran ne savait pas dire.
              Il parlait d'exposition reseau sans jamais rien mesurer : ni si
              Tailscale tournait, ni a quelle adresse ce poste repond. Il
              proposait "http://<adresse du poste sur le WiFi>" - un trou a
              remplir a la main - alors que le moteur connaissait l'adresse et
              la jetait. */}
          <div data-surface="acces-distant">
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
                Accès distant
              </span>
              {ecoute?.tailnet?.up && (
                <button
                  type="button"
                  data-geste="sonder"
                  disabled={joignable === null}
                  onClick={() => void sonder()}
                  className="border border-rk-line px-3 py-1 text-[12px] text-rk-mid transition-colors hover:text-rk-bright disabled:text-rk-mute"
                >
                  {joignable === null ? "…" : "Vérifier"}
                </button>
              )}
            </div>

            {!ecoute?.tailnet ? (
              <div className="text-[12.5px] text-rk-ghost">Mesure du réseau…</div>
            ) : !ecoute.tailnet.up ? (
              // TAILSCALE MANQUE OU DORT. On dit lequel des deux - les
              // confondre enverrait installer ce qui est deja installe - et on
              // donne la commande exacte plutot qu'un conseil.
              <div data-tailnet="absent">
                <div className="text-[12.5px] text-rk-dim">
                  Ce poste n’est pas joignable à distance : {ecoute.tailnet.raison}
                </div>
                {ecoute.tailnet.guide && (
                  <div className="mt-1.5 border border-rk-line bg-rk-field px-3 py-2 font-mono text-[11.5px] break-all text-rk-mid">
                    {ecoute.tailnet.guide}
                  </div>
                )}
              </div>
            ) : (
              <div data-tailnet="up">
                <div className="text-[12.5px] text-rk-bright">{ecoute.tailnet.ipv4}</div>
                <div className="text-[11px] text-rk-ghost">
                  adresse de ce poste sur le tailnet, mesurée à l’instant
                </div>

                {ecoute.url_distante ? (
                  <div className="mt-2 border border-rk-line bg-rk-field px-3 py-2">
                    <div className="text-[11px] text-rk-ghost">à saisir sur le téléphone</div>
                    <div
                      data-url-distante
                      className="font-mono text-[12.5px] break-all text-rk-mid"
                    >
                      {ecoute.url_distante}
                    </div>
                  </div>
                ) : (
                  // AUCUNE ADRESSE PLUTOT QU'UNE ADRESSE INVENTEE. Le tailnet
                  // est la, mais l'ecoute ne le couvre pas : composer quand
                  // meme enverrait sur une adresse morte.
                  <div className="mt-2 text-[12.5px] text-rk-dim">
                    Aucune adresse à composer : {ecoute.tailnet.raison ?? "l’écoute mobile est éteinte"}
                  </div>
                )}

                {/* LE RESULTAT DE LA SONDE, EN TROIS ETATS.
                    Un delai depasse n'est PAS "ne repond pas" : ce peut etre un
                    demarrage en cours ou une machine chargee. Le rendre comme un
                    verdict negatif fabriquerait une certitude a partir d'une
                    absence - le defaut qu'on repare, retourne. */}
                <div data-sonde={joignable === undefined ? "jamais" : (joignable?.etat ?? "en-cours")} className="mt-2">
                  {joignable === undefined ? (
                    <div className="text-[11.5px] text-rk-ghost">Adresse pas encore composée.</div>
                  ) : joignable === null ? (
                    <div className="text-[11.5px] text-rk-ghost">Composition de l’adresse…</div>
                  ) : joignable.etat === "repond" ? (
                    <div className="text-[12px] text-rk-mid">
                      Cette adresse a répondu depuis ce poste
                      {joignable.code ? ` (${joignable.code})` : ""}, à {heure(joignable.mesure_a)}.
                    </div>
                  ) : joignable.etat === "ne-repond-pas" ? (
                    <div className="text-[12px] text-rk-accent-txt">
                      Composée à {heure(joignable.mesure_a)} : rien n’a répondu. {joignable.raison}
                    </div>
                  ) : (
                    <div className="text-[12px] text-rk-dim">
                      Non mesuré à {heure(joignable.mesure_a)} : {joignable.raison}
                    </div>
                  )}
                </div>

                {/* LA PORTEE DE LA MESURE, ET ELLE S'ARRETE AVANT LE TELEPHONE.
                    Deux limites, pas une, et la seconde est la plus facile a
                    oublier parce que la sonde a l'air d'etre une mesure de bout
                    en bout :
                    - l'etat du tailnet cote telephone ne se mesure pas d'ici ;
                    - une requete que le poste s'adresse a lui-meme peut boucler
                      dans la pile locale sans sortir, donc reussir la ou un
                      pare-feu entrant bloquerait un vrai client.
                    Sans cette phrase, "a repondu" se lit "le telephone y
                    accede", et ce n'est pas ce qui a ete mesure. */}
                {!uiSabotaged("tailnet-portee-muette") && (
                <p data-portee className="mt-2 text-[11px] leading-relaxed text-rk-ghost">
                  Cette vérification part de ce poste et y revient : elle montre que le service
                  écoute à cette adresse, pas que votre téléphone l’atteint. Une requête locale peut
                  ne pas sortir de la machine, et rien ici ne mesure le tailnet côté téléphone.
                </p>
                )}
              </div>
            )}
          </div>

          {/* APPAIRAGE */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Appairage</span>
              {appairage?.appareils.length ? (
                <span className="text-[11.5px] text-rk-ghost">
                  {appairage.appareils.length} appareil
                  {appairage.appareils.length > 1 ? "s" : ""} autorisé
                  {appairage.appareils.length > 1 ? "s" : ""}
                </span>
              ) : null}
            </div>

            {codeVisible ? (
              <div className=" border border-rk-line bg-rk-field px-4 py-3.5">
                <div className=" text-[26px] tracking-[0.18em] text-rk-bright">
                  {appairage!.code}
                </div>
                <div className="mt-1 text-[11.5px] text-rk-ghost">
                  À saisir sur le téléphone. Expire dans {reste}, et ne sert qu'une fois.
                </div>
              </div>
            ) : (
              <div className="text-[12.5px] text-rk-dim">
                {appairage?.fini === "utilise"
                  ? "Dernier code utilisé : un appareil vient d'être autorisé."
                  : appairage?.fini === "expire"
                    ? "Le code précédent a expiré sans être utilisé."
                    : "Aucun code en cours."}
              </div>
            )}

            <button
              type="button"
              disabled={occupe}
              onClick={ouvrir}
              className="mt-3 border border-rk-line px-[18px] py-2 text-[13px] text-rk-mid transition-colors hover:text-rk-bright disabled:text-rk-mute"
            >
              {occupe ? "…" : codeVisible ? "Générer un autre code" : "Afficher un code"}
            </button>
          </div>

          {appairage?.appareils.length ? (
            <div>
              <div className="mb-1.5 text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
                Appareils autorisés
              </div>
              <div className="flex flex-col overflow-hidden border border-rk-line">
                {appairage.appareils.map((a) => {
                  // LA FRONTIERE LIRE / AGIR, cote bureau. Un appareil appaire
                  // LIT ; il n'AGIT que s'il a un droit en cours. Deux formes :
                  // ILLIMITE (permanent) ou TEMPOREL (fenetre non expiree). L'UI
                  // lit l'etat REEL du moteur et dit le TYPE exact - un droit
                  // permanent affiche "illimite", jamais une fausse echeance ;
                  // une fenetre passee affiche "Lecture seule", jamais un droit
                  // perime.
                  const illimite = Boolean(a.agir_illimite);
                  const temporel =
                    !illimite &&
                    Boolean(a.agir_jusqu_a) &&
                    new Date(a.agir_jusqu_a as string).getTime() > Date.now();
                  const peutAgir = illimite || temporel;
                  return (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-3 border-t border-rk-line px-3.5 py-2.5 first:border-t-0"
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-[13px] text-rk-bright">{a.nom}</span>
                        <span className="text-[11px] text-rk-faint">
                          {illimite
                            ? "Peut agir (illimité)"
                            : temporel
                              ? `Peut agir jusqu'à ${new Date(
                                  a.agir_jusqu_a as string,
                                ).toLocaleTimeString()}`
                              : "Lecture seule"}
                        </span>
                      </div>
                      {peutAgir ? (
                        <button
                          type="button"
                          disabled={occupe}
                          onClick={() => retirer(a.id)}
                          className="flex-none border border-rk-line px-2.5 py-1 text-[11.5px] text-rk-mid transition-colors hover:text-rk-bright disabled:text-rk-mute"
                        >
                          Retirer le droit d'agir
                        </button>
                      ) : (
                        <div className="flex flex-none gap-1.5">
                          <button
                            type="button"
                            disabled={occupe}
                            onClick={() => accorder(a.id, false)}
                            className=" border border-rk-line px-2.5 py-1 text-[11.5px] text-rk-mid transition-colors hover:text-rk-bright disabled:text-rk-mute"
                          >
                            Accorder 12 h
                          </button>
                          <button
                            type="button"
                            disabled={occupe}
                            onClick={() => accorder(a.id, true)}
                            className=" border border-rk-line px-2.5 py-1 text-[11.5px] text-rk-mid transition-colors hover:text-rk-bright disabled:text-rk-mute"
                          >
                            Accorder (illimité)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {erreur && <div className="text-[12px] text-rk-accent-txt">{erreur}</div>}
        </div>
      </div>
    </div>
  );
}
