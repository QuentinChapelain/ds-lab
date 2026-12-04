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
 * La ligne d'un composant se lit, écrits avant le code :
 *   CL6 la ligne d'un composant, de haut en bas : le compte et le nom, puis le texte sur toute la largeur (versions,
 *       emplois, qui a classé et pourquoi), puis les rangées des versions ;
 *   CL7 toutes les pièces d'un groupe de boutons ou de liens se nomment : chaque version dit les noms de ses pièces,
 *       ou les compte, et leurs emplois font ceux de la version ;
 *   CL8 une version n'est jamais sans image, même née d'un classement ;
 *   CL9 « Voir tous les composants » dit qui a classé, avec le motif, en HTML et en Markdown ;
 *   CL10 un motif de plus de 100 caractères est refusé à l'écriture ; un fichier déjà écrit se lit encore.
 * La dette dit si le classement est fait, un piège par point, écrits avant le code :
 *   CL11 l'écran dit ce qui attend, en tête des composants : les groupes que personne n'a regardés, par leur nombre et
 *        leur nom, « pas encore classés », jamais « en cours » ;
 *   CL12 l'écran se recharge seul toutes les 2 secondes tant que des groupes attendent, et s'arrête 5 minutes après la
 *        fin de la mesure (la ligne reste, immobile) ; sans fin de mesure lue, ou revu, il ne se recharge pas ;
 *   CL13 une partie sans groupe à classer ne dit rien et ne change pas, que la mesure soit fraîche ou non ;
 *   CL14 docs/commandes.md dit la limite de 100 caractères du motif de npm run classer.
 * Une rangée par version, les pièces en texte, un piège par point, écrits avant le code :
 *   CL15 une rangée par version : son nom, son compte, « sans aucun style » dit en clair pour une version nue, puis ses
 *        images ;
 *   CL16 une image par apparence, pas par texte : douze pièces de même apparence et de textes différents font une image ;
 *        au-delà de 4 apparences, la rangée compte le reste ;
 *   CL17 les pièces en texte, sous les images : leurs noms, les plus employées d'abord, 6 au plus, puis « et n autres » ;
 *        un nom long est coupé ;
 *   CL18 le compte dit ce que le motif peut citer : les pièces présentes sur toutes les pages, hors des chiffres, sont
 *        dites « et n sur toutes les pages, non comptées » ;
 *   CL19 une pièce claire se voit : les images sont posées sur le fond discret du papier, par les variables du thème ;
 *   CL20 une même échelle pour toutes les images de la dette : leur taille en px CSS (les pixels de la capture divisés
 *        par sa densité), jamais rétrécies à une hauteur fixe ;
 *   CL21 la mesure garde une capture par pièce, pour le classement ; le constat ne porte plus la liste des pièces en
 *        images.
 * La reprise des rangées, un piège par point, écrits avant le code :
 *   CL22 aucune image n'est cernée : un trait autour d'elle se lirait comme une bordure du composant ;
 *   CL23 une grande pièce est réduite à 160 px de haut, à ses proportions, et la rangée le dit avec sa hauteur réelle
 *        (« Réduite : 420 px en vrai. ») ; une pièce de 160 px ou moins garde sa taille, sans rien dire ;
 *   CL24 une version dont aucune pièce n'a de nom écrit « sans texte » sous ses images ;
 *   CL25 le motif de l'IA n'est pas réécrit, mais dit les pièces que l'humain a classées ailleurs depuis :
 *        « dont 1 corrigé par toi depuis ».
 * Une version, c'est ce qu'on voit (D111), écrit avant le code :
 *   CL26 une correction de l'humain écrite avant ce pas (la pièce désignée par l'ancien nom de sa version, son
 *        écriture) s'applique encore après une nouvelle mesure, qui relève le fond et le texte.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixtureServers } from './helpers/serveur.js';
import { runComposants } from '../src/composants/run.js';
import { construireConstat } from '../src/composants/constat.js';
import { TYPES_A_CLASSER as TYPES_BOUTONS_LIENS, lireClassement, validerClassement } from '../src/composants/classement.js';
import { appliquerGeste } from '../src/parcours/classer.js';
import { detteDe } from '../src/parcours/dette.js';
import { ecranDeLaDette, ligneDeComposant } from '../src/parcours/ecrans.js';
import { AVANCEMENT, calculerEtat } from '../src/parcours/etat.js';
import { lireProjet } from '../src/parcours/projet.js';
import { pageDuParcours } from '../src/parcours/page.js';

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
  assert.equal(ligneDe('FilterChip')?.classe, 'Proposé par l’IA : des statuts côte à côte sous « Statut », l’actif en gras (dont 1 corrigé par toi depuis).');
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

