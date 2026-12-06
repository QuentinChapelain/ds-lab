// @ts-check
/**
 * Les rôles d'office (D112) : ce qui attend un rôle sur les pages d'une partie, chose par chose, avec sa source. Sans
 * navigateur : lu dans le relevé des composants (ses éléments, ses pièces) et dans deux données de la couche commune,
 * la table des composants (`tokens/commun/roles-des-composants.json`) et les règles hors composant
 * (`tokens/commun/roles-hors-composant.json`). L'outil n'appelle aucune IA.
 *   - Une chose est un emploi avec ses paramètres, jamais une valeur seule : la paire texte sur fond, le style d'un
 *     texte, le fond et la bordure d'une pièce, un aplat, une bordure. Hors composant, l'endroit en fait partie.
 *   - Deux couleurs à moins de ΔE 5 comptent pour une : la première venue représente les autres.
 *   - Quatre sources : « composant » et « règle », attribuées d'office ; « proposé », un rôle probable à confirmer ;
 *     « à toi », rien à proposer.
 *   - Une pièce prend la partie de son composant par la lecture que la table lui donne : la variante d'un bouton par sa
 *     forme (plein, contour, nu), la partie d'une carte par son texte, un lien par sa teinte ou son menu.
 *   - Une chose est comptée sur la première page où elle paraît, dans l'ordre de la mesure.
 *   - Le gabarit : un élément présent une fois sur chaque page, au même chemin avec le même texte (au moins deux pages) ;
 *     une chose dont tous les éléments en sont est comptée une fois, à part, hors des pages.
 *   - « Change l'aspect », pour ce qui est attribué d'office, seulement ce qui se voit : une couleur au-delà de ΔE 5 de la
 *     valeur du rôle dans la marque, ou un style à deux pas de taille ou plus ; un pas seul, ou la graisse seule, rien.
 *     Sans marque saisie : « non mesuré », dit tel quel.
 *   - Pour la revue par rôle (D113) : chaque chose a sa clé (stable d'une mesure à l'autre : l'emploi et ses paramètres),
 *     son nom en mots d'usage, son groupe (ce qui se tranche ensemble), son ordre dans la page (celui du DOM) et ses
 *     boîtes ; chaque page, sa capture entière.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio, deltaE, toLab } from '../lib/color.js';
import { comptee, gabarit, occurrence } from '../composants/pieces.js';
import { appliquerClassement } from '../composants/classement.js';
import { COMMUN } from '../tokens/resolver.js';
import { flattenTokens, loadRoles, resolveRoles, resoudreAlias } from '../tokens/roles.js';
import { nomDeCouleur } from './choix.js';

/** @typedef {'composant' | 'règle' | 'proposé' | 'à toi'} Source */
/**
 * @typedef {{ fond?: string, texte?: string, bordure?: string, style?: string, source: 'composant' | 'proposé', raison: string }} Partie
 * @typedef {{ nom: string, types: string[], fiche?: string, lecture: 'bouton' | 'carte' | 'champ' | 'lien' | 'simple', parties: Record<string, Partie> }} ComposantDeTable
 * @typedef {{ composants: Record<string, ComposantDeTable> }} Table
 * @typedef {{ seuils: Record<string, { valeur: number, statut: string, raison: string }>, regles: { id: string, regle: string, roles: string[] }[] }} Regles
 * @typedef {Omit<import('../browser/elements.js').ElementBrut, 'piece' | 'racine' | 'bloc'> & { page: number, piece: string | null, racine: string | null, bloc: string | null }} Element
 *   un élément du relevé, ses pièces dites par leur identifiant
 *
 * @typedef {object} Chose
 * @property {'paire' | 'style' | 'fond' | 'bordure' | 'aplat'} genre
 * @property {string} emploi
 * @property {string} endroit           hors composant, partie de la clé ; pour une pièce, le premier vu
 * @property {string | null} composant
 * @property {string | null} partie
 * @property {Record<string, string | number | null>} parametres
 * @property {Source} source
 * @property {string | null} role
 * @property {string | null} regle
 * @property {string} raison
 * @property {string} page              la première page où elle paraît, par son nom
 * @property {number} premiere          son rang dans les pages de la mesure : deux pages peuvent avoir le même nom
 * @property {string[]} pages
 * @property {number} fois
 * @property {string} exemple
 * @property {string} [voisin]          pour un fond ou un contour sans texte à lui, le premier texte posé dans sa boîte (D116)
 * @property {boolean} gabarit           tous ses éléments sont du gabarit : comptée une fois, hors des pages
 * @property {Aspect | null} aspect     d'office seulement ; null pour une chose proposée ou à toi
 * @property {string} cle               l'emploi et ses paramètres : la même chose d'une mesure à l'autre (D113)
 * @property {string} nom               en mots d'usage : l'endroit ou le composant, son texte, ce qu'on décide
 * @property {string} groupe            ce qui se tranche ensemble : un composant, un texte et son style, les aplats
 * @property {number} ordre             le rang de son premier élément dans le relevé : l'ordre du DOM de sa page
 * @property {number[]} rangs           les pages où elle paraît, par leur rang
 * @property {Boite[]} boites           où elle est, page par page, au plus BOITES
 *
 * @typedef {{ page: number, x: number, y: number, l: number, h: number }} Boite  page : son rang dans la mesure
 * @typedef {{ page: number, chemin: string, extrait: string }} ElementDeChose  un élément qui porte une chose : sa page, par
 *   son rang, son chemin depuis le body et son texte
 *
 * @typedef {{ mesure: true, change: boolean, ecart: string } | { mesure: false, raison: string }} Aspect
 * @typedef {{ couleurs: Map<string, string>, tailles: Map<string, number>, pas: number[] }} Marque  les valeurs des rôles
 *   d'une marque : couleur de chaque rôle, taille de chaque style de texte, et ses pas de taille, croissants
 * @typedef {{ choses: number, composant: number, regle: number, propose: number, aToi: number }} Compte
 *
 * @typedef {Compte & { rang: number, nom: string, adresse: string, nonLus: number, consentement?: number, capture: import('../composants/constat.js').CaptureDePage | null }} PageDeRoles
 *   rang : dans les pages de la mesure ; capture : la page entière (D113), null pour une mesure d'avant ; consentement :
 *   les éléments d'une fenêtre de consentement aux cookies, laissés de côté (D116)
 * @typedef {{ releves: boolean, gabarit: Compte, pages: PageDeRoles[], choses: Chose[] }} Roles
 */

