// @ts-check
/**
 * Le classement des boutons et des liens (D110) : ce que les règles du relevé ne savent pas distinguer (une pagination,
 * un filtre, un bouton d'action) est classé une fois par l'IA du chat, puis corrigé, s'il le faut, par l'humain. Un
 * fichier facultatif, `classement.json`, dans le dossier de la partie, hors des sorties ; l'outil n'appelle jamais une IA :
 * le fichier est une donnée d'entrée, écrite entre deux commandes par `npm run classer`, lue par le constat comme les
 * décisions du designer.
 *   groupes : [{ type, par, motif, date }]  un groupe regardé, où l'on ne voit qu'un seul composant ; type : sa clé par
 *             la règle (« bouton avec texte ») ;
 *   pieces  : [{ piece: { version, nom, chemin }, composant, par, motif, date }]  une pièce classée, par son identité
 *             stable : sa version par la règle, son nom calculé, son chemin ; composant : un nom de la table
 *             (`COMPOSANTS_CLASSABLES`), ou null quand il n'est pas reconnu (l'IA ne force jamais) ;
 *   par     : « ia » ou « designer ». Pour une même pièce ou un même groupe, l'entrée du designer gagne toujours.
 * Un fichier mal formé est une panne : son message nomme la ligne. Une pièce absente du relevé n'est pas appliquée.
 */
import { lireJson } from '../lib/fichiers.js';
import { TEXTES } from '../report/textes.js';
import { TYPES_DE_STRUCTURE, nomDeVersion } from './pieces.js';

/**
 * @typedef {'ia' | 'designer'} Par
 * @typedef {{ version: string, nom: string, chemin: string }} IdentitePiece
 * @typedef {{ type: string, par: Par, motif: string, date: string }} GroupeVu
 * @typedef {{ piece: IdentitePiece, composant: string | null, par: Par, motif: string, date: string }} PieceClassee
 * @typedef {{ groupes: GroupeVu[], pieces: PieceClassee[] }} Classement
 */

/** Les groupes envoyés au classement : tous les boutons et tous les liens, par leur type selon la règle. */
export const TYPES_A_CLASSER = ['bouton avec texte', 'lien', ...TYPES_DE_STRUCTURE.filter((t) => t !== 'bouton avec texte')];

/**
 * Les composants que le classement peut nommer, par leur nom du métier : ceux de la table `noms` qu'un bouton ou un lien
 * peut être. La clé française est celle de la table.
 */
export const COMPOSANTS_CLASSABLES = /** @type {Record<string, string>} */ (
  Object.fromEntries(
    [...TYPES_A_CLASSER, 'pagination', 'puce de filtre', 'onglet', 'élément de menu', 'lien de navigation', 'fil d’ariane'].map((cle) => [
      /** @type {Record<string, string>} */ (TEXTES.noms)[cle],
      cle,
    ]),
  )
);

const CLES = new Set(['$comment', 'groupes', 'pieces']);

/** Un motif tient en une phrase courte : au plus tant de caractères, contrôlés à l'écriture (un fichier déjà écrit se lit encore). */
export const MOTIF_MAX = 100;

/** Qui, dit à l'écran. */
const QUI = /** @type {Record<string, string>} */ ({ ia: 'l’IA', designer: 'toi' });

/** @param {number} n @param {string} un @param {string} plusieurs */
const nombre = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/**
 * Qui a classé un type, en une phrase (D110) : la règle, l'IA (« proposé par l'IA »), toi, avec le motif ; ce que
 * l'IA ne reconnaît pas. Le même texte pour l'écran de la dette et le constat.
 * @param {ReturnType<typeof classementDuType> | undefined} c
 * @returns {string | null}
 */
export function classeDite(c) {
  if (!c) return null;
  const n = c.regle + c.ia + c.designer;
  const qui =
    c.regle === n ? 'Classé par la règle'
    : c.ia === n ? 'Proposé par l’IA'
    : c.designer === n ? 'Classé par toi'
    : `Classé : ${[c.regle ? `${c.regle} par la règle` : '', c.ia ? `${c.ia} proposé${c.ia > 1 ? 's' : ''} par l’IA` : '', c.designer ? `${c.designer} par toi` : ''].filter(Boolean).join(', ')}`;
  // Le motif de l'IA n'est jamais réécrit ; il dit les pièces que l'humain a classées ailleurs depuis.
  const motifs = c.motifs.map((m) => (m.corriges ? `${m.motif} (dont ${m.corriges} ${m.corriges > 1 ? 'corrigés' : 'corrigé'} par toi depuis)` : m.motif));
  const vu = c.groupe && c.regle === n ? ` ; vu par ${QUI[c.groupe.par]} : ${c.groupe.motif}` : '';
  const inconnues = c.inconnues.length
    ? ` ${c.inconnues[0].par === 'ia' ? 'L’IA ne reconnaît pas' : 'Tu ne reconnais pas'} ${nombre(c.inconnues.length, 'pièce', 'pièces')} : ${[...new Set(c.inconnues.map((x) => x.motif))].join(' ; ')}.`
    : '';
  return `${qui}${motifs.length ? ` : ${motifs.join(' ; ')}` : ''}${vu}.${inconnues}`;
}

