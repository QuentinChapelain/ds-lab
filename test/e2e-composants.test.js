// @ts-check
/**
 * npm run composants sur les deux pages d'annuaire (D46, docs/attendus/audit-composants.md), contre
 * fixtures/marque-demo/expected-composants.json, écrit à la main avant le code.
 *   C1 relevé brut : rôle et nom calculés, atteinte au clavier (liste sans tabindex, onglets en tabindex itinérant), zone
 *      de clic (bouton nu à 21 px, case dans son label) ; un arrondi en pourcentage converti en px (bouton à icône, 50 % de
 *      40 px), le cadre d'un champ Vuetify mesuré sur sa boîte intérieure (.v-field, D47) ;
 *   C2 lancement A, avec la table de Vuetify, sans décision : chiffres, phrase, types, égalité, apparences, gabarit ;
 *   C3 lancement B, recalculé depuis le relevé de A avec les décisions : chiffres, carte 7 fois en 2 versions, 3 rattachés ;
 *   C4 le constat de A recalculé sans navigateur est identique à l'octet ;
 *   C5 lancement sans table : chiffres, phrase « Aucun framework reconnu. » ;
 *   C6 page HTML (corrigé pour la forme du constat, D47) : blocs dans l'ordre de docs/attendus/forme-constat.md, quatre
 *      cartes de score puis l'effort, quatre explications (i), aucune occurrence du mot « enveloppe », étiquettes d'origine
 *      d'un seul style, aucun défilement horizontal à 390 px de large, aucune requête ni script ; la phrase longue reste
 *      dans le Markdown ;
 *   C7 la commande : sortie 0 ; une page qui ne se charge pas : constat écrit sans elle, sortie 2, une ligne.
 * Forme du constat (D47), contre fixtures/marque-demo/expected-forme-constat.json, écrit à la main avant le code :
 *   C8 lancements A et B : en-tête, phrase courte, lignes « à faire », effort, ordre des fiches, « À faire » des types,
 *      défauts, mentions, différences, quatre (i) ;
 *   C9 chaque vignette est à la taille réelle de l'élément (largeur de l'image divisée par la densité 2), réduite seulement
 *      si elle dépasse sa colonne ; hors de « Voir le code », aucun nom long ;
 *   C10 clair et sombre à 390 px : aucun défilement ; fond et texte de la page égaux aux rôles background.app et text.default
 *      des jetons communs, lus ici par une résolution indépendante des fichiers.
 * Graphiques du constat (D48), contre fixtures/marque-demo/expected-graphiques-constat.json, écrit à la main avant le code :
 *   C11 lancements A, B et sans table : anneau (total, parts, lignes), barres des scores, segments de chaque type dans
 *      l'ordre des fiches, barre la plus longue à pleine longueur, résumés des fiches, aucune fiche ouverte au chargement ;
 *   C12 chaque arc et chaque segment a son texte de remplacement ; aucune couleur verte, orange ou rouge : toutes neutres
 *      ou de la teinte d'information (culori) ; chaque couleur d'origine tient 3:1 contre la surface, en clair et en
 *      sombre ; un espace entre deux segments ; le plus petit segment fait au moins 24 px à 390 px ;
 *   C13 un lien du sommaire ouvre la fiche visée, sans script (Chromium).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startFixtureServers } from './helpers/serveur.js';
import { runComposants, recalculer } from '../src/composants/run.js';
import { lancerChromium } from '../src/browser/lancement.js';
import { nomDuType } from '../src/composants/pieces.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const E = JSON.parse(await readFile(join(ROOT, 'fixtures/marque-demo/expected-composants.json'), 'utf8'));
const F = JSON.parse(await readFile(join(ROOT, 'fixtures/marque-demo/expected-forme-constat.json'), 'utf8'));
const VUETIFY = join(ROOT, 'config/signatures/vuetify.json');
const DECISIONS = join(ROOT, 'fixtures/marque-demo/decisions-composants.json');
const NOW = new Date(2026, 10, 18, 19, 0);

/** @type {Awaited<ReturnType<typeof startFixtureServers>>} */
let servers;
/** @type {Awaited<ReturnType<typeof runComposants>>} */
let A;
/** @type {Awaited<ReturnType<typeof runComposants>>} */
let nu;
/** @type {Awaited<ReturnType<typeof recalculer>>} */
let B;
/** @type {string} */
let sortie;

