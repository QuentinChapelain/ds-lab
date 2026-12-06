// @ts-check
/**
 * La feuille des rôles (D118) : ce que la revue par rôle écrit pour le développeur, à côté de l'ancien code, sans toucher
 * à aucune de ses feuilles.
 *   - Ce qui s'écrit : chaque chose qui porte un rôle, par l'outil (d'office) ou par l'humain (accepté, choisi, repris
 *     d'une décision prise ailleurs). Gardée hors du système, remise à plus tard ou à décider encore : rien.
 *   - Comment : chaque élément d'une chose est retrouvé sur sa page par son chemin et son texte, et tracé jusqu'à la
 *     déclaration qui lui donne sa valeur (la cascade lue dans le navigateur, héritage compris). La déclaration est
 *     reprise sous le sélecteur de la source, avec la variable du rôle et la valeur d'aujourd'hui en repli, par les
 *     feuilles ajoutées (D37, D38) : mêmes gardes, mêmes armes égales.
 *   - Une règle partagée n'est pas écrite : une déclaration qui donne aussi sa valeur à une chose sans rôle, ou d'un
 *     autre rôle, changerait ce qu'on n'a pas décidé. C'est dit, avec la chose qui la partage.
 *   - Ne s'écrivent pas non plus, et c'est dit : un bloc de style dans la page, un attribut style, une feuille d'une
 *     autre origine, une valeur que le site ne pose pas, un rôle sans valeur dans la marque.
 *   - Une couleur s'écrit par la variable de son rôle ; un style de texte, par sa taille, sa graisse et son interligne,
 *     jamais sa police : elle demande ses fichiers.
 *   - tokens.css porte les seules variables employées, chacune avec sa valeur dans la marque, en clair et en large.
 *   - Les règles pour le développeur (`regles.md`) tiennent à un composant ou à un endroit, jamais à une couleur.
 * L'outil n'appelle aucune IA.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { feuillesAjoutees, MANIFESTE } from '../apply/ajout.js';
import { nouveauContexte } from '../browser/copie.js';
import { lancerChromium } from '../browser/lancement.js';
import { gotoAndSettle } from '../browser/navigate.js';
import { traceElements } from '../browser/trace.js';
import { lireJson } from '../lib/fichiers.js';
import { cssVar } from '../lib/nom-css.js';
import { feuilleCss } from '../tokens/css.js';
import { nomDeMarque } from '../tokens/resolver.js';
import { lireDecisionsRoles, rolesTranches } from './revue.js';
import { ENDROITS, nomsDesComposants, rolesDuReleve, valeursDeMarque } from './roles.js';

/** @typedef {import('./roles.js').Chose} Chose */
/** @typedef {import('./roles.js').Roles} Roles */
/** @typedef {ReturnType<typeof rolesTranches>[number]} Tranche */
/**
 * @typedef {{ cle: string, nom: string, etat: Tranche['etat'], role: string | null, ecrit: 'écrite' | 'en partie' | 'non écrite' | null, causes: string[] }} ChoseEcrite
 *   ecrit : null pour une chose sans rôle ; causes : pourquoi une déclaration n'est pas écrite, et ce qu'il faut faire
 * @typedef {{ empreinte: string, date: string, marque: string, ecrites: number, feuilles: string[], tokens: string | null, choses: ChoseEcrite[] }} Bilan
 * @typedef {{ sorte: string, regle: string | null, ou: string, aFaire: string | null, emplois: string[] }} Refus  une déclaration non
 *   écrite : sa sorte, sa règle, sa feuille ou sa page, et les emplois qu'elle sert
 * @typedef {{ etat: 'à écrire' | 'à jour' | 'plus à jour', ecrites: number, feuilles: string[], nonEcrites: number, aDecider: number, dossier: string }} FeuilleEcrite
 *   ce que l'écran de fin dit de la feuille ; nonEcrites : les choses qui portent un rôle et ne sont pas écrites en entier ;
 *   aDecider : celles qui attendent encore, plus tard compris
 */

/** Les règles pour le développeur, dans le dossier de la feuille. */
export const REGLES_DES_ROLES = 'regles.md';
/** Ce qui a été écrit, pour l'écran de fin. */
const BILAN = 'feuille-des-roles.json';
/** Le dossier de la feuille, dans les sorties d'une partie. */
export const FEUILLE_DES_ROLES = 'feuille-des-roles';

