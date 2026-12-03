// @ts-check
/**
 * Agrégation du rendu (conventions R1 à R11) : relevés bruts de chaque page
 * → familles avec contexte (propriété, rôle, pages, sélecteurs), couleurs
 * regroupées en OKLab, paires de contraste WCAG 2.1.
 */
import {
  normalizeColor,
  isOpaque,
  toLab,
  cluster,
  clusterComplete,
  withOpacity,
  blend,
  contrastRatio,
  relativeLuminance,
  isLargeText,
  wcagLevels,
} from '../lib/color.js';
import { toMs, splitCommas, splitSpaces } from '../lib/units.js';
import {
  lengthKey,
  fontFamilyKey,
  fontWeightKey,
  lineHeightKey,
  opacityKey,
  timingKey,
  shadowKey,
} from '../lib/values.js';

const RENDERED_FAMILIES = /** @type {const} */ ([
  'colors',
  'fontFamilies',
  'fontSizes',
  'fontWeights',
  'lineHeights',
  'letterSpacings',
  'margins',
  'paddings',
  'gaps',
  'borderWidths',
  'radii',
  'shadows',
  'opacities',
  'durations',
  'timingFunctions',
]);

const MAX_SELECTORS = 3;

/** R13 : seuil de chroma OKLab √(a² + b²) des gris de texte. */
const GREY_CHROMA = 0.02;

/**
 * R13 : gris de texte = couleurs rendues employées au moins une fois en color
 * (porteur de texte), de chroma OKLab < 0,02, transparence comprise ; le blanc
 * opaque est compté à part.
 * R14 : `onDark` = occurrences dont le contraste avec le fond effectif dépasse
 * le contraste avec le blanc (texte inversé), relevées au calcul du contraste.
 * @param {Record<string, { contexts: { property: string, count: number }[] }>} colorValues
 * @param {Record<string, { onDark: number, backgrounds: Record<string, number> }>} [darkByText]
 *   par couleur de texte (avant fusion alpha) : occurrences sur fond sombre et leurs fonds
 */
export function textGreys(colorValues, darkByText = {}) {
  /** @type {Record<string, { count: number, pseudo: number, chroma: number, onDark: number, darkBackgrounds: Record<string, number> }>} */
  const values = {};
  let white = 0;
  let whitePseudo = 0;
  for (const [hex, v] of Object.entries(colorValues)) {
    const asText = v.contexts.filter((c) => c.property === 'color');
    const n = asText.reduce((t, c) => t + c.count, 0);
    const pseudo = asText.reduce((t, c) => t + (/** @type {any} */ (c).pseudo ?? 0), 0);
    if (!n) continue;
    if (hex === '#ffffff') {
      white = n;
      whitePseudo = pseudo;
      continue;
    }
    const [, a, b] = toLab(hex);
    const chroma = Math.hypot(a, b);
    if (chroma < GREY_CHROMA)
      values[hex] = {
        count: n,
        pseudo,
        chroma: Math.round(chroma * 10000) / 10000,
        onDark: darkByText[hex]?.onDark ?? 0,
        darkBackgrounds: darkByText[hex]?.backgrounds ?? {},
      };
  }
  const sorted = Object.fromEntries(Object.entries(values).sort((x, y) => y[1].count - x[1].count));
  return {
    total: Object.values(values).reduce((t, v) => t + v.count, 0),
    distinct: Object.keys(values).length,
    distinctWithoutPseudo: Object.values(values).filter((v) => v.count > v.pseudo).length,
    values: sorted,
    white,
    whiteWithoutPseudo: white - whitePseudo,
    onDark: Object.values(values).reduce((t, v) => t + v.onDark, 0),
  };
}
const SIDES = ['top', 'right', 'bottom', 'left'];
const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];

/**
 * @typedef {import('../browser/rendered.js').RenderedRecord} RenderedRecord
 * @typedef {import('../browser/rendered.js').PageCollection} PageCollection
 * @typedef {{ page: string, index: number, pseudo: boolean }} Sample
 * @typedef {object} Context
 * @property {string} property
 * @property {string} role
 * @property {number} count
 * @property {number} pseudo   occurrences venues d'un pseudo-élément (R16)
 * @property {number} content  occurrences de contenu et non d'interface (R18)
 * @property {Record<string, number>} pages
 * @property {string[]} selectors
 * @property {Record<string, number>} tags
 * @property {Sample} sample   premier élément rencontré (pour --trace-rendered)
 * @property {object} [trace]
 * @typedef {object} RenderedValue
 * @property {number} count
 * @property {number} pseudo   occurrences venues d'un pseudo-élément (R16)
 * @property {number} content  occurrences de contenu et non d'interface (R18)
 * @property {boolean} normalizable
 * @property {Record<string, number>} originals
 * @property {Context[]} contexts
 * @property {Record<string, Kind>} [kinds]  Éléments d'interface touchés, par sorte (rôle, balise, étiquette possible), avec le premier de chacune (R-1)
 * @property {number} [elements]  Éléments d'interface touchés (un pseudo-élément compte pour son élément)
 * @typedef {{ role: string, tag: string, label: string, chip: boolean }} Child
 * @typedef {{ order: [number, number], role: string, tag: string, label: string, chip: boolean, children?: { n: number, items: Child[] } }} First
 * @typedef {{ n: number, first: First }} Kind
 * @typedef {NonNullable<RenderedRecord['margins']>[string]} MarginRelation
 * @typedef {object} UsageEntry  Occurrences d'une valeur pour un usage (R3), en cours d'agrégation
 * @property {number} count
 * @property {number} content
 * @property {number} field
 * @property {Set<string>} properties
 * @property {string[]} selectors
 * @property {Record<string, number>} pages
 * @property {string} [usage]        Usage et relation d'une marge coupée par relation
 * @property {string} [scope]
 * @property {number} [states]       M4 : occurrences portées par un vrai état
 * @property {number} [enEtat]       D19 : occurrences vues à un état forcé
 * @property {Record<string, number>} [etats]  les mêmes, par état
 * @property {Record<string, number>} [relations]  Rôles « élément>voisin »
 * @property {Record<string, number>} [signals]    Signaux de la relation
 * @property {Record<string, Kind>} [kinds]
 * @property {Set<string>} [_els]    éléments touchés (touch), retirés au rendu
 * @typedef {Omit<UsageEntry, 'properties' | '_els'> & { properties: string[], elements: number }} RenderedUsage  entrée d'usage rendue
 */