before(async () => {
  servers = await startFixtureServers();
  sortie = await mkdtemp(join(tmpdir(), 'ds-lab-composants-'));
  const addresses = [`${servers.origin}/annuaire/liste.html`, '/annuaire/fiche.html'];
  A = await runComposants({ addresses, signatures: [VUETIFY], waitMs: 0, outRoot: sortie, now: NOW, nom: F.nom });
  nu = await runComposants({ addresses, waitMs: 0, outRoot: join(sortie, 'nu'), now: NOW });
  B = await recalculer({ releve: A.dir, decisions: DECISIONS, outRoot: join(sortie, 'forme-b'), now: NOW, nom: F.nom });
});

after(async () => {
  await servers?.close();
});

/** Les chiffres d'un constat, sous la forme de l'attendu. @param {any} c */
const chiffres = (c) => ({
  elements: c.chiffres.elements,
  types: c.chiffres.types,
  versions: c.chiffres.versions,
  frameworks: c.chiffres.frameworks,
  nonIdentifies: c.chiffres.nonIdentifies,
  sourceUnique: [c.scores.sourceUnique.x, c.scores.sourceUnique.y],
  accessibilite: [c.scores.accessibilite.x, c.scores.accessibilite.y],
  versionsAGarder: [c.scores.versionsAGarder.x, c.scores.versionsAGarder.y],
  fiabilite: [c.scores.fiabilite.x, c.scores.fiabilite.y],
  effort: c.scores.effort,
  phrase: c.phrase,
});
/** @param {any} e */
const attendus = (e) => ({ elements: e.elements, types: e.types, versions: e.versions, frameworks: e.frameworks, nonIdentifies: e.nonIdentifies, sourceUnique: e.sourceUnique, accessibilite: e.accessibilite, versionsAGarder: e.versionsAGarder, fiabilite: e.fiabilite, effort: e.effort, phrase: e.phrase });
/** @param {any} c @param {string} nom */
const type = (c, nom) => c.types.find((/** @type {any} */ t) => t.nom === nom);

test('C1 relevé brut : rôle, nom, clavier et zone de clic calculés dans le navigateur', async () => {
  const releve = JSON.parse(await readFile(join(A.dir, 'releve.json'), 'utf8'));
  const de = (/** @type {number} */ page, /** @type {string} */ nom) => releve.lignes.find((/** @type {any} */ l) => l.page === page && l.nom === nom);
  assert.equal(de(1, 'Note').role, 'combobox');
  assert.equal(de(1, 'Note').clavier, false);
  assert.equal(de(0, 'Tri').clavier, true);
  assert.deepEqual(['Présentation', 'Horaires', 'Accès'].map((n) => [de(1, n).role, de(1, n).clavier]), [['tab', true], ['tab', true], ['tab', true]]);
  assert.equal(de(0, 'Effacer').zone[1], 21);
  assert.equal(de(0, 'Effacer').piece, null);
  assert.equal(de(0, 'Ouvert le dimanche').mesures.hauteur, 13);
  assert.equal(de(0, 'Ouvert le dimanche').zone[1], 32);
  assert.equal(de(0, 'Quartier').role, 'combobox');
  assert.equal(de(0, 'Quartier').piece.nom, 'v-select');
  assert.deepEqual(de(0, 'Haut de page').mesures.rayons, [20, 20, 20, 20]);
  for (const [page, nom] of /** @type {const} */ ([[0, 'Rechercher un café'], [0, 'Quartier'], [1, 'Votre nom']])) {
    const m = de(page, nom).mesures;
    assert.deepEqual([m.hauteur, m.bordures, m.rayons, m.marges], [42, [1, 1, 1, 1], [4, 4, 4, 4], [0, 12, 0, 12]], nom);
  }
  const icone = releve.lignes.find((/** @type {any} */ l) => l.classes[0] === 'an-icone');
  assert.deepEqual([icone.role, icone.nom, icone.texte], ['button', '', false]);
});