/** Ce qu'un style de texte écrit : la propriété, et la fin du nom de sa variable. Jamais la police. */
const STYLE = /** @type {const} */ ([['font-size', 'font-size'], ['font-weight', 'font-weight'], ['line-height', 'line-height']]);
const COTES = /** @type {const} */ (['top', 'right', 'bottom', 'left']);

/**
 * L'empreinte de ce que la revue donne à écrire : chaque chose, son état et son rôle.
 * @param {Tranche[]} tranches
 */
const empreinteDe = (tranches) =>
  createHash('sha256')
    .update(JSON.stringify(tranches.map((t) => [t.chose.cle, t.etat, t.role]).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1))))
    .digest('hex')
    .slice(0, 16);

/**
 * Ce que l'écran de fin dit de la feuille : à écrire, à jour, ou plus à jour depuis une décision.
 * @param {string} sortie  le dossier de la feuille @param {Roles} roles @param {import('./revue.js').Decisions} d
 * @returns {FeuilleEcrite}
 */
export function feuilleEcrite(sortie, roles, d) {
  const tranches = rolesTranches(roles, d);
  const aDecider = tranches.filter((t) => t.etat === 'à décider' || t.etat === 'plus tard').length;
  const f = join(sortie, BILAN);
  if (!existsSync(f)) return { etat: 'à écrire', ecrites: 0, feuilles: [], nonEcrites: 0, aDecider, dossier: sortie };
  /** @type {Bilan} */
  const b = lireJson(f);
  return {
    etat: b.empreinte === empreinteDe(tranches) ? 'à jour' : 'plus à jour',
    ecrites: b.ecrites,
    feuilles: b.feuilles,
    nonEcrites: b.choses.filter((c) => c.ecrit === 'en partie' || c.ecrit === 'non écrite').length,
    aDecider,
    dossier: sortie,
  };
}

/**
 * Exécutée dans la page : chaque élément retrouvé par son chemin depuis le body et son texte, gardé dans
 * `window.__dsRoles`, avec les côtés de sa bordure qui se voient.
 * @param {{ chemin: string, extrait: string }[]} cibles
 */
function retrouverDansLaPage(cibles) {
  /** @type {(Element | null)[]} */
  const els = cibles.map(({ chemin, extrait }) => {
    /** @type {Element | null} */
    let e = document.body;
    for (const pas of chemin ? chemin.split('>') : []) {
      const [balise, rang] = pas.split(':');
      e = e ? ([...e.children].filter((c) => c.tagName.toLowerCase() === balise)[Number(rang) - 1] ?? null) : null;
    }
    if (!e) return null;
    const texte = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => (n.textContent ?? '').trim()).join(' ').replace(/\s+/g, ' ').slice(0, 50);
    return texte === extrait ? e : null;
  });
  /** @type {any} */ (window).__dsRoles = els;
  return els.map((e) => {
    if (!e) return null;
    const s = getComputedStyle(e);
    return ['top', 'right', 'bottom', 'left'].filter((c) => s.getPropertyValue(`border-${c}-style`) !== 'none' && parseFloat(s.getPropertyValue(`border-${c}-width`)) > 0);
  });
}

/**
 * Les propriétés qu'une chose pose sur un élément, et la variable de son rôle pour chacune ; variable null sans rôle.
 * @param {Chose} c @param {string | null} role @param {string[]} cotes  les côtés de bordure visibles de l'élément
 * @returns {{ propriete: string, variable: string | null }[]}
 */
function proprietesDe(c, role, cotes) {
  const v = role ? cssVar(role) : null;
  switch (c.genre) {
    case 'paire':
      return [{ propriete: 'color', variable: v }];
    case 'fond':
    case 'aplat':
      return [{ propriete: 'background-color', variable: v }];
    case 'bordure':
      return COTES.filter((x) => cotes.includes(x)).map((x) => ({ propriete: `border-${x}-color`, variable: v }));
    default:
      return STYLE.map(([p, fin]) => ({ propriete: p, variable: v ? `${v}-${fin}` : null }));
  }
}