/** @param {unknown} s */
const texte = (s) => typeof s === 'string' && s.trim() !== '';

/** L'identité d'une pièce, en une clé. @param {IdentitePiece} p */
export const cleIdentite = (p) => JSON.stringify([p.version, p.nom, p.chemin]);

/**
 * L'identité d'une occurrence dans le fichier de classement : son écriture (le champ garde son nom d'avant, `version`),
 * son nom et son chemin ; jamais la clé de sa version (D111), qui suit le fond et le texte : une nouvelle mesure ne
 * change pas l'identité d'une pièce, et une correction écrite avant s'applique encore.
 * @param {{ ecriture: string, nom: string, ligne: { chemin: string } }} o
 * @returns {IdentitePiece}
 */
export const identiteDe = (o) => ({ version: o.ecriture, nom: o.nom, chemin: o.ligne.chemin });

/**
 * Classement validé ; une erreur d'une ligne nomme le fichier et la ligne fautive.
 * @param {unknown} brut @param {string} [nom]
 * @returns {Classement}
 */
export function validerClassement(brut, nom = 'classement') {
  const err = (/** @type {string} */ m) => new Error(`${nom} : ${m}`);
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) throw err('un objet est attendu, avec « groupes » et « pieces »');
  const d = /** @type {Record<string, unknown>} */ (brut);
  for (const k of Object.keys(d)) if (!CLES.has(k)) throw err(`clé inconnue « ${k} » (groupes, pieces)`);
  const groupes = d.groupes ?? [];
  const pieces = d.pieces ?? [];
  if (!Array.isArray(groupes)) throw err('« groupes » doit être une liste');
  if (!Array.isArray(pieces)) throw err('« pieces » doit être une liste');
  /** @param {any} x @param {string} ligne */
  const commun = (x, ligne) => {
    if (x.par !== 'ia' && x.par !== 'designer') throw err(`${ligne} : par « ${x.par} » inconnu (ia, designer)`);
    if (!texte(x.motif)) throw err(`${ligne} : « motif » est attendu, en une phrase`);
    if (typeof x.date !== 'string') throw err(`${ligne} : « date » est attendue`);
  };
  /** @type {Set<string>} */
  const vus = new Set();
  groupes.forEach((/** @type {any} */ g, i) => {
    const ligne = `groupes, ligne ${i + 1}`;
    if (!g || !TYPES_A_CLASSER.includes(g.type)) throw err(`${ligne} : type « ${g?.type} » hors des boutons et des liens`);
    commun(g, ligne);
    const k = `${g.type}|${g.par}`;
    if (vus.has(k)) throw err(`${ligne} : deux entrées « ${g.par} » pour le groupe « ${g.type} »`);
    vus.add(k);
  });
  pieces.forEach((/** @type {any} */ p, i) => {
    const ligne = `pieces, ligne ${i + 1}`;
    const id = p?.piece;
    if (!id || !texte(id.version) || typeof id.nom !== 'string' || !texte(id.chemin)) throw err(`${ligne} : « piece » est attendue (version, nom, chemin)`);
    if (p.composant !== null && !Object.hasOwn(COMPOSANTS_CLASSABLES, p.composant))
      throw err(`${ligne} : composant « ${p.composant} » hors de la table (${Object.keys(COMPOSANTS_CLASSABLES).join(', ')}), ou null s'il n'est pas reconnu`);
    commun(p, ligne);
    const k = `${cleIdentite(id)}|${p.par}`;
    if (vus.has(k)) throw err(`${ligne} : deux entrées « ${p.par} » pour la pièce « ${id.nom} »`);
    vus.add(k);
  });
  return {
    groupes: groupes.map((/** @type {any} */ g) => ({ type: g.type, par: g.par, motif: g.motif.trim(), date: g.date })),
    pieces: pieces.map((/** @type {any} */ p) => ({ piece: { version: p.piece.version, nom: p.piece.nom, chemin: p.piece.chemin }, composant: p.composant, par: p.par, motif: p.motif.trim(), date: p.date })),
  };
}

/** @param {string} chemin @returns {Classement} */
export function lireClassement(chemin) {
  return validerClassement(lireJson(chemin), chemin);
}

/**
 * L'entrée qui décide pour une pièce : celle du designer, sinon celle de l'IA, sinon aucune.
 * @param {Classement} c @param {IdentitePiece} id
 * @returns {PieceClassee | null}
 */
