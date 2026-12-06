// @ts-check
/**
 * La revue par rôle (D113) : ce que l'écran montre d'une étape (le gabarit, puis chaque page), lu dans roles.json, et les
 * décisions de l'humain, gardées dans la partie (`sorties/decisions-roles.json`). Sans navigateur ni écran.
 *   - Une étape porte ce qu'elle a à décider : les choses proposées et à toi qui y paraissent d'abord, et les choses
 *     d'office que l'humain a reprises. Elles se tranchent par groupe, dans l'ordre du DOM de la page.
 *   - Le gabarit vient d'abord, une fois : tant qu'il lui reste une chose à décider, l'écran s'ouvre sur lui.
 *   - Une décision : accepté (le rôle proposé), changé (le rôle choisi), hors système (la valeur d'aujourd'hui gardée),
 *     plus tard, ou repris (une chose d'office rouverte, qui attend sa décision). Elle vaut pour la chose, sur toutes les
 *     pages où elle paraît.
 *   - Une décision se propage (D117) : la même chose à un autre endroit (hors composant, même genre, même emploi, mêmes
 *     paramètres, rien à proposer) prend la même décision, marquée « d'après » la première, tant qu'on ne l'a pas
 *     tranchée à part. Changer la première change celles qui la suivent ; « Plus tard » les rend à la file.
 *   - La clé tient (D117) : une décision gardée sous une couleur à moins de ΔE 5 de celle d'une chose de la mesure la
 *     retrouve, quand une couleur nouvelle a changé la représentante de son groupe.
 *   - Les compteurs de l'écran sont ceux du fichier ; « reste » compte ce qui attend encore, plus tard compris comme fait ;
 *     l'avancement, un seul compte, est son complément.
 *   - Choisir le rôle proposé, c'est l'accepter. Le dernier geste est gardé avec ce qu'il a remplacé : « Annuler » le
 *     défait, une fois.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deltaE, toLab } from '../lib/color.js';
import { rolesAuChoix, texteQuiSuit, textesPosesSur } from './choix.js';

/** @typedef {import('./roles.js').Roles} Roles */
/** @typedef {import('./roles.js').Chose} Chose */
/** @typedef {'accepté' | 'changé' | 'hors système' | 'plus tard' | 'repris'} Geste */
/**
 * @typedef {{ geste: Geste, role: string | null, nom: string, suit?: string, dapres?: string }} Decision  nom : celui de la
 *   chose, pour qui lit le fichier ; suit : la clé du fond que ce texte suit, par la paire (D115) ; dapres : la clé de la
 *   même chose, à un autre endroit, dont elle reprend la décision (D117)
 */
/** @typedef {{ cles: string[], avant: Record<string, Decision | null>, texte: string }} Dernier  le dernier geste, pour « Annuler » */
/** @typedef {{ decisions: Record<string, Decision>, dernier?: Dernier | null }} Decisions  par clé de chose ; dernier : le dernier geste */
/** @typedef {{ chose: Chose, decision: Decision | null, dapres?: string }} Ligne  dapres : où la décision reprise a été prise, « la page 1 » ou « le gabarit » (D117) */
/** @typedef {{ titre: string, lignes: Ligne[], toutAccepter: number }} Groupe  toutAccepter : les proposées encore à décider */
/**
 * @typedef {object} Vue
 * @property {{ cle: string, titre: string }[]} etapes      le gabarit s'il y en a un, puis chaque page
 * @property {{ cle: string, gabarit: boolean, numero: number, total: number, nom: string, page: import('./roles.js').PageDeRoles | null }} etape
 *   page : celle qu'on montre à droite (pour le gabarit, la première)
 * @property {{ aToi: number, propose: number, regle: number, composant: number }} compteurs  ceux du fichier, en deux groupes :
 *   à décider (à toi, proposé), déjà attribué (règle, composant)
 * @property {Groupe[]} groupes
 * @property {Ligne[]} file                                  les lignes de l'étape, dans l'ordre des groupes
 * @property {Ligne | null} ouverte
 * @property {number} reste
 * @property {{ faites: number, total: number }} avancement  un seul compte : ce qui est tranché sur ce que l'étape porte
 * @property {Dernier | null} dernier                        le dernier geste, s'il touche une chose de l'étape
 * @property {Ligne[]} deja                                  les choses d'office de l'étape, pas reprises
 * @property {{ decisions: number, plusTard: number, pourToutes: number, dapres: number, suivante: string | null } | null} fin
 *   dapres : les décisions de l'étape reprises d'une décision déjà prise ailleurs (D117)
 */