/** Le nom de chaque composant de la table, en mots d'usage. @returns {Map<string, string>} */
export const nomsDesComposants = () => new Map(Object.entries(lireTable().composants).map(([k, c]) => [k, c.nom]));

/** La table des composants, donnée de la couche commune. @returns {Table} */
const lireTable = () => JSON.parse(readFileSync(join(COMMUN, 'roles-des-composants.json'), 'utf8'));
/** Les règles hors composant, donnée de la couche commune. @returns {Regles} */
const lireRegles = () => JSON.parse(readFileSync(join(COMMUN, 'roles-hors-composant.json'), 'utf8'));

const BLANC = '#ffffff';
/** Les boîtes gardées par chose : de quoi la repérer, sans alourdir roles.json. */
const BOITES = 40;
/** Le groupe des aplats et des textes posés dessus. */
const GROUPE_DES_APLATS = 'Aplats et leurs textes';
/** Le nom d'un endroit, en mots d'usage. */
export const ENDROITS = /** @type {Record<string, string>} */ ({ 'en-tête': 'En-tête', navigation: 'Menu', contenu: 'Contenu', 'à côté': 'Colonne à côté', pied: 'Pied de page', page: 'Page' });
/** Ce qu'on décide d'une chose, en mots d'usage. */
const GENRES = /** @type {Record<string, string>} */ ({ fond: 'fond', aplat: 'fond', bordure: 'contour', paire: 'texte sur fond', style: 'style du texte' });
const APPOINT = new Set(['small', 'time', 'figcaption', 'caption']);

/** @param {string} a @param {string} b */
const dE = (a, b) => deltaE(toLab(a), toLab(b));
/** @param {string} h */
const chroma = (h) => Math.hypot(toLab(h)[1], toLab(h)[2]);
/** @param {string} h */
const clarte = (h) => toLab(h)[0];
/** @param {string | null | undefined} h @returns {h is string} */
const hex = (h) => typeof h === 'string' && /^#[0-9a-f]{6}$/.test(h);

