// @ts-check
/**
 * L'IA classe, l'humain corrige (D110), sur la page de gestion du site fictif et un classement écrit à la main
 * (fixtures/marque-demo/classement.json). L'outil n'appelle aucune IA : le classement est une donnée d'entrée ; la
 * justesse d'un classement se juge en jouant, pas ici.
 *   CL1 le relevé dit ce qui entoure un bouton ou un lien : le conteneur (balise, classe, nom) et les noms de ses voisins ;
 *   CL2 le classement est appliqué : une pièce classée prend le type de son composant ; l'écran de la dette dit « proposé
 *       par l'IA » et son motif, « classé par la règle » pour le reste ; ce que l'IA ne reconnaît pas garde son type et se
 *       dit ; les groupes que personne n'a regardés sont listés ; les totaux ne changent pas ;
 *   CL3 la correction de l'humain gagne : sa pièce garde le composant qu'il a dit, et une entrée de l'IA sur elle est
 *       écartée, sans rien écrire ;
 *   CL4 un fichier mal formé est refusé, sa ligne nommée : un composant hors de la table, un auteur inconnu, un motif
 *       absent ; un groupe regardé n'est plus à classer ;
 *   CL5 sans classement, rien ne change à l'écran : aucune ligne ne dit qui a classé.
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
import { lireClassement, validerClassement } from '../src/composants/classement.js';
import { appliquerGeste } from '../src/parcours/classer.js';
import { detteDe } from '../src/parcours/dette.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLASSEMENT = join(ROOT, 'fixtures', 'marque-demo', 'classement.json');

/** @type {{ origin: string, close: () => Promise<void> }} */
let site;
/** @type {any} */
let releve;
/** @type {any} */
let constat;
/** @type {string} */
let dossier;

before(async () => {
  site = await startFixtureServers();
  const r = await runComposants({ addresses: [`${site.origin}/desordre/gestion.html`], classement: CLASSEMENT, outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-classement-')), waitMs: 300 });
  dossier = r.dir;
  releve = JSON.parse(await readFile(join(r.dir, 'releve.json'), 'utf8'));
  constat = JSON.parse(await readFile(join(r.dir, 'constat.json'), 'utf8'));
});
after(() => site.close());

/** La ligne du relevé d'un bouton ou d'un lien, par son nom calculé. @param {string} nom */
const ligne = (nom) => {
  const l = releve.lignes.find((/** @type {any} */ x) => x.sorte === 'role' && x.nom === nom);
  assert.ok(l, `aucune ligne pour « ${nom} »`);
  return l;
};
/** @param {string} nom */
const type = (nom) => constat.types.find((/** @type {any} */ t) => t.nom === nom);

test('CL1 le relevé dit le conteneur d’un bouton ou d’un lien et le nom de ses voisins', () => {
  assert.deepEqual(ligne('2').voisinage, { conteneur: 'nav.pagination aria-label="Pages"', voisins: ['1', '3', 'Suivante'] });
  assert.deepEqual(ligne('Payées').voisinage, { conteneur: 'div.filtres', voisins: ['Toutes', 'En attente', 'Annulées', 'Plus de filtres'] });
  // Un champ n'a pas de voisinage : seuls les boutons et les liens sont classés.
  assert.equal(ligne('Rechercher une commande').voisinage, undefined);
});

test('CL2 le classement appliqué ; l’écran dit « proposé par l’IA » et son motif, la règle pour le reste', () => {
  assert.equal(constat.classement.lu, true);
  assert.equal(type('pagination').fois, 4);
  assert.equal(type('pagination').classement.ia, 4);
  assert.equal(type('puce de filtre').fois, 3, 'Payées, En attente, Annulées ; Toutes est corrigé');
  const dette = detteDe({ constat, audit: null }).composants;
  const ligneDe = (/** @type {string} */ a) => dette.types.find((t) => t.affiche === a);
  assert.equal(ligneDe('Pagination')?.classe, 'Proposé par l’IA : 1, 2, 3 et Suivante côte à côte dans la navigation « Pages ».');
  assert.equal(ligneDe('FilterChip')?.classe, 'Proposé par l’IA : des statuts côte à côte sous « Statut », l’actif en gras.');
  assert.match(String(ligneDe('TextField')?.classe), /^Classé par la règle\.$/);
  // Ce que l'IA ne reconnaît pas garde son type, et se dit.
  assert.match(String(ligneDe('Button')?.classe), /L’IA ne reconnaît pas 1 pièce : il ouvre un panneau : ni un filtre ni une action seule\.$/);
  // Les liens, que personne n'a regardés, restent à classer.
  assert.deepEqual(dette.aClasser, ['Link']);
  // Les totaux ne changent pas : le classement range, il ne compte pas.
  const sans = construireConstat(releve);
  assert.equal(constat.chiffres.elements, sans.chiffres.elements);
});

test('CL3 la correction de l’humain gagne ; l’IA ne la réécrit pas', () => {
  const bouton = type('bouton avec texte');
  assert.equal(bouton.classement.designer, 1);
  assert.ok(bouton.classement.motifs.some((/** @type {any} */ m) => m.par === 'designer' && /remet la liste à zéro/.test(m.motif)));
  const dette = detteDe({ constat, audit: null }).composants.types.find((t) => t.affiche === 'Button');
  assert.match(String(dette?.classe), /1 par toi : Toutes remet la liste à zéro : une action/);
  const r = appliquerGeste(lireClassement(CLASSEMENT), { pieces: [ligne('Toutes').id], composant: 'FilterChip', motif: 'un statut', par: 'ia' }, dossier, new Date());
  assert.equal(r.ecrites, 0);
  assert.deepEqual(r.ecartees, [`${ligne('Toutes').id} « Toutes », déjà classée par l’humain`]);
});

test('CL4 un fichier mal formé est refusé, sa ligne nommée ; un groupe regardé n’est plus à classer', () => {
  const piece = { version: 'lien / Sans style / a', nom: 'Contact', chemin: 'footer.pied:1>nav.pied-liens:1>a:2' };
  const avec = (/** @type {any} */ e) => () => validerClassement({ pieces: [{ piece, composant: 'Link', par: 'ia', motif: 'un lien', date: '', ...e }] });
  assert.throws(avec({ composant: 'Carrousel' }), /pieces, ligne 1 : composant « Carrousel » hors de la table/);
  assert.throws(avec({ par: 'robot' }), /pieces, ligne 1 : par « robot » inconnu/);
  assert.throws(avec({ motif: ' ' }), /pieces, ligne 1 : « motif » est attendu/);
  assert.doesNotThrow(avec({ composant: null }));
  assert.throws(() => validerClassement({ groupes: [{ type: 'champ de texte', par: 'ia', motif: 'x', date: '' }] }), /hors des boutons et des liens/);
  const r = appliquerGeste(lireClassement(CLASSEMENT), { groupe: 'lien', motif: 'des liens de navigation et de pied de page', par: 'ia' }, dossier, new Date());
  assert.equal(r.ecrites, 1);
  assert.deepEqual(construireConstat(releve, undefined, { classement: r.classement }).classement.aClasser, []);
});

test('CL5 sans classement, l’écran ne dit pas qui a classé', () => {
  const sans = construireConstat(releve);
  assert.equal(sans.classement.lu, false);
  assert.ok(sans.classement.aClasser.includes('bouton avec texte'));
  assert.ok(detteDe({ constat: sans, audit: null }).composants.types.every((t) => t.classe === null));
});
