// @ts-check
/**
 * Relevé des pièces d'interface d'une page chargée, au repos (D46). Trois temps, dans le même chargement :
 *   1. l'arbre d'accessibilité du navigateur, par le protocole DevTools (Accessibility.getFullAXTree) : pour chaque
 *      nœud d'un rôle relevé, son rôle calculé, son nom calculé et s'il est focalisable, posés sur l'élément du DOM ;
 *   2. la suite de la touche Tab depuis le haut de la page, jusqu'au retour sur un élément déjà atteint ou sur le body,
 *      au plus une fois par élément focalisable, plus une ;
 *   3. le relevé, exécuté dans la page (`releverDansLaPage`, sérialisée : elle ne dépend de rien d'extérieur) : les
 *      éléments d'un rôle relevé, les pièces sans rôle d'une signature qui donne un type, et les blocs (une classe et
 *      une surface visible) hors de toute pièce.
 * Les éléments à capturer restent dans la page (`window.__dsCibles`), avec leur empreinte (`window.__dsEmpreintes`) :
 * `capturer` les photographie à la demande, et retrouve par son chemin un élément que la page a remplacé (D104).
 * Rien n'est écrit dans le site : les marques posées le sont dans le navigateur de l'outil.
 */
import { PNG } from 'pngjs';
import { normalizeColor } from '../lib/color.js';