/**
 * Les choses à décider d'un relevé, et leur compte par page. Un relevé d'avant n'a pas d'éléments : rien n'est relevé.
 * @param {import('../composants/constat.js').ReleveFichier} releve
 * @param {{ classement?: import('../composants/classement.js').Classement, table?: Table, regles?: Regles, marque?: Marque | null, elements?: Map<string, ElementDeChose[]> }} [opts]
 *   marque : les valeurs des rôles de la marque saisie ; sans elle, « change l'aspect » n'est pas mesuré ; elements :
 *   reçoit, par clé de chose, chaque élément qui la porte, pour qui écrit la feuille des rôles
 * @returns {Roles}
 */
export function rolesDuReleve(releve, { classement, table = lireTable(), regles = lireRegles(), marque = null, elements } = {}) {
  if (!Array.isArray(releve.elements)) return { releves: false, gabarit: compte([]), pages: [], choses: [] };
  const S = Object.fromEntries(Object.entries(regles.seuils).map(([k, v]) => [k, v.valeur]));
  const texteRegle = new Map(regles.regles.map((g) => [g.id, g.regle]));
  const sansTeinte = (/** @type {string} */ h) => chroma(h) < S.sansTeinte;

  // Le type de chaque pièce comptée, classement compris ; une pièce fondue prend celui de la pièce qui la contient.
  const occ = appliquerClassement(releve.lignes.filter((l) => l.sorte !== 'bloc' && comptee(l)).map(occurrence), classement);
  const typeParId = new Map(occ.map((o) => [o.id, o.type]));
  const ligneParId = new Map(releve.lignes.map((l) => [l.id, l]));
  /** @type {Map<string, string>} */
  const composantDuType = new Map();
  for (const [nom, c] of Object.entries(table.composants)) for (const t of c.types) composantDuType.set(t, nom);
  /** @param {string | null} id */
  const pieceDe = (id) => {
    if (!id) return null;
    let x = id;
    if (!typeParId.has(x)) {
      const dans = ligneParId.get(x)?.affichage;
      if (dans?.etat !== 'fondue' || !typeParId.has(String(dans.dans))) return null;
      x = String(dans.dans);
    }
    const nom = composantDuType.get(String(typeParId.get(x)));
    return nom ? { id: x, nom, c: table.composants[nom] } : null;
  };

  // Les couleurs presque identiques comptent pour une : la première venue, dans l'ordre des pages.
  /** @type {string[]} */
  const reps = [];
  /** @param {string | null} h */
  const grp = (h) => {
    if (!hex(h)) return h;
    const r = reps.find((x) => dE(x, h) < 5);
    if (r) return r;
    reps.push(h);
    return h;
  };

  const vues = releve.pages.map((p, i) => ({ ...p, i })).filter((p) => !p.erreur);
  // Le gabarit : un élément présent une fois sur chaque page vue, au même chemin, avec le même texte.
  const lus = releve.elements.map((e, k) => ({ id: String(k), page: e.page, e })).filter((x) => !releve.pages[x.page]?.erreur);
  const duGabarit = gabarit(lus, vues.length, (x) => JSON.stringify([x.e.chemin, x.e.extrait]));
  /** @type {Map<Element, boolean>} */
  const estGabarit = new Map(lus.map((x) => [x.e, duGabarit.has(x.id)]));
  /** @type {Map<string, Chose>} */
  const choses = new Map();
  /** @type {Map<number, number>} */
  const nonLus = new Map();
  /** Les éléments d'une fenêtre de consentement, par page. @type {Map<number, number>} */
  const consentement = new Map();
  /** @type {Map<Element, number>} */
  const ordreDe = new Map(releve.elements.map((e, k) => [e, k]));
  // Les aplats et leur boîte : un texte dans la boîte d'un aplat de sa couleur se tranche avec lui (D113).
  const aplatsVus = releve.elements.filter((e) => e.fond && e.boite && !e.consentement && dE(e.fond.couleur, e.fond.sous) >= 5);
  /** Le premier texte posé dans la boîte d'un élément, pour nommer un fond ou un contour sans texte à lui (D116). @param {Element} e */
  const texteDedans = (e) => {
    const b = e.boite;
    if (!b) return '';
    const x = releve.elements.find((t) => t !== e && t.page === e.page && t.extrait && t.boite && t.boite.x >= b.x && t.boite.y >= b.y && t.boite.x + t.boite.l <= b.x + b.l && t.boite.y + t.boite.h <= b.y + b.h);
    return x?.extrait ?? '';
  };
  /** @param {Element} e @param {string} fond */
  const surUnAplat = (e, fond) =>
    !!e.boite &&
    aplatsVus.some((a) => {
      const b = /** @type {NonNullable<Element['boite']>} */ (a.boite);
      const x = /** @type {NonNullable<Element['boite']>} */ (e.boite);
      return a !== e && a.page === e.page && dE(/** @type {NonNullable<Element['fond']>} */ (a.fond).couleur, fond) < 5 && x.x >= b.x && x.y >= b.y && x.x + x.l <= b.x + b.l && x.y + x.h <= b.y + b.h;
    });
  /** Les clés des textes posés sur un aplat. @type {Set<string>} */
  const surAplat = new Set();
  /**
   * @param {Element} e @param {unknown[]} cle
   * @param {Omit<Chose, 'page' | 'premiere' | 'pages' | 'fois' | 'exemple' | 'voisin' | 'gabarit' | 'aspect' | 'cle' | 'nom' | 'groupe' | 'ordre' | 'rangs' | 'boites'>} c
   */
  const poser = (e, cle, c) => {
    const k = JSON.stringify(cle);
    elements?.set(k, [...(elements.get(k) ?? []), { page: e.page, chemin: e.chemin, extrait: e.extrait }]);
    if (c.genre === 'paire' && !c.composant && hex(String(c.parametres.fond)) && surUnAplat(e, String(c.parametres.fond))) surAplat.add(k);
    const nom = releve.pages[e.page]?.nom ?? '';
    const boite = e.boite ? [{ page: e.page, ...e.boite }] : [];
    const deja = choses.get(k);
    if (deja) {
      deja.fois++;
      deja.gabarit &&= estGabarit.get(e) === true;
      if (!deja.pages.includes(nom)) deja.pages.push(nom);
      if (!deja.rangs.includes(e.page)) deja.rangs.push(e.page);
      if (deja.boites.length < BOITES) deja.boites.push(...boite);
      if (!deja.exemple && e.extrait) deja.exemple = e.extrait;
      return;
    }
    const voisin = !e.extrait && (c.genre === 'aplat' || c.genre === 'fond' || c.genre === 'bordure') ? texteDedans(e) : '';
    choses.set(k, { ...c, page: nom, premiere: e.page, pages: [nom], fois: 1, exemple: e.extrait, voisin, gabarit: estGabarit.get(e) === true, aspect: null, cle: k, nom: '', groupe: '', ordre: ordreDe.get(e) ?? 0, rangs: [e.page], boites: boite });
  };
  /** @param {Partie | undefined} p @param {'fond' | 'texte' | 'bordure' | 'style'} champ */
  const deLaTable = (p, champ) =>
    p?.[champ] ? { source: /** @type {Source} */ (p.source), role: /** @type {string} */ (p[champ]), regle: null, raison: p.raison } : { source: /** @type {Source} */ ('à toi'), role: null, regle: null, raison: 'le composant n’a pas cette partie : tu choisis son rôle, ou elle garde sa valeur d’aujourd’hui, hors du système' };
  /**
   * @param {{ id: string, role: string } | null} r
   * @param {string} [sans]  la raison sans règle, ce que le choix change ; par défaut, pour une couleur
   */
  const parRegle = (r, sans = 'aucune règle ne tranche : une couleur teintée peut dire la marque, une action ou un statut, et ton choix le dira sur chaque page') =>
    r ? { source: /** @type {Source} */ ('règle'), role: r.role, regle: r.id, raison: String(texteRegle.get(r.id)) } : { source: /** @type {Source} */ ('à toi'), role: null, regle: null, raison: sans };

  // Les racines des pièces : leur fond et leur bordure disent la forme.
  /** @type {Map<string, Element>} */
  const racines = new Map();
  for (const e of releve.elements) if (e.racine) racines.set(e.racine, e);

  /**
   * La partie d'une pièce pour sa racine, pour la couleur de son texte, pour son style.
   * @param {{ id: string, c: ComposantDeTable }} p @param {Element} e
   * @returns {{ racine: string | null, texte: string | null, style: string | null }}
   */
  const partiesDe = (p, e) => {
    const r = racines.get(p.id);
    const fond = r?.fond?.couleur ?? null;
    const sous = r?.fond?.sous ?? BLANC;
    switch (p.c.lecture) {
      case 'bouton': {
        const v = fond && dE(fond, sous) >= 5 ? 'plein' : fond || r?.bordure ? 'contour' : 'nu';
        return { racine: v, texte: v, style: 'libellé' };
      }
      case 'carte': {
        const surface = fond && dE(fond, BLANC) >= 5 ? 'surface colorée' : 'surface';
        const t = e.texte;
        if (!t) return { racine: surface, texte: null, style: null };
        // Un texte sur un aplat intérieur (un badge, une date) : le composant n'a pas cette partie.
        if (hex(t.fond) && dE(t.fond, fond ?? sous) >= 5) return { racine: surface, texte: null, style: null };
        const partie = e.titre || t.graisse >= 600 ? 'titre' : t.taille <= 14 ? 'appoint' : 'texte';
        return { racine: surface, texte: partie, style: partie };
      }
      case 'champ':
        return { racine: 'champ', texte: 'champ', style: 'saisie' };
      case 'lien': {
        const t = e.texte;
        const partie = e.endroit === 'navigation' ? 'menu' : t && !sansTeinte(t.couleur) ? 'teinté' : 'sans teinte';
        return { racine: null, texte: partie, style: null };
      }
      default:
        return { racine: 'surface', texte: 'texte', style: 'texte' };
    }
  };

  for (const e of releve.elements) {
    if (releve.pages[e.page]?.erreur) continue;
    // Une fenêtre de consentement aux cookies, posée par un tiers, n'est pas à revoir (D116) : comptée, pas relevée.
    if (e.consentement) {
      consentement.set(e.page, (consentement.get(e.page) ?? 0) + 1);
      continue;
    }
    const p = pieceDe(e.piece);
    const t = e.texte;
    if (p) {
      const parties = partiesDe(p, e);
      const emploi = (/** @type {string | null} */ partie) => `${p.nom}, ${partie ?? 'hors de ses parties'}`;
      const base = { endroit: e.endroit, composant: p.nom };
      if (e.racine === p.id) {
        const partie = parties.racine;
        const pt = partie ? p.c.parties[partie] : undefined;
        if (e.fond) poser(e, ['fond', p.nom, partie, grp(e.fond.couleur)], { ...base, genre: 'fond', emploi: emploi(partie), partie, parametres: { couleur: grp(e.fond.couleur) }, ...deLaTable(pt, 'fond') });
        if (e.bordure) poser(e, ['bordure', p.nom, partie, grp(e.bordure.couleur)], { ...base, genre: 'bordure', emploi: emploi(partie), partie, parametres: { couleur: grp(e.bordure.couleur), cotes: e.bordure.cotes }, ...deLaTable(pt, 'bordure') });
      } else {
        // Un aplat ou une bordure à l'intérieur d'une pièce : le composant n'a pas cette partie.
        if (e.fond && dE(e.fond.couleur, e.fond.sous) >= 5) poser(e, ['fond', p.nom, null, grp(e.fond.couleur)], { ...base, genre: 'fond', emploi: emploi(null), partie: null, parametres: { couleur: grp(e.fond.couleur) }, ...deLaTable(undefined, 'fond') });
        if (e.bordure) poser(e, ['bordure', p.nom, null, grp(e.bordure.couleur)], { ...base, genre: 'bordure', emploi: emploi(null), partie: null, parametres: { couleur: grp(e.bordure.couleur), cotes: e.bordure.cotes }, ...deLaTable(undefined, 'bordure') });
      }
      if (t) {
        if (t.fond === null) nonLus.set(e.page, (nonLus.get(e.page) ?? 0) + 1);
        else {
          const partie = parties.texte;
          const [fg, bg] = [grp(t.couleur), grp(t.fond)];
          poser(e, ['paire', p.nom, partie, fg, bg], { ...base, genre: 'paire', emploi: emploi(partie), partie, parametres: { texte: fg, fond: bg }, ...deLaTable(partie ? p.c.parties[partie] : undefined, 'texte') });
        }
        // Le style : celui de sa partie ; un lien garde celui du texte voisin, aucun style à lui.
        const partie = parties.texte === null ? null : parties.style;
        if (p.c.lecture !== 'lien' && (partie === null || p.c.parties[partie]?.style)) {
          const parametres = { taille: t.taille, graisse: t.graisse, interligne: t.interligne, police: t.police };
          poser(e, ['style', p.nom, partie, ...Object.values(parametres)], { ...base, genre: 'style', emploi: emploi(partie), partie, parametres, ...deLaTable(partie ? p.c.parties[partie] : undefined, 'style') });
        }
      }
      continue;
    }

    // Hors composant : l'emploi et l'endroit font la clé ; une règle tranche, ou rien.
    const base = { endroit: e.endroit, composant: null, partie: null };
    if (t) {
      const emploi = e.titre ? `titre ${e.titre}` : ['label', 'legend'].includes(e.balise) ? 'libellé' : APPOINT.has(e.balise) ? 'texte d’appoint' : ['th', 'dt'].includes(e.balise) ? 'en-tête de tableau ou terme' : 'texte';
      if (t.fond === null) nonLus.set(e.page, (nonLus.get(e.page) ?? 0) + 1);
      else {
        const [fg, bg] = [grp(t.couleur), grp(t.fond)];
        /** @type {{ id: string, role: string } | null} */
        let r = null;
        if (hex(t.fond) && sansTeinte(t.fond) && sansTeinte(t.couleur)) {
          const c = contrastRatio(t.couleur, t.fond);
          if (clarte(t.fond) >= S.clair) r = c >= S.texteFort ? { id: 'RG5', role: 'text.default' } : c >= S.texteLisible ? { id: 'RG5', role: 'text.secondary' } : null;
          else if (clarte(t.fond) <= S.fonce && clarte(t.couleur) >= S.texteClair && c >= S.texteLisible) r = { id: 'RG6', role: 'text.on-inverse' };
        }
        poser(e, ['paire', emploi, e.endroit, fg, bg], { ...base, genre: 'paire', emploi, parametres: { texte: fg, fond: bg }, ...parRegle(r) });
      }
      const n = /^titre (\d)$/.exec(emploi);
      const style =
        n ? (Number(n[1]) <= 4 ? { id: 'RG1', role: `typography.heading.${n[1]}` } : null)
        : emploi === 'libellé' ? { id: 'RG3', role: 'typography.label' }
        : emploi === 'texte d’appoint' ? { id: 'RG4', role: 'typography.supporting-text' }
        : emploi === 'texte' ? { id: 'RG2', role: t.taille >= S.corpsLarge ? 'typography.body.large' : t.taille >= S.corpsMoyen ? 'typography.body.medium' : t.taille >= S.corpsPetit ? 'typography.body.small' : 'typography.supporting-text' }
        : null;
      const parametres = { taille: t.taille, graisse: t.graisse, interligne: t.interligne, police: t.police };
      poser(e, ['style', emploi, e.endroit, ...Object.values(parametres)], { ...base, genre: 'style', emploi, parametres, ...parRegle(style, 'aucune règle ne tranche : tu choisis le style, et il vaudra pour chaque texte de cet emploi') });
    }
    if (e.fond && dE(e.fond.couleur, e.fond.sous) >= 5) {
      const c = e.fond.couleur;
      const r = sansTeinte(c) ? (clarte(c) >= S.clair ? { id: 'RG7', role: 'background.subtle' } : clarte(c) <= S.fonce ? { id: 'RG7', role: 'background.inverse' } : null) : null;
      poser(e, ['aplat', e.endroit, grp(c)], { ...base, genre: 'aplat', emploi: 'aplat', parametres: { couleur: grp(c) }, ...parRegle(r) });
    }
    if (e.bordure) {
      const emploi = e.bordure.cotes <= 2 ? 'séparateur' : 'contour';
      const r = sansTeinte(e.bordure.couleur) ? { id: 'RG8', role: e.bordure.cotes <= 2 ? 'border.subtle' : 'border.default' } : null;
      poser(e, ['bordure', emploi, e.endroit, grp(e.bordure.couleur)], { ...base, genre: 'bordure', emploi, parametres: { couleur: grp(e.bordure.couleur), cotes: e.bordure.cotes }, ...parRegle(r) });
    }
  }

  const toutes = [...choses.values()];
  for (const c of toutes) {
    if (c.source === 'composant' || c.source === 'règle') c.aspect = aspectDe(c, marque);
    Object.assign(c, dite(c, c.composant ? table.composants[c.composant]?.nom ?? c.composant : null));
    // Un texte posé sur un aplat se tranche avec les aplats : un fond avec son texte (D113).
    if (surAplat.has(c.cle)) c.groupe = GROUPE_DES_APLATS;
  }
  // Deux choses d'une même étape ne portent pas le même nom (D116) : la couleur, puis un rang, les départagent.
  /** @type {Map<string, Chose[]>} */
  const homonymes = new Map();
  for (const c of toutes) {
    const k = `${c.gabarit ? 'gabarit' : c.premiere}|${c.nom}`;
    homonymes.set(k, [...(homonymes.get(k) ?? []), c]);
  }
  for (const l of homonymes.values()) {
    if (l.length < 2) continue;
    for (const c of l) {
      const h = c.genre === 'paire' ? c.parametres.texte : c.parametres.couleur;
      if (hex(String(h))) c.nom = `${c.nom} ${nomDeCouleur(String(h))}`;
    }
    const vus = new Map();
    for (const c of l) {
      const n = (vus.get(c.nom) ?? 0) + 1;
      vus.set(c.nom, n);
      if (n > 1) c.nom = `${c.nom} (${n})`;
    }
  }
  const pages = vues.map((v) => ({ rang: v.i, nom: v.nom, adresse: v.adresse, ...compte(toutes.filter((c) => c.premiere === v.i && !c.gabarit)), nonLus: nonLus.get(v.i) ?? 0, consentement: consentement.get(v.i) ?? 0, capture: v.capture ?? null }));
  return { releves: true, gabarit: compte(toutes.filter((c) => c.gabarit)), pages, choses: toutes };
}

