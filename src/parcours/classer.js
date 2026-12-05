// @ts-check
/**
 * Classer les boutons et les liens d'une partie (D110). Deux gestes, entre deux commandes, jamais pendant une mesure :
 *   - regarder : les groupes de boutons et de liens du dernier relevé de chaque site, pièce par pièce (son nom, ses
 *     classes, son extrait, son endroit, son conteneur et ses voisins, son image), pour l'IA du chat ;
 *   - classer : écrire une entrée dans `classement.json`, dans le dossier de la partie, puis refaire le constat depuis le
 *     dernier relevé, sans navigateur, avec les décisions et le classement : l'écran de la dette suit au rechargement.
 * L'outil n'appelle aucune IA : c'est le chat qui regarde, et qui écrit par cette commande. L'entrée de l'humain
 * (`designer`) gagne toujours ; l'IA ne la réécrit jamais.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireJson } from '../lib/fichiers.js';
import { comptee, occurrence, nomDuType, typeDe } from '../composants/pieces.js';
import { COMPOSANTS_CLASSABLES, MOTIF_MAX, TYPES_A_CLASSER, cleIdentite, entreeDe, identiteDe, lireClassement, validerClassement } from '../composants/classement.js';
import { recalculer } from '../composants/run.js';
import { RESOLVER } from '../tokens/resolver.js';
import { CLASSEMENT, plusRecent } from './etat.js';

/**
 * @typedef {import('./projet.js').Projet} Projet
 * @typedef {import('./projet.js').Site} Site
 * @typedef {import('../composants/classement.js').Classement} Classement
 * @typedef {object} PieceVue  une pièce à classer, une fois par identité
 * @property {string} id         la première de ses lignes dans le relevé (p<page>-e<rang>)
 * @property {string[]} ids      toutes ses lignes
 * @property {import('../composants/classement.js').IdentitePiece} identite
 * @property {string} nom
 * @property {string[]} classes
 * @property {string} extrait
 * @property {string} endroit
 * @property {{ conteneur: string, voisins: string[] }} voisinage
 * @property {string | null} image  chemin de son image, si l'une de ses lignes a été photographiée
 * @property {import('../composants/classement.js').PieceClassee | null} classee
 */

/** Le dernier relevé d'un site : son dossier, ou null. @param {Projet} projet @param {Site} s */
export function dernierReleve(projet, s) {
  const d = plusRecent(join(projet.sorties, 'composants', s.id, s.hote));
  return d && existsSync(join(d.chemin, 'releve.json')) ? d.chemin : null;
}

/** Le classement de la partie, ou un classement vide. @param {Projet} projet @returns {Classement} */
export function classementDe(projet) {
  const f = join(projet.dossier, CLASSEMENT);
  return existsSync(f) ? lireClassement(f) : { groupes: [], pieces: [] };
}

/**
 * Les groupes de boutons et de liens d'un relevé, par leur type selon la règle ; dans chacun, une pièce par identité.
 * @param {string} dossier  le dossier du relevé @param {Classement} c
 * @returns {{ type: string, nom: string, emplois: number, vu: import('../composants/classement.js').GroupeVu[], pieces: PieceVue[] }[]}
 */
export function groupesDuReleve(dossier, c) {
  const releve = lireJson(join(dossier, 'releve.json'));
  const captures = new Set(releve.captures ?? []);
  /** @type {Map<string, { type: string, pieces: Map<string, PieceVue>, emplois: number }>} */
  const groupes = new Map();
  for (const l of releve.lignes) {
    if (l.sorte !== 'role' || !comptee(l)) continue;
    const type = typeDe(l);
    if (!TYPES_A_CLASSER.includes(type)) continue;
    const o = occurrence(l);
    const identite = identiteDe(o);
    const g = groupes.get(type) ?? groupes.set(type, { type, pieces: new Map(), emplois: 0 }).get(type);
    if (!g) continue;
    g.emplois++;
    const k = cleIdentite(identite);
    const p = g.pieces.get(k);
    if (p) {
      p.ids.push(l.id);
      if (!p.image && captures.has(l.id)) p.image = join(dossier, 'captures', `${l.id}.png`);
      continue;
    }
    g.pieces.set(k, {
      id: l.id,
      ids: [l.id],
      identite,
      nom: o.nom,
      classes: l.classes,
      extrait: l.extrait,
      endroit: l.endroit,
      voisinage: l.voisinage ?? { conteneur: '', voisins: [] },
      image: captures.has(l.id) ? join(dossier, 'captures', `${l.id}.png`) : null,
      classee: entreeDe(c, identite),
    });
  }
  return [...groupes.values()]
    .sort((a, b) => TYPES_A_CLASSER.indexOf(a.type) - TYPES_A_CLASSER.indexOf(b.type))
    .map((g) => ({ type: g.type, nom: nomDuType(g.type), emplois: g.emplois, vu: c.groupes.filter((x) => x.type === g.type), pieces: [...g.pieces.values()] }));
}

