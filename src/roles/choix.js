// @ts-check
/**
 * Les rôles qu'on montre pour une chose (D115), chacun par sa couleur dans la marque : sa valeur, son contraste avec sa
 * voisine, l'effet en mots (« De bleu à blanc »). Sans navigateur.
 *   - Le tri, d'abord par sens : un texte posé sur un plein ne voit que les rôles « posé sur » (`text.on-…`), un texte
 *     sur un fond clair que les autres ; un fond ne voit que des fonds, un contour que des contours. Puis le rôle
 *     proposé ; puis la distance de couleur à la valeur d'aujourd'hui (ΔE OKLab), ou de taille pour un style. Les cinq
 *     premiers se montrent ; le reste se replie sous « Tous les rôles ».
 *   - Un plein : un fond sur lequel un texte blanc tient 3:1 (WCAG 1.4.11).
 *   - Un fond et son texte, une décision : un fond choisi emmène le texte posé dessus, par la paire (`paires.json`) ;
 *     parmi les textes que la paire admet, le plus proche du texte d'aujourd'hui.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio, deltaE, toLab } from '../lib/color.js';
import { COMMUN } from '../tokens/resolver.js';
import { flattenTokens } from '../tokens/roles.js';

/** @typedef {import('./roles.js').Chose} Chose */
/** @typedef {import('./roles.js').Marque} Marque */
/**
 * @typedef {{ role: string, phrase: string, reste: string, valeur: string | null, contraste: number | null, seuil: number,
 *   effet: string, suit: { role: string, valeur: string | null, contraste: number | null } | null }} RoleMontre
 *   valeur : la couleur du rôle dans la marque, ou la taille d'un style (« 32 px ») ; contraste : avec la voisine de la
 *   chose, null quand elle n'en a pas ; effet : ce que le choix change, en mots ; suit : pour un fond, le texte qui le suit
 */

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

/** Les rôles montrés d'emblée. */
const MONTRES = 5;
const BLANC = '#ffffff';

/** @param {unknown} h @returns {h is string} */
const hex = (h) => typeof h === 'string' && /^#[0-9a-f]{6}$/.test(h);
/** @param {string} a @param {string} b */
const dE = (a, b) => deltaE(toLab(a), toLab(b));

/** Un plein : un texte blanc y tient 3:1. @param {string} fond */
const estUnPlein = (fond) => contrastRatio(BLANC, fond) >= 3;

/** @type {{ foreground: string, background: string, type: string }[] | null} */
let paires = null;
/** Les textes qu'une paire admet sur un fond. @param {string} fond */
function textesSur(fond) {
  paires ??= JSON.parse(readFileSync(join(COMMUN, 'paires.json'), 'utf8')).pairs;
  return /** @type {NonNullable<typeof paires>} */ (paires).filter((p) => p.background === fond && p.foreground.startsWith('text.') && p.type !== 'focus').map((p) => p.foreground);
}

/**
 * Le texte qui suit un fond choisi : parmi les textes que la paire admet sur ce fond, le plus proche du texte
 * d'aujourd'hui ; null si la paire n'en admet aucun.
 * @param {string} fond @param {string | null} texte @param {Marque | null} marque  sans marque : le premier de la paire
 */
export function texteQuiSuit(fond, texte, marque) {
  const t = textesSur(fond);
  if (!t.length) return null;
  if (!hex(texte) || !marque) return t[0];
  const d = (/** @type {string} */ r) => {
    const v = marque.couleurs.get(r);
    return v ? dE(v, texte) : Infinity;
  };
  return [...t].sort((a, b) => d(a) - d(b))[0];
}

/**
 * Une couleur en mots de designer : « blanc », « gris clair », « bleu », « rouge foncé », « beige », « brun ».
 * @param {string} h
 */
export function nomDeCouleur(h) {
  const [L, a, b] = toLab(h);
  const C = Math.hypot(a, b);
  const t = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (C < 0.035) return L > 0.97 ? 'blanc' : L < 0.3 ? 'noir' : L > 0.75 ? 'gris clair' : L < 0.5 ? 'gris foncé' : 'gris';
  const teinte = t < 20 || t >= 350 ? 'rose' : t < 45 ? 'rouge' : t < 75 ? 'orange' : t < 110 ? 'jaune' : t < 170 ? 'vert' : t < 210 ? 'turquoise' : t < 275 ? 'bleu' : 'violet';
  if ((teinte === 'orange' || teinte === 'jaune') && L > 0.85 && C < 0.09) return 'beige';
  if ((teinte === 'orange' || teinte === 'rouge') && L < 0.5 && C < 0.12) return 'brun';
  return L > 0.85 ? `${teinte} clair` : L < 0.45 ? `${teinte} foncé` : teinte;
}