/** R-1 : texte d'une étiquette possible, 20 caractères au plus. */
const CHIP_TEXT_MAX = 20;

/**
 * R-1 : élément touché, compté une fois (un pseudo-élément compte pour son élément),
 * rangé par sorte avec le premier de chacune dans l'ordre [page, relevé]. Étiquette possible :
 * élément en ligne, fond opaque à lui, texte de 20 caractères au plus ; le nom est donné au titre.
 * @param {{ kinds?: Record<string, Kind>, _els?: Set<string> }} x @param {RenderedRecord} rec @param {number} pageNo @param {number} index
 */
function touch(x, rec, pageNo, index) {
  const el = rec.pseudo ? rec.parent : index;
  const id = `${pageNo}:${el}`;
  const els = (x._els ??= new Set());
  if (els.has(id)) return;
  els.add(id);
  const role = rec.role ?? 'conteneur';
  const tag = rec.tag ?? '';
  const label = rec.label ?? '';
  const chip = chipOf(rec.props?.display, rec.bg, label);
  const kinds = (x.kinds ??= {});
  const key = `${role}|${tag}|${chip ? 'étiquette' : ''}`;
  /** @type {First} */
  const first = { order: [pageNo, el], role, tag, label, chip };
  if (rec.gapChildren)
    first.children = { n: rec.gapChildren.n, items: rec.gapChildren.items.map((c) => ({ role: c.role, tag: c.tag, label: c.label, chip: chipOf(c.display, c.bg, c.label) })) };
  const k = (kinds[key] ??= { n: 0, first });
  k.n++;
}
/**
 * R-1 : étiquette possible, en ligne, à fond opaque, au texte court.
 * @param {string | undefined} display @param {string | undefined} bgRaw @param {string} label
 */
function chipOf(display, bgRaw, label) {
  const bg = normalizeColor(bgRaw ?? '');
  return String(display ?? '').startsWith('inline') && !!bg && isOpaque(bg.hex) && label.length > 0 && label.length <= CHIP_TEXT_MAX;
}
/** @param {{ _els?: Set<string> }} x */
const elementsOf = (x) => x._els?.size ?? 0;

function createCollector() {
  /** @type {Map<string, RenderedValue & { ctx: Map<string, Context>, _els?: Set<string> }>} */
  const values = new Map();
  let total = 0;
  let nonNormalizable = 0;
  return {
    /**
     * @param {{ key: string, normalizable: boolean }} k
     * @param {string} raw
     * @param {string} property
     * @param {RenderedRecord} rec
     * @param {string} page
     * @param {number} index
     * @param {boolean} [content]  occurrence de contenu (R18)
     * @param {number} [pageNo]  rang de la page (R-1)
     * @returns {Context | null} le contexte s'il vient d'être créé
     */
    add(k, raw, property, rec, page, index, content = false, pageNo = 0) {
      total++;
      if (!k.normalizable) nonNormalizable++;
      let v = values.get(k.key);
      if (!v) {
        v = { count: 0, pseudo: 0, content: 0, normalizable: k.normalizable, originals: {}, contexts: [], ctx: new Map() };
        values.set(k.key, v);
      }
      v.count++;
      if (rec.pseudo) v.pseudo++;
      if (content) v.content++;
      else touch(/** @type {any} */ (v), rec, pageNo, index);
      v.originals[raw] = (v.originals[raw] ?? 0) + 1;
      const role = rec.role ?? 'conteneur';
      const ck = `${property}\n${role}`;
      let c = v.ctx.get(ck);
      let created = false;
      if (!c) {
        c = { property, role, count: 0, pseudo: 0, content: 0, pages: {}, selectors: [], tags: {}, sample: { page, index, pseudo: !!rec.pseudo } };
        v.ctx.set(ck, c);
        created = true;
      }
      c.count++;
      if (rec.pseudo) c.pseudo++;
      if (content) c.content++;
      c.pages[page] = (c.pages[page] ?? 0) + 1;
      const sel = rec.selector ?? '';
      if (c.selectors.length < MAX_SELECTORS && !c.selectors.includes(sel)) c.selectors.push(sel);
      const tag = rec.tag ?? '';
      c.tags[tag] = (c.tags[tag] ?? 0) + 1;
      return created ? c : null;
    },
    result() {
      const sorted = [...values.entries()].sort((a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1));
      return {
        total,
        distinct: values.size,
        distinctWithoutPseudo: [...values.values()].filter((v) => v.count > v.pseudo).length,
        distinctInterface: [...values.values()].filter((v) => v.count > v.content).length,
        nonNormalizable,
        values: Object.fromEntries(
          sorted.map(([key, { ctx, ...v }]) => {
            const { _els, ...rest } = /** @type {any} */ (v);
            return [key, { ...rest, elements: elementsOf(v), contexts: [...ctx.values()].sort((a, b) => b.count - a.count) }];
          }),
        ),
      };
    },
  };
}

/** Jetons de couleur d'une valeur calculée (ombre, dégradé). */
const COLOR_TOKEN = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi;

