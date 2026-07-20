// Reparation automatique. Complete la DETECTION deja livree en
// observabilite (agent mort, MCP tombe, canal en panne, boucle anormale).
//
// TROIS REGLES, et la troisieme est la moins intuitive :
//
// 1. BORNES STRICTES. Maximum de tentatives, delai croissant, puis ARRET
//    DEFINITIF avec alerte. Une reparation qui s'acharne est PIRE que la
//    panne : elle la masque, produit du bruit et retarde le diagnostic.
//    "Arrete apres N tentatives" est un etat visible et durable, pas un
//    echec silencieux de plus.
//
// 2. JAMAIS SILENCIEUX. Chaque tentative, chaque abandon produit un
//    evenement. L'utilisateur doit pouvoir constater qu'un agent a
//    redemarre trois fois cette nuit.
//
// 3. NE PAS REPARER CE QUI RELEVE D'UNE DECISION HUMAINE. Quota epuise,
//    token invalide, permission manquante : ces cas se SIGNALENT. Le
//    classement reparable / a-signaler est EXPLICITE et teste - il n'est
//    jamais deduit du seul fait qu'une operation a echoue.
//
//    Cas reel rencontre le 20/07 qui justifie cette regle : sans la
//    permission READ_MESSAGE_HISTORY, l'API Discord renvoie une liste VIDE
//    SANS ERREUR. Une boucle de reparation ne verrait jamais d'echec et
//    tournerait indefiniment sur un probleme qu'aucune reparation ne peut
//    resoudre.

import { sabotaged } from "../sabotage.mjs";

export const MAX_TENTATIVES = Number(process.env.ROSTER_REPAIR_MAX ?? 3);
export const DELAI_BASE_MS = Number(process.env.ROSTER_REPAIR_DELAY_MS ?? 2000);

/**
 * Classement EXPLICITE des pannes. Toute panne inconnue est traitee comme
 * "a signaler" : on ne tente pas de reparer ce qu'on ne comprend pas.
 */
export const PANNES = {
  // reparables : une action mecanique peut retablir le service
  "agent-mort": { reparable: true, action: "redemarrer l'agent (resume)" },
  "connecteur-tombe": { reparable: true, action: "reconnecter le connecteur" },
  "gateway-invalidee": { reparable: true, action: "reconnecter puis rattraper" },

  // A SIGNALER : releve d'une decision humaine, aucune reparation possible
  "quota-epuise": {
    reparable: false,
    raison: "le quota se recharge au reset ou par decision de l'utilisateur",
  },
  "token-invalide": {
    reparable: false,
    raison: "un token revoque ou errone exige une action humaine",
  },
  "permission-manquante": {
    reparable: false,
    raison:
      "une permission absente ne se contourne pas. Cas piegeux : Discord " +
      "renvoie une liste VIDE sans erreur, une boucle de reparation ne " +
      "verrait jamais d'echec",
  },
  "auth-expiree": {
    reparable: false,
    raison: "l'utilisateur doit se reconnecter",
  },
};

export function classifierPanne(kind) {
  const p = PANNES[kind];
  if (!p) {
    // panne inconnue : on SIGNALE, on ne bricole pas
    return {
      kind,
      reparable: false,
      raison: "panne inconnue : signalee plutot que reparee a l'aveugle",
      inconnue: true,
    };
  }
  // sabotage repair-retry-everything : tente de reparer meme l'irreparable
  if (sabotaged("repair-retry-everything")) {
    return { kind, reparable: true, action: "tentative forcee (sabotage)" };
  }
  return { kind, ...p };
}

/** Delai croissant entre deux tentatives (1x, 2x, 4x...). */
export function delaiAvantTentative(n) {
  return DELAI_BASE_MS * Math.pow(2, Math.max(0, n - 1));
}

/**
 * Etat de reparation d'une cible (agent ou connecteur). Persiste en memoire
 * du supervisor ; l'historique compte parce qu'un service qui retombe sans
 * cesse doit finir par etre laisse tranquille.
 */