/** Le fichier des décisions, dans les sorties de la partie. */
export const DECISIONS_ROLES = 'decisions-roles.json';

/** Les décisions d'une partie ; aucune si le fichier n'existe pas. @param {string} fichier @returns {Decisions} */
export function lireDecisionsRoles(fichier) {
  if (!existsSync(fichier)) return { decisions: {}, dernier: null };
  const d = JSON.parse(readFileSync(fichier, 'utf8'));
  if (!d || typeof d.decisions !== 'object' || Array.isArray(d.decisions)) throw new Error(`${fichier} : « decisions » (un objet) est attendu`);
  return { decisions: d.decisions, dernier: d.dernier ?? null };
}

/** @param {string} fichier @param {Decisions} d */
function ecrire(fichier, d) {
  const doc = { $description: 'Les décisions de la revue par rôle (D113), par clé de chose : accepté, changé, hors système, plus tard, repris ; suit : le fond que ce texte suit (D115) ; dapres : la même chose ailleurs, dont elle reprend la décision (D117) ; dernier : le dernier geste et ce qu’il a remplacé, pour « Annuler » (D114).', decisions: d.decisions, dernier: d.dernier ?? null };
  writeFileSync(fichier, `${JSON.stringify(doc, null, 2)}\n`);
}

/** Une chose à décider par sa source : proposée, ou rien à proposer. @param {Chose} c */
const aDecider = (c) => c.source === 'proposé' || c.source === 'à toi';
/** Une ligne qui attend encore : pas de décision, ou reprise sans décision. @param {Ligne} l */
const attend = (l) => !l.decision || l.decision.geste === 'repris';

const hex = (/** @type {unknown} */ h) => typeof h === 'string' && /^#[0-9a-f]{6}$/.test(h);

/**
 * La même chose à un autre endroit (D117) : hors composant, même genre, même emploi, mêmes paramètres, et rien à
 * proposer. Une pièce de composant, une chose d'office ou proposée ne suivent jamais.
 * @param {Chose} c @param {Chose[]} choses
 */
function memeAilleurs(c, choses) {
  if (c.composant) return [];
  const p = JSON.stringify(c.parametres);
  return choses.filter((x) => x !== c && !x.composant && x.source === 'à toi' && x.genre === c.genre && x.emploi === c.emploi && JSON.stringify(x.parametres) === p);
}

/**
 * Les décisions, rattachées aux choses de la mesure (D117) : une clé que la mesure n'a plus retrouve la chose dont la
 * clé ne diffère que par des couleurs à moins de ΔE 5, la plus proche, si elle n'a pas de décision à elle. Les renvois
 * (suit, dapres) et le dernier geste suivent.
 * @param {Roles} roles @param {Decisions} d @returns {Decisions}
 */