/**
 * Couleurs peintes par un élément, d'après ses propriétés calculées (R4, R5, R5 bis, R6 bis).
 * Sert au repos comme aux états forcés (R15).
 * @param {Record<string, string>} p   propriétés relevées par collectInPage
 * @param {boolean} text               porteur de texte
 * @param {{ imageBox?: boolean }} [opts]  imageBox : le fond de l'élément est celui d'une boîte d'image (R18)
 * @returns {{ hex: string, raw: string, property: string, content?: boolean }[]} dans l'ordre : texte, bordures,
 *   contour, ombres, fond, dégradé, SVG ; content = occurrence de contenu et non d'interface (R18)
 */
function paintedColors(p, text, { imageBox = false } = {}) {
  /** @type {{ hex: string, raw: string, property: string, content?: boolean }[]} */
  const out = [];
  /** @param {string | undefined} raw @param {string} property @param {boolean} [content] */
  const push = (raw, property, content = false) => {
    if (!raw) return null;
    const c = normalizeColor(raw);
    if (c) out.push(content ? { hex: c.hex, raw, property, content: true } : { hex: c.hex, raw, property });
    return c?.hex ?? null;
  };
  if (text) {
    const color = push(p['color'], 'color');
    const line = p['text-decoration-line'];
    if (line && line !== 'none') {
      const deco = normalizeColor(p['text-decoration-color'] ?? '');
      if (deco && deco.hex !== color) out.push({ hex: deco.hex, raw: p['text-decoration-color'], property: 'text-decoration-color' });
    }
  }
  // R6 bis : une occurrence par couleur distincte parmi les côtés visibles.
  /** @type {Set<string>} */
  const borders = new Set();
  for (const s of SIDES) {
    if (p[`border-${s}-style`] === 'none' || !(parseFloat(p[`border-${s}-width`]) > 0)) continue;
    const c = normalizeColor(p[`border-${s}-color`] ?? '');
    if (!c || borders.has(c.hex)) continue;
    borders.add(c.hex);
    out.push({ hex: c.hex, raw: p[`border-${s}-color`], property: `border-${s}-color` });
  }
  if (p['outline-style'] && p['outline-style'] !== 'none' && parseFloat(p['outline-width']) > 0) push(p['outline-color'], 'outline-color');
  if (p['box-shadow'] && p['box-shadow'] !== 'none') for (const m of p['box-shadow'].match(COLOR_TOKEN) ?? []) push(m, 'box-shadow');
  push(p['background-color'], 'background-color', imageBox);
  if (p['background-image']) for (const m of p['background-image'].match(COLOR_TOKEN) ?? []) push(m, 'background-image');
  // R18 : fill et stroke sont de l'interface s'ils suivent la color de la forme (currentColor).
  const own = p['svg-color'] ? normalizeColor(p['svg-color'])?.hex : undefined;
  for (const k of ['fill', 'stroke']) {
    if (!p[k] || p[k] === 'none') continue;
    const c = normalizeColor(p[k]);
    if (c) push(p[k], k, c.hex !== own);
  }
  return out;
}

/**
 * Fond effectif et marqueurs d'incertitude d'un porteur de texte (R11).
 * @param {RenderedRecord[]} records
 * @param {number} index
 * @returns {{ bg: string, opacity: boolean, backgroundImage: boolean }}
 */
export function effectiveBackground(records, index) {
  /** @type {string[]} */
  const layers = [];
  let opaqueFound = false;
  let backgroundImage = false;
  let opacity = false;
  for (let i = index; i >= 0; i = records[i].parent) {
    const r = records[i];
    if (parseFloat(r.opacity) < 1) opacity = true;
    if (opaqueFound) continue;
    if (r.bgImage) backgroundImage = true;
    const c = normalizeColor(r.bg);
    if (c) {
      layers.push(c.hex);
      if (isOpaque(c.hex)) opaqueFound = true;
    }
  }
  let bg = opaqueFound ? /** @type {string} */ (layers.pop()) : '#ffffff';
  for (let i = layers.length - 1; i >= 0; i--) bg = blend(layers[i], bg);
  return { bg, opacity, backgroundImage };
}

/**
 * R1 et R3 : usage d'une couleur peinte, d'après sa propriété. Un fond
 * qui porte un texte plus clair que lui est un plein (tranche 9-10).
 * @param {string} property @param {boolean} plein
 * @returns {'texte' | 'bordure' | 'fond' | 'plein' | 'autre'}
 */
function colorUsage(property, plein) {
  if (property === 'color' || property === 'text-decoration-color') return 'texte';
  if (/^border-(top|right|bottom|left)-color$/.test(property) || property === 'outline-color') return 'bordure';
  if (property === 'background-color') return plein ? 'plein' : 'fond';
  return 'autre';
}

/** R3 : usage d'un espacement, d'après sa famille. */
const SPACING_USAGE = /** @type {const} */ ({ margins: 'marge', paddings: 'retrait', gaps: 'gouttière' });

/**
 * R7 : un rayon au moins égal à la moitié du plus petit côté de l'élément
 * (ou d'au moins 500 px), ou un pourcentage de 50 % ou plus, dessine une pilule.
 * @param {string} key  « 20px » @param {[number, number] | undefined} box
 * @returns {'pilule' | 'rayon'}
 */
function radiusUsage(key, box) {
  const pct = /^(\d+(?:\.\d+)?)%$/.exec(key);
  if (pct) return Number(pct[1]) >= 50 ? 'pilule' : 'rayon';
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(key);
  if (!m) return 'rayon';
  const n = Number(m[1]);
  if (n >= 500) return 'pilule';
  return box && box[0] > 0 && box[1] > 0 && n >= Math.min(box[0], box[1]) / 2 ? 'pilule' : 'rayon';
}

