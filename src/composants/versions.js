// @ts-check
/**
 * Une version, c'est ce qu'on voit (D111) : les pièces d'un type se rangent par leur apparence (les mesures), leur fond
 * et la couleur de leur texte ; la classe passe en détail, pour savoir où remplacer.
 *   - Les presque identiques ne séparent pas : deux pièces de même forme dont le fond et le texte sont chacun à ΔE < 5
 *     font une version, par la règle de `couleursProches` (liaison complète, D94), appliquée aux pièces de même type et
 *     de même forme seulement.
 *   - La hauteur est ignorée pour un lien sans surface à lui (un nom sur deux lignes), jamais pour une carte.
 *   - La clé, « <type> / <8 chiffres hex> », ne dépend que de la forme et des couleurs de la version : celles de ses
 *     pièces les plus nombreuses, jamais la représentante d'un groupe calculé sur tout le relevé. Une couleur nouvelle
 *     ailleurs ne la change pas.
 *   - Le nom dit, en mots simples, ce qui distingue la version des autres versions du même type, puis un exemple de
 *     texte entre guillemets ; une version seule de son type n'a que son exemple. La couleur, la hauteur et l'arrondi
 *     passent d'abord ; une marge intérieure n'est citée que si rien d'autre ne sépare, même au prix d'un nom plus long.
 *   - L'exemple ne porte pas les glyphes d'une police d'icônes (caractères à usage privé de l'Unicode).
 */
import { createHash } from 'node:crypto';
import { deltaE, isOpaque, toLab } from '../lib/color.js';
import { fr, liste } from '../lib/format.js';

/** Le seuil des presque identiques, celui du rapport et de la dette (`couleursProches`, D94). */
const SEUIL = 5;
/** Un exemple de texte plus long est coupé : le nom d'une carte cliquable est souvent tout son texte. */
const EXEMPLE_LONG = 40;