/**
 * Le nom d'une chose en mots d'usage, et son groupe (D113) : « Bouton « Commander », fond », « Pied de page, fond ». Sans
 * texte à elle, l'endroit ou le composant et ce qu'on décide ; la page de la revue la repère.
 * @param {Chose} c @param {string | null} composant  le nom du composant en mots d'usage
 * @returns {{ nom: string, groupe: string }}
 */
function dite(c, composant) {
  const e = c.exemple.trim();
  const x = e.length > 30 ? `${e.slice(0, 29)}…` : e;
  const texte = x ? ` « ${x} »` : '';
  const endroit = ENDROITS[c.endroit] ?? c.endroit;
  const v = (c.voisin ?? '').trim();
  const dessus = v ? ` « ${v.length > 30 ? `${v.slice(0, 29)}…` : v} »` : '';
  if (composant) return { nom: `${composant}${texte}, ${GENRES[c.genre]}${!texte && dessus ? ` sous${dessus}` : ''}`, groupe: composant };
  if (c.genre === 'aplat') return { nom: `${endroit}, ${GENRES.aplat}${dessus ? ` sous${dessus}` : ''}`, groupe: GROUPE_DES_APLATS };
  if (c.genre === 'bordure') return { nom: `${endroit}, ${c.emploi}${dessus ? ` autour de${dessus}` : ''}`, groupe: 'Bordures' };
  return { nom: `${endroit}, ${c.emploi}${texte}, ${GENRES[c.genre]}`, groupe: `${endroit}, ${c.emploi}` };
}

