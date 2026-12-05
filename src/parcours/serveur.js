// @ts-check
/**
 * Le serveur du parcours (D72), sur 127.0.0.1 seulement : le panneau d'aperçu de Claude Code refuse un fichier ouvert
 * par son chemin. `/` recalcule l'état et réécrit la page à chaque demande : un rechargement suffit après une commande.
 * Les écrans sont servis sous deux racines, de la même origine que la page, qui peut donc les embarquer :
 * `/sorties/…` (les sorties du projet) et `/marques/<id>/…` (le dossier de l'entrée de la marque d'un site).
 * L'écran des pages (D77) : `/vignette/<site>?page=<chemin>` rend la capture d'une page, ou son dessin ; un formulaire
 * envoyé (POST, `/pages/…`) passe à `poster`, puis le navigateur revient sur `/` (303), avec le refus d'une page ajoutée
 * dans l'adresse, pour le dire à côté du champ, ou sur l'adresse que `poster` rend (la revue par rôle, D113) ; un formulaire envoyé depuis un écran revu (`/?voir=…`, D88) est refusé
 * (409). `/vie` rend le numéro du processus qui sert : la preuve qu'une inscription répond encore avant de l'arrêter
 * (D108). Rien d'autre ; un chemin qui sort d'une racine est un 404.
 * Le signe de vie (D108) : chaque page HTML servie reçoit, avant `</body>`, un cadre caché sur `/signe`, une page sans
 * script qui se recharge seule chaque minute ; tant qu'un écran est ouvert, une demande arrive. `derniere()` dit quand
 * est arrivée la dernière demande. `bande()`, quand elle rend un texte, le pose en tête de chaque page HTML (le vieux
 * code).
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { manifesteDe, reponseDeCopie } from '../browser/copie.js';

/**
 * La copie des pages d'un site servie sur 127.0.0.1, sur un port libre, aux chemins du site (D109) : l'avant et après
 * montre la page figée, ses feuilles et ses images, pas le site en direct. Une adresse que la copie n'a pas : 404. Ce qui
 * vient d'une autre origine (une police d'un autre site) reste chargé en direct par le navigateur.
 * @param {string} dossier  la copie (`copie-des-pages/<site>` du projet)
 * @returns {Promise<{ origine: string, fermer: () => Promise<void> }>}
 */
export function servirCopie(dossier) {
  const m = manifesteDe(dossier);
  if (!m) return Promise.reject(new Error(`${dossier} : pas de copie des pages`));
  const site = m.origine;
  const serveur = createServer((req, res) => {
    const r = reponseDeCopie(dossier, new URL(req.url ?? '/', site).href);
    if (!r) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('absente de la copie');
      return;
    }
    res.writeHead(r.statut, { 'content-type': r.type || 'application/octet-stream', 'cache-control': 'no-store' }).end(r.corps);
  });
  return new Promise((ok, ko) => {
    serveur.once('error', ko);
    serveur.listen(0, '127.0.0.1', () => {
      const a = /** @type {import('node:net').AddressInfo} */ (serveur.address());
      ok({ origine: `http://127.0.0.1:${a.port}`, fermer: () => new Promise((f) => serveur.close(() => f())) });
    });
  });
}

const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.yml': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
});

/**
 * Fichier d'une racine, ou null s'il en sort.
 * @param {string} racine @param {string} reste
 */
function dans(racine, reste) {
  const f = normalize(join(racine, reste));
  return f.startsWith(racine.endsWith(sep) ? racine : racine + sep) ? f : null;
}

/** Le corps d'un formulaire envoyé. @param {import('node:http').IncomingMessage} req @returns {Promise<Record<string, string>>} */
async function champs(req) {
  let corps = '';
  for await (const c of req) {
    corps += c;
    if (corps.length > 100_000) throw new Error('formulaire trop long');
  }
  return Object.fromEntries(new URLSearchParams(corps));
}

/**
 * Le cadre du signe de vie, posé dans chaque page HTML servie, par l'adresse entière du serveur : la page en direct
 * porte la base du site, où `/signe` n'existe pas.
 * @param {string} ici
 */
const signe = (ici) => `<iframe src="${ici}/signe" hidden title="signe de vie"></iframe>`;
/** La page du signe de vie : rien à voir, elle se recharge seule chaque minute. */
const PAGE_DU_SIGNE = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="refresh" content="60"><title>signe de vie</title></head><body></body></html>';

/**
 * Une page HTML habillée pour le serveur : la bande en tête du corps, le signe de vie avant sa fin.
 * @param {string} html @param {string | null} bande @param {string} ici  l'adresse du serveur
 */