/** La ligne de la dette d'un type, par son nom du métier. @param {any} c @param {string} affiche */
const ligneDette = (c, affiche) => {
  const t = detteDe({ constat: c, audit: null }).composants.types.find((x) => x.affiche === affiche);
  assert.ok(t, `aucune ligne ${affiche}`);
  return t;
};

test('CL6 la ligne d’un composant : le compte et le nom, puis le texte sur toute la largeur, puis les images', () => {
  const h = ligneDeComposant(ligneDette(constat, 'Pagination'), '/captures');
  assert.match(h, /^<section class="rang empile">/);
  const [cote, texte, preuve] = ['<div class="cote">', '<div class="texte">', '<div class="preuve">'].map((x) => h.indexOf(x));
  assert.ok(cote >= 0 && cote < texte && texte < preuve, h);
  // Le compte et le nom en haut ; le motif n'est pas dans la colonne du nom.
  assert.match(h.slice(cote, texte), /<span class="n">2<\/span><h3>Pagination<\/h3>/);
  assert.doesNotMatch(h.slice(cote, texte), /Proposé par/);
  assert.match(h.slice(texte, preuve), /2 versions pour 4 emplois.*Proposé par l’IA : 1, 2, 3 et Suivante/s);
  // Sous le texte, une rangée par version.
  assert.equal(rangees(h).length, 2);
});

test('CL7 toutes les pièces d’un groupe se nomment ; leurs emplois font ceux de la version', () => {
  const boutons = [...TYPES_BOUTONS_LIENS, 'pagination', 'puce de filtre'];
  for (const t of constat.types.filter((/** @type {any} */ x) => boutons.includes(x.nom)))
    for (const v of t.versions) {
      assert.ok(v.noms?.length, `${t.nom}, ${v.nomCode} : aucun nom`);
      assert.equal(v.noms.reduce((n, /** @type {any} */ p) => n + p.fois, 0), v.fois, `${t.nom}, ${v.nomCode}`);
    }
  const noms = type('pagination').versions.flatMap((/** @type {any} */ v) => v.noms.map((/** @type {any} */ p) => p.nom));
  assert.deepEqual(noms.sort(), ['1', '2', '3', 'Suivante']);
});

/** Les rangées d'une ligne de composant, une par version. @param {string} h */
const rangees = (h) => h.split('<div class="rangee">').slice(1);

/**
 * Douze liens d'une version à eux (la classe `lien-essai`), de même apparence, aux textes différents, ajoutés au
 * relevé ; `o` les change. Rend leur rangée.
 * @param {(i: number) => object} [o]
 */
const avecLiens = (o = () => ({})) => {
  // Un lien nu (sans surface à lui) : depuis D111, sa hauteur ne le distingue pas, ses apparences restent dans sa version.
  const modele = releve.lignes.find((/** @type {any} */ x) => x.sorte === 'role' && x.role === 'link' && (!x.affichage || x.affichage.etat === 'vue') && x.structure && !x.structure.surface && !x.structure.carte && !x.structure.dansLeTexte);
  assert.ok(modele, 'un lien modèle');
  // Une couleur à eux : depuis D111, une version est ce qu'on voit, et ces liens doivent faire la leur.
  const mesures = { ...modele.mesures, texte: '#7a1fa2' };
  const plus = Array.from({ length: 12 }, (_, i) => ({ ...modele, index: 900 + i, id: `p1-e${900 + i}`, classes: ['lien-essai'], piece: undefined, nom: `Groupe ${String.fromCharCode(65 + i)}`, chemin: `${modele.chemin}>x:${i + 1}`, mesures, ...o(i) }));
  const c = construireConstat({ ...releve, lignes: [...releve.lignes, ...plus], captures: [...releve.captures, ...plus.map((x) => x.id)] });
  const t = c.types.find((x) => x.versions.some((v) => v.nomCode === 'lien-essai'));
  assert.ok(t, 'le type des liens ajoutés');
  const d = detteDe({ constat: c, audit: null }).composants.types.find((x) => x.nom.toLowerCase() === t.nom);
  assert.ok(d, 'sa ligne');
  const r = rangees(ligneDeComposant(d, '/captures')).find((x) => x.includes('Dans le code : lien-essai (Fait maison).'));
  assert.ok(r, 'la rangée lien-essai');
  return /** @type {string} */ (r);
};