/** Le compte de choses, par source. @param {Chose[]} l @returns {Compte} */
function compte(l) {
  const de = (/** @type {Source} */ s) => l.filter((c) => c.source === s).length;
  return { choses: l.length, composant: de('composant'), regle: de('règle'), propose: de('proposé'), aToi: de('à toi') };
}

/**
 * Ce qu'un rôle d'office change à l'aspect d'une chose, s'il se voit : une couleur au-delà de ΔE 5, ou deux pas de taille.
 * @param {Chose} c @param {Marque | null} marque
 * @returns {Aspect}
 */
function aspectDe(c, marque) {
  if (!marque) return { mesure: false, raison: 'non mesuré, aucune marque saisie' };
  const sansValeur = { mesure: /** @type {const} */ (false), raison: 'non mesuré, le rôle n’a pas de valeur dans la marque' };
  if (c.genre === 'style') {
    const t = marque.tailles.get(String(c.role));
    const taille = Number(c.parametres.taille);
    if (t === undefined || !marque.pas.length) return sansValeur;
    const pas = (/** @type {number} */ px) => marque.pas.reduce((b, x, i) => (Math.abs(x - px) < Math.abs(marque.pas[b] - px) ? i : b), 0);
    return { mesure: true, change: Math.abs(pas(taille) - pas(t)) >= 2, ecart: `${taille} → ${t} px` };
  }
  const v = marque.couleurs.get(String(c.role));
  const p = String(c.genre === 'paire' ? c.parametres.texte : c.parametres.couleur);
  if (!v) return sansValeur;
  if (!hex(p)) return { mesure: false, raison: 'non mesuré, la couleur n’a pas été lue' };
  const e = Math.round(dE(p, v) * 10) / 10;
  return { mesure: true, change: e > 5, ecart: `${p} → ${v}, ΔE ${e}` };
}