test('C2 lancement A : chiffres de l’attendu', () => {
  const c = A.constat;
  assert.deepEqual(chiffres(c), attendus(E.A));
  assert.equal(c.chiffres.autrement, E.A.autrement);
  for (const [nom, t] of Object.entries(E.A.parType)) {
    const x = type(c, nom);
    assert.deepEqual([x.fois, x.versions.length, [x.sourceUnique.x, x.sourceUnique.y]], [t.fois, t.versions, t.sourceUnique], nom);
    // Les plus répandues, par leur écriture (D111 : la clé d'une version est un code).
    if (t.egalite) assert.deepEqual(x.sourceUnique.plusRepandues.map((/** @type {string} */ k) => x.versions.find((/** @type {any} */ v) => v.nom === k).ecritures[0].nom), t.egalite);
  }
  // Une écriture dans plusieurs versions : v-btn, de 36 et de 28 px.
  for (const [nom, n] of Object.entries(E.A.versionsParEcriture))
    assert.equal(type(c, nom.split(' / ')[0]).versions.filter((/** @type {any} */ v) => v.ecritures.some((/** @type {any} */ e) => e.nom === nom)).length, n);
  for (const [nom, n] of Object.entries(E.A.gabarit)) {
    const g = type(c, nom.split(' / ')[0]).gabarit;
    assert.deepEqual([g.elements, g.versions.flatMap((/** @type {any} */ v) => v.ecritures.map((/** @type {any} */ e) => e.nom))], [n, [nom]]);
  }
  assert.ok(c.types.every((/** @type {any} */ t) => t.garder === null));
  assert.deepEqual(c.nonIdentifies.map((/** @type {any} */ b) => [b.bloc, b.fois, b.etat]), [['an-carte', 3, 'pas encore décidé']]);
});

test('C3 lancement B : décisions relues sur le relevé de A', async () => {
  const B = await recalculer({ releve: A.dir, decisions: DECISIONS, outRoot: join(sortie, 'b'), now: NOW });
  const c = B.constat;
  assert.deepEqual(chiffres(c), attendus(E.B));
  assert.equal(c.chiffres.autrement, E.B.autrement);
  const carte = type(c, 'carte');
  assert.deepEqual([carte.fois, carte.versions.length, carte.versions.filter((/** @type {any} */ v) => v.rattache).reduce((/** @type {number} */ n, /** @type {any} */ v) => n + v.fois, 0)], [E.B.carte.fois, E.B.carte.versions, E.B.carte.rattaches]);
  assert.equal(type(c, 'bouton avec texte').garder, E.B.garder['bouton avec texte']);
  assert.deepEqual(c.decisionsSansCible, E.B.sansCible);
  const html = await readFile(join(B.dir, 'constat.html'), 'utf8');
  assert.match(html, /rattaché à la main/);
});

test('C4 le constat de A recalculé sans navigateur est identique à l’octet', async () => {
  const R = await recalculer({ releve: A.dir, outRoot: join(sortie, 'r'), now: NOW, nom: F.nom });
  for (const f of ['releve.json', 'constat.json', 'constat.md', 'constat.html']) assert.ok((await readFile(join(A.dir, f))).equals(await readFile(join(R.dir, f))), f);
  assert.deepEqual(await readdir(join(R.dir, 'captures')), await readdir(join(A.dir, 'captures')));
});

test('C5 lancement sans table de signatures', () => {
  assert.deepEqual(chiffres(nu.constat), attendus(E.sansTable));
  assert.deepEqual(Object.fromEntries(nu.constat.nonIdentifies.map((/** @type {any} */ b) => [b.bloc, b.fois])), E.sansTable.candidats);
});

test('C6 page HTML : ordre des blocs, explications, mots, étiquettes, largeur de téléphone', async () => {
  const html = await readFile(join(A.dir, 'constat.html'), 'utf8');
  const repere = (/** @type {string} */ s) => {
    const i = html.indexOf(s);
    assert.ok(i >= 0, s);
    return i;
  };
  const ordre = ['<header class="entete">', '<section class="anneau', '<section class="a-faire"', '<div class="cartes">', '<p class="effort">', 'id="sommaire"', 'id="doublons"', 'id="une-version"', 'id="non-identifies"', 'Comment lire ce constat', 'Limites de cet audit'].map(repere);
  assert.deepEqual(ordre, [...ordre].sort((a, b) => a - b));
  assert.equal(html.match(/class="carte-score"/g)?.length, 4);
  assert.equal(html.match(/<details class="i">/g)?.length, F.A.info);
  for (const f of ['constat.html', 'constat.md', 'constat.json']) assert.doesNotMatch(await readFile(join(A.dir, f), 'utf8'), /enveloppe/i, f);
  assert.match(await readFile(join(A.dir, 'constat.md'), 'utf8'), /17 viennent de Vuetify/);
  assert.doesNotMatch(html, /\sstyle="|<script|<link|https?:\/\/(?!127\.0\.0\.1)/);
  const origines = [...html.matchAll(/<span class="([^"]*)">(Vuetify|Fait maison|Sans style)<\/span>/g)].map((m) => m[1]);
  assert.ok(origines.length >= 12);
  assert.deepEqual([...new Set(origines)], ['origine']);
  const browser = await lancerChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    /** @type {string[]} */
    const requetes = [];
    page.on('request', (r) => requetes.push(r.url()));
    await page.goto(`file://${join(A.dir, 'constat.html')}`);
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (/** @type {HTMLDetailsElement} */ (d).open = true)));
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
    assert.deepEqual(requetes.filter((u) => !u.startsWith('file:') && !u.startsWith('data:')), []);
  } finally {
    await browser.close();
  }
});

