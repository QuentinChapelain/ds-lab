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
 * Grouper par structure, commit (c), sur fixtures/composants-justes/structures.html :
 *   CJ4 dans un type, une structure par groupe : bouton avec texte, avec texte et icône (svg), à icône seule (svg, ou
 *       mot d'une police d'icônes), à menu (aria-haspopup) ; lien, avec icône, à icône seule, dans le texte, carte
 *       cliquable ; un lien habillé en bouton compte en bouton, son rôle reste « link » dans le relevé ;
 *   CJ5 une seule table des noms du métier, en anglais : chaque type que l'outil peut donner y est ; l'écran de la dette,
 *       le constat (HTML et Markdown) et le tri les disent en anglais seul, les fichiers gardent la clé française ;
 *   CJ6 l'image d'un lien coupé sur plusieurs lignes ne prend que ses lignes : sa largeur est celle de la plus longue,
 *       sa hauteur leur somme, sans les mots voisins.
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
import { typeDe, TYPES_PAR_ROLE, TYPES_DE_STRUCTURE, nomDuType } from '../src/composants/pieces.js';
import { lancerChromium } from '../src/browser/lancement.js';
import { ecrireConstat } from '../src/report/constat.js';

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

/** Le relevé et le constat de la page des structures. @type {{ releve: any, constat: any, dir: string }} */
let st;
const structures = async () => {
  if (st) return st;
  const r = await runComposants({ addresses: [`${site.origin}/structures.html`], outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-structures-')), waitMs: 300 });
  st = { releve: JSON.parse(await readFile(join(r.dir, 'releve.json'), 'utf8')), constat: JSON.parse(await readFile(join(r.dir, 'constat.json'), 'utf8')), dir: r.dir };
  return st;
};
/** @param {any} rel @param {string} id */
const ligneDe = (rel, id) => {
  const l = rel.lignes.find((/** @type {any} */ x) => x.sorte !== 'bloc' && x.extrait.includes(`id="${id}"`));
  assert.ok(l, `aucune ligne pour #${id}`);
  return l;
};

test('CJ4 une structure par groupe, dans chaque type', async () => {
  const { releve: rel } = await structures();
  const attendu = {
    enregistrer: 'bouton avec texte',
    ajouter: 'bouton avec texte et icône',
    fermer: 'bouton à icône seule',
    plus: 'bouton à icône seule',
    options: 'bouton à menu',
    tout: 'lien',
    partager: 'lien à icône seule',
    telecharger: 'lien avec icône',
    inscription: 'bouton avec texte',
    article: 'carte cliquable',
    guide: 'lien dans le texte',
    // Ajoutés après la preuve sur un site réel : un onglet souligné reste un lien ; un lien en ligne de 120 px de haut
    // n'est pas dans le texte.
    onglet: 'lien',
    groupe: 'lien à icône seule',
  };
  assert.deepEqual(Object.fromEntries(Object.keys(attendu).map((id) => [id, typeDe(ligneDe(rel, id))])), attendu);
  assert.equal(ligneDe(rel, 'inscription').role, 'link', 'le relevé garde le rôle calculé');
});

test('CJ5 une seule table des noms du métier, en anglais, à l’écran ; la clé française dans les fichiers', async () => {
  const { constat: c, dir } = await structures();
  const produits = [...new Set([...Object.values(TYPES_PAR_ROLE), ...TYPES_DE_STRUCTURE, 'carte', 'puce', 'avatar', 'badge'])];
  for (const t of produits) assert.match(nomDuType(t), /^[A-Z][A-Za-z]+( \([a-z +]+\))?$/, `${t} : ${nomDuType(t)}`);
  assert.deepEqual(
    ['bouton avec texte', 'bouton avec texte et icône', 'bouton à icône seule', 'bouton à menu', 'lien', 'lien avec icône', 'lien à icône seule', 'lien dans le texte', 'carte cliquable', 'champ de texte', 'liste déroulante'].map(nomDuType),
    ['Button', 'Button (icon + text)', 'IconButton', 'MenuButton', 'Link', 'Link (icon + text)', 'IconLink', 'Link (inline)', 'CardLink', 'TextField', 'Select'],
  );
  // Les fichiers gardent la clé française.
  assert.ok(c.types.some((/** @type {any} */ t) => t.nom === 'bouton à menu'));
  // L'écran de la dette, le constat et le tri : le nom anglais seul.
  const dette = detteDe({ constat: c, audit: null }).composants.types.map((t) => t.affiche);
  assert.ok(dette.includes('MenuButton') && dette.includes('CardLink'), dette.join(', '));
  const html = await readFile(join(dir, 'constat.html'), 'utf8');
  const md = await readFile(join(dir, 'constat.md'), 'utf8');
  assert.match(html, /<h3>MenuButton<\/h3>/);
  assert.match(md, /^### CardLink$/m);
  for (const fr of ['Bouton à menu', 'Carte cliquable', 'Lien dans le texte']) {
    assert.doesNotMatch(html, new RegExp(`<h3>${fr}</h3>|nom-type">${fr}<`));
    assert.doesNotMatch(md, new RegExp(`^### ${fr}$`, 'm'));
  }
  // Le tri : la clé française dans constat.json, le nom anglais à l'écran, motif compris.
  assert.ok(constat.tri.ecartees.some((/** @type {any} */ x) => x.type === 'champ de texte' && x.motif === 'partie de « liste déroulante »'));
  const d = await mkdtemp(join(tmpdir(), 'ds-lab-justes-ecran-'));
  await ecrireConstat(d, releve, constat, new Map());
  const ecran = await readFile(join(d, 'constat.html'), 'utf8');
  assert.match(ecran, /<li>TextField : partie de « Select »/);
  assert.doesNotMatch(ecran, /partie de « liste déroulante »|<li>champ de texte/);
});

test('CJ6 l’image d’un lien coupé sur plusieurs lignes ne prend que ses lignes', async () => {
  const { releve: rel, dir } = await structures();
  const l = ligneDe(rel, 'guide');
  const png = await readFile(join(dir, 'captures', `${l.id}.png`));
  const [largeur, hauteur] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const browser = await lancerChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await page.goto(`${site.origin}/structures.html`);
    // Les lignes qui ont une surface : une espace en fin de ligne donne une boîte vide.
    const lignes = await page.evaluate(() =>
      [...(/** @type {Element} */ (document.getElementById('guide'))).getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => [r.width, r.height]),
    );
    assert.ok(lignes.length >= 2, `${lignes.length} ligne(s)`);
    const densite = rel.densite ?? 2;
    assert.ok(Math.abs(largeur - Math.round(Math.max(...lignes.map((x) => x[0])) * densite)) <= 2 * densite, `largeur ${largeur} pour ${JSON.stringify(lignes)}`);
    assert.ok(Math.abs(hauteur - Math.round(lignes.reduce((s, x) => s + x[1], 0) * densite)) <= 2 * densite, `hauteur ${hauteur} pour ${JSON.stringify(lignes)}`);
  } finally {
    await browser.close();
  }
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