/** Les caractères à usage privé de l'Unicode : les glyphes d'une police d'icônes. */
const GLYPHES = /[\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu;

/** Un nom sans les glyphes d'une police d'icônes, ses espaces resserrés. @param {string} nom */
export const sansGlyphes = (nom) => nom.replace(GLYPHES, ' ').replace(/\s+/g, ' ').trim();

/**
 * @typedef {import('./pieces.js').Occurrence} Occurrence
 * @typedef {{ cle: string, forme: string, fond: string, texte: string, occ: Occurrence[] }} Groupe
 * @typedef {{ texte: string, couleur?: string }} Part  un trait dit en mots ; couleur : la pastille à côté
 * @typedef {{ parts: Part[], exemple: string }} Vu
 */

/** Un lien sans surface à lui : sa hauteur suit son texte, elle ne le distingue pas. @param {Occurrence} o */
export const lienNu = (o) => o.type.startsWith('lien') && !!o.ligne.structure && !o.ligne.structure.surface;

/** La forme d'une pièce : ses mesures, sans la hauteur pour un lien nu. @param {Occurrence} o */
const formeDe = (o) => {
  const m = o.mesures;
  return JSON.stringify([lienNu(o) ? null : m.hauteur, m.rayons, m.bordures, m.marges, m.taille, m.graisse]);
};

/** Le fond et le texte d'une pièce ; « ? » pour une pièce d'un relevé d'avant, qui ne les a pas. @param {Occurrence} o */
const couleursDe = (o) => ({ fond: o.mesures.fond ?? '?', texte: o.mesures.texte ?? '?' });

/** L'écart de deux couleurs : ΔE entre deux couleurs opaques ; sinon 0 si elles sont égales, l'infini sinon. @param {string} a @param {string} b */
const ecart = (a, b) => (a === b ? 0 : isOpaque(a) && isOpaque(b) ? deltaE(toLab(a), toLab(b)) : Infinity);

/**
 * Les paires (fond, texte) presque identiques, réunies par liaison complète : deux groupes ne fusionnent que si toutes
 * leurs paires sont à moins de SEUIL l'une de l'autre, au fond comme au texte. La plus proche paire de groupes d'abord ;
 * à égalité, l'ordre des clés. Le résultat ne dépend pas de l'ordre d'entrée.
 * @param {{ fond: string, texte: string }[]} paires  distinctes
 * @returns {number[][]}  les rangs des paires de chaque groupe
 */
function fondre(paires) {
  const n = paires.length;
  const d = paires.map((a) => paires.map((b) => Math.max(ecart(a.fond, b.fond), ecart(a.texte, b.texte))));
  /** @type {(number[] | null)[]} */
  const groupes = paires.map((_, i) => [i]);
  for (;;) {
    let [bi, bj, best] = [-1, -1, SEUIL];
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        if (groupes[i] && groupes[j] && d[i][j] < best) [bi, bj, best] = [i, j, d[i][j]];
    if (bi < 0) break;
    /** @type {number[]} */ (groupes[bi]).push(.../** @type {number[]} */ (groupes[bj]));
    groupes[bj] = null;
    for (let k = 0; k < n; k++) d[bi][k] = d[k][bi] = Math.max(d[bi][k], d[bj][k]);
  }
  return /** @type {number[][]} */ (groupes.filter(Boolean));
}

/** La clé d'une version : son type, puis 8 chiffres hex de sa forme et de ses couleurs. @param {string} type @param {string} forme @param {string} fond @param {string} texte */
const cleDe = (type, forme, fond, texte) => `${type} / ${createHash('sha1').update(JSON.stringify([forme, fond, texte])).digest('hex').slice(0, 8)}`;

/**
 * Les versions d'un type : ses occurrences rangées par forme, puis par fond et texte presque identiques. Chaque version
 * prend les couleurs de ses pièces les plus nombreuses (à égalité, l'ordre des codes), et la clé qui en vient ; chaque
 * occurrence reçoit cette clé (`version`). Dans l'ordre de la première pièce de chaque version.
 * @param {Occurrence[]} occ  les occurrences d'un type
 * @returns {Groupe[]}
 */
export function regrouper(occ) {
  /** @type {Map<string, Occurrence[]>} */
  const parForme = new Map();
  for (const o of occ) parForme.set(formeDe(o), [...(parForme.get(formeDe(o)) ?? []), o]);
  /** @type {Groupe[]} */
  const out = [];
  for (const [forme, os] of parForme) {
    /** @type {Map<string, { fond: string, texte: string, n: number }>} */
    const comptes = new Map();
    for (const o of os) {
      const c = couleursDe(o);
      const k = `${c.fond}|${c.texte}`;
      comptes.set(k, { ...c, n: (comptes.get(k)?.n ?? 0) + 1 });
    }
    const paires = [...comptes.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, p]) => p);
    for (const g of fondre(paires)) {
      const membres = g.map((i) => paires[i]);
      const ancre = [...membres].sort((a, b) => b.n - a.n || (`${a.fond}|${a.texte}` < `${b.fond}|${b.texte}` ? -1 : 1))[0];
      const dedans = new Set(membres.map((p) => `${p.fond}|${p.texte}`));
      const ici = os.filter((o) => dedans.has(`${couleursDe(o).fond}|${couleursDe(o).texte}`));
      const cle = cleDe(/** @type {string} */ (ici[0]?.type), forme, ancre.fond, ancre.texte);
      for (const o of ici) o.version = cle;
      out.push({ cle, forme, fond: ancre.fond, texte: ancre.texte, occ: ici });
    }
  }
  const rang = new Map(occ.map((o, i) => [o, i]));
  return out.sort((a, b) => /** @type {number} */ (rang.get(a.occ[0])) - /** @type {number} */ (rang.get(b.occ[0])));
}

/**
 * Les écritures d'une version dans le code : son ancien nom (« <type> / <origine> / <nom> »), ses classes, son origine,
 * et combien d'emplois chacune ; la plus employée d'abord.
 * @param {Occurrence[]} occ
 */
