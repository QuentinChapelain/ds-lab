// @ts-check
/**
 * Un texte se mesure contre le fond qu'il touche (D109, commit d), sur fixtures/composants-justes/fond.html : un aplat
 * rouge qui porte un titre blanc et des cartes blanches, une carte posée sur l'aplat sans être le parent de son texte, un
 * aplat vert qui ne porte que des cartes, des textes sur un dégradé, une photo et un voile. Écrits avant le code.
 *   FT1 le relevé du rendu : le titre blanc est jugé sur le rouge ; les textes des cartes, et celui de la carte posée
 *       là, sur le blanc ; aucun texte foncé sur le rouge ni sur le vert ; un texte sur un dégradé ou une photo ne fait
 *       pas de paire, il est compté non mesurable avec sa raison ; un voile translucide se compose avec ce qu'il couvre
 *       (corrigé avant le code de la composition, après lecture du code d'aujourd'hui, qui la calcule déjà) ;
 *   FT2 la revue : aucune carte ne juge le texte foncé sur un aplat qu'il ne touche pas ; l'aplat vert, que rien ne
 *       touche, n'a pas de contraste sur sa carte ;
 *   FT3 l'avant et après lit la copie : servie sur 127.0.0.1, la copie rend la page, sa feuille et son image, le site
 *       éteint ; la page en direct prend la copie pour base, et une adresse absolue du site y mène aussi.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixtureServers } from './helpers/serveur.js';
import { lancerChromium } from '../src/browser/lancement.js';
import { gotoAndSettle } from '../src/browser/navigate.js';
import { createRenderedAggregator } from '../src/rendered/aggregate.js';
import { measureRendered } from '../src/rendered/run.js';
import { runReduce } from '../src/reduce/run.js';
import { figer } from '../src/browser/copie.js';
import { servirCopie } from '../src/parcours/serveur.js';
import { pageEnDirect } from '../src/parcours/remise.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIX = join(ROOT, 'fixtures', 'composants-justes');

/** @type {{ origin: string, close: () => Promise<void> }} */
let site;
before(async () => {
  site = await startFixtureServers({ root: FIX });
});
after(() => site?.close());

test('FT1 le relevé du rendu juge chaque texte sur le fond qu’il touche', async () => {
  const browser = await lancerChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await gotoAndSettle(page, `${site.origin}/fond.html`, { waitMs: 200 });
    const agg = createRenderedAggregator();
    await measureRendered(page, agg, {});
    const c = /** @type {any} */ (agg.result()).contrast;
    /** @param {string} sel */
    const paireDe = (sel) => c.pairs.find((/** @type {any} */ p) => p.selectors.includes(sel));
    assert.deepEqual([paireDe('h2.sur-rouge')?.text, paireDe('h2.sur-rouge')?.bg], ['#ffffff', '#ca0c21']);
    assert.deepEqual([paireDe('h3.titre-carte')?.text, paireDe('h3.titre-carte')?.bg], ['#373839', '#ffffff']);
    assert.deepEqual([paireDe('p.texte-flottant')?.text, paireDe('p.texte-flottant')?.bg], ['#373839', '#ffffff']);
    assert.ok(!c.pairs.some((/** @type {any} */ p) => p.text === '#373839' && (p.bg === '#ca0c21' || p.bg === '#1d6b3a')), 'aucun texte foncé sur un aplat qu’il ne touche pas');
    for (const sel of ['p.sur-degrade', 'p.texte-photo']) assert.equal(paireDe(sel), undefined, sel);
    assert.ok(c.unmeasuredReasons?.['dégradé'] >= 1 && c.unmeasuredReasons?.image >= 1, JSON.stringify(c.unmeasuredReasons));
    // Un voile translucide se compose avec ce qu'il couvre : un calcul, pas une couleur inventée (30 % de noir sur blanc).
    assert.deepEqual([paireDe('p.sur-voile')?.text, paireDe('p.sur-voile')?.bg], ['#373839', '#b3b3b3']);
    // Ce qui couvre un texte n'est pas son fond : sous une image posée dessus, le texte se juge sur ce qui est sous lui
    // (ajouté après la preuve sur un site réel, où un bandeau de cookies fixe devenait le fond des textes qu'il cache).
    assert.deepEqual([paireDe('p.couvert')?.text, paireDe('p.couvert')?.bg], ['#373839', '#ffffff']);
  } finally {
    await browser.close();
  }
});

test('FT2 la revue ne juge aucun texte sur un aplat qu’il ne touche pas', async () => {
  const [r] = await runReduce({
    addresses: [`${site.origin}/fond.html`],
    targetPath: join(ROOT, 'fixtures', 'marque-demo', 'cible-valise.json'),
    outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-fond-')),
    waitMs: 200,
  });
  const lignes = r.table.families.colors.rows;
  const versions = lignes.flatMap((/** @type {any} */ x) => (x.capture?.versions ?? []).map((/** @type {any} */ v) => ({ ligne: x, v })));
  const fausses = versions.filter(({ v }) => v.contrast?.text === '#373839' && ['#ca0c21', '#1d6b3a'].includes(v.measured?.['background-color'] ?? v.contrast?.bg));
  assert.deepEqual(fausses.map(({ ligne, v }) => `${ligne.id} ${v.label} ${JSON.stringify(v.contrast)}`), []);
  const vert = lignes.find((/** @type {any} */ x) => x.old === '#1d6b3a');
  assert.ok(vert, 'la ligne de l’aplat vert');
  assert.ok((vert.capture?.versions ?? []).every((/** @type {any} */ v) => !v.contrast), JSON.stringify(vert.capture?.versions?.map((/** @type {any} */ v) => v.contrast)));
});

test('FT3 l’avant et après lit la copie, le site éteint', async () => {
  const dossier = join(await mkdtemp(join(tmpdir(), 'ds-lab-fond-copie-')), 'copie-des-pages', 'fictif');
  const adresse = `${site.origin}/fond.html`;
  await figer({ addresses: [adresse], dossier, waitMs: 200 });
  const origine = site.origin;
  await site.close();
  // @ts-ignore : le site est éteint, after ne le refermera pas
  site = null;
  const servie = await servirCopie(dossier);
  try {
    const html = await fetch(`${servie.origine}/fond.html`);
    assert.equal(html.status, 200);
    assert.match(await html.text(), /Un texte et le fond qu/);
    const css = await fetch(`${servie.origine}/fond.css`);
    assert.match(String(css.headers.get('content-type')), /text\/css/);
    assert.match(await css.text(), /#ca0c21/);
    // L'image vient de la copie. Le serveur de test ne nomme pas le type d'un svg : Chromium ne lit pas son contenu, et
    // la copie garde ce qu'il a reçu ; une image d'un vrai site, typée, garde ses octets (FG1).
    const svg = await fetch(`${servie.origine}/photo.svg`);
    assert.equal(svg.status, 200);
    assert.equal((await fetch(`${servie.origine}/absente.css`)).status, 404);
    const page = pageEnDirect(`<html><head><link rel="stylesheet" href="fond.css"></head><body><img src="${origine}/photo.svg"></body></html>`, adresse, { tokens: null, ajouts: [], servie: servie.origine });
    assert.match(page, new RegExp(`<base href="${servie.origine}/fond.html">`));
    assert.match(page, new RegExp(`<img src="${servie.origine}/photo.svg">`));
    assert.doesNotMatch(page, new RegExp(origine.replace(/[.:/]/g, '\\$&')));
  } finally {
    await servie.fermer();
  }
});
