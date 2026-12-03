// @ts-check
/**
 * Pages figées (D109) : la partie garde une copie de ses pages, et toute mesure suivante lit la copie.
 *   figer : chaque page chargée une fois, défilée jusqu'en bas, les réponses du réseau enregistrées dans une archive HAR de
 *           Playwright (pages.har, le contenu de chaque réponse à côté) et copie.json (date, origine, fenêtre, pages) ;
 *           les cookies et les en-têtes d'identité retirés dès l'écriture ; la copie remplace l'ancienne d'un coup ;
 *   lire  : un contexte dont chaque demande est servie par l'archive ; une demande absente est refusée et comptée ;
 *           une page absente de la copie arrête la commande ;
 *   fixé  : à l'enregistrement comme à la lecture, l'horloge part de la date de la copie puis avance (pas figée : un
 *           site qui anime par Date resterait au début de ses animations), Math.random suit une graine fixe, websockets
 *           et service workers coupés.
 * Une lecture directe, hors de la page (le HTML brut d'une page, une feuille lue par son adresse), passe par
 * `reponseDeCopie` : les requêtes de `context.request` ne passent pas par l'archive.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { resolveAddresses } from '../lib/addresses.js';
import { lancerChromium } from './lancement.js';
import { DEFAULT_WAIT_MS, SUR_COPIE, gotoAndSettle } from './navigate.js';

/** Dossier des copies d'une partie, à côté de son projet.json : une copie par site. */
export const COPIE_DES_PAGES = 'copie-des-pages';
/** Fichier qui décrit la copie. */
export const MANIFESTE = 'copie.json';
/** L'archive des réponses. */
const ARCHIVE = 'pages.har';
/** En-têtes retirés de la copie : la relecture n'en a pas besoin. */
const IDENTITE = new Set(['cookie', 'set-cookie', 'authorization', 'proxy-authorization']);
/** Math.random à graine fixe (mulberry32), posé avant tout script de chaque document. */
const GRAINE = `(() => {
  let s = 0x2f6b3a1d;
  Math.random = function random() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();`;

/**
 * @typedef {object} Manifeste
 * @property {string} date      date de l'enregistrement, où l'horloge de chaque lecture repart
 * @property {string} origine
 * @property {{ width: number, height: number }} [fenetre]
 * @property {string[]} pages   adresses complètes des pages figées
 * @property {number} [demandes]
 */

/** Demandes refusées par contexte lu dans une copie. @type {WeakMap<import('playwright-core').BrowserContext, string[]>} */
const REFUSEES = new WeakMap();

/** Le manifeste d'une copie, ou null. @param {string} dossier @returns {Manifeste | null} */
export function manifesteDe(dossier) {
  const f = join(dossier, MANIFESTE);
  if (!existsSync(f)) return null;
  try {
    const m = JSON.parse(readFileSync(f, 'utf8'));
    return m && typeof m.date === 'string' && Array.isArray(m.pages) ? m : null;
  } catch {
    return null;
  }
}

/** Les adresses qu'une copie n'a pas (toutes, sans copie). @param {string} dossier @param {string[]} adresses */
export function pagesAbsentes(dossier, adresses) {
  const m = manifesteDe(dossier);
  return m ? adresses.filter((a) => !m.pages.includes(a)) : adresses;
}

/** Horloge, hasard, websockets : ce qui change d'un chargement à l'autre. @param {import('playwright-core').BrowserContext} context @param {Date} date */
async function fixer(context, date) {
  await context.clock.install({ time: date });
  await context.addInitScript(GRAINE);
  await context.routeWebSocket(/.*/, (ws) => ws.close());
}

/**
 * Un contexte de navigateur ; avec une copie, chaque demande y est servie, rien ne part sur le réseau.
 * @param {import('playwright-core').Browser} browser
 * @param {import('playwright-core').BrowserContextOptions} options
 * @param {string | undefined} dossier  la copie (--copie), ou rien : le site en direct
 * @param {string[]} adresses  adresses complètes que la commande ouvrira : chacune doit être dans la copie
 */
