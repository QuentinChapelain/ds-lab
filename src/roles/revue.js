// @ts-check
/**
 * La revue par rôle (D113) : ce que l'écran montre d'une étape (le gabarit, puis chaque page), lu dans roles.json, et les
 * décisions de l'humain, gardées dans la partie (`sorties/decisions-roles.json`). Sans navigateur ni écran.
 *   - Une étape porte ce qu'elle a à décider : les choses proposées et à toi qui y paraissent d'abord, et les choses
 *     d'office que l'humain a reprises. Elles se tranchent par groupe, dans l'ordre du DOM de la page.
 *   - Le gabarit vient d'abord, une fois : tant qu'il lui reste une chose à décider, l'écran s'ouvre sur lui.
 *   - Une décision : accepté (le rôle proposé), changé (le rôle choisi), hors système (la valeur d'aujourd'hui gardée),
 *     plus tard, ou repris (une chose d'office rouverte, qui attend sa décision). Elle vaut pour la chose, sur toutes les
 *     pages où elle paraît ; la propagation à des choses voisines est un autre pas.
 *   - Les compteurs de l'écran sont ceux du fichier ; « reste » compte ce qui attend encore, plus tard compris comme fait ;
 *     l'avancement, un seul compte, est son complément.
 *   - Choisir le rôle proposé, c'est l'accepter. Le dernier geste est gardé avec ce qu'il a remplacé : « Annuler » le
 *     défait, une fois.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMUN } from '../tokens/resolver.js';
import { flattenTokens } from '../tokens/roles.js';

/** @typedef {import('./roles.js').Roles} Roles */
/** @typedef {import('./roles.js').Chose} Chose */
/** @typedef {'accepté' | 'changé' | 'hors système' | 'plus tard' | 'repris'} Geste */
/** @typedef {{ geste: Geste, role: string | null, nom: string }} Decision  nom : celui de la chose, pour qui lit le fichier */
/** @typedef {{ cles: string[], avant: Record<string, Decision | null>, texte: string }} Dernier  le dernier geste, pour « Annuler » */
/** @typedef {{ decisions: Record<string, Decision>, dernier?: Dernier | null }} Decisions  par clé de chose ; dernier : le dernier geste */
/** @typedef {{ chose: Chose, decision: Decision | null }} Ligne */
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
 * @property {{ decisions: number, plusTard: number, pourToutes: number, suivante: string | null } | null} fin
 */

/** Le fichier des décisions, dans les sorties de la partie. */
export const DECISIONS_ROLES = 'decisions-roles.json';

const PREFIXES = /** @type {Record<string, string>} */ ({ paire: 'text.', fond: 'background.', aplat: 'background.', bordure: 'border.', style: 'typography.' });
/** Les rôles qui ne se choisissent pas ici : les états (non relevés, D112) et ceux d'une seule pièce (NM4). */
const HORS_CHOIX = /\.(hover|pressed)$|disabled|focus|avatar|initials/;

/** @type {{ role: string, phrase: string, reste: string }[] | null} */
let tous = null;

/**
 * Les rôles qu'on peut donner à une chose de ce genre, chacun avec la première phrase de sa définition (`$description`),
 * le reste à part, pour le survol.
 * @param {Chose['genre']} genre
 */
export function rolesAuChoix(genre) {
  tous ??= [...flattenTokens(JSON.parse(readFileSync(join(COMMUN, 'semantique.tokens.json'), 'utf8')))]
    .filter(([k, v]) => !k.includes('$') && typeof v?.$description === 'string' && !HORS_CHOIX.test(k))
    .map(([k, v]) => ({ role: k, ...coupe(v.$description) }));
  return tous.filter((r) => r.role.startsWith(PREFIXES[genre]));
}

/** La première phrase d'une définition, et le reste : on coupe au premier point ou point-virgule suivi d'un blanc. @param {string} d */
function coupe(d) {
  const i = d.search(/[.;]\s/);
  if (i < 0) return { phrase: d, reste: '' };
  const reste = d.slice(i + 1).trim();
  return { phrase: `${d.slice(0, i).trimEnd()}.`, reste: reste.charAt(0).toUpperCase() + reste.slice(1) };
}

