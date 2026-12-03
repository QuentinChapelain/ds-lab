// @ts-check
/**
 * Composants justes (D109), sur fixtures/composants-justes/ : une page qui porte chaque cas. Écrits avant le code.
 * Écarter ce qui n'est pas un composant, commit (b) :
 *   CJ1 le relevé dit l'affichage de chaque pièce : vue ; non affichée dans cet état (un champ d'un panneau replié,
 *       l'intérieur d'une liste fermée) ; écartée (une croix qui ne peint rien) ; fondue dans la pièce qui la contient
 *       (le champ d'une liste déroulante) ; à confirmer, avec son motif (couverte par un bandeau fixe, en partie
 *       visible, ne reçoit pas le pointeur) ; une case dessinée par son libellé et un lien dans une phrase sont vus ;
 *       ajoutés après la preuve sur un site réel : un interrupteur dessiné par son parent est vu, un lien d'une
 *       infobulle fermée (transparente) n'est pas affiché ;
 *   CJ2 le constat ne compte que les pièces vues et à confirmer ; il liste à part les écartées, les non affichées et
 *       les à confirmer, chacune avec son type et son motif ; l'écran de la dette les dit en trois lignes ;
 *   CJ3 un relevé d'avant ce pas (sans affichage) se refait sans rien écarter.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixtureServers } from './helpers/serveur.js';
import { runComposants } from '../src/composants/run.js';
import { construireConstat } from '../src/composants/constat.js';
import { detteDe } from '../src/parcours/dette.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIX = join(ROOT, 'fixtures', 'composants-justes');

/** @type {{ origin: string, close: () => Promise<void> }} */
let site;
/** @type {any} */
let releve;
/** @type {any} */
let constat;

before(async () => {
  site = await startFixtureServers({ root: FIX });
  const r = await runComposants({ addresses: [`${site.origin}/`], outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-justes-')), waitMs: 300 });
  releve = JSON.parse(await readFile(join(r.dir, 'releve.json'), 'utf8'));
  constat = JSON.parse(await readFile(join(r.dir, 'constat.json'), 'utf8'));
});
after(() => site.close());

/** La ligne du relevé d'un élément, par son id. @param {string} id */
const ligne = (id) => {
  const l = releve.lignes.find((/** @type {any} */ x) => x.sorte !== 'bloc' && x.extrait.includes(`id="${id}"`));
  assert.ok(l, `aucune ligne pour #${id}`);
  return l;
};

test('CJ1 le relevé dit l’affichage de chaque pièce, avec son motif', () => {
  const attendu = {
    envoyer: ['vue'],
    lettre: ['vue'],
    liste: ['vue'],
    guide: ['vue'],
    accepter: ['vue'],
    carte: ['vue'],
    anglais: ['non-affichee', 'non affichée dans cet état'],
    nom: ['non-affichee', 'non affichée dans cet état'],
    ville: ['non-affichee', 'non affichée dans cet état'],
    effacer: ['ecartee', 'ne peint rien'],
    depart: ['fondue', 'partie de « liste déroulante »'],
    dessous: ['a-confirmer', 'couverte'],
    coupe: ['a-confirmer', 'en partie visible'],
    inerte: ['a-confirmer', 'ne reçoit pas le pointeur'],
  };
  const lu = Object.fromEntries(Object.keys(attendu).map((id) => {
    const l = ligne(id);
    return [id, [l.affichage?.etat, ...(l.affichage?.motif ? [l.affichage.motif] : [])]];
  }));
  assert.deepEqual(lu, attendu);
  // La pièce fondue nomme la pièce qui la contient.
  assert.equal(ligne('depart').affichage.dans, ligne('liste').id);
});

test('CJ2 le constat compte les pièces vues et à confirmer, liste les autres à part ; la dette les dit', () => {
  const ids = (/** @type {any[]} */ xs) => xs.map((x) => x.id).sort();
  assert.deepEqual(ids(constat.tri.ecartees), [ligne('depart').id, ligne('effacer').id].sort());
  assert.deepEqual(ids(constat.tri.nonAffichees), [ligne('anglais').id, ligne('nom').id, ligne('ville').id].sort());
  assert.deepEqual(ids(constat.tri.aConfirmer), [ligne('coupe').id, ligne('dessous').id, ligne('inerte').id].sort());
  for (const x of [...constat.tri.ecartees, ...constat.tri.nonAffichees, ...constat.tri.aConfirmer]) assert.ok(x.type && x.motif && x.extrait, JSON.stringify(x));
  // Comptés : 7 vues (la recherche comprise) et 3 à confirmer ; ni écartées, ni non affichées, ni fondues.
  assert.equal(constat.chiffres.elements, 10);
  const comptes = constat.types.flatMap((/** @type {any} */ t) => t.versions.flatMap((/** @type {any} */ v) => v.fois)).reduce((a, b) => a + b, 0);
  assert.equal(comptes, 10);
  const aussi = detteDe({ constat, audit: null }).composants.aussi.join('\n');
  assert.match(aussi, /^2 pièces écartées : ce ne sont pas des composants\.$/m);
  assert.match(aussi, /^3 pièces non affichées dans cet état \(un panneau replié, une liste fermée\) : comptées à part, pour la migration du code\.$/m);
  assert.match(aussi, /^3 pièces à confirmer, comptées sous leur type\.$/m);
});

test('CJ3 un relevé d’avant ce pas se refait sans rien écarter', () => {
  const ancien = { ...releve, lignes: releve.lignes.map((/** @type {any} */ l) => {
    const { affichage, ...reste } = l;
    return reste;
  }) };
  const c = construireConstat(ancien);
  assert.deepEqual([c.tri.ecartees.length, c.tri.nonAffichees.length, c.tri.aConfirmer.length], [0, 0, 0]);
  assert.equal(c.chiffres.elements, releve.lignes.filter((/** @type {any} */ l) => l.sorte !== 'bloc').length);
});