test('CL15 une rangée par version : son nom, son compte, « sans aucun style » en clair, puis ses images', () => {
  for (const t of detteDe({ constat, audit: null }).composants.types) {
    const r = rangees(ligneDeComposant(t, '/captures'));
    assert.equal(r.length, t.versions.length, t.affiche);
    t.versions.forEach((v, i) => {
      // Le nom, sans les pastilles de ses couleurs (D111).
      const [tete, reste] = [r[i].slice(0, r[i].indexOf('</p>')).replace(/<svg .*?<\/svg>/g, ''), r[i].slice(r[i].indexOf('</p>'))];
      assert.match(tete, new RegExp(`^<p class="titre-version"><strong>${v.nom}</strong> ${v.fois} emplois?`), `${t.affiche}, ${v.nom}`);
      assert.equal(/sans aucun style/.test(tete), v.sansStyle, `${t.affiche}, ${v.nom} : sans style`);
      // Ses images viennent après son titre, dans la rangée.
      assert.ok(/<img |class="sans-image"/.test(reste), `${t.affiche}, ${v.nom} : une image`);
    });
  }
  const p = rangees(ligneDeComposant(ligneDette(constat, 'Pagination'), '/captures'));
  assert.match(p.join(''), /<\/strong> 3 emplois, sans aucun style<\/p>.*<p class="ecrite">Dans le code : a \(Sans style\)\.<\/p>/s);
});

test('CL16 une image par apparence, pas par texte ; au-delà de 4 apparences, le reste est compté', () => {
  const r = avecLiens();
  assert.equal(r.match(/<img /g)?.length, 1, 'douze textes, une apparence : une image');
  // Six apparences : quatre images, puis le reste compté. Depuis D111, seul un lien nu en a plusieurs : six hauteurs.
  const six = avecLiens((i) => ({ mesures: { ...releve.lignes.find((/** @type {any} */ x) => x.role === 'link').mesures, texte: '#7a1fa2', hauteur: 20 + (i % 6) } }));
  assert.equal(six.match(/<img /g)?.length, 4);
  assert.match(six, /et 2 autres apparences, 4 emplois/);
});

test('CL17 les pièces en texte, sous les images : les plus employées d’abord, 6 au plus, puis « et n autres »', () => {
  // Le dernier groupe ajouté, vu trois fois, passe devant.
  const r = avecLiens((i) => (i >= 9 ? { nom: 'Groupe L' } : {}));
  const noms = r.slice(r.lastIndexOf('<img')).match(/<p class="noms">([^<]*)<\/p>/)?.[1];
  assert.ok(noms, 'les noms, après les images');
  assert.match(noms, /^Groupe L, /);
  assert.equal(noms.replace(/ et \d+ autres?$/, '').split(', ').length, 6);
  assert.match(noms, / et \d+ autres$/);
  // Un nom long est coupé, l'image reste.
  const long = avecLiens((i) => (i === 0 ? { nom: 'Le réseau des anciens élèves de toutes les grandes écoles de France' } : {}));
  assert.match(long, /Le réseau des anciens élèves de toutes l…/);
});

test('CL18 les pièces présentes sur toutes les pages sont dites, non comptées', () => {
  const v = { nomCode: 'btn', origineCle: 'equipe', fois: 1, capture: 'captures/p1-e1.png', apparences: [] };
  /** @param {number} elements */
  const note = (elements) => detteDe({ constat: { types: [{ nom: 'bouton à icône seule', fois: 1, versions: [v], gabarit: { elements, versions: [] } }] }, audit: null }).composants.types[0].note;
  assert.equal(note(3), '1 version pour 1 emploi, et 3 sur toutes les pages, non comptées');
  assert.equal(note(1), '1 version pour 1 emploi, et 1 sur toutes les pages, non comptée');
  assert.equal(note(0), '1 version pour 1 emploi');
});

test('CL19 une pièce claire se voit : fond discret du papier, par les variables du thème', () => {
  const h = pageDuParcours(partie({}));
  assert.match(h, /\.captures \{[^}]*background: var\(--background-subtle\)/);
});

test('CL22 aucune image n’est cernée : le trait se lirait comme une bordure du composant', () => {
  const h = pageDuParcours(partie({}));
  const regles = [...h.matchAll(/([^{}]*\bimg\b[^{}]*)\{([^}]*)\}/g)].filter(([, sel]) => /\.captures|\.rangee/.test(sel));
  assert.ok(regles.length, 'la règle des images des rangées');
  for (const [, sel, corps] of regles) assert.doesNotMatch(corps, /outline|border|box-shadow/, sel.trim());
});