/**
 * Indice du relevé qui fournit le premier fond opaque d'un élément (lui-même ou un ancêtre), ou -1.
 * @param {RenderedRecord[]} records @param {number} index
 */
function opaqueSource(records, index) {
  for (let i = index; i >= 0; i = records[i].parent) {
    const c = normalizeColor(records[i].bg);
    if (c && isOpaque(c.hex)) return i;
  }
  return -1;
}

/**
 * Éléments dont le fond porte un texte plus clair que lui (pleins).
 * Aussi un fond qui porte exactement l'onSolid de son échelle (paire
 * « fond|texte » de `solid`, pas 9 ou 10 de la cible), même si ce texte est plus foncé.
 * @param {RenderedRecord[]} records
 * @param {Set<string>} [solid]  solidPairs(target)
 * @returns {Set<number>}
 */
function pleinSources(records, solid = new Set()) {
  /** @type {Set<number>} */
  const out = new Set();
  records.forEach((rec, i) => {
    // J9 : un texte posé sur une image qui couvre le fond ne fait pas de ce fond un plein.
    if (!rec.retained || !rec.props || !rec.text || rec.pseudo || rec.onImage) return;
    const fg = normalizeColor(rec.props['color'] ?? '');
    if (!fg) return;
    // D109 : le fond que le texte touche, quand le relevé le donne ; un texte non mesurable ne fait pas de plein.
    if (rec.touche && 'non' in rec.touche) return;
    const s = rec.touche && 'source' in rec.touche ? rec.touche.source : opaqueSource(records, i);
    if (s < 0) return;
    const bg = normalizeColor(records[s].bg)?.hex;
    if (!bg || !isOpaque(bg)) return;
    const text = isOpaque(fg.hex) ? fg.hex : blend(fg.hex, bg);
    if (relativeLuminance(text) > relativeLuminance(bg) || solid.has(`${bg}|${text}`)) out.add(s);
  });
  return out;
}

/**
 * Agrégateur incrémental : une page à la fois, pour pouvoir tracer les
 * contextes nouveaux tant que la page est ouverte.
 */