function rattacher(roles, d) {
  const connues = new Set(roles.choses.map((c) => c.cle));
  const perdues = Object.keys(d.decisions).filter((k) => !connues.has(k));
  if (!perdues.length) return d;
  /** @param {string} k @returns {unknown[] | null} */
  const lue = (k) => {
    try {
      const v = JSON.parse(k);
      return Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  };
  /** @type {Map<string, string>} */
  const vers = new Map();
  for (const k of perdues) {
    const a = lue(k);
    if (!a) continue;
    // La plus proche gagne : deux couleurs voisines peuvent être toutes deux à moins de ΔE 5.
    /** @type {{ cle: string, ecart: number } | null} */
    let proche = null;
    for (const c of roles.choses) {
      if (d.decisions[c.cle] || [...vers.values()].includes(c.cle)) continue;
      const b = lue(c.cle);
      if (!b || b.length !== a.length) continue;
      let ecart = 0;
      const tient = b.every((x, i) => {
        if (x === a[i]) return true;
        if (!hex(x) || !hex(a[i])) return false;
        const e = deltaE(toLab(String(x)), toLab(String(a[i])));
        ecart += e;
        return e < 5;
      });
      if (tient && (!proche || ecart < proche.ecart)) proche = { cle: c.cle, ecart };
    }
    if (proche) vers.set(k, proche.cle);
  }
  if (!vers.size) return d;
  const cle = (/** @type {string} */ k) => vers.get(k) ?? k;
  /** @param {Decision} x @returns {Decision} */
  const renvois = (x) => ({ ...x, ...(x.suit ? { suit: cle(x.suit) } : {}), ...(x.dapres ? { dapres: cle(x.dapres) } : {}) });
  return {
    decisions: Object.fromEntries(Object.entries(d.decisions).map(([k, x]) => [cle(k), renvois(x)])),
    dernier: d.dernier ? { ...d.dernier, cles: d.dernier.cles.map(cle), avant: Object.fromEntries(Object.entries(d.dernier.avant).map(([k, x]) => [cle(k), x ? renvois(x) : null])) } : null,
  };
}

/**
 * Ce que l'écran montre d'une étape.
 * @param {Roles} roles @param {Decisions} d
 * @param {{ etape?: string | number, chose?: string }} [o]  etape : « gabarit » ou le numéro d'une page (1, 2…) ;
 *   sans elle, la première étape où une chose attend ; chose : la clé de la chose ouverte
 * @returns {Vue}
 */
export function vueDeLaRevue(roles, d, o = {}) {
  d = rattacher(roles, d);
  const avecGabarit = roles.choses.some((c) => c.gabarit);
  const cles = [...(avecGabarit ? ['gabarit'] : []), ...roles.pages.map((_, i) => String(i + 1))];
  /** @param {string} cle @param {Chose} c */
  const dans = (cle, c) => (cle === 'gabarit' ? c.gabarit : !c.gabarit && c.premiere === roles.pages[Number(cle) - 1]?.rang);
  /** @param {string} cle @returns {Ligne[]} */
  const file = (cle) =>
    roles.choses
      .filter((c) => dans(cle, c) && (aDecider(c) || d.decisions[c.cle]))
      .map((c) => {
        const decision = d.decisions[c.cle] ?? null;
        const source = decision?.dapres ? roles.choses.find((x) => x.cle === decision.dapres) : null;
        // Où la décision a été prise : le gabarit, ou la page de la première chose.
        const ou = source ? (source.gabarit ? 'le gabarit' : `la page ${roles.pages.findIndex((p) => p.rang === source.premiere) + 1}`) : null;
        return { chose: c, decision, ...(ou ? { dapres: ou } : {}) };
      });
  const demandee = o.etape === undefined ? null : String(o.etape);
  const cle = demandee && cles.includes(demandee) ? demandee : (cles.find((k) => file(k).some(attend)) ?? cles.find((k) => k !== 'gabarit') ?? 'gabarit');
  const gabarit = cle === 'gabarit';
  const numero = gabarit ? 0 : Number(cle);
  const lignes = file(cle).sort((a, b) => a.chose.ordre - b.chose.ordre);

  /** @type {Map<string, Ligne[]>} */
  const parGroupe = new Map();
  for (const l of lignes) parGroupe.set(l.chose.groupe, [...(parGroupe.get(l.chose.groupe) ?? []), l]);
  const groupes = [...parGroupe].map(([titre, ls]) => ({ titre, lignes: ls, toutAccepter: ls.filter((l) => attend(l) && l.chose.source === 'proposé' && l.chose.role).length }));
  const enOrdre = groupes.flatMap((g) => g.lignes);
  const ouverte = enOrdre.find((l) => l.chose.cle === o.chose) ?? enOrdre.find(attend) ?? null;
  const reste = lignes.filter(attend).length;

  const compte = gabarit ? roles.gabarit : roles.pages[numero - 1];
  const premiere = gabarit ? Math.min(...roles.choses.filter((c) => c.gabarit).map((c) => c.premiere)) : null;
  const page = gabarit ? (roles.pages.find((p) => p.rang === premiere) ?? roles.pages[0] ?? null) : roles.pages[numero - 1];
  const faites = lignes.filter((l) => !attend(l));
  const suivante = cles[cles.indexOf(cle) + 1] ?? null;
  return {
    etapes: cles.map((k) => ({ cle: k, titre: k === 'gabarit' ? 'Le gabarit' : `Page ${k}` })),
    etape: { cle, gabarit, numero, total: roles.pages.length, nom: gabarit ? 'Le gabarit' : page.nom, page },
    compteurs: { aToi: compte.aToi, propose: compte.propose, regle: compte.regle, composant: compte.composant },
    groupes,
    file: enOrdre,
    ouverte,
    reste,
    avancement: { faites: lignes.length - reste, total: lignes.length },
    dernier: d.dernier && d.dernier.cles.some((k) => lignes.some((l) => l.chose.cle === k)) ? d.dernier : null,
    deja: roles.choses
      .filter((c) => dans(cle, c) && !aDecider(c) && !d.decisions[c.cle])
      .sort((a, b) => a.ordre - b.ordre)
      .map((c) => ({ chose: c, decision: null })),
    fin: reste
      ? null
      : {
          decisions: faites.length,
          plusTard: faites.filter((l) => l.decision?.geste === 'plus tard').length,
          pourToutes: gabarit ? faites.length : faites.filter((l) => l.chose.rangs.length === roles.pages.length).length,
          dapres: faites.filter((l) => l.decision?.dapres).length,
          suivante,
        },
  };
}

/**
 * Ce que porte chaque chose, la revue lue : un rôle, par l'outil (d'office, pas reprise) ou par l'humain (accepté,
 * choisi, ou repris d'une décision prise ailleurs) ; sinon rien : gardée hors du système, remise à plus tard, ou à
 * décider encore. C'est ce que la feuille des rôles écrit.
 * @param {Roles} roles @param {Decisions} d
 * @returns {{ chose: Chose, etat: 'rôle' | 'hors système' | 'plus tard' | 'à décider', role: string | null, par: 'toi' | 'office' | null }[]}
 */
export function rolesTranches(roles, d) {
  d = rattacher(roles, d);
  return roles.choses.map((chose) => {
    const x = d.decisions[chose.cle];
    if (!x) return aDecider(chose) || !chose.role ? { chose, etat: /** @type {const} */ ('à décider'), role: null, par: null } : { chose, etat: /** @type {const} */ ('rôle'), role: chose.role, par: /** @type {const} */ ('office') };
    if ((x.geste === 'accepté' || x.geste === 'changé') && x.role) return { chose, etat: /** @type {const} */ ('rôle'), role: x.role, par: /** @type {const} */ ('toi') };
    if (x.geste === 'hors système' || x.geste === 'plus tard') return { chose, etat: x.geste, role: null, par: null };
    return { chose, etat: /** @type {const} */ ('à décider'), role: null, par: null };
  });
}

/**
 * Un geste de l'écran, gardé dans le fichier des décisions. Rend la raison d'un refus en une phrase, ou null.
 * @param {string} fichier @param {Roles} roles
 * @param {{ geste?: string, cle?: string, role?: string, groupe?: string, etape?: string }} g
 *   geste : accepter, choisir (avec role ; le rôle proposé est accepté), hors, plus-tard, reprendre (une chose d'office),
 *   tout-accepter (avec groupe et etape), annuler (le dernier geste)
 * @param {import('./roles.js').Marque | null} [marque]  pour le texte qui suit un fond : le plus proche de celui d'aujourd'hui
 * @returns {string | null}
 */
export function deciderRole(fichier, roles, g, marque = null) {
  const d = rattacher(roles, lireDecisionsRoles(fichier));
  /**
   * Garde les décisions, avec le geste et ce qu'il remplace ; une décision nulle rend la chose à la file.
   * @param {Chose[]} choses @param {(c: Chose) => Decision | null} decision @param {string} texte
   */
  const garder = (choses, decision, texte) => {
    const avant = Object.fromEntries(choses.map((c) => [c.cle, d.decisions[c.cle] ?? null]));
    for (const c of choses) {
      const x = decision(c);
      if (x) d.decisions[c.cle] = x;
      else delete d.decisions[c.cle];
    }
    d.dernier = { cles: choses.map((c) => c.cle), avant, texte };
    ecrire(fichier, d);
    return null;
  };
  if (g.geste === 'annuler') {
    if (!d.dernier) return 'Rien à annuler.';
    for (const [k, v] of Object.entries(d.dernier.avant)) {
      if (v) d.decisions[k] = v;
      else delete d.decisions[k];
    }
    d.dernier = null;
    ecrire(fichier, d);
    return null;
  }
  if (g.geste === 'tout-accepter') {
    const groupe = vueDeLaRevue(roles, d, { etape: g.etape }).groupes.find((x) => x.titre === g.groupe);
    if (!groupe) return `Le groupe ${g.groupe ?? ''} n’est pas sur cette page.`;
    const prises = groupe.lignes.filter((l) => attend(l) && l.chose.source === 'proposé' && l.chose.role).map((l) => l.chose);
    if (!prises.length) return `${groupe.titre} : aucune proposition à accepter.`;
    return garder(prises, (c) => ({ geste: 'accepté', role: c.role, nom: c.nom }), `${prises.length} ${prises.length > 1 ? 'propositions acceptées' : 'proposition acceptée'} : ${groupe.titre}.`);
  }
  const c = roles.choses.find((x) => x.cle === g.cle);
  if (!c) return 'Cette chose n’est plus dans la mesure : la page a été mesurée de nouveau.';
  const avant = d.decisions[c.cle];
  const propose = avant?.geste === 'repris' ? avant.role : c.role;
  // La même chose ailleurs (D117) : celles qu'on n'a pas tranchées à part, ou qui suivent déjà celle-ci.
  const liees = memeAilleurs(c, roles.choses).filter((x) => {
    const y = d.decisions[x.cle];
    return !y || y.dapres === c.cle;
  });
  // Un fond et son texte, une décision (D115) : un rôle donné au fond emmène les textes posés dessus, par la paire, sauf
  // ceux qu'on a déjà tranchés à part.
  /** @param {Chose} fond */
  const suiveursDe = (fond) =>
    textesPosesSur(fond, roles.choses).filter((t) => {
      const x = d.decisions[t.cle];
      return !x || x.geste === 'repris' || x.suit === fond.cle;
    });
  /** @param {Geste} geste @param {string | null} role @param {string} dit */
  const poser = (geste, role, dit) => {
    // Une décision prise se propage ; « plus tard » et une reprise rendent à la file celles qui suivaient.
    const prise = geste === 'accepté' || geste === 'changé' || geste === 'hors système';
    const suivies = prise ? liees : [];
    const rendues = prise ? [] : liees.filter((x) => d.decisions[x.cle]);
    /** @type {Map<Chose, Decision | null>} */
    const pose = new Map();
    pose.set(c, { geste, role, nom: c.nom });
    for (const x of suivies) pose.set(x, { geste, role, nom: x.nom, dapres: c.cle });
    for (const x of rendues) pose.set(x, null);
    let textes = 0;
    if (role)
      for (const fond of [c, ...suivies])
        for (const t of suiveursDe(fond)) {
          if (pose.has(t)) continue;
          const r = texteQuiSuit(role, String(t.parametres.texte), marque);
          if (!r) continue;
          pose.set(t, { geste: r === t.role ? 'accepté' : 'changé', role: r, nom: t.nom, suit: fond.cle });
          textes++;
        }
    const suite = `${textes ? `, ${textes > 1 ? 'ses textes suivent' : 'son texte suit'}` : ''}${suivies.length ? `, ${suivies.length > 1 ? `${suivies.length} autres endroits suivent` : '1 autre endroit suit'}` : ''}`;
    return garder([...pose.keys()], (x) => pose.get(x) ?? null, `${c.nom} : ${dit}${suite}.`);
  };
  switch (g.geste) {
    case 'accepter':
      return propose ? poser('accepté', propose, `${propose}, accepté`) : `${c.nom} : rien à accepter, aucun rôle n’est proposé.`;
    case 'choisir':
      if (!g.role) return `${c.nom} : choisis un rôle dans la liste.`;
      if (!rolesAuChoix(c.genre).some((r) => r.role === g.role)) return `${c.nom} : ${g.role} n’est pas un rôle à choisir pour cette chose.`;
      // Choisir le rôle proposé, c'est l'accepter.
      return g.role === propose ? poser('accepté', g.role, `${g.role}, accepté`) : poser('changé', g.role, `${g.role}, choisi`);
    case 'hors':
      return poser('hors système', null, 'la valeur d’aujourd’hui, gardée');
    case 'plus-tard':
      return poser('plus tard', null, 'plus tard');
    case 'reprendre':
      if (aDecider(c) || avant) return `${c.nom} : déjà dans la file.`;
      return poser('repris', c.role, 'reprise, dans la file');
    default:
      return `Geste inconnu : ${g.geste ?? 'aucun'}.`;
  }
}