/** @param {string[]} args @returns {Promise<{ code: number | null, stdout: string, stderr: string }>} */
const commande = (args) =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, [join(ROOT, 'src/cli/composants.js'), ...args], { cwd: ROOT });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('close', (code) => resolve({ code, stdout, stderr }));
  });

test('C7 la commande : 0 ; une page qui ne se charge pas : constat écrit sans elle, 2', async () => {
  const out = await mkdtemp(join(tmpdir(), 'ds-lab-composants-cli-'));
  const ok = await commande([`${servers.origin}/annuaire/liste.html`, '--signatures', VUETIFY, '--wait-ms', '0', '--out', out]);
  assert.equal(ok.code, 0, ok.stderr);
  assert.match(ok.stdout, /19 éléments relevés/);
  const ko = await commande([`${servers.origin}/annuaire/liste.html`, '/annuaire/absente.html', '--wait-ms', '0', '--out', join(out, 'ko')]);
  assert.equal(ko.code, 2, ko.stdout);
  assert.equal(ko.stderr.trim().split('\n').length, 1);
  assert.match(ko.stderr, /^composants : 1 page\(s\) non relevée\(s\) : .*absente\.html \(statut HTTP 404\) ; constat écrit, incomplet/);
  const [hote] = await readdir(join(out, 'ko'));
  const [date] = await readdir(join(out, 'ko', hote));
  const c = JSON.parse(await readFile(join(out, 'ko', hote, date, 'constat.json'), 'utf8'));
  assert.deepEqual(c.pages.map((/** @type {any} */ p) => p.erreur ?? null), [null, 'statut HTTP 404']);
});

/**
 * Textes de la page lus dans Chromium : en-tête, phrase, lignes à faire, effort, fiches dans l'ordre, nombre de (i).
 * @param {string} fichier @param {{ colorScheme?: 'light' | 'dark' }} [opts]
 */