function habiller(html, bande, ici) {
  const s = signe(ici);
  const h = bande ? html.replace(/<body[^>]*>/i, (b) => `${b}\n${bande}`) : html;
  return /<\/body>/i.test(h) ? h.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${s}\n</body>`) : `${h}\n${s}`;
}

/**
 * Sert le parcours.
 * @param {{ page: (q: URLSearchParams) => string, sorties: () => string, marques: () => Record<string, string>,
 *   bande?: () => string | null,
 *   vignette?: (site: string, chemin: string) => Promise<{ type: string, corps: Buffer | string }>,
 *   autre?: (chemin: string, q: URLSearchParams, ici: string) => Promise<{ type: string, corps: Buffer | string } | null>,
 *   poster?: (chemin: string, champs: Record<string, string>) => Promise<URLSearchParams | string | null> }} sources
 *   page : écrit et rend la page à jour, avec les paramètres de l'adresse ; sorties : la racine des sorties ; marques :
 *   dossier de la marque de chaque site ; vignette : la capture d'une page ; autre : une page de plus (le guide de migration, une
 *   page du site en direct, D87, la revue par rôle, D113), ou null ; poster : un formulaire de l'écran, qui rend
 *   les paramètres de l'adresse du retour, ou l'adresse elle-même (une chaîne qui commence par « / »)
 * @param {{ port?: number, libre?: boolean }} [opts]  port 0 : un port libre ; libre : si le port est pris, un port libre (D75)
 * @returns {Promise<{ adresse: string, fermer: () => Promise<void>, derniere: () => number }>}
 */
export function servir(sources, { port = 4311, libre = false } = {}) {
  let derniere = Date.now();
  const serveur = createServer(async (req, res) => {
    /** @param {string} h */
    const html = (h) => habiller(h, sources.bande?.() ?? null, `http://${req.headers.host ?? '127.0.0.1'}`);
    /** @param {number} code @param {string} [message] */
    const absent = (code = 404, message = '') => res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }).end(code === 404 ? 'absent' : `panne : ${message}`);
    try {
      const adresse = new URL(req.url ?? '/', 'http://x');
      const chemin = decodeURIComponent(adresse.pathname);
      // Un contrôle de vie (la liste, la fin d'une discussion) n'est pas une demande : il ne garde pas le serveur.
      if (chemin !== '/vie') derniere = Date.now();
      if (req.method === 'POST') {
        if (!sources.poster || !chemin.startsWith('/pages/')) return absent();
        // Un écran revu est en lecture seule (D88) : rien de ce qui en vient ne s'enregistre.
        if (/[?&]voir=/.test(req.headers.referer ?? '')) return res.writeHead(409, { 'content-type': 'text/plain; charset=utf-8' }).end('écran revu : rien ne s’enregistre');
        const q = await sources.poster(chemin, await champs(req));
        // Une adresse rendue telle quelle : la revue par rôle revient sur son étape (D113).
        res.writeHead(303, { location: typeof q === 'string' ? q : q && [...q].length ? `/?${q}` : '/' }).end();
        return;
      }
      if (chemin === '/vie') {
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end(String(process.pid));
        return;
      }
      if (chemin === '/signe') {
        res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(PAGE_DU_SIGNE);
        return;
      }
      if (chemin === '/' || chemin === '/parcours.html') {
        res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(html(sources.page(adresse.searchParams)));
        return;
      }
      const v = /^\/vignette\/([a-z0-9-]+)$/.exec(chemin);
      if (v && sources.vignette) {
        const r = await sources.vignette(v[1], adresse.searchParams.get('page') ?? '');
        res.writeHead(200, { 'content-type': r.type, 'cache-control': 'no-store' }).end(r.corps);
        return;
      }
      const autre = sources.autre && !chemin.startsWith('/sorties/') && !chemin.startsWith('/marques/') ? await sources.autre(chemin, adresse.searchParams, `http://${req.headers.host ?? '127.0.0.1'}`) : null;
      if (autre) {
        const corps = autre.type.startsWith('text/html') ? html(String(autre.corps)) : autre.corps;
        res.writeHead(200, { 'content-type': autre.type, 'cache-control': 'no-store' }).end(corps);
        return;
      }
      /** @type {string | null} */
      let f = null;
      const m = /^\/marques\/([a-z0-9-]+)\/(.+)$/.exec(chemin);
      if (chemin.startsWith('/sorties/')) f = dans(sources.sorties(), chemin.slice('/sorties/'.length));
      else if (m && sources.marques()[m[1]]) f = dans(sources.marques()[m[1]], m[2]);
      if (!f) return absent();
      const lu = await readFile(f);
      const corps = extname(f) === '.html' ? html(lu.toString('utf8')) : lu;
      res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(corps);
    } catch (e) {
      const code = /** @type {any} */ (e).code;
      absent(code === 'ENOENT' || code === 'EISDIR' || code === 'ENOTDIR' ? 404 : 500, /** @type {Error} */ (e).message);
    }
  });
  /** @param {number} p @returns {Promise<{ adresse: string, fermer: () => Promise<void>, derniere: () => number }>} */
  const ecouter = (p) =>
    new Promise((ok, ko) => {
      serveur.once('error', (/** @type {any} */ e) => ko(e));
      serveur.listen(p, '127.0.0.1', () => {
        const a = /** @type {import('node:net').AddressInfo} */ (serveur.address());
        ok({ adresse: `http://127.0.0.1:${a.port}/`, fermer: () => new Promise((f) => serveur.close(() => f())), derniere: () => derniere });
      });
    });
  return ecouter(port).catch((/** @type {any} */ e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    if (libre) return ecouter(0);
    throw new Error(`port ${port} pris : passer un autre --port, ou aucun`);
  });
}