export async function nouveauContexte(browser, options, dossier, adresses) {
  if (!dossier) return browser.newContext(options);
  const m = manifesteDe(dossier);
  if (!m) throw new Error(`${dossier} : pas de copie des pages (${MANIFESTE} absent ou illisible) ; la poser par npm run figer`);
  const absentes = adresses.filter((a) => !m.pages.includes(a));
  if (absentes.length) throw new Error(`${absentes.join(', ')} : page absente de la copie ${dossier} ; la refaire par npm run figer`);
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  await context.routeFromHAR(join(dossier, ARCHIVE), { notFound: 'abort' });
  await fixer(context, new Date(m.date));
  /** @type {string[]} */
  const liste = [];
  context.on('requestfailed', (r) => {
    const u = r.url();
    if (!u.startsWith('data:') && !liste.includes(u)) liste.push(u);
  });
  REFUSEES.set(context, liste);
  SUR_COPIE.add(context);
  return context;
}

/** Demandes absentes de la copie, refusées, dans l'ordre. @param {import('playwright-core').BrowserContext} context */
export const refusees = (context) => [...(REFUSEES.get(context) ?? [])];

/**
 * Ligne de console des demandes refusées, ou rien.
 * @param {import('playwright-core').BrowserContext} context @param {(m: string) => void} log
 */
export function direRefusees(context, log) {
  // Par adresse sans paramètres : un mouchard fabrique ses paramètres à chaque chargement, la ligne doit rester la même.
  const r = [
    ...new Set(
      refusees(context).map((u) => {
        const x = new URL(u);
        return `${x.origin}${x.pathname}`;
      }),
    ),
  ].sort();
  if (r.length) log(`copie des pages : ${r.length} adresse(s) absente(s) de la copie, refusée(s) (${r.slice(0, 3).join(', ')}${r.length > 3 ? ', …' : ''})`);
}

