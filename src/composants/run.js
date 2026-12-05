// @ts-check
/**
 * Orchestration de npm run composants (D46) : un navigateur, un contexte, les pages d'une seule origine ouvertes chacune
 * dans son onglet jusqu'aux captures ; le relevé de chaque page, puis les captures des premières occurrences, puis le
 * constat et ses sorties. `recalculer` refait le constat depuis un relevé écrit, sans navigateur.
 * Une page qui ne se charge pas (panne, statut HTTP d'erreur) n'est pas relevée ; le constat est écrit sans elle et la
 * commande sort en 2. Aucune page relevée : rien n'est écrit.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { resolveAddresses, groupByHost } from '../lib/addresses.js';
import { lireJson } from '../lib/fichiers.js';
import { gotoAndSettle, DEFAULT_WAIT_MS } from '../browser/navigate.js';
import { lancerChromium } from '../browser/lancement.js';
import { releverPieces, capturer } from '../browser/composants.js';
import { releverElements } from '../browser/elements.js';
import { direRefusees, nouveauContexte } from '../browser/copie.js';
import { pageName } from '../verify/reference.js';
import { stampOf, freeOutputDir } from '../report/json.js';
import { ecrireConstat } from '../report/constat.js';
import { construireConstat, aCapturer } from './constat.js';
import { lireDecisions } from './decisions.js';
import { lireClassement } from './classement.js';
import { idDe, nommerFondues } from './pieces.js';
import { rolesDuReleve, valeursDeMarque } from '../roles/roles.js';

/** Densité des captures : pixels de l'image par px CSS. */
const DENSITE = 2;
/** Qualité de la capture d'une page entière (JPEG) : de quoi repérer une chose, sans peser (D113). */
const QUALITE_PAGE = 70;

const PKG = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));

/**
 * Table de signatures validée ; une erreur d'une ligne nomme le fichier.
 * @param {string} chemin
 * @returns {{ framework: string, version: string, pieces: import('../browser/composants.js').Piece[] }}
 */
function lireSignatures(chemin) {
  const t = lireJson(chemin);
  const err = (/** @type {string} */ m) => new Error(`${chemin} : ${m}`);
  if (!t || typeof t !== 'object' || typeof t.framework !== 'string' || !t.framework.trim()) throw err('« framework » (son nom) est attendu');
  if (!Array.isArray(t.pieces) || !t.pieces.length) throw err('« pieces » (une liste non vide) est attendu');
  const pieces = t.pieces.map((/** @type {any} */ p, /** @type {number} */ i) => {
    if (!p || typeof p.selecteur !== 'string' || typeof p.nom !== 'string' || !p.selecteur.trim() || !p.nom.trim())
      throw err(`pièce ${i + 1} : « selecteur » et « nom » sont attendus`);
    if (p.type !== undefined && (typeof p.type !== 'string' || !p.type.trim())) throw err(`pièce ${i + 1} : « type » doit être un nom`);
    if (p.boite !== undefined && (typeof p.boite !== 'string' || !p.boite.trim())) throw err(`pièce ${i + 1} : « boite » doit être un sélecteur`);
    return { selecteur: p.selecteur, nom: p.nom, ...(p.type ? { type: p.type } : {}), ...(p.boite ? { boite: p.boite } : {}), framework: t.framework };
  });
  return { framework: t.framework, version: String(t.version ?? ''), pieces };
}

/** Date locale, à la minute : 2026-11-18 19:05. @param {Date} d */
const dateDe = (d) => stampOf(d).replace(/T(\d\d)(\d\d)$/, ' $1:$2');

/**
 * @typedef {object} OptionsComposants
 * @property {string[]} addresses
 * @property {string[]} [signatures]   tables de signatures (aucune : tout marche pareil, sans framework)
 * @property {string} [decisions]      fichier de décisions du designer
 * @property {string} [classement]     boutons et liens classés par l'IA ou par l'humain (D110)
 * @property {string} [marque]         dossier de la marque saisie (son resolver) : « change l'aspect » se mesure (D112)
 * @property {string} [nom]           nom du site affiché dans le constat (sans lui : l'hôte)
 * @property {{ width: number, height: number }} [viewport]
 * @property {number} [waitMs]
 * @property {string} [storageState]
 * @property {string} [copie]          copie des pages (D109) : chaque demande y est servie, rien ne part sur le réseau
 * @property {string} [outRoot]        défaut : local/composants
 * @property {Date} [now]
 * @property {(m: string) => void} [log]
 */

/**
 * @param {OptionsComposants} opts
 * @returns {Promise<{ dir: string, fichiers: string[], constat: ReturnType<typeof construireConstat>, tombees: string[], imagesTombees: number }>}
 */