/**
 * Les valeurs des rôles d'une marque écrite (son resolver), en clair et en large : la couleur de chaque rôle, la taille
 * de chaque style de texte, ses pas de taille.
 * @param {string} dossier le dossier de la marque, qui porte son resolver
 * @returns {Marque}
 */
export function valeursDeMarque(dossier) {
  const set = loadRoles(dossier);
  const couleurs = new Map([...resolveRoles(set.semantique, set.primitives, set.marque)].map(([k, v]) => [k, v.hex]));
  /** @type {Map<string, any>} */
  const tout = new Map();
  for (const f of [set.primitives, set.marque, set.semantique]) for (const [k, v] of flattenTokens(f)) tout.set(k, v);
  /** @param {any} v @param {string} depuis */
  const px = (v, depuis) => {
    const { valeur } = resoudreAlias(tout, v, { depuis, chaine: [depuis] });
    return valeur?.unit === 'rem' ? valeur.value * 16 : valeur?.unit === 'px' ? valeur.value : null;
  };
  /** @type {Map<string, number>} */
  const tailles = new Map();
  for (const [k, v] of tout) {
    if (!k.startsWith('typography.') || k.endsWith('.$root') || !v.$value?.fontSize) continue;
    const t = px(v.$value.fontSize, k);
    if (t !== null) tailles.set(k, t);
  }
  const pas = [...new Set([...tout].filter(([k, v]) => k.startsWith('font-size.') && v.$value).map(([k, v]) => px(v.$value, k)).filter((x) => x !== null))].sort((a, b) => /** @type {number} */ (a) - /** @type {number} */ (b));
  return { couleurs, tailles, pas: /** @type {number[]} */ (pas) };
}