export function ecrituresDe(occ) {
  /** @type {Map<string, { nom: string, origine: string, origineCle: 'framework' | 'equipe' | 'nu', nomCode: string, classes: string[], fois: number }>} */
  const m = new Map();
  for (const o of occ) {
    const e = m.get(o.ecriture);
    if (e) e.fois++;
    else m.set(o.ecriture, { nom: o.ecriture, origine: o.origine.libelle, origineCle: o.origine.cle, nomCode: o.origine.nom, classes: o.ligne.classes, fois: 1 });
  }
  return [...m.values()].sort((a, b) => b.fois - a.fois || a.nom.localeCompare(b.nom, 'fr'));
}

/**
 * Les noms de couleur : un gris pour une couleur presque sans teinte (blanc, gris ou noir par sa clarté), sinon la
 * plus proche de cette table, à l'œil (ΔE OKLab).
 */
const TEINTES = /** @type {[string, string][]} */ ([
  ['rouge', '#d62828'], ['bordeaux', '#7a1f2b'], ['rose', '#e86a9e'], ['orange', '#f08a24'], ['marron', '#7b4a26'],
  ['beige', '#d9c3a0'], ['jaune', '#f2c81e'], ['vert', '#2e9e44'], ['vert sapin', '#1f5c3a'], ['turquoise', '#1fa8a0'],
  ['bleu ciel', '#5bb4ea'], ['bleu', '#2463d6'], ['bleu marine', '#0f2d6b'], ['violet', '#6f3fb0'], ['mauve', '#b07cc6'],
].map(([nom, hex]) => [nom, hex]));

/** Le nom approché d'une couleur opaque. @param {string} hex */
function nomDeCouleur(hex) {
  const lab = toLab(hex);
  if (Math.hypot(lab[1], lab[2]) < 0.025) return lab[0] >= 0.97 ? 'blanc' : lab[0] <= 0.22 ? 'noir' : 'gris';
  return TEINTES.map(([nom, ref]) => ({ nom, d: deltaE(lab, toLab(ref)) })).sort((a, b) => a.d - b.d)[0].nom;
}

/**
 * Les noms des couleurs d'un rôle (les fonds, ou les textes) des versions d'un type : deux couleurs du même nom se
 * départagent par « clair » et « foncé » ; trois et plus, celles du milieu par leur code hex. Deux couleurs presque
 * identiques (ΔE < 5, deux versions de formes différentes) se voient pareilles : elles gardent le même nom.
 * @param {string[]} couleurs
 * @returns {Map<string, string>}
 */
function nomsDeCouleurs(couleurs) {
  const opaques = [...new Set(couleurs.map((c) => c.slice(0, 7)).filter(isOpaque))];
  /** @type {Map<string, string[]>} */
  const parNom = new Map();
  for (const h of opaques) parNom.set(nomDeCouleur(h), [...(parNom.get(nomDeCouleur(h)) ?? []), h]);
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const [nom, hs] of parNom) {
    // Les teintes de ce nom, de la plus claire à la plus foncée ; une couleur à ΔE < 5 de la première d'une teinte la rejoint.
    /** @type {string[][]} */
    const teintes = [];
    for (const h of [...hs].sort((a, b) => toLab(b)[0] - toLab(a)[0] || (a < b ? -1 : 1))) {
      const t = teintes.find((x) => ecart(x[0], h) < SEUIL);
      if (t) t.push(h);
      else teintes.push([h]);
    }
    teintes.forEach((t, i) => {
      const dit = teintes.length === 1 ? nom : i === 0 ? `${nom} clair` : i === teintes.length - 1 ? `${nom} foncé` : `${nom} ${t[0]}`;
      for (const h of t) out.set(h, dit);
    });
  }
  return out;
}

/** La place des marges intérieures parmi les traits : la dernière. */
const MARGES = 7;

/** @param {number} n */
const px = (n) => fr(n, { decimales: 1 });

/**
 * Les traits d'une version, dans l'ordre où le nom les dit : fond, texte, hauteur, arrondi, bordure, taille et graisse
 * du texte, puis les marges intérieures, en dernier (`MARGES`). Un trait qu'on ne sait pas dire (une couleur d'un relevé d'avant, la hauteur d'un lien nu) est null.
 * @param {{ fond: string, texte: string, mesures: import('../browser/composants.js').Mesures, nu: boolean }} v
 * @param {{ fonds: Map<string, string>, textes: Map<string, string> }} noms
 * @returns {(Part | null)[]}
 */