export async function runComposants(opts) {
  const { signatures = [], viewport = { width: 1366, height: 900 }, waitMs = DEFAULT_WAIT_MS, storageState, outRoot = 'local/composants', now = new Date(), log = () => {} } = opts;
  const tables = signatures.map(lireSignatures);
  const decisions = opts.decisions ? lireDecisions(opts.decisions) : undefined;
  const classement = opts.classement ? lireClassement(opts.classement) : undefined;
  const urls = resolveAddresses(opts.addresses);
  const hotes = [...groupByHost(urls).keys()];
  if (hotes.length > 1) throw new Error(`une seule origine par constat (reçu ${hotes.join(', ')})`);
  const pieces = tables.flatMap((t) => t.pieces);
  /** @type {import('./constat.js').ReleveFichier['pages']} */
  const pages = [];
  /** @type {import('./pieces.js').Ligne[]} */
  const lignes = [];
  /** @type {import('../roles/roles.js').Element[]} */
  const elements = [];
  /** @type {Map<string, Buffer>} */
  const images = new Map();
  /** Les captures des pages entières (D113), écrites à part, dans `pages/`. @type {Map<string, Buffer>} */
  const capturesDePages = new Map();
  const browser = await lancerChromium();
  try {
    // Captures à densité 2, nettes sur un téléphone ; les mesures sont en px CSS, la densité ne les change pas (D47).
    const context = await nouveauContexte(browser, { viewport, deviceScaleFactor: DENSITE, storageState: storageState ?? undefined }, opts.copie, urls);
    /** @type {Map<number, import('playwright-core').Page>} */
    const onglets = new Map();
    for (const [i, url] of urls.entries()) {
      const page = await context.newPage();
      const nom = pageName(url);
      try {
        const nav = await gotoAndSettle(page, url, { waitMs });
        if (typeof nav.status === 'number' && nav.status >= 400) throw new Error(`statut HTTP ${nav.status}`);
        const releve = await releverPieces(page, { pieces });
        lignes.push(...nommerFondues(releve.map((r) => ({ ...r, page: i, id: idDe(i, r.index) }))));
        // Les éléments qui portent une chose à décider (D112), dans le même onglet, reliés à leurs pièces.
        const rangs = (/** @type {boolean} */ blocs) => releve.filter((r) => (r.sorte === 'bloc') === blocs).map((r) => r.index);
        const id = (/** @type {number | null} */ n) => (n === null ? null : idDe(i, n));
        for (const e of await releverElements(page, { pieces: rangs(false), blocs: rangs(true) }))
          elements.push({ ...e, page: i, piece: id(e.piece), racine: id(e.racine), bloc: id(e.bloc) });
        // La page entière, à 1 px CSS par pixel, pour la revue par rôle (D113) : une image qui échoue n'arrête rien.
        /** @type {import('./constat.js').CaptureDePage | null} */
        let capture = null;
        try {
          const [largeur, hauteur] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
          const chemin = `pages/${i}.jpg`;
          capturesDePages.set(chemin, await page.screenshot({ fullPage: true, type: 'jpeg', quality: QUALITE_PAGE, scale: 'css', animations: 'disabled' }));
          capture = { chemin, largeur, hauteur };
        } catch (e) {
          log(`${url} : capture de la page non prise (${String(/** @type {any} */ (e)?.message ?? e).split('\n')[0]})`);
        }
        pages.push({ adresse: url, nom, statut: nav.status, capture });
        onglets.set(i, page);
        log(`${url} : ${releve.length} lignes de relevé (pièces et blocs)`);
      } catch (e) {
        const erreur = String(/** @type {any} */ (e)?.message ?? e).split('\n')[0];
        pages.push({ adresse: url, nom, statut: null, erreur });
        log(`${url} : page non relevée (${erreur})`);
        await page.close().catch(() => {});
      }
    }
    if (!onglets.size) throw new Error("aucune page relevée : rien d'écrit");
    /** @type {import('./constat.js').ReleveFichier} */
    const brut = {
      outil: { nom: PKG.name, version: PKG.version },
      date: dateDe(now),
      site: new URL(urls[0]).origin,
      fenetre: viewport,
      densite: DENSITE,
      frameworks: tables.map((t) => ({ nom: t.framework, version: t.version })),
      pages,
      lignes,
      elements,
      captures: [],
      capturesRetrouvees: [],
      capturesTombees: [],
    };
    const [prises, retrouvees, tombees] = [brut.captures, /** @type {string[]} */ (brut.capturesRetrouvees), /** @type {{ id: string, raison: string }[]} */ (brut.capturesTombees)];
    // Une image qui échoue est notée, jamais une raison de tomber : le constat s'écrit sans elle (D104).
    for (const id of aCapturer(brut)) {
      const l = /** @type {import('./pieces.js').Ligne} */ (lignes.find((x) => x.id === id));
      try {
        const { image, retrouvee } = await capturer(/** @type {import('playwright-core').Page} */ (onglets.get(l.page)), l);
        images.set(`captures/${id}.png`, image);
        prises.push(id);
        if (retrouvee) retrouvees.push(id);
      } catch (e) {
        const raison = String(/** @type {any} */ (e)?.message ?? e).split('\n')[0];
        tombees.push({ id, raison });
        log(`${pages[l.page].adresse} : image de « ${l.nom || l.selecteur} » non prise (${raison})`);
      }
    }
    direRefusees(context, log);
    const constat = construireConstat(brut, decisions, { nom: opts.nom, classement });
    const dir = await freeOutputDir(outRoot, hotes[0], stampOf(now));
    const fichiers = [...(await ecrireConstat(dir, brut, constat, images)), await ecrireRoles(dir, rolesDuReleve(brut, { classement, marque: opts.marque ? valeursDeMarque(opts.marque) : null })), ...(await ecrirePages(dir, capturesDePages))];
    return { dir, fichiers, constat, tombees: pages.filter((p) => p.erreur).map((p) => `${p.adresse} (${p.erreur})`), imagesTombees: tombees.length };
  } finally {
    await browser.close();
  }
}