export function entreeDe(c, id) {
  const k = cleIdentite(id);
  const l = c.pieces.filter((p) => cleIdentite(p.piece) === k);
  return l.find((p) => p.par === 'designer') ?? l.find((p) => p.par === 'ia') ?? null;
}

/** L'entrée qui décide pour un groupe, de la même façon. @param {Classement} c @param {string} type */
const groupeDe = (c, type) => c.groupes.find((g) => g.type === type && g.par === 'designer') ?? c.groupes.find((g) => g.type === type && g.par === 'ia') ?? null;

/**
 * @typedef {object} Classe  qui a classé une occurrence
 * @property {'regle' | Par} par
 * @property {string} [motif]
 * @property {boolean} [inconnue]  l'entrée ne reconnaît pas la pièce : elle garde son type par la règle
 */

/**
 * Applique le classement aux occurrences comptées : une pièce classée prend le type de son composant, et son écriture
 * suit (sa version, ce qu'on voit, est posée ensuite par le constat) ; chaque occurrence dit qui l'a classée.
 * @template {import('./pieces.js').Occurrence} O
 * @param {O[]} occ @param {Classement | undefined} c
 * @returns {(O & { classe: Classe })[]}
 */
export function appliquerClassement(occ, c) {
  return occ.map((o) => {
    const e = c && TYPES_A_CLASSER.includes(o.type) ? entreeDe(c, identiteDe(o)) : null;
    if (!e) return { ...o, classe: { par: /** @type {const} */ ('regle') } };
    if (e.composant === null) return { ...o, classe: { par: e.par, motif: e.motif, inconnue: true } };
    const type = COMPOSANTS_CLASSABLES[e.composant];
    return { ...o, type, ecriture: nomDeVersion(type, o.origine), classe: { par: e.par, motif: e.motif } };
  });
}

/**
 * Les pièces que l'IA a mises dans ce type avec ce motif, et que l'humain a classées ailleurs depuis : son entrée sur
 * la même pièce nomme un autre composant, ou aucun.
 * @param {Classement | undefined} c @param {string} type @param {string} motif
 */
const corrigesDe = (c, type, motif) =>
  c ? c.pieces.filter((p) => p.par === 'ia' && p.motif === motif && p.composant !== null && COMPOSANTS_CLASSABLES[p.composant] === type && entreeDe(c, p.piece)?.par === 'designer' && entreeDe(c, p.piece)?.composant !== p.composant).length : 0;

/**
 * Ce que le constat dit du classement d'un type : combien d'emplois chacun a classés, les motifs (sans doublon ; pour
 * ceux de l'IA, les pièces corrigées par l'humain depuis), les pièces non reconnues, et le groupe regardé d'un seul tenant.
 * @param {{ classe: Classe, nom: string }[]} occ  les occurrences comptées du type
 * @param {Classement | undefined} c @param {string} type
 */
export function classementDuType(occ, c, type) {
  /** @param {(o: { classe: Classe }) => boolean} f */
  const n = (f) => occ.filter(f).length;
  /** @type {{ par: Par, motif: string, corriges?: number }[]} */
  const motifs = [];
  for (const o of occ)
    if (o.classe.par !== 'regle' && !o.classe.inconnue && !motifs.some((m) => m.par === o.classe.par && m.motif === o.classe.motif)) {
      const motif = /** @type {string} */ (o.classe.motif);
      const corriges = o.classe.par === 'ia' ? corrigesDe(c, type, motif) : 0;
      motifs.push({ par: o.classe.par, motif, ...(corriges ? { corriges } : {}) });
    }
  const inconnues = occ.filter((o) => o.classe.inconnue).map((o) => ({ nom: o.nom, par: /** @type {Par} */ (o.classe.par), motif: /** @type {string} */ (o.classe.motif) }));
  const g = c ? groupeDe(c, type) : null;
  return {
    regle: n((o) => o.classe.par === 'regle' || !!o.classe.inconnue),
    ia: n((o) => o.classe.par === 'ia' && !o.classe.inconnue),
    designer: n((o) => o.classe.par === 'designer' && !o.classe.inconnue),
    motifs,
    inconnues,
    groupe: g ? { par: g.par, motif: g.motif } : null,
  };
}

/**
 * Les groupes de boutons et de liens qui restent à regarder : leur type par la règle, sans entrée de groupe ni pièce
 * classée.
 * @param {{ type: string, ecriture: string, nom: string, ligne: { chemin: string } }[]} occ  les occurrences comptées, types par la règle
 * @param {Classement | undefined} c
 * @returns {string[]}
 */
export function groupesAClasser(occ, c) {
  const types = [...new Set(occ.map((o) => o.type).filter((t) => TYPES_A_CLASSER.includes(t)))];
  return types.filter((t) => !(c && (groupeDe(c, t) || occ.some((o) => o.type === t && entreeDe(c, identiteDe(o))))));
}