function traits(v, noms) {
  /** @param {string} c @param {Map<string, string>} m @param {string} role */
  const couleur = (c, m, role) => {
    if (c === '?') return null;
    if (c === 'aucun') return { texte: role === 'fond' ? 'sans fond' : 'texte invisible' };
    if (c === 'image') return { texte: 'fond en image' };
    const nom = m.get(c.slice(0, 7)) ?? nomDeCouleur(c.slice(0, 7));
    return { texte: `${role} ${nom}${isOpaque(c) ? '' : ' translucide'}`, couleur: c };
  };
  /** @param {number[]} l @param {string} zero @param {string} un @param {string} plusieurs */
  const cotes = (l, zero, un, plusieurs) => {
    const vs = [...new Set(l)].sort((a, b) => a - b);
    return vs.length === 1 ? (vs[0] === 0 ? zero : `${un} ${px(vs[0])} px`) : `${plusieurs} ${liste(vs.map(px))} px`;
  };
  const m = v.mesures;
  const [h, d, b, g] = m.marges;
  const marges =
    m.marges.every((x) => x === 0) ? 'sans marge intérieure'
    : h === b && d === g ? (h === d ? `marge intérieure de ${px(h)} px` : `marges intérieures de ${px(h)} et ${px(d)} px`)
    : `marges intérieures de ${liste(m.marges.map(px))} px`;
  return [
    couleur(v.fond, noms.fonds, 'fond'),
    couleur(v.texte, noms.textes, 'texte'),
    v.nu ? null : { texte: `${px(m.hauteur)} px de haut` },
    { texte: cotes(m.rayons, 'coins droits', 'arrondi de', 'arrondis de') },
    { texte: cotes(m.bordures, 'sans bordure', 'bordure de', 'bordures de') },
    { texte: `texte de ${px(m.taille)} px` },
    { texte: m.graisse === 400 ? 'texte normal' : m.graisse === 700 ? 'texte gras' : `graisse ${m.graisse}` },
    { texte: marges },
  ];
}

/**
 * Le nom de chaque version d'un type : les traits qui la distinguent des autres, choisis un à un (celui qui la sépare
 * du plus grand nombre d'autres versions d'abord, à égalité l'ordre des traits ; les marges seulement si aucun autre
 * trait ne sépare plus rien) jusqu'à la séparer de toutes, dits dans l'ordre des traits ; puis son exemple. Une version seule n'a que son exemple.
 * @param {{ fond: string, texte: string, mesures: import('../browser/composants.js').Mesures, nu: boolean, exemple: string }[]} versions
 * @returns {{ vu: Vu, libelle: string }[]}
 */
export function nommer(versions) {
  const noms = { fonds: nomsDeCouleurs(versions.map((v) => v.fond)), textes: nomsDeCouleurs(versions.map((v) => v.texte)) };
  const tous = versions.map((v) => traits(v, noms));
  return versions.map((v, i) => {
    let reste = tous.map((_, j) => j).filter((j) => j !== i);
    /** @type {number[]} */
    const choisis = [];
    while (reste.length) {
      let [meilleur, separees] = [-1, /** @type {number[]} */ ([])];
      for (const marges of [false, true]) {
        tous[i].forEach((t, k) => {
          if (!t || choisis.includes(k) || (k === MARGES) !== marges) return;
          const s = reste.filter((j) => tous[j][k]?.texte !== t.texte);
          if (s.length > separees.length) [meilleur, separees] = [k, s];
        });
        if (meilleur >= 0) break;
      }
      if (meilleur < 0) break;
      choisis.push(meilleur);
      reste = reste.filter((j) => !separees.includes(j));
    }
    const parts = choisis.sort((a, b) => a - b).map((k) => /** @type {Part} */ (tous[i][k]));
    const exemple = v.exemple.length > EXEMPLE_LONG ? `${v.exemple.slice(0, EXEMPLE_LONG).trimEnd()}…` : v.exemple;
    return { vu: { parts, exemple }, libelle: [...parts.map((p) => p.texte), exemple ? `« ${exemple} »` : 'sans texte'].join(', ') };
  });
}