/** Rôles calculés relevés (noms de l'arbre d'accessibilité de Chromium). */
const ROLES = ['button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'switch', 'tab', 'menu', 'menubar', 'dialog', 'alertdialog'];

/**
 * @typedef {{ selecteur: string, nom: string, type?: string, boite?: string, framework: string }} Piece
 *   une signature d'une table, avec le nom de son framework ; boite : l'élément intérieur qui porte le cadre visible de la
 *   pièce, mesuré à sa place (D47)
 * @typedef {{ hauteur: number, rayons: number[], bordures: number[], marges: number[], taille: number, graisse: number, fond?: string, texte?: string }} Mesures
 *   marges : marge intérieure, haut, droite, bas, gauche ; rayons : haut-gauche, haut-droite, bas-droite, bas-gauche ;
 *   fond : la couleur de fond, normalisée (`#rrggbb`, ou `#rrggbbaa` semi-transparente), « aucun » ou « image » ;
 *   texte : la couleur du premier texte visible, normalisée, ou « aucun » (D111). Absents d'un relevé d'avant
 * @typedef {object} Releve
 * @property {'role' | 'type' | 'bloc'} sorte    élément d'un rôle relevé, pièce sans rôle d'une signature, ou bloc
 * @property {number} index                    rang dans le relevé de la page, et dans window.__dsCibles
 * @property {string} [role]                   rôle calculé
 * @property {string} [nom]                    nom calculé
 * @property {boolean} [texte]                 texte visible (hors glyphe d'icône)
 * @property {boolean} [clavier]               atteint au clavier : suite de Tab, ou membre focalisable d'un groupe atteint
 * @property {[number, number]} [zone]         zone de clic : la plus grande boîte, l'élément ou son label
 * @property {{ nom: string, type?: string, framework: string } | null} [piece]  signature trouvée
 * @property {string} balise
 * @property {string[]} classes                classes de la pièce (racine de la signature, sinon l'élément)
 * @property {Mesures} mesures                 mesures de la pièce, ou de sa boîte intérieure si la signature en nomme une
 * @property {string} chemin                   chemin depuis le body, balise, première classe et rang parmi ses pareils
 * @property {string} selecteur                sélecteur court
 * @property {string} endroit                  repère de la page et titre qui précède
 * @property {string} extrait                  HTML de la pièce, enfants repliés, 200 caractères au plus
 * @property {number[]} [ancetres]             bloc : rangs des blocs qui le contiennent
 * @property {Affichage} [affichage]           pièce : ce que le navigateur en montre (D109) ; absent d'un relevé d'avant
 * @property {{ texte: boolean, icone: boolean, menu: boolean, dansLeTexte: boolean, carte: boolean, surface: boolean }} [structure]
 *   bouton ou lien : sa structure (D109) ; texte vu hors des icônes, icône, ouvre un menu, dans une phrase, carte, surface propre
 * @property {{ conteneur: string, voisins: string[] }} [voisinage]
 *   bouton ou lien : ce qui l'entoure (D110), pour qui le classe ; le plus proche ancêtre qui contient un autre bouton ou
 *   lien, dit par sa balise, sa première classe, son rôle et son nom (`nav.pagination aria-label="Pages"`), et les noms
 *   des autres boutons et liens qu'il contient, dans l'ordre de la page
 *
 * @typedef {object} Affichage
 * @property {'vue' | 'a-confirmer' | 'non-affichee' | 'ecartee' | 'fondue'} etat
 * @property {string} [motif]                  sauf vue
 * @property {number} [points]                 points sur cinq où la pièce est donnée en premier
 * @property {number | string} [dans]          fondue : le rang de la pièce qui la contient dans la page, puis son identifiant
 */

/**
 * Exécutée dans la page : aucune référence extérieure.
 * @param {{ pieces: Piece[], roles: string[] }} arg
 * @returns {Releve[]}
 */
function releverDansLaPage({ pieces, roles }) {
  const w = /** @type {any} */ (window);
  /** @type {Map<Element, { role: string, nom: string, focalisable: boolean }>} */
  const ax = w.__dsAx ?? new Map();
  /** @type {Set<Element>} */
  const tab = w.__dsTabVu ?? new Set();
  const ROLES = new Set(roles);
  /** Les rôles d'une commande : une pièce qu'ils contiennent s'y fond. Un menu ou une fenêtre contient des pièces à elles. */
  const COMMANDES = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'tab']);
  const GROUPES = '[role="tablist"], [role="menu"], [role="menubar"], [role="radiogroup"], [role="listbox"], [role="tree"], [role="grid"]';
  const REPERES = /** @type {Record<string, string>} */ ({ HEADER: 'en-tête', NAV: 'navigation', MAIN: 'contenu', FOOTER: 'pied de page', ASIDE: 'à côté' });
  const body = document.body;
  const r2 = (/** @type {number} */ n) => Math.round(n * 100) / 100;
  const px = (/** @type {string} */ v) => r2(parseFloat(v) || 0);
  /** @param {Element} el @param {string} sel */
  const correspond = (el, sel) => {
    try {
      return el.matches(sel);
    } catch {
      return false;
    }
  };
  /** @param {Element} el */
  const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  /** Texte visible, sans les glyphes d'icône (zone à usage privé). @param {Element} el */
  const texteVisible = (el) => {
    const t = el.tagName;
    if (t === 'INPUT') {
      const type = (el.getAttribute('type') ?? '').toLowerCase();
      if (['button', 'submit', 'reset'].includes(type)) return String(/** @type {any} */ (el).value ?? '').trim() !== '';
    }
    const s = String(/** @type {any} */ (el).innerText ?? '').replace(/[-\s]/gu, '').replace(/[\u{f0000}-\u{10ffff}]/gu, '');
    return s !== '';
  };
  /**
   * La couleur du texte qu'on lit (D111) : celle du parent du premier nœud de texte visible de l'élément, même dans un
   * span coloré à part ; sans texte visible (une icône seule, un champ), celle de l'élément.
   * @param {Element} el
   */
  const couleurDuTexte = (el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if ((n.textContent ?? '').trim() && p && p.getClientRects().length && getComputedStyle(p).visibility !== 'hidden') return getComputedStyle(p).color;
    }
    return getComputedStyle(el).color;
  };
  /** @param {Element} el @returns {import('./composants.js').Mesures} */
  const mesures = (el) => {
    const cs = getComputedStyle(el);
    const cotes = ['top', 'right', 'bottom', 'left'];
    const b = el.getBoundingClientRect();
    // Un rayon en pourcentage (50 %) est converti en px depuis la boîte : le plus petit des deux côtés, celui qui se voit.
    const rayon = (/** @type {string} */ v) => (v.trim().endsWith('%') ? r2((parseFloat(v) / 100) * Math.min(b.width, b.height)) : px(v));
    return {
      hauteur: r2(b.height),
      rayons: ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => rayon(cs.getPropertyValue(`border-${c}-radius`))),
      bordures: cotes.map((c) => (/^(none|hidden)$/.test(cs.getPropertyValue(`border-${c}-style`)) ? 0 : px(cs.getPropertyValue(`border-${c}-width`)))),
      marges: cotes.map((c) => px(cs.getPropertyValue(`padding-${c}`))),
      taille: px(cs.fontSize),
      graisse: Number(cs.fontWeight) || 400,
      // Le fond de l'élément lui-même, jamais celui de la page derrière : une image ou un dégradé se dit « image ».
      // Les deux couleurs sont normalisées hors de la page (`couleursNormalisees`).
      fond: cs.backgroundImage !== 'none' ? 'image' : cs.backgroundColor,
      texte: couleurDuTexte(el),
    };
  };
  /** Fond, bordure, ombre ou rayon non nuls. @param {Element} el */
  const surface = (el) => {
    const cs = getComputedStyle(el);
    if (!/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(cs.backgroundColor) || cs.backgroundImage !== 'none') return true;
    if (cs.boxShadow !== 'none') return true;
    for (const c of ['top', 'right', 'bottom', 'left'])
      if (!/^(none|hidden)$/.test(cs.getPropertyValue(`border-${c}-style`)) && parseFloat(cs.getPropertyValue(`border-${c}-width`)) > 0) return true;
    return ['top-left', 'top-right', 'bottom-right', 'bottom-left'].some((c) => parseFloat(cs.getPropertyValue(`border-${c}-radius`)) > 0);
  };
  /** @param {Element} el */
  const court = (el) => {
    const t = el.tagName.toLowerCase();
    if (el.id) return `${t}#${el.id}`;
    const c = [...el.classList].slice(0, 2);
    return c.length ? `${t}.${c.join('.')}` : t;
  };
  /** Depuis le body : balise, première classe, rang parmi les frères de même balise. @param {Element} el */
  const chemin = (el) => {
    /** @type {string[]} */
    const parts = [];
    for (let x = /** @type {Element | null} */ (el); x && x !== body; x = x.parentElement) {
      const p = x.parentElement;
      const rang = p ? [...p.children].filter((c) => c.tagName === x?.tagName).indexOf(x) + 1 : 1;
      const c = x.classList[0];
      parts.unshift(`${x.tagName.toLowerCase()}${c ? `.${c}` : ''}:${rang}`);
    }
    return parts.join('>');
  };
  /** @param {Element} el */
  const selecteur = (el) => {
    let p = el.parentElement;
    while (p && p !== body && !p.id && !p.classList.length) p = p.parentElement;
    return p && p !== body ? `${court(p)} ${court(el)}` : court(el);
  };
  const titres = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(visible);
  /** Repère le plus extérieur, puis le dernier titre qui précède l'élément. @param {Element} el */
  const endroit = (el) => {
    let repere = '';
    for (let x = el.parentElement; x && x !== body; x = x.parentElement) if (REPERES[x.tagName]) repere = REPERES[x.tagName];
    // Un titre qui précède l'élément dans un de ses ancêtres : pas celui d'une carte voisine.
    const avant = titres.filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !h.contains(el) && h.parentElement?.contains(el)).pop();
    const titre = avant ? String(/** @type {any} */ (avant).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    return [repere, titre].filter(Boolean).join(' › ');
  };
  /** Balise ouvrante, texte court ou « … », balise fermante ; 200 caractères au plus. @param {Element} el */
  const extrait = (el) => {
    const nu = /** @type {Element} */ (el.cloneNode(false)).outerHTML;
    const fin = `</${el.tagName.toLowerCase()}>`;
    const ouvre = nu.endsWith(fin) ? nu.slice(0, -fin.length) : nu;
    const vide = /^(input|img|br|hr|meta|link|source|area|col|embed|wbr)$/i.test(el.tagName);
    const texte = String(/** @type {any} */ (el).innerText ?? '').replace(/\s+/g, ' ').trim();
    const dedans = vide ? '' : el.children.length ? '…' : texte.length > 40 ? `${texte.slice(0, 40)}…` : texte;
    const s = vide ? ouvre : `${ouvre}${dedans}${fin}`;
    return s.length > 200 ? `${s.slice(0, 199)}…` : s;
  };
  /** @param {Element} el */
  const typee = (el) => pieces.find((p) => p.type && correspond(el, p.selecteur));

  const transparent = (/** @type {string} */ c) => /^(transparent|rgba\(.*,\s*0\))$/.test(c.trim());
  /** Ce qui se voit d'un élément lui-même : fond, image de fond, ombre, bordure. @param {Element} x */
  const sePeint = (x) => {
    const cs = getComputedStyle(x);
    if (!transparent(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none') return true;
    return ['top', 'right', 'bottom', 'left'].some(
      (c) => !/^(none|hidden)$/.test(cs.getPropertyValue(`border-${c}-style`)) && parseFloat(cs.getPropertyValue(`border-${c}-width`)) > 0 && !transparent(cs.getPropertyValue(`border-${c}-color`)),
    );
  };

  // La structure d'un bouton ou d'un lien (D109) : texte, icône, menu, dans une phrase, carte, surface propre.
  /** Une police d'icônes : le mot (« more_vert ») ou le glyphe qu'elle porte est une icône, pas un texte. */
  const POLICE_ICONES = /icon|symbol|awesome|mdi|glyph/i;
  /** Un caractère d'une zone à usage privé : le glyphe d'une police d'icônes. */
  const PRIVE = /[-]|[\u{F0000}-\u{10FFFF}]/u;
  /** @param {Element} x */
  const estIcone = (x) => {
    const t = x.tagName.toLowerCase();
    if (t === 'svg') return true;
    if (t === 'img') {
      const b = x.getBoundingClientRect();
      return b.width <= 48 && b.height <= 48;
    }
    if (POLICE_ICONES.test(getComputedStyle(x).fontFamily) && (x.textContent ?? '').trim()) return true;
    for (const p of ['::before', '::after']) {
      const ps = getComputedStyle(x, p);
      const c = ps.content;
      if (c && c !== 'none' && c !== 'normal' && c !== '""' && (PRIVE.test(c) || POLICE_ICONES.test(ps.fontFamily))) return true;
    }
    return false;
  };
  /** Visible et de plus d'un pixel : un texte caché pour les lecteurs d'écran n'est pas un texte vu. @param {Element} x */
  const vu = (x) => {
    const b = x.getBoundingClientRect();
    return b.width > 1 && b.height > 1 && getComputedStyle(x).visibility !== 'hidden';
  };
  /** Un texte vu, hors des icônes. @param {Element} el */
  const texteHorsIcones = (el) => {
    if (el.tagName === 'INPUT') return texteVisible(el);
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || !(n.textContent ?? '').replace(/[-\s]/gu, '').replace(new RegExp(PRIVE.source, 'gu'), '')) continue;
      let icone = false;
      for (let x = /** @type {Element | null} */ (p); x && x !== el.parentElement; x = x.parentElement) if (x !== el && estIcone(x)) icone = true;
      if (!icone && vu(p)) return true;
    }
    return false;
  };
  /** Le lien est dans une phrase : son bloc a des lettres hors de tout lien ou bouton. @param {Element} el */
  const dansLeTexte = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display !== 'inline') return false;
    // Des lignes de la hauteur du texte : un lien en ligne qui porte une image haute n'est pas dans une phrase.
    const corps = parseFloat(cs.fontSize) || 16;
    if ([...el.getClientRects(), ...[...el.querySelectorAll('img, svg, picture, video, canvas')].map((m) => m.getBoundingClientRect())].some((r) => r.height > 2 * corps)) return false;
    let b = el.parentElement;
    while (b && b !== body && /^(inline|contents)$/.test(getComputedStyle(b).display)) b = b.parentElement;
    if (!b) return false;
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (/\p{L}/u.test(n.textContent ?? '') && !n.parentElement?.closest('a, button, [role="link"], [role="button"]')) return true;
    return false;
  };
  /** Une carte cliquable : un titre, ou une image de plus de 48 px de côté. @param {Element} el */
  const carte = (el) =>
    !!el.querySelector('h1, h2, h3, h4, h5, h6') ||
    [...el.querySelectorAll('img, picture, video, canvas')].some((m) => {
      const b = m.getBoundingClientRect();
      return b.width > 48 && b.height > 48;
    });
  /** Habillé comme un bouton : un fond, une ombre, ou une bordure sur ses quatre côtés (un soulignement n'en est pas un). @param {Element} el */
  const habille = (el) => {
    const cs = getComputedStyle(el);
    if (!transparent(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none') return true;
    return ['top', 'right', 'bottom', 'left'].every(
      (c) => !/^(none|hidden)$/.test(cs.getPropertyValue(`border-${c}-style`)) && parseFloat(cs.getPropertyValue(`border-${c}-width`)) > 0 && !transparent(cs.getPropertyValue(`border-${c}-color`)),
    );
  };
  /** @param {Element} el @param {string} role */
  const structure = (el, role) => {
    const icone = [el, ...el.querySelectorAll('*')].some((x) => x.getClientRects().length && estIcone(x));
    const haspopup = (el.getAttribute('aria-haspopup') ?? 'false').toLowerCase();
    const c = role === 'link' && carte(el);
    return {
      texte: texteHorsIcones(el),
      icone,
      menu: haspopup !== 'false' && haspopup !== '',
      dansLeTexte: role === 'link' && !c && dansLeTexte(el),
      carte: c,
      surface: habille(el) && el.getBoundingClientRect().height <= 64,
    };
  };

  const tous = [...body.querySelectorAll('*')];
  const aRole = tous.filter((el) => ax.has(el) && ROLES.has(/** @type {any} */ (ax.get(el)).role) && visible(el));

  // Ce qui entoure un bouton ou un lien (D110) : lu dans la page, pour qui le classe ; aucune règle n'en décide.
  const actionnables = aRole.filter((el) => /^(button|link)$/.test(/** @type {any} */ (ax.get(el)).role));
  /** Au plus tant de voisins nommés, chacun en 40 caractères au plus. */
  const VOISINS = 12;
  /** Balise, première classe, rôle et nom d'un conteneur. @param {Element} a */
  const conteneurDit = (a) => {
    const c = a.classList[0];
    const role = a.getAttribute('role');
    const nom = (a.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return `${a.tagName.toLowerCase()}${c ? `.${c}` : ''}${role ? ` role="${role}"` : ''}${nom ? ` aria-label="${nom}"` : ''}`;
  };
  /** @param {Element} el */
  const voisinage = (el) => {
    for (let a = el.parentElement; a && a !== body; a = a.parentElement) {
      const autres = actionnables.filter((x) => x !== el && !x.contains(el) && !el.contains(x) && a.contains(x));
      if (autres.length)
        return { conteneur: conteneurDit(a), voisins: autres.slice(0, VOISINS).map((x) => String(/** @type {any} */ (ax.get(x)).nom ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)) };
    }
    return { conteneur: '', voisins: [] };
  };
  // Limite d'une pièce : le premier ancêtre qui contient un autre élément d'un rôle relevé, ou une pièce sans rôle.
  /** @type {Map<Element, number>} */
  const compte = new Map();
  for (const el of aRole) for (let a = el.parentElement; a && a !== body; a = a.parentElement) compte.set(a, (compte.get(a) ?? 0) + 1);
  /** @type {Releve[]} */
  const out = [];
  /** @type {Element[]} */
  const cibles = [];
  /** @type {Element[]} */
  const racinesDesLignes = [];
  /** @type {Set<Element>} */
  const racines = new Set();
  /** Rang dans le relevé de chaque élément d'un rôle relevé. @type {Map<Element, number>} */
  const rangDe = new Map();
  /** Les pièces à regarder une fois tout mesuré : faire défiler la page avant changerait un en-tête collant. @type {{ index: number, el: Element, cible: Element, cibles: Element[] }[]} */
  const aRegarder = [];
  for (const el of aRole) {
    const chaine = [el];
    for (let a = el.parentElement; a && a !== body && compte.get(a) === 1 && !typee(a); a = a.parentElement) chaine.push(a);
    /** @type {{ piece: Piece, racine: Element } | null} */
    let sig = null;
    for (const [i, x] of chaine.entries()) {
      const p = pieces.find((q) => (i === 0 || !q.type) && correspond(x, q.selecteur));
      if (p) {
        sig = { piece: p, racine: x };
        break;
      }
    }
    const racine = sig ? sig.racine : el;
    racines.add(racine);
    // La boîte intérieure que nomme la signature (le cadre d'un champ) est mesurée à la place de la racine.
    const mesuree = (sig?.piece.boite && racine.querySelector(sig.piece.boite)) || racine;
    const a = /** @type {{ role: string, nom: string, focalisable: boolean }} */ (ax.get(el));
    // Zone de clic : la plus grande boîte, l'élément ou un label qui le contient ou le désigne.
    const boite = el.getBoundingClientRect();
    let zone = /** @type {[number, number]} */ ([r2(boite.width), r2(boite.height)]);
    /** @type {Element | null} */
    let label = null;
    for (const l of [...(/** @type {any} */ (el).labels ?? [])]) {
      const b = l.getBoundingClientRect();
      if (b.width * b.height > zone[0] * zone[1]) {
        zone = [r2(b.width), r2(b.height)];
        label = l;
      }
    }
    let clavier = tab.has(el);
    if (!clavier && a.focalisable) {
      const g = el.closest(GROUPES);
      const nom = el.tagName === 'INPUT' && (el.getAttribute('type') ?? '').toLowerCase() === 'radio' ? el.getAttribute('name') : null;
      const membres = g ? [...tab].filter((t) => g.contains(t)) : nom ? [...tab].filter((t) => t.tagName === 'INPUT' && t.getAttribute('name') === nom && /** @type {any} */ (t).form === /** @type {any} */ (el).form) : [];
      clavier = membres.length > 0;
    }
    out.push({
      sorte: 'role',
      index: out.length,
      role: a.role,
      nom: a.nom,
      texte: texteVisible(el),
      ...(a.role === 'button' || a.role === 'link' ? { structure: structure(el, a.role), voisinage: voisinage(el) } : {}),
      clavier,
      zone,
      piece: sig ? { nom: sig.piece.nom, framework: sig.piece.framework, ...(sig.piece.type ? { type: sig.piece.type } : {}) } : null,
      balise: el.tagName.toLowerCase(),
      classes: [...racine.classList],
      mesures: mesures(mesuree),
      chemin: chemin(el),
      selecteur: selecteur(racine),
      endroit: endroit(el),
      extrait: extrait(racine),
    });
    const cible = label && racine === el && label.contains(el) ? label : racine;
    cibles.push(cible);
    racinesDesLignes.push(racine);
    rangDe.set(el, out.length - 1);
    // Une pièce dans une commande relevée (le champ d'une liste déroulante) se fond dans cette commande (D109).
    let dans = /** @type {number | undefined} */ (undefined);
    for (let a = el.parentElement; a && a !== body; a = a.parentElement)
      if (rangDe.has(a) && COMMANDES.has(/** @type {any} */ (ax.get(a)).role)) {
        dans = rangDe.get(a);
        break;
      }
    if (dans !== undefined) out[out.length - 1].affichage = { etat: 'fondue', dans };
    else aRegarder.push({ index: out.length - 1, el, cible, cibles: [racine, ...(/** @type {any} */ (el).labels ?? [])] });
  }
  // Pièces sans rôle d'une signature qui donne un type, hors d'une pièce d'un rôle relevé.
  /** @param {Element} el */
  const dansRacine = (el) => [...racines].some((r) => r.contains(el));
  /** @type {Set<Element>} */
  const typees = new Set();
  for (const el of tous) {
    if (aRole.includes(el) || !visible(el) || dansRacine(el)) continue;
    const p = typee(el);
    if (!p) continue;
    typees.add(el);
    out.push({
      sorte: 'type',
      index: out.length,
      piece: { nom: p.nom, framework: p.framework, type: /** @type {string} */ (p.type) },
      balise: el.tagName.toLowerCase(),
      classes: [...el.classList],
      mesures: mesures((p.boite && el.querySelector(p.boite)) || el),
      chemin: chemin(el),
      selecteur: selecteur(el),
      endroit: endroit(el),
      extrait: extrait(el),
    });
    cibles.push(el);
    racinesDesLignes.push(el);
    aRegarder.push({ index: out.length - 1, el, cible: el, cibles: [el] });
  }
  // Blocs : une classe et une surface visible, hors de toute pièce ; chacun dit les blocs qui le contiennent.
  /** @param {Element} el */
  const dansPiece = (el) => dansRacine(el) || [...typees].some((t) => t.contains(el));
  /** @type {Map<Element, number>} */
  const blocs = new Map();
  for (const el of tous) {
    if (!el.classList.length || aRole.includes(el) || typees.has(el) || !visible(el) || dansPiece(el) || !surface(el)) continue;
    /** @type {number[]} */
    const ancetres = [];
    for (let a = el.parentElement; a && a !== body; a = a.parentElement) if (blocs.has(a)) ancetres.push(/** @type {number} */ (blocs.get(a)));
    blocs.set(el, out.length);
    out.push({
      sorte: 'bloc',
      index: out.length,
      balise: el.tagName.toLowerCase(),
      classes: [...el.classList],
      mesures: mesures(el),
      chemin: chemin(el),
      selecteur: selecteur(el),
      endroit: endroit(el),
      extrait: extrait(el),
      ancetres,
    });
    cibles.push(el);
    racinesDesLignes.push(el);
  }
  w.__dsCibles = cibles;
  // La racine de chaque ligne, à côté de sa cible : le champ, et non le label qu'on photographie (D112).
  w.__dsRacines = racinesDesLignes;
  // L'empreinte d'un élément : sa balise ouvrante, tout son texte, sa taille ; un élément retrouvé par son chemin n'est
  // photographié que s'il a la même (D104).
  w.__dsEmpreinte = (/** @type {Element} */ el) => {
    const b = el.getBoundingClientRect();
    return JSON.stringify([(/** @type {Element} */ (el.cloneNode(false))).outerHTML, String(/** @type {any} */ (el).innerText ?? '').replace(/\s+/g, ' ').trim(), Math.round(b.width), Math.round(b.height)]);
  };
  w.__dsEmpreintes = cibles.map((el) => w.__dsEmpreinte(el));

  // L'affichage de chaque pièce (D109) : peinte ou non, puis le navigateur la donne-t-il en premier à sa place ? La pièce
  // est amenée dans la fenêtre, puis cinq points : le centre et quatre points au quart de la boîte depuis chaque bord
  // (aux coins exacts, un bouton rond échouerait à tort). Vue à 3 points sur 5 ; couverte par un élément fixe ou collant,
  // ou vue à 1 ou 2 points : à confirmer ; à 0 point : non affichée dans cet état (panneau replié, liste fermée).
  /** Opacité cumulée jusqu'à la racine. @param {Element} el */
  const opacite = (el) => {
    let o = 1;
    for (let x = /** @type {Element | null} */ (el); x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
    return o;
  };
  const PEINTES = /^(input|select|textarea|img|svg|canvas|video|picture|iframe|object|embed)$/i;
  /** Opacité de x jusqu'à la racine d'une pièce, comprise. @param {Element} x @param {Element} racine */
  const opaciteDans = (x, racine) => {
    let o = 1;
    for (let y = /** @type {Element | null} */ (x); y; y = y.parentElement) {
      o *= Number(getComputedStyle(y).opacity);
      if (y === racine) break;
    }
    return o;
  };
  /**
   * La pièce ou un de ses descendants peint quelque chose : un contrôle, une image, une surface, un texte, un glyphe.
   * L'opacité compte jusqu'à la pièce seulement : un ancêtre transparent dit une pièce non affichée, pas vide.
   * @param {Element} el
   */
  const peint = (el) => {
    for (const x of [el, ...el.querySelectorAll('*')]) {
      if (!x.getClientRects().length || getComputedStyle(x).visibility === 'hidden' || opaciteDans(x, el) === 0) continue;
      if (PEINTES.test(x.tagName) || sePeint(x)) return true;
      for (const p of ['::before', '::after']) {
        const c = getComputedStyle(x, p).content;
        if (c && c !== 'none' && c !== 'normal' && c !== '""') return true;
      }
      for (const n of x.childNodes) if (n.nodeType === 3 && (n.textContent ?? '').trim() && !transparent(getComputedStyle(x).color)) return true;
    }
    return false;
  };
  /** L'élément ou un de ses ancêtres est fixe ou collant. @param {Element} el */
  const fixe = (el) => {
    for (let x = /** @type {Element | null} */ (el); x && x !== body; x = x.parentElement) if (/^(fixed|sticky)$/.test(getComputedStyle(x).position)) return true;
    return false;
  };
  for (const { index, el, cible, cibles: pieceEtLibelles } of aRegarder) {
    // Sans boîte au moment de regarder (un panneau que la touche Tab avait ouvert, refermé depuis), ou sous un ancêtre
    // transparent (une infobulle fermée) : une vraie pièce, dans un état où elle ne se voit pas.
    const r0 = cible.getBoundingClientRect();
    if (!cible.getClientRects().length || r0.width === 0 || r0.height === 0 || opacite(cible) === 0 && cible.parentElement && opacite(cible.parentElement) === 0) {
      out[index].affichage = { etat: 'non-affichee', motif: 'non affichée dans cet état', points: 0 };
      continue;
    }
    // Le dessin de la pièce : elle, ses libellés, et son parent quand il ne contient qu'elle (un interrupteur dont la
    // vraie case est invisible, posée sur sa piste).
    const parent = el.parentElement;
    const cs = parent && parent !== body && compte.get(parent) === 1 && !pieceEtLibelles.includes(parent) ? [...pieceEtLibelles, parent] : pieceEtLibelles;
    if (!cs.some(peint)) {
      out[index].affichage = { etat: 'ecartee', motif: 'ne peint rien' };
      continue;
    }
    if (getComputedStyle(el).pointerEvents === 'none') {
      out[index].affichage = { etat: 'a-confirmer', motif: 'ne reçoit pas le pointeur' };
      continue;
    }
    cible.scrollIntoView({ block: 'center', inline: 'center' });
    // Une pièce coupée sur plusieurs lignes (un lien dans une phrase) : le centre de chaque ligne, pas sa boîte entière,
    // qui couvrirait les mots voisins.
    const lignesDeBoite = [...cible.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    const b = cible.getBoundingClientRect();
    const xy =
      lignesDeBoite.length > 1
        ? lignesDeBoite.map((r) => [r.left + r.width / 2, r.top + r.height / 2])
        : [
            [0.5, 0.5],
            [0.25, 0.25],
            [0.75, 0.25],
            [0.25, 0.75],
            [0.75, 0.75],
          ].map(([fx, fy]) => [b.left + b.width * fx, b.top + b.height * fy]);
    const points = xy.map(([x, y]) => document.elementsFromPoint(x, y)[0] ?? null);
    const vus = points.filter((t) => t && cs.some((c) => c === t || c.contains(t))).length;
    const couverte = points.some((t) => t && !cs.some((c) => c === t || c.contains(t) || t.contains(c)) && fixe(t));
    out[index].affichage =
      vus * 5 >= points.length * 3
        ? { etat: 'vue' }
        : couverte
          ? { etat: 'a-confirmer', motif: 'couverte' }
          : vus > 0
            ? { etat: 'a-confirmer', motif: 'en partie visible' }
            : { etat: 'non-affichee', motif: 'non affichée dans cet état' };
    out[index].affichage.points = vus;
  }
  window.scrollTo(0, 0);
  return out;
}

/**
 * Pose sur chaque élément d'un rôle relevé son rôle calculé, son nom et s'il est focalisable (window.__dsAx).
 * Rend le nombre de nœuds focalisables de l'arbre.
 * @param {import('playwright-core').Page} page
 */
async function poserArbre(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('Accessibility.enable');
    await cdp.send('DOM.getDocument', { depth: 0 });
    await page.evaluate(() => {
      /** @type {any} */ (window).__dsAx = new Map();
    });
    const { nodes } = /** @type {any} */ (await cdp.send('Accessibility.getFullAXTree'));
    let focalisables = 0;
    for (const n of nodes) {
      const focalisable = !!n.properties?.find((/** @type {any} */ p) => p.name === 'focusable')?.value?.value;
      if (focalisable) focalisables++;
      if (n.ignored || !n.backendDOMNodeId || !ROLES.includes(n.role?.value)) continue;
      const { object } = /** @type {any} */ (await cdp.send('DOM.resolveNode', { backendNodeId: n.backendDOMNodeId }));
      if (!object?.objectId) continue;
      await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration: 'function (role, nom, focalisable) { window.__dsAx.set(this, { role, nom, focalisable }); }',
        arguments: [{ value: n.role.value }, { value: String(n.name?.value ?? '') }, { value: focalisable }],
      });
    }
    return focalisables;
  } finally {
    await cdp.detach().catch(() => {});
  }
}

/**
 * Suite de la touche Tab depuis le haut de la page (window.__dsTabVu), puis focus rendu et page remise en haut.
 * @param {import('playwright-core').Page} page @param {number} max
 */
async function suiteTab(page, max) {
  await page.evaluate(() => {
    /** @type {any} */ (window).__dsTabVu = new Set();
    /** @type {any} */ (document.activeElement)?.blur?.();
  });
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const fini = await page.evaluate(() => {
      const vu = /** @type {Set<Element>} */ (/** @type {any} */ (window).__dsTabVu);
      const a = document.activeElement;
      if (!a || a === document.body || a === document.documentElement) return vu.size > 0;
      if (vu.has(a)) return true;
      vu.add(a);
      return false;
    });
    if (fini) break;
  }
  // Tab sélectionne le texte d'un champ atteint : la sélection est défaite, sinon elle resterait sur la capture.
  await page.evaluate(() => {
    /** @type {any} */ (document.activeElement)?.blur?.();
    for (const el of /** @type {Set<any>} */ (/** @type {any} */ (window).__dsTabVu)) {
      try {
        el.setSelectionRange?.(0, 0);
      } catch {
        // champ sans sélection de texte (case, bouton) : rien à défaire
      }
    }
    window.getSelection()?.removeAllRanges();
    window.scrollTo(0, 0);
  });
}