/**
 * Les variables d'une marque, en clair et en large, chacune avec sa valeur, les renvois suivis.
 * @param {string} dossier  le dossier de la marque
 * @returns {Promise<Map<string, string>>}
 */
async function variablesDeLaMarque(dossier) {
  const { texte, motifs } = await feuilleCss(dossier);
  if (!texte) throw new Error(`${dossier} : la feuille de la marque ne s’écrit pas (${motifs.join(' ; ')})`);
  const bloc = /:root \{\n(.*?)\n\}/s.exec(texte)?.[1] ?? '';
  /** @type {Map<string, string>} */
  const brut = new Map([...bloc.matchAll(/^\s*(--[\w-]+):\s*(.+);$/gm)].map((m) => [m[1], m[2].trim()]));
  /** @param {string} v @param {number} n @returns {string} */
  const suivre = (v, n) => (n > 20 ? v : v.replace(/var\((--[\w-]+)\)/g, (tout, nom) => (brut.has(nom) ? suivre(String(brut.get(nom)), n + 1) : tout)));
  return new Map([...brut].map(([k, v]) => [k, suivre(v, 0)]));
}

/**
 * @typedef {{ cle: string, page: string, propriete: string, variable: string | null, trace: import('../browser/trace.js').TraceResult & { column?: number | null } }} Releve
 *   une propriété d'un élément d'une chose, tracée jusqu'à sa déclaration ; page : son chemin sur le site
 */

/**
 * Trace, sur chaque page, chaque élément de chaque chose jusqu'à la déclaration qui lui donne sa valeur.
 * @param {{ pages: { rang: number, adresse: string }[], elements: Map<string, import('./roles.js').ElementDeChose[]>, tranches: Tranche[],
 *   viewport: { width: number, height: number }, copie?: string, waitMs?: number }} o
 * @returns {Promise<{ releves: Releve[], perdus: Map<string, number> }>}  perdus : par chose, les éléments non retrouvés
 */