test('CL23 une grande pièce est réduite à 160 px de haut, et la rangée le dit ; une petite garde sa taille', () => {
  const t = ligneDette(constat, 'Pagination');
  const [a, b] = t.versions.map((v) => v.images[0].capture);
  // La grande : 300 × 420 px, montrée à 160 px de haut, à ses proportions (300 × 160 / 420 = 114).
  const r = rangees(ligneDeComposant(t, '/captures', { [a]: [300, 420], [b]: [80, 160] }));
  assert.match(r[0], / width="114" height="160"/);
  assert.match(r[0], /<p class="plus">Réduite : 420 px en vrai\.<\/p>/);
  // À 160 px tout juste : sa taille, rien de dit.
  assert.match(r[1], / width="80" height="160"/);
  assert.doesNotMatch(r[1], /Réduite/);
});

test('CL24 une version dont aucune pièce n’a de nom écrit « sans texte »', () => {
  const r = avecLiens(() => ({ nom: '' }));
  assert.match(r, /<p class="noms">sans texte<\/p>/);
});

test('CL25 le motif de l’IA dit les pièces corrigées par l’humain depuis, sans être réécrit', () => {
  const c = type('puce de filtre').classement;
  assert.deepEqual(c.motifs.map((/** @type {any} */ m) => [m.motif, m.corriges]), [['des statuts côte à côte sous « Statut », l’actif en gras', 1]]);
  // Le motif de la pagination, que l'humain n'a pas touché, ne dit rien de plus.
  assert.doesNotMatch(String(ligneDette(constat, 'Pagination').classe), /corrigé/);
  // Deux corrigées : au pluriel.
  const deux = validerClassement({
    pieces: [
      ...lireClassement(CLASSEMENT).pieces,
      { piece: { version: 'bouton avec texte / Fait maison / filtre', nom: 'Payées', chemin: 'main.panneau:1>div.filtres:2>button.filtre:2' }, composant: 'Button', par: 'designer', motif: 'une action', date: '' },
    ],
  });
  assert.match(String(ligneDette(construireConstat(releve, undefined, { classement: deux }), 'FilterChip').classe), /l’actif en gras \(dont 2 corrigés par toi depuis\)\./);
});

test('CL26 une correction de l’humain écrite avant ce pas s’applique encore après une nouvelle mesure', () => {
  // Une nouvelle mesure : le relevé porte le fond et le texte de chaque pièce (D111).
  assert.ok(ligne('Toutes').mesures.fond && ligne('Toutes').mesures.texte, 'le relevé d’après');
  // Le fichier, écrit avant ce pas, désigne la pièce par son écriture : l'ancien nom de sa version.
  const entree = lireClassement(CLASSEMENT).pieces.find((p) => p.par === 'designer');
  assert.equal(entree?.piece.version, 'bouton avec texte / Fait maison / filtre');
  // Elle s'applique : « Toutes » est un bouton, classé par toi, dans une version nommée par sa clé.
  const bouton = type('bouton avec texte');
  assert.equal(bouton.classement.designer, 1);
  const v = bouton.versions.find((/** @type {any} */ x) => x.noms.some((/** @type {any} */ n) => n.nom === 'Toutes'));
  assert.ok(v, '« Toutes », dans une version du bouton');
  assert.match(v.nom, /^bouton avec texte \/ [0-9a-f]{8}$/);
  assert.ok(v.ecritures.some((/** @type {any} */ e) => e.nom === 'bouton avec texte / Fait maison / filtre'));
});