/**
 * Relevé d'une page chargée.
 * @param {import('playwright-core').Page} page @param {{ pieces?: Piece[] }} [opts]
 * @returns {Promise<Releve[]>}
 */
export async function releverPieces(page, { pieces = [] } = {}) {
  const focalisables = await poserArbre(page);
  await suiteTab(page, focalisables + 1);
  return couleursNormalisees(await page.evaluate(releverDansLaPage, { pieces, roles: ROLES }));
}

/** Une couleur calculée, normalisée (D111) : transparente, « aucun » ; « image » reste. @param {string | undefined} v */
const normaliser = (v) => (v === 'image' ? 'image' : (normalizeColor(v ?? '')?.hex ?? 'aucun'));

/**
 * Le fond et le texte de chaque ligne, normalisés par `normalizeColor` : la page rend `rgb(…)`, le relevé garde `#rrggbb`.
 * @param {Releve[]} lignes
 */
function couleursNormalisees(lignes) {
  for (const l of lignes) l.mesures = { ...l.mesures, fond: normaliser(l.mesures.fond), texte: normaliser(l.mesures.texte) };
  return lignes;
}

/**
 * Capture de l'élément d'un relevé, par son rang : la pièce, ou le label qui contient l'élément s'il est sa zone de clic.
 * Un élément que la page a remplacé depuis le relevé est retrouvé par son chemin, s'il a la même empreinte (D104) ;
 * sinon, l'erreur dit pourquoi, en mots simples.
 * @param {import('playwright-core').Page} page @param {{ index: number, chemin: string }} ligne
 * @returns {Promise<{ image: Buffer, retrouvee: boolean }>}
 */
