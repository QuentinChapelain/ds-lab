// @ts-check
/**
 * Les éléments qui portent une chose à décider (D112), relevés dans l'onglet des pièces, juste après elles : le relevé
 * du rendu (`collectRendered`, le même que l'audit) donne pour chaque élément son texte, le fond qu'il touche, son fond,
 * ses bordures et son style ; le lien à la pièce qui le contient se lit dans la page, par la racine de chaque ligne (`window.__dsRacines`).
 *   - Un élément porte une chose s'il a un texte, un fond opaque à lui ou une bordure visible.
 *   - Ce qui n'en est pas : les images, logos, photos et SVG, les boîtes d'image, les pseudo-éléments.
 *   - L'endroit est le repère qui contient l'élément : en-tête, navigation, contenu, à côté, pied, ou la page.
 *   - Le chemin (balise et rang parmi ses pareils, depuis le body) et le texte font l'identité d'un élément pour le
 *     gabarit.
 *   - Une fenêtre de consentement aux cookies (D116) : un élément fixe ou collé, hors de l'en-tête et du menu, ou ce
 *     qu'il contient, dont le texte parle de cookies, de traceurs, de consentement, de vie privée ou d'informations
 *     personnelles, ou offre de tout refuser ; posée par un tiers, elle n'est pas à revoir. Sans nom de site.
 */
import { collectRendered } from './rendered.js';
import { blend, isOpaque, normalizeColor } from '../lib/color.js';

/**
 * @typedef {object} ElementBrut
 * @property {string} chemin            balise et rang parmi ses pareils, depuis le body
 * @property {string} extrait           texte propre à l'élément, 50 caractères au plus
 * @property {string} balise
 * @property {string} endroit           en-tête, navigation, contenu, à côté, pied, page
 * @property {number | null} titre      niveau du titre qui contient l'élément
 * @property {number | null} piece      rang, dans le relevé de la page, de la pièce la plus intérieure qui le contient
 * @property {number | null} racine     rang de la pièce dont il est la racine
 * @property {number | null} bloc       rang du bloc le plus intérieur qui le contient
 * @property {{ couleur: string, fond: string | null, taille: number, graisse: number, interligne: number | null, police: string }} [texte]
 *   fond : celui que le texte touche (`#rrggbb`), « image », ou null s'il n'a pas pu être lu
 * @property {{ couleur: string, sous: string }} [fond]  son fond opaque, et celui de dessous
 * @property {{ cotes: number, couleur: string }} [bordure]  côtés visibles, et la couleur du premier
 * @property {{ x: number, y: number, l: number, h: number }} [boite]  sa place dans la page entière, en px CSS, arrondie : la
 *   revue par rôle la repère sur la capture de la page (D113)
 * @property {true} [consentement]    dans une fenêtre de consentement aux cookies (D116)
 */

/**
 * Exécutée dans la page : aucune référence extérieure. Pour chaque élément du relevé du rendu, son lien aux pièces.
 * @param {{ pieces: number[], blocs: number[] }} arg rangs des pièces et des blocs dans window.__dsRacines
 */
function lierDansLaPage({ pieces, blocs }) {
  const w = /** @type {any} */ (window);
  /** @type {Element[]} */
  const cibles = w.__dsRacines ?? [];
  /** @type {Element[]} */
  const els = w.__dsAuditElements ?? [];
  /** @param {Element} el @param {number[]} rangs */
  const plusInterieur = (el, rangs) => {
    /** @type {number | null} */
    let best = null;
    for (const i of rangs) {
      const c = cibles[i];
      if (c && (c === el || c.contains(el)) && (best === null || cibles[best].contains(c))) best = i;
    }
    return best;
  };
  const REPERES = /** @type {Record<string, string>} */ ({ header: 'en-tête', banner: 'en-tête', nav: 'navigation', navigation: 'navigation', main: 'contenu', footer: 'pied', contentinfo: 'pied', aside: 'à côté', complementary: 'à côté' });
  /** @param {Element} el */
  const chemin = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && e.parentElement; e = e.parentElement) {
      const pareils = [...e.parentElement.children].filter((c) => c.tagName === e.tagName);
      parts.unshift(`${e.tagName.toLowerCase()}:${pareils.indexOf(e) + 1}`);
    }
    return parts.join('>');
  };
  const racines = new Set(pieces);
  /** La fenêtre fixe ou collée qui contient l'élément, et si elle parle de consentement. @type {Map<Element, boolean>} */
  const fenetres = new Map();
  /** @param {Element} el */
  const consentement = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const deja = fenetres.get(e);
      if (deja !== undefined) return deja;
      const pos = getComputedStyle(e).position;
      if (pos === 'fixed' || pos === 'sticky') {
        // Un en-tête ou un menu collé n'en est pas une, même s'il mène à la page des cookies.
        const repere = e.matches('header,nav,[role=banner],[role=navigation]') || !!e.closest('header,nav,[role=banner],[role=navigation]');
        const oui = !repere && /cookie|traceur|consentement|consent\b|tracker|vie privée|privacy|(données|informations) personnelles|tout refuser|refuser tout|reject all/i.test(e.textContent ?? '');
        fenetres.set(e, oui);
        return oui;
      }
    }
    return false;
  };
  return els.map((el) => {
    if (!el || !(el instanceof Element)) return null;
    const lm = el.closest('header,nav,footer,aside,main,[role=banner],[role=navigation],[role=contentinfo],[role=complementary],[role=main]');
    const cle = lm ? (lm.getAttribute('role') ?? lm.tagName.toLowerCase()) : '';
    const h = el.closest('h1,h2,h3,h4,h5,h6,[role=heading]');
    const rang = cibles.indexOf(el);
    const b = el.getBoundingClientRect();
    return {
      chemin: chemin(el),
      extrait: [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => (n.textContent ?? '').trim()).join(' ').replace(/\s+/g, ' ').slice(0, 50),
      endroit: REPERES[cle] ?? 'page',
      titre: h ? Number(h.getAttribute('aria-level')) || Number(h.tagName[1]) || null : null,
      piece: plusInterieur(el, pieces),
      racine: rang >= 0 && racines.has(rang) ? rang : null,
      bloc: plusInterieur(el, blocs),
      media: /^(IMG|PICTURE|VIDEO|CANVAS|SVG)$/i.test(el.tagName) || !!el.closest('svg'),
      boite: { x: Math.round(b.left + window.scrollX), y: Math.round(b.top + window.scrollY), l: Math.round(b.width), h: Math.round(b.height) },
      consentement: consentement(el),
    };
  });
}