test('CL20 une même échelle : chaque image à sa taille en px CSS, jamais rétrécie à une hauteur fixe', () => {
  const e = partie({});
  const d = /** @type {NonNullable<typeof e.dette>} */ (e.dette);
  const h = pageDuParcours(e);
  assert.doesNotMatch(h, /\.captures img \{[^}]*max-height/);
  const imgs = [...h.matchAll(/<img src="[^"]*\/(captures\/p\d-e\d+\.png)"([^>]*)>/g)];
  assert.ok(imgs.length > 3, 'des images');
  for (const [, capture, attrs] of imgs) {
    const t = d.tailles[capture];
    assert.ok(t, `${capture} : sa taille`);
    assert.match(attrs, new RegExp(` width="${t[0]}" height="${t[1]}"`), capture);
  }
  // La densité de la capture : deux pixels par px CSS, la moitié de l'image.
  const deux = partie({ densite: 2 });
  const [c, t] = Object.entries(/** @type {NonNullable<typeof deux.dette>} */ (deux.dette).tailles)[0];
  assert.deepEqual(t, d.tailles[c].map((x) => Math.round(x / 2)));
});

test('CL21 la mesure garde une capture par pièce ; le constat ne porte plus la liste des pièces en images', () => {
  const pris = new Set(releve.captures);
  const vues = releve.lignes.filter((/** @type {any} */ l) => l.sorte === 'role' && (l.role === 'button' || l.role === 'link') && (!l.affichage || ['vue', 'a-confirmer'].includes(l.affichage.etat)));
  const cle = (/** @type {any} */ l) => JSON.stringify([(l.nom ?? '').trim(), l.mesures]);
  const photographiees = new Set(vues.filter((l) => pris.has(l.id)).map(cle));
  for (const l of vues) assert.ok(photographiees.has(cle(l)), `« ${l.nom} » sans capture`);
  for (const t of constat.types) assert.ok(!('pieces' in t) && !('piecesEnPlus' in t), t.nom);
});

test('CL8 une version n’est jamais sans image, même née d’un classement', () => {
  const avecOnglet = validerClassement({
    pieces: [...lireClassement(CLASSEMENT).pieces, { piece: { version: 'bouton avec texte / Fait maison / filtre', nom: 'En attente', chemin: 'main.panneau:1>div.filtres:2>button.filtre:3' }, composant: 'Tab', par: 'designer', motif: 'un onglet', date: '' }],
  });
  for (const c of [constat, construireConstat(releve, undefined, { classement: avecOnglet })])
    for (const t of c.types) for (const v of t.versions) assert.ok(v.capture || v.imageTombee, `${t.nom} : version « ${v.nom} » sans image`);
});

test('CL9 « Voir tous les composants » dit qui a classé, avec le motif', async () => {
  const html = await readFile(join(dossier, 'constat.html'), 'utf8');
  const md = await readFile(join(dossier, 'constat.md'), 'utf8');
  const dit = 'Proposé par l’IA : 1, 2, 3 et Suivante côte à côte dans la navigation « Pages ».';
  assert.ok(html.includes(dit), 'constat.html');
  assert.ok(md.includes(dit), 'constat.md');
  assert.ok(md.includes('Classé : '), 'constat.md, Button : la règle et l’humain');
});

test('CL10 un motif de plus de 100 caractères est refusé à l’écriture ; un fichier déjà écrit se lit encore', () => {
  const long = 'x'.repeat(101);
  assert.throws(() => appliquerGeste(lireClassement(CLASSEMENT), { groupe: 'lien', motif: long, par: 'ia' }, dossier, new Date()), /--motif : 100 caractères au plus \(101\)/);
  assert.doesNotThrow(() => appliquerGeste(lireClassement(CLASSEMENT), { groupe: 'lien', motif: 'x'.repeat(100), par: 'ia' }, dossier, new Date()));
  const piece = { version: 'lien / Sans style / a', nom: 'Contact', chemin: 'footer.pied:1>nav.pied-liens:1>a:2' };
  assert.doesNotThrow(() => validerClassement({ pieces: [{ piece, composant: 'Link', par: 'ia', motif: long, date: '' }] }));
});

// La dette dit si le classement est fait : la partie de la dette (fixtures/parcours/constat), copiée.
/** L'instant des pièges, fixe : l'écran ne dépend que de lui et des fichiers. */
const MAINTENANT = Date.parse('2026-12-04T00:30:00Z');
/** Cinq minutes, la durée choisie par Quentin (04/12/2026) ; le code a sa constante, le piège dit le chiffre. */
const CINQ_MINUTES = 5 * 60 * 1000;
const RECHARGE = /<meta http-equiv="refresh" content="2">/;
/** Texte visible, balises ôtées. @param {string} html */
const visible = (html) => html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/**
 * L'état de la partie de la dette, avec des groupes à classer (ou aucun : le constat tel quel) et une mesure finie
 * il y a `depuis` millisecondes (ou aucune fin lue : pas de fichier d'avancement).
 * @param {{ aClasser?: string[], depuis?: number, densite?: number }} o  densite : celle des captures, dite au constat
 */
const partie = ({ aClasser, depuis, densite }) => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'ds-lab-attente-')));
  cpSync(join(ROOT, 'fixtures', 'parcours', 'constat'), d, { recursive: true });
  if (aClasser || densite) {
    const fc = join(d, 'sorties/composants/orbe/127.0.0.1_4173/2026-11-24T1330/constat.json');
    const c = JSON.parse(readFileSync(fc, 'utf8'));
    if (aClasser) c.classement = { lu: false, aClasser };
    if (densite) c.densite = densite;
    writeFileSync(fc, JSON.stringify(c));
  }
  if (depuis !== undefined) {
    const av = join(d, 'sorties', AVANCEMENT);
    writeFileSync(av, '{ "pages": {}, "releves": {}, "raisons": {} }\n');
    const t = (MAINTENANT - depuis) / 1000;
    utimesSync(av, t, t);
  }
  const e = calculerEtat(lireProjet(join(d, 'projet.json')), { base: ROOT, maintenant: MAINTENANT });
  assert.equal(e.moment, 'dette');
  return e;
};