/** @param {string} s */
const guillemets = (s) => `« ${s} »`;

/**
 * Les groupes, dits pour l'IA du chat : une ligne par groupe, puis une par pièce.
 * @param {ReturnType<typeof groupesDuReleve>} groupes @param {string} [site]
 * @returns {string[]}
 */
export function groupesDits(groupes, site) {
  const out = [`Les composants que l’IA peut nommer : ${Object.keys(COMPOSANTS_CLASSABLES).join(', ')} ; ou --inconnu, avec le motif.`];
  for (const g of groupes) {
    const vu = g.vu.map((x) => `vu par ${x.par === 'ia' ? 'l’IA' : 'l’humain'} : ${x.motif}`).join(' ; ');
    out.push('', `Groupe ${guillemets(g.type)}${site ? `, site ${site}` : ''} (${g.nom}) : ${g.pieces.length} pièce${g.pieces.length > 1 ? 's' : ''}, vue${g.pieces.length > 1 ? 's' : ''} ${g.emplois} fois sur les pages, gabarit compris${vu ? ` ; ${vu}` : ''}`);
    for (const p of g.pieces) {
      const classee = p.classee ? ` ; classée par ${p.classee.par === 'ia' ? 'l’IA' : 'l’humain'} : ${p.classee.composant ?? 'non reconnue'} (${p.classee.motif})` : '';
      out.push(
        `  ${p.id}${p.ids.length > 1 ? ` (×${p.ids.length})` : ''} ${guillemets(p.nom)} classes ${p.classes.join(' ') || '—'} ; à ${p.endroit || '—'} ; dans ${p.voisinage.conteneur || '—'}${p.voisinage.voisins.length ? `, avec ${p.voisinage.voisins.map(guillemets).join(', ')}` : ''}${classee}`,
        `    ${p.extrait}${p.image ? `\n    image ${p.image}` : ''}`,
      );
    }
  }
  return out;
}

/** Date locale, à la minute : 2026-12-03 23:40. @param {Date} d */
const dateDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * @typedef {object} Geste
 * @property {string} [groupe]       un groupe regardé, où l'on ne voit qu'un composant : sa clé par la règle
 * @property {string[]} [pieces]     des pièces, par leur identifiant dans le dernier relevé
 * @property {string | null} [composant]  le composant de ces pièces, un nom de la table ; null : non reconnues
 * @property {string} motif
 * @property {'ia' | 'designer'} par
 */

/**
 * Écrit un geste dans le classement : un groupe regardé, ou des pièces classées. L'IA ne réécrit jamais l'entrée de
 * l'humain : ses entrées sur une pièce ou un groupe déjà corrigés sont écartées, et dites.
 * @param {Classement} c @param {Geste} g @param {string} dossier  le dossier du dernier relevé @param {Date} now
 * @returns {{ classement: Classement, ecrites: number, ecartees: string[] }}
 */
