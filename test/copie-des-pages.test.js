// @ts-check
/**
 * Pages figées (D109) : la partie garde une copie de ses pages, et toute mesure suivante lit la copie. Écrits avant le
 * code, sur fixtures/copie/ (une page qui tire au hasard, lit l'heure, attend 200 ms et pose un cookie) :
 *   FG1 figer, puis lire la copie le site éteint : deux lectures, la même page (le hasard, le libellé du bouton), et
 *       l'image dont l'adresse est tirée au hasard arrive ; deux relevés des composants sur la copie, les mêmes lignes ;
 *       une animation sans fin est lue à son début (ajouté après la preuve sur un site réel, où un halo qui pulse
 *       changeait l'audit d'une mesure à l'autre) ;
 *   FG2 l'horloge part de la date de la copie et avance : le jour est celui de copie.json, le minuteur de 200 ms tombe ;
 *   FG3 ce que la copie n'a pas : une page absente arrête la commande (sortie 2, une ligne qui dit figer) ; une image
 *       demandée à une autre largeur de fenêtre est refusée et comptée ; une lecture directe (le HTML brut, une feuille)
 *       vient de la copie ;
 *   FG4 la copie ne sort pas de la partie : ni cookie ni en-tête d'identité dans ce qu'elle écrit ; .gitignore refuse
 *       copie-des-pages/ et *.har ; aucun fichier suivi par git n'en est un ;
 *   FG5 le parcours : la mesure commence par figer quand la copie manque ou n'a pas toutes les pages du site ; audit,
 *       composants, reduce, ajout et verify prennent --copie quand elle existe, dans le dossier du projet, hors de sorties/.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdtemp, readdir } from 'node:fs/promises';
import { cpSync, readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { figer, nouveauContexte, refusees, reponseDeCopie, MANIFESTE } from '../src/browser/copie.js';
import { lancerChromium } from '../src/browser/lancement.js';
import { gotoAndSettle } from '../src/browser/navigate.js';
import { runComposants } from '../src/composants/run.js';
import { lireProjet } from '../src/parcours/projet.js';
import { calculerEtat } from '../src/parcours/etat.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIX = join(ROOT, 'fixtures', 'copie');
const TYPES = /** @type {Record<string, string>} */ ({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' });

/** Le site de la page qui change : chaque réponse pose un cookie, comme une session. */
function serveur() {
  const s = createServer(async (req, res) => {
    const chemin = new URL(req.url ?? '/', 'http://x').pathname;
    const fichier = join(FIX, chemin === '/' ? 'index.html' : chemin);
    try {
      const corps = await readFile(fichier);
      res.writeHead(200, { 'content-type': TYPES[extname(fichier)] ?? 'application/octet-stream', 'set-cookie': 'session=jeton-de-test; Path=/', 'cache-control': 'no-store' });
      res.end(corps);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ origine: `http://127.0.0.1:${/** @type {any} */ (s.address()).port}`, fermer: () => new Promise((r) => s.close(() => r(undefined))) })));
}

/** @type {string} */
let origine;
/** @type {string} */
let dossier;
/** @type {Awaited<ReturnType<typeof figer>>} */
let fige;

before(async () => {
  const site = /** @type {{ origine: string, fermer: () => Promise<unknown> }} */ (await serveur());
  origine = site.origine;
  dossier = join(await mkdtemp(join(tmpdir(), 'ds-lab-copie-')), 'copie-des-pages', 'fictif');
  fige = await figer({ addresses: [`${origine}/`], dossier, waitMs: 400 });
  // Le site s'éteint : tout ce qui suit lit la copie, ou ne lit rien.
  await site.fermer();
});

/**
 * La page lue dans la copie : ses textes, l'image tirée, et les demandes refusées.
 * @param {{ width: number, height: number }} [viewport]
 */
async function lire(viewport = { width: 1366, height: 900 }) {
  const browser = await lancerChromium();
  try {
    const context = await nouveauContexte(browser, { viewport }, dossier, [`${origine}/`]);
    const page = await context.newPage();
    await gotoAndSettle(page, `${origine}/`, { waitMs: 400 });
    const lu = await page.evaluate(() => ({
      hasard: document.getElementById('hasard')?.textContent ?? '',
      bouton: document.getElementById('bouton')?.textContent ?? '',
      jour: document.getElementById('jour')?.textContent ?? '',
      apres: document.getElementById('apres')?.textContent ?? '',
      tiree: /** @type {HTMLImageElement} */ (document.getElementById('tiree')).naturalWidth,
      halo: getComputedStyle(/** @type {Element} */ (document.getElementById('halo'))).backgroundColor,
    }));
    return { ...lu, refusees: refusees(context) };
  } finally {
    await browser.close();
  }
}

test('FG1 figer, puis lire la copie le site éteint : la même page deux fois, les mêmes lignes de relevé', async () => {
  assert.ok(fige.pages.length === 1 && fige.demandes > 0, JSON.stringify(fige));
  const a = await lire();
  const b = await lire();
  assert.match(a.hasard, /^hasard 0\.\d+$/);
  assert.deepEqual([b.hasard, b.bouton], [a.hasard, a.bouton]);
  // Une animation sans fin est arrêtée à son début : la même couleur à chaque lecture.
  // (Chromium écrit le transparent du départ « rgba(0, 0, 0, 0) ».)
  assert.deepEqual([a.halo, b.halo], ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  assert.equal(a.tiree, 16, 'l’image dont l’adresse est tirée au hasard vient de la copie');
  assert.deepEqual(a.refusees, []);
  const sorties = await mkdtemp(join(tmpdir(), 'ds-lab-copie-releve-'));
  const r1 = await runComposants({ addresses: [`${origine}/`], copie: dossier, outRoot: join(sorties, '1'), waitMs: 400 });
  const r2 = await runComposants({ addresses: [`${origine}/`], copie: dossier, outRoot: join(sorties, '2'), waitMs: 400 });
  const lignes = async (/** @type {string} */ d) => JSON.parse(await readFile(join(d, 'releve.json'), 'utf8')).lignes;
  const l1 = await lignes(r1.dir);
  assert.ok(l1.some((/** @type {any} */ l) => l.role === 'button' && l.nom === a.bouton), 'le bouton du relevé porte le libellé tiré dans la copie');
  assert.deepEqual(await lignes(r2.dir), l1);
});

test('FG2 l’horloge part de la date de la copie, puis avance', async () => {
  const f = join(dossier, MANIFESTE);
  const m = JSON.parse(readFileSync(f, 'utf8'));
  const date = m.date;
  try {
    writeFileSync(f, JSON.stringify({ ...m, date: '2020-02-02T10:00:00.000Z' }, null, 2) + '\n');
    const lu = await lire();
    assert.equal(lu.jour, 'jour 2020-02-02');
    const ecart = Number(/^ecart (\d+)$/.exec(lu.apres)?.[1]);
    assert.ok(ecart >= 150, `le minuteur de 200 ms tombe (« ${lu.apres} »)`);
  } finally {
    writeFileSync(f, JSON.stringify({ ...m, date }, null, 2) + '\n');
  }
});

test('FG3 ce que la copie n’a pas : une page absente arrête, une image d’une autre largeur est refusée et comptée', async () => {
  await assert.rejects(runComposants({ addresses: [`${origine}/autre.html`], copie: dossier, outRoot: join(tmpdir(), 'ds-lab-copie-absente') }), /absente de la copie.*npm run figer/);
  const etroit = await lire({ width: 400, height: 800 });
  assert.deepEqual(etroit.refusees, [`${origine}/etroit.svg`]);
  // Une lecture directe, hors de la page : le HTML brut et une feuille viennent de la copie ; une adresse absente, de rien.
  const html = reponseDeCopie(dossier, `${origine}/`);
  assert.match(String(html?.texte), /Une page qui change/);
  assert.equal(html?.statut, 200);
  assert.match(String(reponseDeCopie(dossier, `${origine}/page.css`)?.texte), /border-radius: 4px/);
  assert.equal(reponseDeCopie(dossier, `${origine}/absente.css`), null);
  // La commande : sortie 2, une ligne.
  const r = spawnSync(process.execPath, ['src/cli/composants.js', `${origine}/autre.html`, '--copie', dossier, '--out', join(tmpdir(), 'ds-lab-copie-cli')], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr + r.stdout);
  assert.match(r.stderr.trim(), /^composants : .*absente de la copie.*npm run figer/);
  assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
});

test('FG4 la copie ne sort pas de la partie : ni cookie ni en-tête d’identité, rien de suivi par git', async () => {
  /** @param {string} d @returns {Promise<string[]>} */
  const tous = async (d) => (await readdir(d, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
  const fichiers = await tous(dossier);
  assert.ok(fichiers.some((f) => f.endsWith('.har')), fichiers.join(', '));
  for (const f of fichiers) {
    const t = readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /"(set-cookie|cookie|authorization|proxy-authorization)"/i, `${f} : en-tête d’identité`);
    assert.doesNotMatch(t, /jeton-de-test|valeur-de-test/, `${f} : valeur d’un cookie`);
  }
  const ignores = readFileSync(join(ROOT, '.gitignore'), 'utf8').split('\n').map((l) => l.trim());
  assert.ok(ignores.includes('copie-des-pages/') && ignores.includes('*.har'), 'le .gitignore refuse la copie');
  const suivis = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n');
  assert.deepEqual(suivis.filter((f) => f.endsWith('.har') || f.split('/').includes('copie-des-pages')), []);
});

test('FG5 le parcours : figer d’abord, puis --copie à chaque commande, dans le dossier du projet', () => {
  const tmp = (/** @type {string} */ m) => {
    const d = join(tmpdir(), `ds-lab-copie-${m}-${process.pid}-${Math.round(performance.now())}`);
    cpSync(join(ROOT, 'fixtures', 'parcours', m), d, { recursive: true });
    // Le vrai nom du dossier : sur macOS, le dossier temporaire a deux noms, et le projet est lu sous le vrai.
    return realpathSync(d);
  };
  /** @param {string} d */
  const etat = (d) => calculerEtat(lireProjet(join(d, 'projet.json')), { base: d });
  /** @param {string} d @param {string[]} pages */
  const poserManifeste = (d, pages) => {
    mkdirSync(join(d, 'copie-des-pages', 'orbe'), { recursive: true });
    writeFileSync(join(d, 'copie-des-pages', 'orbe', MANIFESTE), JSON.stringify({ date: '2026-12-03T18:00:00.000Z', origine: 'http://127.0.0.1:4173', pages: pages.map((p) => `http://127.0.0.1:4173${p}`) }));
  };
  const toutes = ['/desordre/carte.html', '/desordre/compte.html', '/desordre/gestion.html'];

  // La mesure, sans copie : figer, puis l'audit et le relevé sur la copie.
  const p = tmp('pages');
  const mesure = () => /** @type {string} */ (etat(p).etapes.find((e) => e.cle === 'constat')?.commande);
  assert.match(mesure(), /^npm run figer -- http:\/\/127\.0\.0\.1:4173\S* .*--copie copie-des-pages\/orbe && npm run audit -- .* --copie copie-des-pages\/orbe .*&& npm run composants -- .* --copie copie-des-pages\/orbe( |$)/);
  // Une copie qui n'a pas toutes les pages se refait ; une copie complète ne se refait pas.
  poserManifeste(p, toutes.slice(0, 2));
  assert.match(mesure(), /^npm run figer -- /);
  poserManifeste(p, toutes);
  assert.match(mesure(), /^npm run audit -- .* --copie copie-des-pages\/orbe /);
  assert.doesNotMatch(mesure(), /figer/);

  // Après la mesure : la revue, l'ajout et la vérification prennent --copie quand la copie existe, et seulement alors.
  const m = tmp('marque');
  const reduce = () => /** @type {string} */ (etat(m).etapes.find((e) => /npm run reduce/.test(String(e.commande)))?.commande ?? etat(m).courante.commande);
  assert.doesNotMatch(reduce(), /--copie/);
  poserManifeste(m, toutes);
  assert.match(reduce(), /^npm run reduce -- .* --copie copie-des-pages\/orbe( |$)/);
  const l = tmp('livraison');
  assert.doesNotMatch(String(etat(l).courante.commande), /--copie/);
  poserManifeste(l, toutes);
  assert.match(String(etat(l).courante.commande), /^npm run verify -- .* --copie copie-des-pages\/orbe( |$)/);
  // La copie est dans le dossier du projet, hors de sorties/.
  const sorties = lireProjet(join(l, 'projet.json')).sorties;
  assert.ok(!join(l, 'copie-des-pages').startsWith(sorties + sep), relative(l, sorties));
  assert.ok(existsSync(join(l, 'copie-des-pages', 'orbe', MANIFESTE)));
});