test('CL11 l’écran dit ce qui attend, en tête des composants : « pas encore classés », par leur nombre et leur nom', () => {
  const h = pageDuParcours(partie({ aClasser: ['lien', 'bouton avec texte'], depuis: 60_000 }));
  const composants = h.slice(h.indexOf('<h2 id="t-composants">'));
  const t = visible(composants);
  assert.ok(t.includes('2 groupes de boutons et de liens pas encore classés'), t.slice(0, 400));
  assert.ok(t.includes('Link et Button'), t.slice(0, 400));
  // En tête : avant la première ligne de composant.
  assert.ok(composants.indexOf('pas encore classés') < composants.indexOf('<section class="rang empile">'), 'avant les lignes');
  // L'outil ne sait pas si l'IA viendra : il ne promet rien.
  assert.doesNotMatch(t, /en cours|bientôt|patiente/i);
  const un = visible(pageDuParcours(partie({ aClasser: ['lien'], depuis: 60_000 })));
  assert.ok(un.includes('1 groupe de boutons et de liens pas encore classé'), un);
});

test('CL12 l’écran se recharge seul tant que des groupes attendent, et s’arrête 5 minutes après la fin de la mesure', () => {
  const aClasser = ['lien'];
  assert.match(pageDuParcours(partie({ aClasser, depuis: 60_000 })), RECHARGE, 'la mesure finie il y a une minute');
  assert.match(pageDuParcours(partie({ aClasser, depuis: CINQ_MINUTES - 1000 })), RECHARGE, 'juste avant cinq minutes');
  // Passé cinq minutes : immobile, la ligne reste.
  const tard = pageDuParcours(partie({ aClasser, depuis: CINQ_MINUTES + 1000 }));
  assert.doesNotMatch(tard, /http-equiv="refresh"/);
  assert.ok(visible(tard).includes('pas encore classé'), 'la ligne reste');
  // Sans fin de mesure lue : immobile.
  assert.doesNotMatch(pageDuParcours(partie({ aClasser })), /http-equiv="refresh"/);
  // Tout classé : plus de rechargement, même la mesure fraîche.
  assert.doesNotMatch(pageDuParcours(partie({ aClasser: [], depuis: 60_000 })), /http-equiv="refresh"/);
  // Revu : jamais.
  assert.doesNotMatch(ecranDeLaDette(partie({ aClasser, depuis: 60_000 }), { lecture: { temps: 'Mesurer', ecrans: [] } }), /http-equiv="refresh"/);
});

test('CL13 une partie sans groupe à classer ne dit rien et ne change pas', () => {
  const sans = pageDuParcours(partie({}));
  assert.doesNotMatch(visible(sans), /pas encore classé/);
  assert.doesNotMatch(sans, /http-equiv="refresh"/);
  // La mesure fraîche ou ancienne, aClasser vide ou absent : la même page, octet pour octet.
  for (const o of [{ depuis: 60_000 }, { depuis: CINQ_MINUTES + 1000 }, { aClasser: [], depuis: 60_000 }, { aClasser: [] }])
    assert.equal(pageDuParcours(partie(o)), sans, JSON.stringify(o));
});

test('CL14 docs/commandes.md dit la limite de 100 caractères du motif de npm run classer', () => {
  const l = readFileSync(join(ROOT, 'docs', 'commandes.md'), 'utf8').split('\n').find((x) => x.startsWith('npm run classer'));
  assert.ok(l, 'la ligne de npm run classer');
  assert.match(l, /--motif[^;]*100 caractères au plus/);
});