/** Les décisions d'une partie ; aucune si le fichier n'existe pas. @param {string} fichier @returns {Decisions} */
export function lireDecisionsRoles(fichier) {
  if (!existsSync(fichier)) return { decisions: {}, dernier: null };
  const d = JSON.parse(readFileSync(fichier, 'utf8'));
  if (!d || typeof d.decisions !== 'object' || Array.isArray(d.decisions)) throw new Error(`${fichier} : « decisions » (un objet) est attendu`);
  return { decisions: d.decisions, dernier: d.dernier ?? null };
}

/** @param {string} fichier @param {Decisions} d */
function ecrire(fichier, d) {
  const doc = { $description: 'Les décisions de la revue par rôle (D113), par clé de chose : accepté, changé, hors système, plus tard, repris ; dernier : le dernier geste et ce qu’il a remplacé, pour « Annuler » (D114).', decisions: d.decisions, dernier: d.dernier ?? null };
  writeFileSync(fichier, `${JSON.stringify(doc, null, 2)}\n`);
}

/** Une chose à décider par sa source : proposée, ou rien à proposer. @param {Chose} c */
const aDecider = (c) => c.source === 'proposé' || c.source === 'à toi';
/** Une ligne qui attend encore : pas de décision, ou reprise sans décision. @param {Ligne} l */
const attend = (l) => !l.decision || l.decision.geste === 'repris';

/**
 * Ce que l'écran montre d'une étape.
 * @param {Roles} roles @param {Decisions} d
 * @param {{ etape?: string | number, chose?: string }} [o]  etape : « gabarit » ou le numéro d'une page (1, 2…) ;
 *   sans elle, la première étape où une chose attend ; chose : la clé de la chose ouverte
 * @returns {Vue}
 */
export function vueDeLaRevue(roles, d, o = {}) {
  const avecGabarit = roles.choses.some((c) => c.gabarit);
  const cles = [...(avecGabarit ? ['gabarit'] : []), ...roles.pages.map((_, i) => String(i + 1))];
  /** @param {string} cle @param {Chose} c */
  const dans = (cle, c) => (cle === 'gabarit' ? c.gabarit : !c.gabarit && c.premiere === roles.pages[Number(cle) - 1]?.rang);
  /** @param {string} cle @returns {Ligne[]} */
  const file = (cle) =>
    roles.choses
      .filter((c) => dans(cle, c) && (aDecider(c) || d.decisions[c.cle]))
      .map((c) => ({ chose: c, decision: d.decisions[c.cle] ?? null }));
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
          suivante,
        },
  };
}

/**
 * Un geste de l'écran, gardé dans le fichier des décisions. Rend la raison d'un refus en une phrase, ou null.
 * @param {string} fichier @param {Roles} roles
 * @param {{ geste?: string, cle?: string, role?: string, groupe?: string, etape?: string }} g
 *   geste : accepter, choisir (avec role ; le rôle proposé est accepté), hors, plus-tard, reprendre (une chose d'office),
 *   tout-accepter (avec groupe et etape), annuler (le dernier geste)
 * @returns {string | null}
 */
export function deciderRole(fichier, roles, g) {
  const d = lireDecisionsRoles(fichier);
  /** Garde les décisions, avec le geste et ce qu'il remplace. @param {Chose[]} choses @param {(c: Chose) => Decision} decision @param {string} texte */
  const garder = (choses, decision, texte) => {
    const avant = Object.fromEntries(choses.map((c) => [c.cle, d.decisions[c.cle] ?? null]));
    for (const c of choses) d.decisions[c.cle] = decision(c);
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
  /** @param {Geste} geste @param {string | null} role @param {string} dit */
  const poser = (geste, role, dit) => garder([c], () => ({ geste, role, nom: c.nom }), `${c.nom} : ${dit}.`);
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