async function lirePage(fichier, { colorScheme = 'light' } = {}) {
  const browser = await lancerChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme });
    await page.goto(`file://${fichier}`);
    const ouvertes = await page.evaluate(() => document.querySelectorAll('details[open]').length);
    const graphes = await page.evaluate(() => {
      const nb = (/** @type {Element} */ e, /** @type {string} */ a) => Number(e.getAttribute(a));
      return {
        centre: document.querySelector('.anneau-svg .centre')?.textContent ?? '',
        arcs: [...document.querySelectorAll('.anneau-svg circle')].map((c) => [c.getAttribute('data-origine'), nb(c, 'data-fois'), c.querySelector('title')?.textContent ?? '']),
        lignesAnneau: [...document.querySelectorAll('.lignes-anneau li')].map((l) => (l.textContent ?? '').trim()),
        parts: [...document.querySelectorAll('.progres .plein')].map((r) => nb(r, 'data-part')),
        barres: [...document.querySelectorAll('ul.sommaire li')].map((li) => ({
          nom: li.querySelector('.nom-type')?.textContent ?? '',
          longueur: nb(/** @type {Element} */ (li.querySelector('.barre')), 'data-longueur'),
          segments: [...li.querySelectorAll('.barre rect.seg')].map((r) => [r.getAttribute('data-origine'), nb(r, 'data-fois'), r.querySelector('title')?.textContent ?? '', r.getBoundingClientRect().width]),
          espaces: li.querySelectorAll('.barre rect.espace').length,
          largeur: li.querySelector('.barre')?.getBoundingClientRect().width ?? 0,
        })),
        resumes: [...document.querySelectorAll('details.repliee > summary')].map((x) => (x.textContent ?? '').replace(/\s+/g, ' ').trim()),
        style: document.querySelector('style')?.textContent ?? '',
      };
    });
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (/** @type {HTMLDetailsElement} */ (d).open = true)));
    const lu = await page.evaluate(() => {
      const texte = (/** @type {Element | null} */ e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const tous = (/** @type {string} */ s) => [...document.querySelectorAll(s)].map(texte);
      const vignettes = [...document.querySelectorAll('.vignette img')].map((e) => {
        const img = /** @type {HTMLImageElement} */ (e);
        const cadre = /** @type {HTMLElement} */ (img.parentElement);
        const cs = getComputedStyle(cadre);
        return { naturelle: img.naturalWidth, attribut: Number(img.getAttribute('width')), affichee: img.getBoundingClientRect().width, colonne: cadre.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) };
      });
      const sansCode = /** @type {HTMLElement} */ (document.body.cloneNode(true));
      sansCode.querySelectorAll('details.code').forEach((d) => d.remove());
      const bs = getComputedStyle(document.body);
      return {
        entete: texte(document.querySelector('.sous-titre')),
        phrase: texte(document.querySelector('.phrase')),
        lignes: tous('.a-faire li'),
        effort: texte(document.querySelector('.effort')),
        doublons: tous('#doublons > details > summary').map((x) => x.split(' · ')[0]),
        uneVersion: tous('#une-version > details > summary').map((x) => x.split(' · ')[0]),
        info: document.querySelectorAll('details.i').length,
        vignettes,
        sansCode: sansCode.textContent ?? '',
        largeur: document.documentElement.scrollWidth,
        fond: bs.backgroundColor,
        couleur: bs.color,
      };
    });
    return { ...lu, ...graphes, ouvertes };
  } finally {
    await browser.close();
  }
}

test('C8 forme du constat, lancements A et B : valeurs de l’attendu', async () => {
  for (const [nom, r] of /** @type {const} */ ([['A', A], ['B', B]])) {
    const f = F[nom];
    const c = r.constat;
    const p = await lirePage(join(r.dir, 'constat.html'));
    assert.equal(c.phraseCourte, f.phraseCourte, nom);
    assert.ok((await readFile(join(r.dir, 'constat.md'), 'utf8')).includes(f.phraseCourte), nom);
    assert.deepEqual(c.aFaire, f.aFaire, nom);
    assert.deepEqual(p.lignes, f.lignesAFaire, nom);
    assert.equal(p.effort, f.effort, nom);
    // L'écran dit le nom du métier, en anglais ; l'attendu garde la clé française (D109).
    assert.deepEqual(p.doublons, f.doublons.map(nomDuType), nom);
    assert.deepEqual(p.uneVersion, f.uneVersion.map(nomDuType), nom);
    assert.equal(p.info, f.info, nom);
    if (f.entete) assert.equal(p.entete, f.entete);
    for (const [t, texte] of Object.entries(f.aFaireParType)) assert.equal(type(c, t).aFaire, texte, `${nom} ${t}`);
    // Une version, par son type et son nom affiché (D111).
    const versions = new Map(c.types.flatMap((/** @type {any} */ t) => t.versions.map((/** @type {any} */ v) => [`${t.nom} : ${v.libelle}`, v])));
    for (const [v, d] of Object.entries(f.defauts ?? {})) assert.deepEqual(versions.get(v).defauts, d, v);
    for (const [v, m] of Object.entries(f.plusRepandue ?? {})) assert.equal(versions.get(v).mention, m, v);
    for (const [v, d] of Object.entries(f.differences ?? {})) {
      assert.equal(versions.get(v).differences, d, v);
      assert.ok(p.sansCode.includes(d), v);
    }
  }
  // Mesures du relevé changées par D47 (arrondi en pourcentage, cadre des champs) : celles de l'attendu.
  const releve = JSON.parse(await readFile(join(A.dir, 'releve.json'), 'utf8'));
  // Ici, une version par son écriture : chacune n'est que dans une version.
  const versions = new Map(A.constat.types.flatMap((/** @type {any} */ t) => t.versions.flatMap((/** @type {any} */ v) => v.ecritures.map((/** @type {any} */ e) => [e.nom, v]))));
  for (const [v, { apres }] of Object.entries(F.mesures).filter(([k]) => !k.startsWith('$'))) {
    const m = /** @type {any} */ (versions.get(v)).apparences[0].mesures;
    for (const [k, x] of Object.entries(apres)) assert.deepEqual(m[k], x, `${v} ${k}`);
  }
  assert.equal(releve.densite, 2);
});