/** Défile jusqu'en bas, par fenêtres, pour que les images chargées au défilement entrent dans la copie. @param {import('playwright-core').Page} page */
async function defiler(page) {
  await page.evaluate(async () => {
    const pas = Math.max(200, innerHeight);
    for (let y = 0; y < document.documentElement.scrollHeight && y < 40000; y += pas) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
    scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
}

/** Retire de l'archive les cookies et les en-têtes d'identité. @param {string} fichier */
function nettoyer(fichier) {
  const har = JSON.parse(readFileSync(fichier, 'utf8'));
  /** @param {any} m */
  const sans = (m) => {
    if (!m) return;
    if (Array.isArray(m.headers)) m.headers = m.headers.filter((/** @type {any} */ h) => !IDENTITE.has(String(h.name).toLowerCase()));
    m.cookies = [];
  };
  for (const e of har.log?.entries ?? []) {
    sans(e.request);
    sans(e.response);
  }
  writeFileSync(fichier, JSON.stringify(har, null, 2) + '\n');
}

/**
 * Figer les pages d'une origine dans `dossier`, en remplaçant d'un coup une copie qui s'y trouve.
 * @param {{ addresses: string[], dossier: string, viewport?: { width: number, height: number }, waitMs?: number, now?: Date, log?: (m: string) => void }} opts
 * @returns {Promise<{ dossier: string, pages: string[], demandes: number, tombees: string[] }>}
 */
export async function figer({ addresses, dossier, viewport = { width: 1366, height: 900 }, waitMs = DEFAULT_WAIT_MS, now = new Date(), log = () => {} }) {
  const urls = resolveAddresses(addresses);
  const origines = [...new Set(urls.map((u) => new URL(u).origin))];
  if (origines.length > 1) throw new Error(`une seule origine par copie (reçu ${origines.join(', ')})`);
  const enCours = `${dossier}.en-cours`;
  rmSync(enCours, { recursive: true, force: true });
  mkdirSync(enCours, { recursive: true });
  /** @type {string[]} */
  const pages = [];
  /** @type {string[]} */
  const tombees = [];
  let demandes = 0;
  const browser = await lancerChromium();
  try {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    await context.routeFromHAR(join(enCours, ARCHIVE), { update: true, updateContent: 'attach', updateMode: 'minimal' });
    await fixer(context, now);
    context.on('requestfinished', () => demandes++);
    for (const url of urls) {
      const page = await context.newPage();
      try {
        const nav = await gotoAndSettle(page, url, { waitMs });
        if (typeof nav.status === 'number' && nav.status >= 400) throw new Error(`statut HTTP ${nav.status}`);
        await defiler(page);
        pages.push(url);
        log(`${url} : figée`);
      } catch (e) {
        const erreur = String(/** @type {any} */ (e)?.message ?? e).split('\n')[0];
        tombees.push(`${url} (${erreur})`);
        log(`${url} : page non figée (${erreur})`);
      } finally {
        await page.close().catch(() => {});
      }
    }
    // L'archive s'écrit à la fermeture du contexte.
    await context.close();
  } finally {
    await browser.close();
  }
  if (!pages.length) {
    rmSync(enCours, { recursive: true, force: true });
    throw new Error("aucune page figée : rien d'écrit");
  }
  nettoyer(join(enCours, ARCHIVE));
  /** @type {Manifeste} */
  const m = { date: now.toISOString(), origine: origines[0], fenetre: viewport, pages, demandes };
  writeFileSync(join(enCours, MANIFESTE), JSON.stringify(m, null, 2) + '\n');
  rmSync(dossier, { recursive: true, force: true });
  mkdirSync(dirname(dossier), { recursive: true });
  renameSync(enCours, dossier);
  return { dossier, pages, demandes, tombees };
}

/**
 * Une adresse lue hors de la page (le HTML brut, une feuille) : dans la copie quand il y en a une, sinon sur le site.
 * @param {import('playwright-core').BrowserContext} context @param {string | undefined} dossier @param {string} url
 * @returns {Promise<{ statut: number, texte: string | null }>}  texte null : rien de lisible (statut d'erreur, absente)
 */
export async function lireAdresse(context, dossier, url) {
  if (dossier) {
    const r = reponseDeCopie(dossier, url);
    return r ? { statut: r.statut, texte: r.statut < 400 ? r.texte : null } : { statut: 404, texte: null };
  }
  const res = await context.request.get(url);
  return { statut: res.status(), texte: res.ok() ? await res.text() : null };
}

/** Archives lues, par fichier et par date d'écriture. @type {Map<string, { mtime: number, har: any }>} */
const LUES = new Map();

/**
 * La réponse d'une adresse dans la copie (GET), redirections suivies ; null si la copie ne l'a pas.
 * @param {string} dossier @param {string} url
 * @returns {{ statut: number, texte: string, corps: Buffer, type: string } | null}  corps : les octets ; type : le type du contenu
 */
export function reponseDeCopie(dossier, url) {
  const f = join(dossier, ARCHIVE);
  if (!existsSync(f)) return null;
  const mtime = statSync(f).mtimeMs;
  if (LUES.get(f)?.mtime !== mtime) LUES.set(f, { mtime, har: JSON.parse(readFileSync(f, 'utf8')) });
  const entrees = /** @type {any[]} */ (LUES.get(f)?.har.log?.entries ?? []);
  let adresse = url;
  for (let saut = 0; saut < 5; saut++) {
    const e = entrees.findLast((x) => x.request?.method === 'GET' && x.request?.url === adresse);
    if (!e) return null;
    const r = e.response;
    const vers = (r.headers ?? []).find((/** @type {any} */ h) => String(h.name).toLowerCase() === 'location')?.value;
    if (r.status >= 300 && r.status < 400 && vers) {
      adresse = new URL(vers, adresse).href;
      continue;
    }
    const c = r.content ?? {};
    const brut = c._file ? readFileSync(join(dossier, c._file)) : Buffer.from(c.text ?? '', c.encoding === 'base64' ? 'base64' : 'utf8');
    const type = String((r.headers ?? []).find((/** @type {any} */ h) => String(h.name).toLowerCase() === 'content-type')?.value ?? c.mimeType ?? '');
    return { statut: r.status, texte: brut.toString('utf8'), corps: brut, type };
  }
  return null;
}