/**
 * Les rôles d'office d'une mesure (D112), à côté du constat : roles.json.
 * @param {string} dir @param {import('../roles/roles.js').Roles} roles
 */
async function ecrireRoles(dir, roles) {
  const f = join(dir, 'roles.json');
  await writeFile(f, `${JSON.stringify(roles, null, 2)}\n`);
  return f;
}

/**
 * Les captures des pages entières (D113), dans `pages/` à côté du constat : elles restent dans la partie.
 * @param {string} dir @param {Map<string, Buffer>} captures
 */
async function ecrirePages(dir, captures) {
  if (!captures.size) return [];
  await mkdir(join(dir, 'pages'), { recursive: true });
  const fichiers = [];
  for (const [chemin, jpeg] of captures) {
    await writeFile(join(dir, chemin), jpeg);
    fichiers.push(join(dir, chemin));
  }
  return fichiers;
}

/**
 * Constat recalculé depuis un relevé écrit (releve.json et ses captures), sans navigateur, avec les décisions et le
 * classement donnés.
 * @param {{ releve: string, decisions?: string, classement?: string, marque?: string, nom?: string, outRoot?: string, now?: Date }} opts
 */
export async function recalculer({ releve, decisions, classement, marque, nom, outRoot = 'local/composants', now = new Date() }) {
  /** @type {import('./constat.js').ReleveFichier} */
  const brut = lireJson(join(releve, 'releve.json'));
  if (!brut || !Array.isArray(brut.lignes) || !Array.isArray(brut.pages) || typeof brut.site !== 'string') throw new Error(`${join(releve, 'releve.json')} : relevé illisible (lignes, pages, site attendus)`);
  const d = decisions ? lireDecisions(decisions) : undefined;
  /** @type {Map<string, Buffer>} */
  const images = new Map();
  for (const id of brut.captures ?? []) {
    const chemin = `captures/${id}.png`;
    try {
      images.set(chemin, await readFile(join(releve, chemin)));
    } catch {
      throw new Error(`${join(releve, chemin)} : capture absente du relevé`);
    }
  }
  // Les captures des pages entières suivent le relevé ; une absente n'est pas une panne : la revue le dit (D113).
  /** @type {Map<string, Buffer>} */
  const pages = new Map();
  for (const p of brut.pages) if (p.capture && existsSync(join(releve, p.capture.chemin))) pages.set(p.capture.chemin, await readFile(join(releve, p.capture.chemin)));
  const constat = construireConstat(brut, d, { nom, classement: classement ? lireClassement(classement) : undefined });
  const dir = await freeOutputDir(outRoot, new URL(brut.site).host, stampOf(now));
  const fichiers = [...(await ecrireConstat(dir, brut, constat, images)), await ecrireRoles(dir, rolesDuReleve(brut, { classement: classement ? lireClassement(classement) : undefined, marque: marque ? valeursDeMarque(marque) : null })), ...(await ecrirePages(dir, pages))];
  return { dir, fichiers, constat, tombees: brut.pages.filter((p) => p.erreur).map((p) => `${p.adresse} (${p.erreur})`), imagesTombees: brut.capturesTombees?.length ?? 0 };
}