export function appliquerGeste(c, g, dossier, now) {
  const date = dateDe(now);
  const motif = g.motif.trim();
  if (!motif) throw new Error('--motif : une phrase est attendue');
  if (motif.length > MOTIF_MAX) throw new Error(`--motif : ${MOTIF_MAX} caractères au plus (${motif.length}) ; une phrase courte, avec les mots de la page`);
  const groupes = [...c.groupes];
  const pieces = [...c.pieces];
  /** @type {string[]} */
  const ecartees = [];
  let ecrites = 0;
  if (g.groupe !== undefined) {
    if (!TYPES_A_CLASSER.includes(g.groupe)) throw new Error(`--groupe : « ${g.groupe} » n’est pas un groupe de boutons ou de liens (${TYPES_A_CLASSER.join(', ')})`);
    if (g.par === 'ia' && groupes.some((x) => x.type === g.groupe && x.par === 'designer')) ecartees.push(`groupe « ${g.groupe} », déjà vu par l’humain`);
    else {
      const i = groupes.findIndex((x) => x.type === g.groupe && x.par === g.par);
      const e = { type: g.groupe, par: g.par, motif, date };
      if (i < 0) groupes.push(e);
      else groupes[i] = e;
      ecrites++;
    }
  }
  if (g.pieces?.length) {
    if (g.composant === undefined) throw new Error('--pieces : --composant <nom> est attendu, ou --inconnu');
    if (g.composant !== null && !Object.hasOwn(COMPOSANTS_CLASSABLES, g.composant))
      throw new Error(`--composant : « ${g.composant} » hors de la table (${Object.keys(COMPOSANTS_CLASSABLES).join(', ')})`);
    const releve = lireJson(join(dossier, 'releve.json'));
    for (const id of g.pieces) {
      const l = releve.lignes.find((/** @type {any} */ x) => x.id === id);
      if (!l || l.sorte !== 'role' || !TYPES_A_CLASSER.includes(typeDe(l))) throw new Error(`--pieces : « ${id} » n’est pas un bouton ni un lien du dernier relevé`);
      const o = occurrence(l);
      const piece = identiteDe(o);
      const k = cleIdentite(piece);
      if (g.par === 'ia' && pieces.some((x) => cleIdentite(x.piece) === k && x.par === 'designer')) {
        ecartees.push(`${id} « ${o.nom} », déjà classée par l’humain`);
        continue;
      }
      const i = pieces.findIndex((x) => cleIdentite(x.piece) === k && x.par === g.par);
      const e = { piece, composant: g.composant, par: g.par, motif, date };
      if (i < 0) pieces.push(e);
      else pieces[i] = e;
      ecrites++;
    }
  }
  if (g.groupe === undefined && !g.pieces?.length) throw new Error('--groupe <type> ou --pieces <id,…> est attendu');
  return { classement: validerClassement({ groupes, pieces }), ecrites, ecartees };
}

/**
 * Le geste complet : écrire le classement de la partie, puis refaire le constat du site depuis son dernier relevé.
 * @param {Projet} projet @param {Site} s @param {Geste} g @param {{ now?: Date }} [o]
 */
export async function classer(projet, s, g, { now = new Date() } = {}) {
  const dossier = dernierReleve(projet, s);
  if (!dossier) throw new Error(`site ${s.id} : aucun relevé des composants ; la mesure d’abord`);
  const avant = classementDe(projet);
  const r = appliquerGeste(avant, g, dossier, now);
  // Rien d'écrit (une entrée de l'IA écartée par celle de l'humain) : ni fichier ni constat refait.
  if (!r.ecrites) return { ...r, dir: null, aClasser: null };
  const fichier = join(projet.dossier, CLASSEMENT);
  writeFileSync(fichier, `${JSON.stringify({ $comment: 'Boutons et liens classés par l’IA du chat ou par l’humain (D110) ; écrit par npm run classer.', ...r.classement }, null, 2)}\n`);
  const decisions = join(projet.sorties, 'decisions-composants.json');
  // La marque saisie, si elle est écrite : les rôles d'office disent ce qui change l'aspect (D112).
  const marque = s.dossierMarque && existsSync(join(s.dossierMarque, RESOLVER)) ? s.dossierMarque : undefined;
  const constat = await recalculer({ releve: dossier, decisions: existsSync(decisions) ? decisions : undefined, classement: fichier, marque, nom: projet.produit, outRoot: join(projet.sorties, 'composants', s.id), now });
  return { ...r, dir: constat.dir, aClasser: constat.constat.classement.aClasser };
}