export class RepairTracker {
  constructor(emit) {
    this.emit = emit ?? (() => {});
    this.etats = new Map(); // cible -> {tentatives, abandonne, historique[]}
  }

  etat(cible) {
    if (!this.etats.has(cible)) {
      this.etats.set(cible, { tentatives: 0, abandonne: false, historique: [] });
    }
    return this.etats.get(cible);
  }

  /**
   * Tente une reparation. `action` est fournie par l'appelant et doit
   * renvoyer {ok}.
   */
  async tenter(cible, kind, action, { maintenant = Date.now() } = {}) {
    const classement = classifierPanne(kind);

    // REGLE 3 : ce qui releve d'une decision humaine se SIGNALE
    if (!classement.reparable) {
      this.emit("repair.signalement", {
        cible,
        kind,
        reparable: false,
        raison: classement.raison,
        inconnue: Boolean(classement.inconnue),
        message:
          `${cible} : ${kind} n'est PAS reparable automatiquement. ` +
          `${classement.raison}. Aucune tentative n'a ete faite.`,
      });
      return { tente: false, signale: true, raison: classement.raison };
    }

    const st = this.etat(cible);

    // REGLE 1 : bornes strictes, arret DEFINITIF
    if (st.abandonne) {
      this.emit("repair.deja-abandonne", {
        cible,
        kind,
        tentatives: st.tentatives,
        message: `${cible} : reparation abandonnee apres ${st.tentatives} tentatives, aucune nouvelle tentative`,
      });
      return { tente: false, abandonne: true };
    }
    if (st.tentatives >= MAX_TENTATIVES) {
      st.abandonne = true;
      this.emit("repair.abandon", {
        cible,
        kind,
        tentatives: st.tentatives,
        message:
          `${cible} : ARRET DEFINITIF apres ${st.tentatives} tentatives de reparation. ` +
          `Une intervention est necessaire - s'acharner masquerait la panne.`,
      });
      return { tente: false, abandonne: true };
    }

    st.tentatives++;
    const delai = delaiAvantTentative(st.tentatives);
    // REGLE 2 : jamais silencieux
    this.emit("repair.tentative", {
      cible,
      kind,
      tentative: st.tentatives,
      sur: MAX_TENTATIVES,
      delai_ms: delai,
      action: classement.action,
    });

    let res;
    try {
      res = await action();
    } catch (e) {
      res = { ok: false, error: String(e?.message || e) };
    }
    st.historique.push({
      at: new Date(maintenant).toISOString(),
      tentative: st.tentatives,
      ok: res?.ok === true,
    });

    if (res?.ok) {
      this.emit("repair.succes", {
        cible,
        kind,
        tentative: st.tentatives,
        message: `${cible} : repare a la tentative ${st.tentatives}`,
      });
      st.tentatives = 0; // le compteur repart apres un succes
      return { tente: true, ok: true, tentative: st.historique.length };
    }

    this.emit("repair.echec", {
      cible,
      kind,
      tentative: st.tentatives,
      sur: MAX_TENTATIVES,
      error: res?.error ?? null,
    });
    if (st.tentatives >= MAX_TENTATIVES) {
      st.abandonne = true;
      this.emit("repair.abandon", {
        cible,
        kind,
        tentatives: st.tentatives,
        message:
          `${cible} : ARRET DEFINITIF apres ${st.tentatives} tentatives. ` +
          `Une intervention est necessaire.`,
      });
    }
    return { tente: true, ok: false, abandonne: st.abandonne };
  }

  /** Vue pour l'UI : qui a ete repare, combien de fois, qui est abandonne. */
  rapport() {
    return [...this.etats.entries()].map(([cible, st]) => ({
      cible,
      tentatives_en_cours: st.tentatives,
      abandonne: st.abandonne,
      reparations: st.historique.filter((h) => h.ok).length,
      echecs: st.historique.filter((h) => !h.ok).length,
      historique: st.historique,
    }));
  }
}