test('C9 vignettes à la taille réelle, réduites seulement si elles dépassent ; noms longs dans « Voir le code » seulement', async () => {
  const p = await lirePage(join(A.dir, 'constat.html'));
  assert.ok(p.vignettes.length >= 12);
  for (const v of p.vignettes) {
    assert.equal(v.attribut, Math.round(v.naturelle / 2));
    assert.ok(Math.abs(v.affichee - Math.min(v.attribut, v.colonne)) <= 0.5, JSON.stringify(v));
  }
  assert.ok(p.vignettes.some((v) => v.attribut > v.colonne), 'une vignette réduite (la carte)');
  assert.ok(p.vignettes.some((v) => v.affichee === v.attribut), 'une vignette à sa taille');
  assert.doesNotMatch(p.sansCode, / \/ (Vuetify|Fait maison|Sans style) \//);
});

/** Couleur d'un rôle, en suivant les alias des fichiers de jetons communs, dans l'ordre donné ; le dernier gagne. @param {string[]} fichiers @param {string} role */
function couleurDuRole(fichiers, role) {
  /** @type {Record<string, any>} */
  const plat = {};
  /** @param {any} n @param {string[]} chemin */
  const aplatir = (n, chemin) => {
    for (const [k, v] of Object.entries(n)) {
      if (k.startsWith('$') || !v || typeof v !== 'object') continue;
      if ('$value' in v) plat[[...chemin, k].join('.')] = v.$value;
      else aplatir(v, [...chemin, k]);
    }
  };
  for (const f of fichiers) aplatir(JSON.parse(readFileSync(join(ROOT, 'tokens/commun', f), 'utf8')), []);
  let v = plat[role];
  while (typeof v === 'string' && v.startsWith('{')) v = plat[v.slice(1, -1)];
  const [r, g, b] = v.components.map((/** @type {number} */ x) => Math.round(x * 255));
  return { hex: v.hex, rgb: `rgb(${r}, ${g}, ${b})` };
}

test('C10 clair et sombre à 390 px : sans défilement, fond et texte des jetons communs', async () => {
  const clair = ['primitives.tokens.json', 'statuts.tokens.json', 'semantique.tokens.json'];
  const sombre = ['primitives.tokens.json', 'statuts.tokens.json', 'mode.sombre.tokens.json', 'semantique.tokens.json'];
  for (const [mode, fichiers] of /** @type {const} */ ([['light', clair], ['dark', sombre]])) {
    const p = await lirePage(join(A.dir, 'constat.html'), { colorScheme: mode });
    assert.ok(p.largeur <= 390, `${mode} : ${p.largeur}`);
    assert.equal(p.fond, couleurDuRole(fichiers, 'background.app').rgb, mode);
    assert.equal(p.couleur, couleurDuRole(fichiers, 'text.default').rgb, mode);
  }
  assert.notEqual(couleurDuRole(clair, 'background.app').hex, couleurDuRole(sombre, 'background.app').hex);
});

const GR = JSON.parse(await readFile(join(ROOT, 'fixtures/marque-demo/expected-graphiques-constat.json'), 'utf8'));

test('C11 graphiques, lancements A, B et sans table : valeurs de l’attendu', async () => {
  for (const [nom, r] of /** @type {const} */ ([['A', A], ['B', B], ['sansTable', nu]])) {
    const g = GR[nom];
    const p = await lirePage(join(r.dir, 'constat.html'));
    assert.equal(p.centre, String(g.anneau.total), nom);
    assert.deepEqual(p.arcs.map(([o, n]) => [o, n]), g.anneau.origines, nom);
    assert.deepEqual(p.lignesAnneau, g.lignes, nom);
    assert.deepEqual(r.constat.graphiques.origines.map((o) => [o.libelle, o.fois]), g.anneau.origines, nom);
    if (g.scores) assert.deepEqual(p.parts, g.scores.map(([x, y]) => Math.round((x / y) * 10000) / 10000), nom);
    assert.deepEqual(
      p.barres.map((b) => [b.nom, b.segments.reduce((n, s) => n + s[1], 0), b.longueur]),
      g.types.map((/** @type {any[]} */ [t, fois, longueur]) => [nomDuType(t), fois, longueur]),
      nom,
    );
    assert.deepEqual(
      r.constat.graphiques.types.map((t) => [t.nom, t.fois, t.longueur, t.segments.map((s) => [s.origine, s.nomCode, s.fois])]),
      g.types,
      nom,
    );
    for (const [i, b] of p.barres.entries()) assert.deepEqual(b.segments.map(([o, n]) => [o, n]), g.types[i][3].map((/** @type {any[]} */ [o, , n]) => [o, n]), `${nom} ${b.nom}`);
    const plusLongue = p.barres.find((b) => b.longueur === 100);
    assert.equal(plusLongue?.nom ?? '', nomDuType(g.plusLongue), nom);
    assert.equal(p.ouvertes, 0, nom);
    // Le résumé commence par le nom du métier, en anglais (D109) ; l'attendu l'écrit avec la clé française.
    for (const [t, resume] of Object.entries(g.resumes ?? {}))
      assert.ok(p.resumes.includes(String(resume).replace(/^[^·]+ ·/, `${nomDuType(t)} ·`)), `${nom} ${t} : ${p.resumes.join(' | ')}`);
  }
});

/** Couleurs d'une règle CSS de variables : nom → valeur. @param {string} bloc */
const variables = (bloc) => Object.fromEntries([...bloc.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));

test('C12 textes de remplacement, couleurs sans jugement, 3:1 contre la surface, espaces, plus petit segment', async () => {
  const { converter, wcagContrast } = await import('culori');
  const oklch = converter('oklch');
  const p = await lirePage(join(A.dir, 'constat.html'));
  for (const [o, n, titre] of p.arcs) assert.equal(titre, `${o}, ${n} éléments`);
  for (const b of p.barres) {
    for (const [o, n, titre] of b.segments) assert.match(String(titre), new RegExp(`^${o}, [^,]+, ${n} fois$`));
    assert.equal(b.espaces, b.segments.length - 1, b.nom);
  }
  const plusPetit = Math.min(...p.barres.flatMap((b) => b.segments.map((s) => Number(s[3]))));
  assert.ok(plusPetit >= 24, `plus petit segment : ${plusPetit} px`);
  const clair = variables(p.style.split('@media')[0]);
  const sombre = variables(/prefers-color-scheme: dark\) \{([^}]*)\}/.exec(p.style)?.[1] ?? '');
  assert.ok(Object.keys(sombre).length >= 10);
  const teinteInfo = /** @type {number} */ (oklch(clair.accent)?.h);
  for (const [mode, vars] of /** @type {const} */ ([['clair', clair], ['sombre', sombre]])) {
    for (const [nomVar, hex] of Object.entries(vars)) {
      const c = /** @type {any} */ (oklch(hex));
      const neutre = (c.c ?? 0) < 0.03;
      const ecart = Math.abs((((c.h ?? 0) - teinteInfo + 540) % 360) - 180);
      assert.ok(neutre || ecart < 25, `${mode} --${nomVar} ${hex} : ni neutre ni teinte d'information`);
    }
    for (const origine of ['accent', 'texte', 'trait-soutenu']) assert.ok(wcagContrast(vars[origine], vars.surface) >= 3, `${mode} ${origine} contre la surface`);
  }
  assert.doesNotMatch(p.style, /\b(red|green|orange)\b/i);
});

test('C13 un lien du sommaire ouvre la fiche visée, sans script', async () => {
  const browser = await lancerChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`file://${join(A.dir, 'constat.html')}`);
    const ouverte = () => page.evaluate(() => /** @type {HTMLDetailsElement} */ (document.getElementById('fiche-carte')?.closest('details')).open);
    assert.equal(await ouverte(), false);
    await page.click('a[href="#fiche-carte"]');
    await page.waitForFunction(() => /** @type {HTMLDetailsElement} */ (document.getElementById('fiche-carte')?.closest('details')).open, null, { timeout: 2000 });
    assert.equal(await ouverte(), true);
    assert.ok((await page.evaluate(() => document.getElementById('fiche-carte')?.getBoundingClientRect().top ?? 9999)) < 844);
  } finally {
    await browser.close();
  }
});