export async function capturer(page, { index, chemin }) {
  const etat = await page.evaluate(
    ({ i, chemin }) => {
      const w = /** @type {any} */ (window);
      const el = w.__dsCibles?.[i];
      if (!el) return 'introuvable';
      if (el.isConnected) return (w.__dsCapture = el), 'relevé';
      // Le chemin : « balise.classe:rang » depuis le body ; la classe peut porter « : » ou « . » (rang après le dernier « : »).
      /** @type {Element | undefined} */
      let x = document.body;
      for (const part of chemin.split('>')) {
        const rang = Number(part.slice(part.lastIndexOf(':') + 1));
        const tc = part.slice(0, part.lastIndexOf(':'));
        const point = tc.indexOf('.');
        const [balise, classe] = point < 0 ? [tc, ''] : [tc.slice(0, point), tc.slice(point + 1)];
        x = /** @type {Element[]} */ ([...(x?.children ?? [])]).filter((c) => c.tagName.toLowerCase() === balise)[rang - 1];
        if (!x || (classe && x.classList[0] !== classe)) return 'parti';
      }
      if (w.__dsEmpreinte(x) !== w.__dsEmpreintes[i]) return 'autre';
      w.__dsCapture = x;
      return 'retrouvé';
    },
    { i: index, chemin }
  );
  if (etat === 'introuvable') throw new Error(`élément ${index} du relevé introuvable dans la page`);
  if (etat === 'parti') throw new Error('l’élément a quitté la page après le relevé');
  if (etat === 'autre') throw new Error('à la place de l’élément, un autre élément, depuis le relevé');
  const el = (await page.evaluateHandle(() => /** @type {any} */ (window).__dsCapture)).asElement();
  if (!el) throw new Error(`élément ${index} du relevé introuvable dans la page`);
  // Une pièce coupée sur plusieurs lignes (un lien dans une phrase) : chaque ligne photographiée, puis empilées. La
  // boîte entière prendrait les mots voisins (D109).
  const lignes = await el.evaluate((x) => {
    x.scrollIntoView({ block: 'center', inline: 'nearest' });
    return [...x.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
  });
  if (lignes.length > 1) {
    const images = [];
    for (const clip of lignes) images.push(PNG.sync.read(await page.screenshot({ clip, animations: 'disabled' })));
    const largeur = Math.max(...images.map((i) => i.width));
    const pile = new PNG({ width: largeur, height: images.reduce((s, i) => s + i.height, 0) });
    let y = 0;
    for (const i of images) {
      PNG.bitblt(i, pile, 0, 0, i.width, i.height, 0, y);
      y += i.height;
    }
    return { image: PNG.sync.write(pile), retrouvee: etat === 'retrouvé' };
  }
  return { image: await el.screenshot({ animations: 'disabled' }), retrouvee: etat === 'retrouvé' };
}