/** Une couleur calculée, en `#rrggbb` sur ce qu'elle couvre. @param {string | undefined} v @param {string} sous */
const opaque = (v, sous) => {
  const n = normalizeColor(v ?? '');
  if (!n) return null;
  return isOpaque(n.hex) ? n.hex : blend(n.hex, sous);
};

/**
 * Les éléments d'une page chargée qui portent une chose, après le relevé des pièces (`releverPieces`).
 * @param {import('playwright-core').Page} page
 * @param {{ pieces: number[], blocs: number[] }} cibles rangs des pièces et des blocs du relevé de la page
 * @returns {Promise<ElementBrut[]>}
 */
export async function releverElements(page, cibles) {
  const { records } = await collectRendered(page);
  const liens = await page.evaluate(lierDansLaPage, cibles);
  /** Le fond opaque du plus proche parent qui en a un. @param {number} i */
  const fondSous = (i) => {
    for (let s = records[i].parent; s >= 0; s = records[s].parent) {
      const n = normalizeColor(records[s].bg);
      if (n && isOpaque(n.hex) && !records[s].bgImage) return n.hex;
    }
    return '#ffffff';
  };
  /** @type {ElementBrut[]} */
  const out = [];
  records.forEach((r, i) => {
    const l = liens[i];
    if (!r.retained || r.pseudo || !l || l.media || r.imageBox) return;
    const sous = fondSous(i);
    const p = r.props ?? {};
    const propre = normalizeColor(r.bg);
    const fondPropre = propre && isOpaque(propre.hex) && !r.bgImage ? propre.hex : null;
    /** @type {ElementBrut} */
    const e = { chemin: l.chemin, extrait: l.extrait, balise: r.tag ?? '', endroit: l.endroit, titre: l.titre, piece: l.piece, racine: l.racine, bloc: l.bloc, boite: l.boite, ...(l.consentement ? { consentement: /** @type {const} */ (true) } : {}) };
    if (r.text && p.color) {
      const t = r.touche;
      /** @type {string | null} */
      let fond = r.onImage ? 'image' : t && 'bg' in t ? opaque(t.bg, sous) : null;
      // Sans fond lu (une liste déroulante n'a pas de nœud de texte) : le sien, sinon celui de dessous.
      if (!t) fond = fondPropre ?? sous;
      const couleur = opaque(p.color, fond && fond !== 'image' ? fond : sous);
      const lh = parseFloat(p['line-height']);
      if (couleur)
        e.texte = {
          couleur,
          fond,
          taille: Math.round(parseFloat(p['font-size']) * 10) / 10,
          graisse: parseInt(p['font-weight'], 10) || 400,
          interligne: Number.isFinite(lh) ? Math.round(lh * 10) / 10 : null,
          police: (p['font-family'] ?? '').split(',')[0].replace(/["']/g, '').trim().toLowerCase(),
        };
    }
    if (fondPropre) e.fond = { couleur: fondPropre, sous };
    const cotes = ['top', 'right', 'bottom', 'left'].filter((s) => parseFloat(p[`border-${s}-width`] ?? '0') > 0 && !/none|hidden/.test(p[`border-${s}-style`] ?? 'none') && normalizeColor(p[`border-${s}-color`])?.hex);
    const couleurBordure = cotes.length ? opaque(p[`border-${cotes[0]}-color`], fondPropre ?? sous) : null;
    if (couleurBordure) e.bordure = { cotes: cotes.length, couleur: couleurBordure };
    if (e.texte || e.fond || e.bordure) out.push(e);
  });
  return out;
}