async function tracer({ pages, elements, tranches, viewport, copie, waitMs }) {
  /** @type {Releve[]} */
  const releves = [];
  /** @type {Map<string, number>} */
  const perdus = new Map();
  const browser = await lancerChromium();
  try {
    const context = await nouveauContexte(browser, { viewport }, copie, pages.map((p) => p.adresse));
    for (const p of pages) {
      const cibles = tranches.flatMap((t) => (elements.get(t.chose.cle) ?? []).filter((e) => e.page === p.rang).map((e) => ({ t, e })));
      if (!cibles.length) continue;
      const page = await context.newPage();
      try {
        await gotoAndSettle(page, p.adresse, waitMs === undefined ? {} : { waitMs });
        const cotes = await page.evaluate(retrouverDansLaPage, cibles.map(({ e }) => ({ chemin: e.chemin, extrait: e.extrait })));
        /** @type {{ index: number, property: string, pseudo: boolean, cle: string, variable: string | null }[]} */
        const demandes = [];
        cibles.forEach(({ t }, i) => {
          const c = cotes[i];
          if (!c) return void perdus.set(t.chose.cle, (perdus.get(t.chose.cle) ?? 0) + 1);
          for (const x of proprietesDe(t.chose, t.role, c)) demandes.push({ index: i, property: x.propriete, pseudo: false, cle: t.chose.cle, variable: x.variable });
        });
        const traces = await traceElements(page, demandes, { sources: null, lookup: (i) => `window.__dsRoles[${Number(i)}]`, colonne: true });
        const chemin = new URL(p.adresse).pathname;
        demandes.forEach((d, i) => releves.push({ cle: d.cle, page: chemin, propriete: d.property, variable: d.variable, trace: traces[i] }));
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  return { releves, perdus };
}

/**
 * Pourquoi une déclaration n'est pas écrite, et ce qu'il faut faire, par sorte ; les six dernières sont celles des
 * feuilles ajoutées (D37, D38).
 */
const SORTES = /** @type {Record<string, string>} */ ({
  'règle partagée': 'La déclaration donne aussi sa valeur à un emploi sans rôle, ou d’un autre rôle : l’écrire changerait ce qui n’est pas décidé. Donner le même rôle à tous ses emplois, ou couper la règle dans la source.',
  'bloc de style dans la page': 'Une feuille ajoutée ne se pose pas après un bloc de style : écrire la variable dans le bloc.',
  'feuille d’une autre origine': 'La feuille n’est pas servie par le site : écrire la variable dans cette feuille.',
  'attribut style': 'Une feuille ajoutée ne passe pas devant un attribut style : y écrire la variable, ou le retirer.',
  'valeur du navigateur': 'Le site ne pose pas cette valeur, le navigateur la donne : écrire une règle dans la source.',
  'valeur que le site ne pose pas': 'Aucune règle ne pose cette valeur : écrire une règle dans la source.',
  'élément non tracé': 'L’élément n’a pas pu être lu sur la page : mesurer de nouveau, puis récrire la feuille.',
  'rôle sans valeur dans la marque': 'La marque ne donne pas de valeur à ce rôle : la saisir, puis récrire la feuille.',
  garde: 'La valeur écrite dans la source n’est pas celle qui a été lue : écrire la variable à la main.',
  raccourci: 'La propriété est tenue par un raccourci qui ne se redit pas en propriété longue : l’écrire à part dans la source.',
  'règle introuvable': 'La règle n’a pas été retrouvée dans la feuille : écrire la variable à la main.',
  "battue par l'ordre": 'Reprise après sa feuille, la règle passerait devant une règle qui la suit, de même poids : écrire la variable dans la source.',
  contexte: 'La feuille ajoutée ne sait pas redire le contexte de la règle : écrire la variable dans la source.',
  'feuille introuvable': 'Le site ne sert pas cette feuille : écrire la variable à la main.',
});
/** La sorte d'une valeur qui ne vient pas d'une feuille, par son origine. */
const ORIGINES = /** @type {Record<string, string>} */ ({ 'attribut style': 'attribut style', navigateur: 'valeur du navigateur', initiale: 'valeur que le site ne pose pas' });

/**
 * Écrit la feuille des rôles d'une mesure : les feuilles ajoutées, tokens.css, les règles pour le développeur et le
 * bilan, dans `sortie`, vidé de rien : chaque fichier est récrit.
 * @param {{ dossier: string, decisions: string, marque: string, sortie: string, produit: string, copie?: string, classement?: import('../composants/classement.js').Classement,
 *   waitMs?: number, now?: Date }} o
 *   dossier : celui du relevé (releve.json, roles.json) ; decisions : le fichier des décisions de la revue ; marque : le
 *   dossier de la marque écrite ; copie : la copie des pages (D109), sinon le site en direct
 * @returns {Promise<Bilan>}
 */
export async function ecrireLaFeuilleDesRoles({ dossier, decisions, marque, sortie, produit, copie, classement, waitMs, now = new Date() }) {
  const releve = lireJson(join(dossier, 'releve.json'));
  /** @type {Map<string, import('./roles.js').ElementDeChose[]>} */
  const elements = new Map();
  const roles = rolesDuReleve(releve, { classement, marque: valeursDeMarque(marque), elements });
  if (!roles.releves) throw new Error(`${dossier} : les rôles ne sont pas relevés (partie mesurée avant) ; mesurer de nouveau ses pages`);
  const tranches = rolesTranches(roles, lireDecisionsRoles(decisions));
  const variables = await variablesDeLaMarque(marque);
  const host = new URL(String(releve.site)).host;
  const scheme = new URL(String(releve.site)).protocol.replace(':', '');
  const { releves, perdus } = await tracer({ pages: roles.pages.map((p) => ({ rang: p.rang, adresse: p.adresse })), elements, tranches, viewport: releve.fenetre ?? { width: 1366, height: 900 }, copie, waitMs });

  // Le nom de chaque chose, pour le commentaire de sa règle : unique, la page en plus s'il le faut.
  const parNom = new Map();
  for (const t of tranches) parNom.set(t.chose.nom, (parNom.get(t.chose.nom) ?? 0) + 1);
  const dit = new Map(tranches.map((t) => [t.chose.cle, (parNom.get(t.chose.nom) > 1 ? `${t.chose.nom} · ${t.chose.gabarit ? 'gabarit' : `page ${roles.pages.findIndex((p) => p.rang === t.chose.premiere) + 1}`}` : t.chose.nom).replaceAll('*/', '')]));
  const parCle = new Map(tranches.map((t) => [t.chose.cle, t]));

  // Chaque déclaration, et qui s'en sert : une chose, avec la variable de son rôle, ou rien.
  /** @type {Map<string, { t: Releve['trace'], propriete: string, pages: Set<string>, usagers: Map<string, string | null> }>} */
  const declarations = new Map();
  /** Par chose : ce qu'il advient de chacune de ses déclarations. @type {Map<string, { ecrite: boolean, cause: string | null }[]>} */
  const sorts = new Map();
  /** @param {string} cle @param {boolean} ecrite @param {string | null} cause */
  const noter = (cle, ecrite, cause) => sorts.set(cle, [...(sorts.get(cle) ?? []), { ecrite, cause }]);
  /** Ce qui n'est pas écrit, par sorte et par déclaration, pour les règles du développeur. @type {Map<string, Refus>} */
  const refus = new Map();
  /**
   * Une déclaration non écrite, pour des choses qui portent un rôle.
   * @param {string[]} cles @param {string} sorte @param {string | null} regle @param {string} ou  la feuille, ou la page
   * @param {{ detail?: string, aFaire?: string | null, emplois?: string[] }} [o]  emplois : tous ceux de la déclaration
   */
  const refuser = (cles, sorte, regle, ou, { detail = '', aFaire = null, emplois } = {}) => {
    for (const cle of cles) noter(cle, false, `${sorte}${regle ? ` (${regle})` : ''}${detail ? ` : ${detail}` : ''}`);
    const k = `${sorte}|${regle}|${ou}`;
    const x = refus.get(k) ?? { sorte, regle, ou, aFaire, emplois: [] };
    for (const e of emplois ?? cles.map((cle) => String(dit.get(cle)))) if (!x.emplois.includes(e)) x.emplois.push(e);
    refus.set(k, x);
  };
  for (const r of releves) {
    const t = r.trace;
    if (t.origin !== 'feuille') {
      if (r.variable) refuser([r.cle], ORIGINES[t.origin] ?? 'élément non tracé', t.selector ? `${t.selector} { ${r.propriete} }` : r.propriete, r.page.replace(/^\//, ''));
      continue;
    }
    const id = `${t.href ?? `${r.page}#style`}|${t.sheetLine ?? t.line}|${t.column ?? ''}|${t.selector}|${r.propriete}`;
    const d = declarations.get(id) ?? { t, propriete: r.propriete, pages: new Set(), usagers: new Map() };
    d.pages.add(r.page);
    d.usagers.set(r.cle, r.variable);
    declarations.set(id, d);
  }
  /** @type {any[]} */
  const entries = [];
  /** Les déclarations données aux feuilles ajoutées, et leurs choses. @type {Map<any, string[]>} */
  const chosesDe = new Map();
  for (const d of declarations.values()) {
    const avecRole = [...d.usagers].filter(([, v]) => v).map(([cle]) => cle);
    if (!avecRole.length) continue;
    const regle = `${d.t.selector} { ${d.propriete} }`;
    let sheet = null;
    try {
      sheet = d.t.href && new URL(d.t.href).host === host ? new URL(d.t.href).pathname : null;
    } catch {
      sheet = null;
    }
    const ou = (sheet ?? d.t.href ?? [...d.pages][0]).replace(/^\//, '');
    if (!d.t.href) {
      refuser(avecRole, 'bloc de style dans la page', regle, ou);
      continue;
    }
    if (!sheet) {
      refuser(avecRole, 'feuille d’une autre origine', regle, ou);
      continue;
    }
    if (new Set(d.usagers.values()).size > 1) {
      const emplois = [...d.usagers.keys()].map((k) => `${dit.get(k)} (${etatDit(/** @type {Tranche} */ (parCle.get(k)))})`);
      for (const cle of avecRole) {
        const autres = [...d.usagers].filter(([k, x]) => k !== cle && x !== d.usagers.get(cle)).map(([k]) => `« ${dit.get(k)} » (${etatDit(/** @type {Tranche} */ (parCle.get(k)))})`);
        refuser([cle], 'règle partagée', regle, ou, { detail: `elle donne aussi sa valeur à ${autres.slice(0, 3).join(', ')}${autres.length > 3 ? ` et ${autres.length - 3} de plus` : ''}`, emplois });
      }
      continue;
    }
    const variable = String(d.usagers.get(avecRole[0]));
    if (!variables.has(variable)) {
      refuser(avecRole, 'rôle sans valeur dans la marque', regle, ou, { detail: variable });
      continue;
    }
    const e = {
      sheet,
      line: d.t.line,
      selector: d.t.selector,
      property: d.propriete,
      written: d.t.written ?? null,
      value: `var(${variable}, ${d.t.written})`,
      variable,
      rows: avecRole.map((cle) => dit.get(cle)),
      section: 'REMPLACEMENTS',
      column: d.t.column ?? null,
      important: !!d.t.important,
      pages: [...d.pages].sort(),
    };
    entries.push(e);
    chosesDe.set(e, avecRole);
  }
  entries.sort((a, b) => (a.sheet < b.sheet ? -1 : a.sheet > b.sheet ? 1 : a.line - b.line || (a.property < b.property ? -1 : 1)));

  // tokens.css : les seules variables employées, à côté des feuilles visées.
  const sheets = [...new Set(entries.map((e) => e.sheet))].sort();
  const dirs = sheets.map((x) => x.split('/').slice(0, -1));
  const commun = dirs.length ? dirs.reduce((a, b) => a.filter((p, i) => b[i] === p)) : [''];
  const nom = nomDeMarque(marque);
  const stamp = now.toISOString().slice(0, 16).replace(':', '');
  const employees = [...new Set(entries.map((e) => String(e.variable)))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  const tokensCss = {
    path: `${commun.join('/') || ''}/tokens.css`,
    content: [`/* ds-lab : variables des rôles employés par les feuilles ajoutées, valeurs de la marque ${nom}. À charger avant toutes les autres feuilles. */`, ':root {', ...employees.map((v) => `  ${v}: ${variables.get(v)};`), '}', ''].join('\n'),
  };
  const mods = {
    version: 1,
    host,
    scheme,
    viewport: releve.fenetre ?? undefined,
    stamp,
    tokens: nom,
    entries: entries.map(({ variable: _v, ...e }) => e),
    comments: [],
    tokensCss,
    hors: [],
    brief: { pages: [...new Set(entries.flatMap((e) => e.pages))].sort(), sheets, reste: [] },
  };
  const r = entries.length ? await feuillesAjoutees(mods, { copie, waitMs }) : null;
  // Ce que les feuilles ajoutées ont fait de chaque déclaration : écrite, ou non, avec sa cause.
  const faites = r?.manifeste.declarations ?? [];
  entries.forEach((e, i) => {
    const f = faites[i];
    const cles = chosesDe.get(e) ?? [];
    if (f?.ecrite) for (const cle of cles) noter(cle, true, null);
    else refuser(cles, String(f?.cause ?? 'règle introuvable'), `${e.selector} { ${e.property} }`, e.sheet.replace(/^\//, ''), { aFaire: f?.aFaire ?? null });
  });

  /** @type {ChoseEcrite[]} */
  const choses = tranches.map((t) => {
    const base = { cle: t.chose.cle, nom: t.chose.nom, etat: t.etat, role: t.role };
    if (t.etat !== 'rôle') return { ...base, ecrit: null, causes: [] };
    const s = sorts.get(t.chose.cle) ?? [];
    const causes = [...new Set(s.filter((x) => !x.ecrite).map((x) => String(x.cause)))];
    if (!s.length) return { ...base, ecrit: /** @type {const} */ ('non écrite'), causes: [perdus.get(t.chose.cle) ? 'élément non retrouvé sur la page' : 'aucun élément à écrire sur les pages de la mesure'] };
    const ecrites = s.filter((x) => x.ecrite).length;
    return { ...base, ecrit: ecrites === s.length ? 'écrite' : ecrites ? 'en partie' : 'non écrite', causes };
  });

  /** @param {string} p @param {string} texte */
  const poser = (p, texte) => {
    const f = join(sortie, p);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, texte);
  };
  const feuilles = (r?.feuilles ?? []).map((f) => f.ajout);
  for (const f of r?.feuilles ?? []) poser(f.ajout, f.texte.replace(/^\/\*.*?\*\//, `/* ds-lab : feuille ajoutée de ${f.feuille}, à charger juste après elle. Tirée de la revue par rôle (${nom}, ${stamp}). */`));
  if (r?.tokensCss) poser(r.tokensCss.path, r.tokensCss.content);
  if (r) poser(MANIFESTE, `${JSON.stringify(r.manifeste, null, 2)}\n`);
  /** @type {Bilan} */
  const bilan = { empreinte: empreinteDe(tranches), date: now.toISOString(), marque: nom, ecrites: r?.compte.ecrites ?? 0, feuilles, tokens: r?.tokensCss?.path ?? null, choses };
  poser(REGLES_DES_ROLES, reglesPourLeDeveloppeur({ produit, bilan, tranches, refus: [...refus.values()], chargement: (r?.feuilles ?? []).map((f) => ({ ajout: f.ajout, feuille: f.feuille })) }));
  poser(BILAN, `${JSON.stringify(bilan, null, 2)}\n`);
  return bilan;
}

/** L'état d'une chose, en mots du développeur. @param {Tranche} t */
const etatDit = (t) => (t.etat === 'rôle' ? String(t.role) : t.etat === 'hors système' ? 'gardé hors du système' : t.etat === 'plus tard' ? 'remis à plus tard' : 'pas encore décidé');

/** La valeur d'aujourd'hui d'une chose, en une cellule. @param {Chose} c */
function aujourdhui(c) {
  const p = c.parametres;
  if (c.genre === 'paire') return `${p.texte} sur ${p.fond}`;
  if (c.genre === 'style') return `${p.taille} px, graisse ${p.graisse}${p.interligne ? `, interligne ${p.interligne} px` : ''}`;
  return String(p.couleur);
}

/** La variable d'un rôle, comme le développeur l'écrit. @param {Chose} c @param {string} role */
const variableDite = (c, role) => (c.genre === 'style' ? `\`${cssVar(role)}-font-size\`, \`-font-weight\`, \`-line-height\`` : `\`${cssVar(role)}\``);

/**
 * Les règles pour le développeur : par composant et par endroit, ce qui est gardé, ce qui attend, ce qui n'est pas
 * écrit et pourquoi. Ses mots, pas ceux de l'outil.
 * @param {{ produit: string, bilan: Bilan, tranches: Tranche[], refus: Refus[], chargement: { ajout: string, feuille: string }[] }} o
 */
function reglesPourLeDeveloppeur({ produit, bilan, tranches, refus, chargement }) {
  const ecrit = new Map(bilan.choses.map((c) => [c.cle, c]));
  const composants = nomsDesComposants();
  const maj = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
  /** Le nom d'une chose sans son composant ou son endroit, que le titre dit déjà. @param {Chose} c @param {string} titre */
  const sans = (c, titre) => maj(c.nom.startsWith(`${titre}, `) ? c.nom.slice(titre.length + 2) : c.nom.startsWith(`${titre} `) ? c.nom.slice(titre.length + 1) : c.nom);
  const avecRole = tranches.filter((t) => t.etat === 'rôle');
  /** @param {Tranche[]} l @param {string} titre */
  const table = (l, titre) => [
    `### ${titre}`,
    '',
    '| Quoi | Aujourd’hui | Rôle | Variable | Écrit |',
    '|---|---|---|---|---|',
    ...l.map((t) => `| ${sans(t.chose, titre).replaceAll('|', '/')} | ${aujourdhui(t.chose)} | ${t.role} | ${variableDite(t.chose, String(t.role))} | ${{ écrite: 'oui', 'en partie': 'en partie', 'non écrite': 'non' }[String(ecrit.get(t.chose.cle)?.ecrit)] ?? 'non'} |`),
    '',
  ];
  /** @param {Tranche[]} l @param {(t: Tranche) => string} titreDe */
  const parTitre = (l, titreDe) => {
    /** @type {Map<string, Tranche[]>} */
    const m = new Map();
    for (const t of l) m.set(titreDe(t), [...(m.get(titreDe(t)) ?? []), t]);
    return [...m].flatMap(([titre, ts]) => table(ts, titre));
  };
  const rien = ['Rien.', ''];
  const dansComposant = avecRole.filter((t) => t.chose.composant);
  const horsComposant = avecRole.filter((t) => !t.chose.composant);
  const gardes = tranches.filter((t) => t.etat === 'hors système');
  const attente = tranches.filter((t) => t.etat === 'plus tard' || t.etat === 'à décider');
  const sansElement = bilan.choses.filter((c) => c.ecrit === 'non écrite' && c.causes.some((x) => x.startsWith('élément non retrouvé') || x.startsWith('aucun élément')));
  const sortes = Object.keys(SORTES).filter((k) => refus.some((x) => x.sorte === k));
  /** @param {string[]} l @param {number} n */
  const auPlus = (l, n) => `${l.slice(0, n).join(' ; ')}${l.length > n ? ` ; et ${l.length - n} de plus` : ''}`;
  const entieres = bilan.choses.filter((c) => c.ecrit === 'écrite').length;
  return [
    `# Les rôles de ${produit} : règles pour le développeur`,
    '',
    `Chaque couleur et chaque style de texte du site prend un rôle du design system, par la variable du rôle. ${bilan.ecrites} déclaration${bilan.ecrites > 1 ? 's' : ''} écrite${bilan.ecrites > 1 ? 's' : ''} dans ${bilan.feuilles.length} feuille${bilan.feuilles.length > 1 ? 's' : ''} ajoutée${bilan.feuilles.length > 1 ? 's' : ''}, à côté de ton code : aucune de tes feuilles n’est touchée. ${avecRole.length} emploi${avecRole.length > 1 ? 's' : ''} porte${avecRole.length > 1 ? 'nt' : ''} un rôle, dont ${entieres} écrit${entieres > 1 ? 's' : ''} en entier.`,
    '',
    'Une règle tient à un composant ou à un endroit, jamais à une couleur : la même couleur peut porter deux rôles. Chaque déclaration garde la valeur d’aujourd’hui en repli. La police d’un texte n’est pas écrite.',
    '',
    '## Charger les feuilles',
    '',
    ...(chargement.length
      ? [`- \`${String(bilan.tokens).replace(/^\//, '')}\` avant toutes les autres feuilles.`, ...chargement.map((f) => `- \`${f.ajout.replace(/^\//, '')}\` juste après \`${f.feuille.replace(/^\//, '')}\`, dans toute page qui la charge.`), '']
      : ['Aucune feuille n’est écrite.', '']),
    '## Par composant',
    '',
    ...(dansComposant.length ? parTitre(dansComposant, (t) => composants.get(String(t.chose.composant)) ?? String(t.chose.composant)) : rien),
    '## Hors composant, par endroit',
    '',
    ...(horsComposant.length ? parTitre(horsComposant, (t) => ENDROITS[t.chose.endroit] ?? t.chose.endroit) : rien),
    '## Gardé hors du système',
    '',
    ...(gardes.length ? ['La valeur d’aujourd’hui reste : ne pas la remplacer par une variable.', '', ...gardes.map((t) => `- ${t.chose.nom} : ${aujourdhui(t.chose)}`), ''] : rien),
    '## En attente',
    '',
    ...(attente.length ? ['Rien n’est écrit pour ces emplois : ils gardent leur valeur d’aujourd’hui.', '', ...attente.map((t) => `- ${t.chose.nom} : ${etatDit(t)}`), ''] : rien),
    '## Non écrit, et pourquoi',
    '',
    ...(sortes.length || sansElement.length
      ? [
          'Ces déclarations gardent leur valeur d’aujourd’hui. Chacune dit ce qu’il faut faire pour l’écrire.',
          '',
          ...sortes.flatMap((k) => {
            const l = refus.filter((x) => x.sorte === k);
            return [`### ${maj(k)} (${l.length})`, '', SORTES[k], '', ...l.map((x) => `- \`${x.regle}\`, ${x.ou} : ${auPlus(x.emplois, 6)}${x.aFaire ? `. À faire : ${x.aFaire}` : ''}`), ''];
          }),
          ...(sansElement.length ? ['### Élément non retrouvé', '', 'La page a changé depuis la mesure : mesurer de nouveau, puis récrire la feuille.', '', ...sansElement.map((c) => `- ${c.nom}`), ''] : []),
        ]
      : rien),
  ].join('\n');
}