/** @param {{ solid?: Set<string> }} [o]  solid : paires plein de la cible */
export function createRenderedAggregator({ solid = new Set() } = {}) {
  /** @type {Record<string, ReturnType<typeof createCollector>>} */
  const fam = Object.fromEntries(RENDERED_FAMILIES.map((f) => [f, createCollector()]));
  /** @type {Record<string, number>} */
  const v1FontSizes = {};
  /** @type {Map<string, any>} */
  const pairs = new Map();
  /** @type {Record<string, { elements: number, pseudoElements: number, excluded: number, textBearing: number, iframes: number }>} */
  const byPage = {};
  const roles = new Set();
  let unmeasuredContrast = 0;
  /** Textes non mesurables par raison : dégradé, image, transparence (D109). @type {Record<string, number>} */
  const unmeasuredReasons = {};
  /** Rang de la page en cours (ordre des adresses). */
  let pageNo = -1;
  /**
   * Occurrences par valeur et par usage (R3), hors marges auto (R7),
   * et paires de contraste rattachées aux lignes (R2, R8, R9).
   * @type {Record<string, Map<string, Map<string, UsageEntry>>>}
   */
  const usageFam = { colors: new Map(), spacing: new Map(), radii: new Map() };
  /** P3 : paires contrôlées de toutes les pages. @type {any[]} */
  const proximity = [];
  /** Messages non reliés à leur champ par aria-describedby. @type {Map<string, { message: string, field: string, n: number, pages: string[] }>} */
  const messages = new Map();
  /** @type {Map<string, { text: string, bg: string, bgUsage: string, threshold: number, n: number }>} */
  const usagePairs = new Map();
  /** @type {Map<string, { border: string, bg: string, bgUsage: string, threshold: number, n: number }>} */
  const borderPairs = new Map();
  /** Bordures hors champ contre leur fond (3:1), pour J1 seulement. @type {Map<string, { border: string, bg: string, bgUsage: string, threshold: number, n: number }>} */
  const edgePairs = new Map();
  /** Liens sans soulignement dans du texte courant. @type {Map<string, { color: string, neighbor: string, ratio: number, n: number, selectors: string[], pages: Record<string, number> }>} */
  const proseLinks = new Map();
  /**
   * @param {string} family @param {string} value @param {string} usage @param {RenderedRecord} rec
   * @param {string} page @param {string} property
   * @param {{ content?: boolean, field?: boolean, index?: number, scope?: string, relation?: MarginRelation, etat?: string }} [o]
   */
  const addUsage = (family, value, usage, rec, page, property, { content = false, field = false, index = -1, scope = /** @type {string | undefined} */ (undefined), relation = /** @type {any} */ (undefined), etat = /** @type {string | undefined} */ (undefined) } = {}) => {
    const byValue = usageFam[family];
    let u = byValue.get(value);
    if (!u) byValue.set(value, (u = new Map()));
    // Une entrée par usage et par relation (marges).
    const slot = scope ? `${usage}|${scope}` : usage;
    let e = u.get(slot);
    if (!e) u.set(slot, (e = { count: 0, content: 0, field: 0, properties: new Set(), selectors: [], pages: {}, ...(scope ? { usage, scope } : {}) }));
    e.count++;
    if (content) e.content++;
    else touch(e, rec, pageNo, index);
    if (field) e.field++;
    // M4 : occurrences portées par un vrai état (role="alert", aria-invalid, message relié).
    if (rec.state && !content) e.states = (e.states ?? 0) + 1;
    // D19 : occurrences vues à un état forcé (survol, focus, actif), par état.
    if (etat) {
      e.enEtat = (e.enEtat ?? 0) + 1;
      const parEtat = /** @type {Record<string, number>} */ ((e.etats ??= {}));
      parEtat[etat] = (parEtat[etat] ?? 0) + 1;
    }
    e.properties.add(property);
    const sel = rec.selector ?? '';
    if (e.selectors.length < 4 && !e.selectors.includes(sel)) e.selectors.push(sel);
    e.pages[page] = (e.pages[page] ?? 0) + 1;
    // Rôles de l'élément et de son voisin (« champ>message »), et signal de la relation.
    if (relation) {
      const roles = /** @type {Record<string, number>} */ ((e.relations ??= {}));
      const rk = `${relation.role ?? ''}>${relation.neighborRole ?? ''}`;
      roles[rk] = (roles[rk] ?? 0) + 1;
      const signals = /** @type {Record<string, number>} */ ((e.signals ??= {}));
      const sk = relation.detail ?? relation.signal ?? (relation.scope === 'inconnue' ? 'aucun voisin' : 'aucun lien');
      signals[sk] = (signals[sk] ?? 0) + 1;
    }
  };
  /** R14 : par couleur de texte (avant fusion), occurrences sur fond sombre et leurs fonds. */
  /** @type {Record<string, { onDark: number, backgrounds: Record<string, number> }>} */
  const darkByText = {};

  /**
   * @param {PageCollection} pc
   * @returns {{ family: string, value: string, context: Context }[]} contextes créés par cette page
   */
  function addPage(pc) {
    const page = pc.url;
    pageNo++;
    derniere = { pc, plein: pleinSources(pc.records, solid) };
    const stats = (byPage[page] = { elements: 0, pseudoElements: 0, excluded: pc.excluded, textBearing: 0, iframes: pc.iframes });
    // P3 : paires contrôlées, marges converties en clés de valeur.
    for (const x of pc.proximity ?? []) {
      /** @param {any} sp */
      const keyed = (sp) => ({ ...sp, parts: sp.parts.map((/** @type {string} */ m) => lengthKey(m, 16).key) });
      proximity.push({ page, elements: x.elements, ...(x.roles ? { roles: x.roles, facing: x.facing, toward: x.toward } : {}), in: keyed(x.in), out: keyed(x.out) });
    }
    // Messages non reliés à leur champ, une entrée par message et champ.
    for (const m of pc.messages ?? []) {
      const k = `${m.message}|${m.field}`;
      const x = messages.get(k) ?? { message: m.message, field: m.field, n: 0, pages: [] };
      x.n++;
      if (!x.pages.includes(page)) x.pages.push(page);
      messages.set(k, x);
    }
    if (pc.thirdParty) {
      third.elements += pc.thirdParty.elements;
      for (const [sel, n] of Object.entries(pc.thirdParty.selectors)) third.selectors[sel] = (third.selectors[sel] ?? 0) + n;
      for (const sel of pc.thirdParty.invalid) third.invalid.add(sel);
    }
    /** @type {{ family: string, value: string, context: Context }[]} */
    const created = [];
    const plein = /** @type {{ plein: Set<number> }} */ (derniere).plein;
    // R1 : fond de page porté par html ou body (hors relevé de l'audit, mais rangé et simulé).
    pc.records.forEach((rec, index) => {
      if (rec.retained || (rec.parent !== -1 && rec.parent !== 0)) return;
      const c = normalizeColor(rec.bg);
      if (!c || !isOpaque(c.hex)) return;
      const root = { ...rec, selector: rec.parent === -1 ? 'html' : 'body', tag: rec.parent === -1 ? 'html' : 'body' };
      addUsage('colors', c.hex, plein.has(index) ? 'plein' : 'fond', root, page, 'background-color', { index });
    });
    pc.records.forEach((rec, index) => {
      if (!rec.retained || !rec.props) return;
      const p = rec.props;
      if (rec.pseudo) stats.pseudoElements++;
      else {
        stats.elements++;
        roles.add(rec.role);
      }
      /** @param {string} f @param {{ key: string, normalizable: boolean }} k @param {string} raw @param {string} property @param {boolean} [content] */
      const add = (f, k, raw, property, content = false) => {
        const c = fam[f].add(k, raw, property, rec, page, index, content, pageNo);
        if (c) created.push({ family: f, value: k.key, context: c });
      };
      if (rec.proseLink && !rec.pseudo) {
        const fg = normalizeColor(p['color'] ?? '');
        const nb = normalizeColor(rec.proseLink.neighbor);
        if (fg && nb && isOpaque(fg.hex) && isOpaque(nb.hex)) {
          const k = `${fg.hex}|${nb.hex}`;
          const l = proseLinks.get(k) ?? { color: fg.hex, neighbor: nb.hex, ratio: Math.round(contrastRatio(fg.hex, nb.hex) * 10000) / 10000, n: 0, selectors: [], pages: {} };
          l.n++;
          if (l.selectors.length < MAX_SELECTORS && !l.selectors.includes(rec.selector ?? '')) l.selectors.push(rec.selector ?? '');
          l.pages[page] = (l.pages[page] ?? 0) + 1;
          proseLinks.set(k, l);
        }
      }
      for (const c of paintedColors(p, !!rec.text, { imageBox: !!rec.imageBox })) {
        add('colors', { key: c.hex, normalizable: true }, c.raw, c.property, !!c.content);
        if (rec.pseudo) continue;
        const usage = colorUsage(c.property, plein.has(index));
        const field = usage === 'bordure' && rec.role === 'champ';
        addUsage('colors', c.hex, usage, rec, page, c.property, { content: !!c.content, field, index });
        if (usage === 'bordure' && !c.content && isOpaque(c.hex)) {
          // R9 : bordure de champ contre le fond qui l'entoure (3:1). J1 : les autres
          // bordures, à part (edgePairs), pour griser un candidat sans changer R9.
          const eff = effectiveBackground(pc.records, rec.parent);
          const src = opaqueSource(pc.records, rec.parent);
          const bgUsage = plein.has(src) ? 'plein' : 'fond';
          const k = `${c.hex}|${eff.bg}|${bgUsage}`;
          const into = field ? borderPairs : edgePairs;
          const bp = into.get(k) ?? { border: c.hex, bg: eff.bg, bgUsage, threshold: 3, n: 0 };
          bp.n++;
          into.set(k, bp);
        }
      }

      if (rec.text) {
        stats.textBearing++;
        add('fontFamilies', fontFamilyKey(p['font-family']), p['font-family'], 'font-family');
        const fs = lengthKey(p['font-size'], 16);
        add('fontSizes', fs, p['font-size'], 'font-size');
        const v1 = `${Math.round(parseFloat(p['font-size']))}px`;
        v1FontSizes[v1] = (v1FontSizes[v1] ?? 0) + 1;
        add('fontWeights', fontWeightKey(p['font-weight']), p['font-weight'], 'font-weight');
        if (p['line-height'] !== 'normal') add('lineHeights', lineHeightKey(p['line-height'], 16), p['line-height'], 'line-height');
        if (p['letter-spacing'] !== 'normal')
          add('letterSpacings', lengthKey(p['letter-spacing'], 16), p['letter-spacing'], 'letter-spacing');
        addContrast(pc, index, page, plein);
      }
      // R3 bis : un ::placeholder n'a que sa typographie et son fond.
      if (rec.textOnly) return;

      for (const s of SIDES) {
        const m = p[`margin-${s}`];
        if (m && m !== '0px') {
          const k = lengthKey(m, 16);
          add('margins', k, m, `margin-${s}`);
          if (!rec.pseudo && !rec.autoMargins?.includes(s)) addUsage('spacing', k.key, SPACING_USAGE.margins, rec, page, `margin-${s}`, { index, scope: rec.margins?.[s]?.scope, relation: rec.margins?.[s] });
        }
        const pd = p[`padding-${s}`];
        if (pd && pd !== '0px') {
          const k = lengthKey(pd, 16);
          add('paddings', k, pd, `padding-${s}`);
          if (!rec.pseudo) addUsage('spacing', k.key, SPACING_USAGE.paddings, rec, page, `padding-${s}`, { index });
        }
      }
      if (/\b(flex|grid)\b/.test(p['display'] ?? '')) {
        for (const g of ['row-gap', 'column-gap'])
          if (p[g] && p[g] !== 'normal') {
            const k = lengthKey(p[g], 16);
            add('gaps', k, p[g], g);
            if (!rec.pseudo) addUsage('spacing', k.key, SPACING_USAGE.gaps, rec, page, g, { index });
          }
      }
      for (const s of SIDES) {
        const w = p[`border-${s}-width`];
        const st = p[`border-${s}-style`];
        if (st === 'none' || !(parseFloat(w) > 0)) continue;
        add('borderWidths', lengthKey(w, 16), w, `border-${s}-width`);
      }
      for (const c of CORNERS) {
        const r = p[`border-${c}-radius`];
        if (!r || r === '0px') continue;
        const parts = splitSpaces(r).map((x) => lengthKey(x, 16));
        add('radii', { key: parts.map((x) => x.key).join(' '), normalizable: parts.every((x) => x.normalizable) }, r, `border-${c}-radius`);
        if (!rec.pseudo) addUsage('radii', parts[0].key, radiusUsage(parts[0].key, rec.box), rec, page, `border-${c}-radius`, { index });
      }
      if (p['box-shadow'] && p['box-shadow'] !== 'none') add('shadows', shadowKey(p['box-shadow'], 16), p['box-shadow'], 'box-shadow');
      if (p['opacity'] && p['opacity'] !== '1') add('opacities', opacityKey(p['opacity']), p['opacity'], 'opacity');

      // R7 : chaque élément de liste, courbe seulement si sa durée est > 0.
      const td = splitCommas(p['transition-duration'] ?? '');
      const tt = splitCommas(p['transition-timing-function'] ?? '');
      td.forEach((d, i) => {
        const ms = toMs(d);
        if (!(ms.ms && ms.ms > 0)) return;
        add('durations', { key: ms.key, normalizable: ms.normalizable }, d, 'transition-duration');
        const t = tt[i % (tt.length || 1)];
        if (t) add('timingFunctions', timingKey(t), t, 'transition-timing-function');
      });
      const an = splitCommas(p['animation-name'] ?? '');
      const ad = splitCommas(p['animation-duration'] ?? '');
      const at = splitCommas(p['animation-timing-function'] ?? '');
      an.forEach((name, i) => {
        if (name === 'none') return;
        const d = ad[i % (ad.length || 1)];
        const ms = toMs(d ?? '');
        if (!(ms.ms && ms.ms > 0)) return;
        add('durations', { key: ms.key, normalizable: ms.normalizable }, d, 'animation-duration');
        const t = at[i % (at.length || 1)];
        if (t) add('timingFunctions', timingKey(t), t, 'animation-timing-function');
      });
    });
    return created;
  }

  /** R15 : couleurs qui n'apparaissent qu'à un état forcé, par couleur puis par (état, propriété, rôle). */
  /** @type {Map<string, { count: number, ctx: Map<string, { state: string, property: string, role: string, count: number, selectors: string[] }> }>} */
  const stateColors = new Map();
  /** Page versée en dernier, à laquelle addStates rattache ses échantillons. @type {{ pc: PageCollection, plein: Set<number> } | null} */
  let derniere = null;
  const stateStats = { sampled: 0, capped: false, candidates: 0 };
  /** R17 : éléments tiers écartés. */
  const third = { elements: 0, selectors: /** @type {Record<string, number>} */ ({}), invalid: /** @type {Set<string>} */ (new Set()) };

  /**
   * Couleurs peintes par un élément testé et par ses pseudo-éléments (R15 bis).
   * @param {import('../browser/states.js').StateSnapshot} snap
   * @param {boolean} text
   * @param {string} selector
   */
  const snapshotColors = (snap, text, selector) => {
    const out = paintedColors(snap.el, text).map((c) => ({ hex: c.hex, property: c.property, selector }));
    for (const [name, p] of Object.entries(snap.pseudo ?? {})) {
      for (const c of paintedColors(p.props, p.text)) {
        const hex = withOpacity(c.hex, p.opacity);
        if (hex) out.push({ hex, property: c.property, selector: selector + name });
      }
    }
    return out;
  };

  /**
   * @param {import('../browser/states.js').StateCollection} sc
   */
  function addStates(sc) {
    stateStats.sampled += sc.samples.length;
    stateStats.candidates += sc.candidates;
    if (sc.capped) stateStats.capped = true;
    for (const smp of sc.samples) {
      const rest = new Set(snapshotColors(smp.rest, smp.text, smp.selector).map((c) => c.hex));
      for (const [state, snap] of Object.entries(smp.states)) {
        /** @type {Set<string>} */
        const seen = new Set();
        for (const c of snapshotColors(snap, smp.text, smp.selector)) {
          const k = `${c.hex}\n${c.property}`;
          if (rest.has(c.hex) || seen.has(k)) continue;
          seen.add(k);
          let v = stateColors.get(c.hex);
          if (!v) stateColors.set(c.hex, (v = { count: 0, ctx: new Map() }));
          v.count++;
          // D19 : une couleur d'état entre dans la table si le site l'a écrite. Les
          // échantillons d'état ne sont pas tracés : l'anneau de focus du navigateur est reconnu par repli, un contour
          // outline-style auto (D19) ; il reste dans « États non lus ».
          const navigateur = c.property === 'outline-color' && snap.el?.['outline-style'] === 'auto';
          const ck = `${state}\n${c.property}\n${smp.role}`;
          let x = v.ctx.get(ck);
          if (!x) v.ctx.set(ck, (x = { state, property: c.property, role: smp.role, count: 0, selectors: [], ...(navigateur ? { navigateur: true } : {}) }));
          const rec = derniere?.pc.records[smp.index];
          if (!navigateur && rec && derniere) {
            // Un fond sous un texte plus clair, à cet état, est un plein (même règle qu'au relevé, pleinSources).
            const fg = c.property === 'background-color' && smp.text ? normalizeColor(snap.el?.color ?? '') : null;
            const plein = !!fg && relativeLuminance(isOpaque(fg.hex) ? fg.hex : blend(fg.hex, c.hex)) > relativeLuminance(c.hex);
            addUsage('colors', c.hex, colorUsage(c.property, plein || (derniere.plein.has(smp.index) && c.property === 'background-color')), rec, derniere.pc.url, c.property, { index: smp.index, etat: state });
          }
          x.count++;
          if (x.selectors.length < MAX_SELECTORS && !x.selectors.includes(c.selector)) x.selectors.push(c.selector);
        }
      }
    }
  }

  /**
   * @param {PageCollection} pc
   * @param {number} index
   * @param {string} page
   * @param {Set<number>} plein  éléments dont le fond est un plein
   */
  function addContrast(pc, index, page, plein) {
    const rec = pc.records[index];
    const p = /** @type {Record<string, string>} */ (rec.props);
    const fg = normalizeColor(p['color']);
    if (!fg) {
      unmeasuredContrast++;
      return;
    }
    // D109 : le fond que le texte touche, lu sous sa première ligne ; un dégradé, une image, un voile : pas de paire,
    // jamais une couleur inventée. Sans lui (un pseudo-élément, un relevé d'avant), les parents, comme avant.
    const lu = rec.touche;
    if (lu && 'non' in lu) {
      unmeasuredContrast++;
      unmeasuredReasons[lu.non] = (unmeasuredReasons[lu.non] ?? 0) + 1;
      return;
    }
    const t = lu && 'bg' in lu ? lu : undefined;
    const parParents = effectiveBackground(pc.records, index);
    const touche = t ? normalizeColor(t.bg)?.hex : undefined;
    const eff = touche ? { bg: touche, opacity: parParents.opacity, backgroundImage: false } : parParents;
    const source = t ? t.source : opaqueSource(pc.records, index);
    const text = isOpaque(fg.hex) ? fg.hex : blend(fg.hex, eff.bg);
    const ratio = contrastRatio(text, eff.bg);
    const onWhite = isOpaque(fg.hex) ? fg.hex : blend(fg.hex, '#ffffff');
    if (ratio > contrastRatio(onWhite, '#ffffff')) {
      const d = (darkByText[fg.hex] ??= { onDark: 0, backgrounds: {} });
      d.onDark++;
      d.backgrounds[eff.bg] = (d.backgrounds[eff.bg] ?? 0) + 1;
    }
    const large = isLargeText(parseFloat(p['font-size']), parseFloat(p['font-weight']));
    // R11 ter : une icône se juge au seuil des éléments graphiques (3:1), sans niveau AAA.
    const lv = rec.icon ? { AA: ratio >= 3, AAA: true } : wcagLevels(ratio, large);
    // J9 : texte sur image : pas de paire contre le fond recouvert (la mesure reste « à vérifier »).
    if (isOpaque(fg.hex) && !rec.pseudo && !rec.onImage) {
      // Paire rattachée aux lignes texte et fond (R2, R8, R9).
      const bgUsage = plein.has(source) ? 'plein' : 'fond';
      const threshold = rec.icon || large ? 3 : 4.5;
      const uk = `${text}|${eff.bg}|${bgUsage}|${threshold}`;
      const up = usagePairs.get(uk) ?? { text, bg: eff.bg, bgUsage, threshold, n: 0 };
      up.n++;
      usagePairs.set(uk, up);
    }
    const key = `${text}|${eff.bg}`;
    let pair = pairs.get(key);
    if (!pair) {
      pair = {
        text,
        bg: eff.bg,
        ratio: Math.round(ratio * 10000) / 10000,
        n: 0,
        nIcon: 0,
        nLarge: 0,
        belowAA: 0,
        belowAAA: 0,
        uncertain: { value: 0, reasons: /** @type {Record<string, number>} */ ({ opacity: 0, backgroundImage: 0, overlap: 0 }) },
        selectors: [],
        roles: {},
        pages: {},
      };
      pairs.set(key, pair);
    }
    pair.n++;
    if (rec.icon) pair.nIcon++;
    else if (large) pair.nLarge++;
    if (!lv.AA) pair.belowAA++;
    if (!lv.AAA) pair.belowAAA++;
    // Un fond touché n'a plus le doute d'un élément posé hors de la lignée (R11 bis) : la pile l'a lu.
    const overlap = !!rec.overlap && !touche;
    if (eff.opacity || eff.backgroundImage || overlap || rec.onImage) {
      pair.uncertain.value++;
      if (eff.opacity) pair.uncertain.reasons.opacity++;
      if (eff.backgroundImage) pair.uncertain.reasons.backgroundImage++;
      if (overlap) pair.uncertain.reasons.overlap++;
      // J9 : motif ajouté seulement quand il sert (forme des paires inchangée sinon).
      if (rec.onImage) pair.uncertain.reasons.image = (pair.uncertain.reasons.image ?? 0) + 1;
    }
    if (pair.selectors.length < MAX_SELECTORS && !pair.selectors.includes(rec.selector)) pair.selectors.push(rec.selector);
    const role = rec.role ?? 'texte';
    pair.roles[role] = (pair.roles[role] ?? 0) + 1;
    pair.pages[page] = (pair.pages[page] ?? 0) + 1;
  }

  function result() {
    const families = Object.fromEntries(RENDERED_FAMILIES.map((f) => [f, fam[f].result()]));
    const colorCounts = Object.entries(families.colors.values).map(([hex, v]) => ({ hex, n: v.count }));
    const opaque = colorCounts.filter((c) => isOpaque(c.hex));
    const pageStats = Object.values(byPage);
    /** @param {'elements'|'pseudoElements'|'excluded'|'textBearing'} k */
    const sum = (k) => pageStats.reduce((t, s) => t + s[k], 0);
    const pairList = [...pairs.values()]
      .map((p) => ({ ...p, flag: p.uncertain.value > 0 ? '[V]' : null }))
      .sort((a, b) => a.ratio - b.ratio || b.n - a.n);
    return {
      elements: sum('elements'),
      pseudoElements: sum('pseudoElements'),
      excluded: sum('excluded'),
      textBearing: sum('textBearing'),
      roles: [...roles].sort(),
      byPage,
      families: {
        ...families,
        colors: {
          ...families.colors,
          opaque: opaque.length,
          translucent: colorCounts.length - opaque.length,
          groupsDE2: cluster(colorCounts, 2),
          groupsDE5: cluster(colorCounts, 5),
          groupsCompleteDE2: clusterComplete(colorCounts, 2),
          groupsCompleteDE5: clusterComplete(colorCounts, 5),
          // R18 : mêmes groupes sur les seules occurrences d'interface.
          groupsInterfaceDE5: clusterComplete(
            Object.entries(families.colors.values)
              .map(([hex, v]) => ({ hex, n: v.count - v.content }))
              .filter((c) => c.n > 0),
            5,
          ),
        },
        fontSizes: { ...families.fontSizes, v1Keys: v1FontSizes },
      },
      textGreys: textGreys(families.colors.values, darkByText),
      thirdParty: {
        elements: third.elements,
        selectors: Object.fromEntries(Object.entries(third.selectors).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 40)),
        invalid: [...third.invalid],
      },
      states: {
        ...stateStats,
        colors: Object.fromEntries(
          [...stateColors.entries()]
            .sort((a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1))
            .map(([hex, v]) => [
              hex,
              { count: v.count, newToRender: !(hex in families.colors.values), contexts: [...v.ctx.values()].sort((a, b) => b.count - a.count) },
            ]),
        ),
        onlyInStates: [...stateColors.keys()].filter((hex) => !(hex in families.colors.values)).sort(),
      },
      usages: {
        ...Object.fromEntries(
          Object.entries(usageFam).map(([f, byValue]) => [
            f,
            Object.fromEntries(
              [...byValue.entries()].map(([value, u]) => [
                value,
                Object.fromEntries([...u.entries()].map(([usage, { _els, ...e }]) => [usage, { ...e, elements: _els?.size ?? 0, properties: [...e.properties] }])),
              ]),
            ),
          ]),
        ),
        pairs: [...usagePairs.values()],
        borderPairs: [...borderPairs.values()],
        edgePairs: [...edgePairs.values()],
        links: [...proseLinks.values()],
        proximity,
        messages: [...messages.values()],
      },
      contrast: {
        pairs: pairList,
        occurrences: pairList.reduce((t, p) => t + p.n, 0),
        unmeasured: unmeasuredContrast,
        ...(Object.keys(unmeasuredReasons).length ? { unmeasuredReasons } : {}),
      },
    };
  }

  return { addPage, addStates, result };
}