/** @param {number} n @param {string} un @param {string} plusieurs */
const accord = (n, un, plusieurs) => `${n} ${n < 2 ? un : plusieurs}`;

/**
 * Les rôles en une phrase, pour les faits du chat : le gabarit, puis chaque page dans l'ordre, puis ce qui change l'aspect ;
 * sans guillemets, comme tous les faits.
 * @param {Roles | null} r
 */
export function phraseDesRoles(r) {
  if (!r?.releves) return 'non relevés : partie mesurée avant ; à la demande de l’humain, mesurer de nouveau ses pages';
  const dit = (/** @type {Compte} */ c) => `${c.composant + c.regle} d’office (${c.composant} par composant, ${c.regle} par règle), ${accord(c.propose, 'proposée', 'proposées')}, ${c.aToi} à toi`;
  const office = r.choses.filter((c) => c.aspect);
  const mesurees = office.filter((c) => c.aspect?.mesure);
  const sansMarque = office.some((c) => c.aspect?.mesure === false && c.aspect.raison.endsWith('aucune marque saisie'));
  const aspect = !mesurees.length && sansMarque
    ? 'change l’aspect : non mesuré, aucune marque saisie'
    : `change l’aspect : ${mesurees.filter((c) => c.aspect?.mesure && c.aspect.change).length} sur ${accord(mesurees.length, 'mesurée', 'mesurées')}`;
  return [...(r.gabarit.choses ? [`gabarit, une fois : ${dit(r.gabarit)}`] : []), ...r.pages.map((p, i) => `page ${i + 1}, ${p.nom} : ${dit(p)}`), aspect].join(' ; ');
}