/**
 * Ce qu'un choix change, en mots : « De bleu à blanc », « De bleu à un autre bleu », « Presque rien ne change ».
 * @param {string} avant @param {string} apres
 */
export function effetEnMots(avant, apres) {
  if (dE(avant, apres) < 5) return 'Presque rien ne change';
  const [x, y] = [nomDeCouleur(avant), nomDeCouleur(apres)];
  return x === y ? `De ${x} à un autre ${x}` : `De ${x} à ${y}`;
}

/**
 * La couleur d'aujourd'hui d'une chose, celle que le rôle remplace : le texte d'une paire, sinon sa couleur.
 * @param {Chose | null} c
 */
export const couleurDe = (c) => {
  if (!c) return null;
  const v = c.genre === 'paire' ? c.parametres.texte : c.parametres.couleur;
  return hex(v) ? v : null;
};

/**
 * Les textes posés sur un fond : les paires dont le fond est sa couleur, dans le même composant, ou sur un aplat.
 * @param {Chose} c @param {Chose[]} choses
 */
export function textesPosesSur(c, choses) {
  if (c.genre !== 'fond' && c.genre !== 'aplat') return [];
  return choses.filter(
    (p) => p.genre === 'paire' && p.parametres.fond === c.parametres.couleur && (c.composant ? p.composant === c.composant && p.partie === c.partie : !p.composant && p.groupe === c.groupe),
  );
}

/**
 * Les rôles montrés pour une chose, triés par sens, puis le proposé, puis la distance ; les MONTRES premiers d'abord.
 * @param {Chose} c @param {Marque} marque @param {{ propose: string | null, texteDessus?: string | null }} o
 *   texteDessus : pour un fond, la couleur du texte posé dessus aujourd'hui
 * @returns {{ montres: RoleMontre[], autres: RoleMontre[] }}
 */
export function rolesPourLaChose(c, marque, o) {
  const tous = rolesAuChoix(c.genre);
  const avant = couleurDe(c);
  const fond = c.genre === 'paire' && hex(c.parametres.fond) ? c.parametres.fond : null;
  /** @param {{ role: string }} r */
  const duSens = (r) => {
    if (c.genre !== 'paire' || !fond) return true;
    return estUnPlein(fond) === r.role.startsWith('text.on-');
  };
  const taille = Number(c.parametres.taille);
  /** @param {string} role */
  const distance = (role) => {
    if (c.genre === 'style') {
      const t = marque.tailles.get(role);
      return t === undefined || !Number.isFinite(taille) ? Infinity : Math.abs(t - taille);
    }
    const v = marque.couleurs.get(role);
    return v && avant ? dE(v, avant) : Infinity;
  };
  const dessus = o.texteDessus ?? null;
  /** @returns {RoleMontre} */
  const montrer = (/** @type {{ role: string, phrase: string, reste: string }} */ r) => {
    if (c.genre === 'style') {
      const t = marque.tailles.get(r.role);
      return { ...r, valeur: t === undefined ? null : `${t} px`, contraste: null, seuil: 0, effet: t === undefined || !Number.isFinite(taille) ? '' : t === taille ? 'Même taille' : `De ${taille} à ${t} px`, suit: null };
    }
    const v = marque.couleurs.get(r.role) ?? null;
    /** @type {RoleMontre['suit']} */
    let suit = null;
    let contraste = null;
    if (v && c.genre === 'paire' && fond) contraste = contrastRatio(v, fond);
    if (v && (c.genre === 'fond' || c.genre === 'aplat')) {
      const t = texteQuiSuit(r.role, dessus, marque);
      const tv = t ? (marque.couleurs.get(t) ?? null) : null;
      if (t) suit = { role: t, valeur: tv, contraste: tv ? contrastRatio(tv, v) : null };
      contraste = suit?.contraste ?? (hex(dessus) ? contrastRatio(dessus, v) : null);
    }
    const seuil = r.role === 'text.brand.large' ? 3 : 4.5;
    return { ...r, valeur: v, contraste, seuil, effet: v && avant ? effetEnMots(avant, v) : '', suit };
  };
  const tries = tous
    .filter(duSens)
    .sort((a, b) => Number(b.role === o.propose) - Number(a.role === o.propose) || distance(a.role) - distance(b.role));
  const montres = tries.slice(0, MONTRES);
  const pris = new Set(montres.map((r) => r.role));
  // Le proposé, même hors du sens, reste montré : c'est la proposition de l'outil.
  if (o.propose && !pris.has(o.propose)) {
    const p = tous.find((r) => r.role === o.propose);
    if (p) {
      montres.unshift(p);
      pris.add(p.role);
      if (montres.length > MONTRES) pris.delete(/** @type {{ role: string }} */ (montres.pop()).role);
    }
  }
  return { montres: montres.map(montrer), autres: tous.filter((r) => !pris.has(r.role)).map(montrer) };
}
