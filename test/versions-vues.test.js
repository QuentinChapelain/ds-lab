// @ts-check
/**
 * Une version, c'est ce qu'on voit (D111) : les mesures, le fond et le texte d'une pièce ; la classe passe en détail.
 * Un piège par point, écrits avant le code, sur la page de démo fixtures/marque-demo/apparences/vues.html et sur des
 * relevés écrits à la main :
 *   VV1 le relevé garde le fond et le texte de chaque pièce : au repos, normalisés, « aucun » sans fond, « image » pour
 *       un dégradé ou une image, la couleur du premier texte visible (même dans un span coloré à part) ;
 *   VV2 une version est l'apparence, le fond et le texte : deux champs identiques de classes différentes font 1 version,
 *       deux cartes de mêmes classes et de mesures différentes en font 2, deux liens de même forme, gris et bleu, en font
 *       2 ; deux fonds presque identiques (ΔE 5) ne séparent pas ; la hauteur est ignorée pour un lien sans surface à
 *       lui, jamais pour un lien qui en a une ni pour une carte ;
 *   VV3 la classe et l'origine passent en détail : une version écrite de plusieurs façons le dit, ses classes, son
 *       origine, et combien d'emplois chacune ;
 *   VV4 le nom d'une version dit ce qui la distingue des autres versions du même composant, en mots simples, puis un
 *       exemple de texte entre guillemets ; une version seule de son composant n'a que son exemple ; deux couleurs du
 *       même nom : « clair » et « foncé » ; trois et plus : le code hex pour celles du milieu ;
 *   VV5 une clé stable, « <type> / <8 chiffres hex> », pour le fichier de décisions ; une ligne « garder » écrite avec
 *       l'ancien nom s'applique à la seule version qui contient cette écriture, et se liste non appliquée sinon ;
 *   VV6 les noms sous chaque image, quand une version en a plusieurs : 6 au plus, puis « et n autres » ;
 *   VV7 la clé ne bouge pas quand une couleur nouvelle, ailleurs, change la représentante d'un groupe de presque
 *       identiques ;
 *   VV8 une pastille de la couleur à côté de son nom, à l'écran de la dette ;
 *   VV9 une partie mesurée avant ce pas le dit : « Couleurs pas encore relevées », « demande au chat de refaire la
 *       mesure » ; une partie mesurée depuis ne le dit pas ;
 *   VV10 le nom préfère la couleur, la hauteur, l'arrondi : à pouvoir de séparation égal, fond, texte, hauteur, arrondi,
 *       bordure, taille, graisse ; une marge n'est citée que si rien d'autre ne sépare, même au prix de deux traits ;
 *   VV11 l'exemple d'un nom ne porte pas les glyphes d'une police d'icônes ; un nom fait d'un glyphe seul cède la place.
 * Le fichier de classement (une correction de l'humain écrite avant ce pas) : CL26, test/classement.test.js.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixtureServers } from './helpers/serveur.js';
import { runComposants } from '../src/composants/run.js';
import { construireConstat } from '../src/composants/constat.js';
import { idDe } from '../src/composants/pieces.js';
import { detteDe } from '../src/parcours/dette.js';
import { ligneDeComposant } from '../src/parcours/ecrans.js';
import { calculerEtat } from '../src/parcours/etat.js';
import { lireProjet } from '../src/parcours/projet.js';
import { pageDuParcours } from '../src/parcours/page.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** @type {{ origin: string, close: () => Promise<void> }} */
let site;
/** @type {any} */
let releveDemo;
/** @type {any} */
let constatDemo;

before(async () => {
  site = await startFixtureServers();
  const r = await runComposants({ addresses: [`${site.origin}/apparences/vues.html`], outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-vues-')), waitMs: 100 });
  releveDemo = JSON.parse(await readFile(join(r.dir, 'releve.json'), 'utf8'));
  constatDemo = JSON.parse(await readFile(join(r.dir, 'constat.json'), 'utf8'));
});
after(() => site?.close());

/** La ligne du relevé de la démo, par son nom calculé. @param {string} nom */
const ligneDemo = (nom) => {
  const l = releveDemo.lignes.find((/** @type {any} */ x) => x.sorte === 'role' && x.nom === nom);
  assert.ok(l, `aucune ligne pour « ${nom} »`);
  return l;
};
/** @param {any} c @param {string} nom */
const typeDe = (c, nom) => c.types.find((/** @type {any} */ t) => t.nom === nom);

/** Mesures d'un lien nu, bleu, sans fond. @param {number} [h] @param {object} [x] */
const M = (h = 20, x = {}) => ({ hauteur: h, rayons: [0, 0, 0, 0], bordures: [0, 0, 0, 0], marges: [0, 0, 0, 0], taille: 14, graisse: 400, fond: 'aucun', texte: '#1a56c4', ...x });
const NU = { texte: true, icone: false, menu: false, dansLeTexte: false, carte: false, surface: false };

/** Un relevé d'une page, écrit à la main : des liens nus par défaut. @param {any[]} ls */
function releve(ls) {
  const lignes = ls.map((o, index) => ({
    sorte: 'role', role: 'link', nom: 'Voir', texte: true, clavier: true, zone: [40, 40], piece: null, balise: 'a', classes: ['lien'],
    structure: NU, mesures: M(), chemin: `main:1>a:${index + 1}`, selecteur: 'a', endroit: 'contenu', extrait: '<a>Voir</a>',
    ...o, page: 0, index, id: idDe(0, index),
  }));
  return {
    outil: { nom: 'ds-lab', version: '0' }, date: '2026-12-04 17:00', site: 'http://exemple.test', fenetre: { width: 1366, height: 900 },
    frameworks: [], pages: [{ adresse: 'http://exemple.test/', nom: 'Accueil', statut: 200 }],
    lignes: /** @type {any[]} */ (lignes), captures: lignes.map((l) => l.id),
  };
}

test('VV1 le relevé garde le fond et le texte de chaque pièce, au repos', () => {
  assert.deepEqual([ligneDemo('Voir la carte').mesures.fond, ligneDemo('Voir la carte').mesures.texte], ['aucun', '#1a56c4'], 'un lien nu : aucun fond');
  assert.equal(ligneDemo('Mentions légales').mesures.texte, '#888888');
  assert.deepEqual([ligneDemo('Commander').mesures.fond, ligneDemo('Commander').mesures.texte], ['image', '#ffffff'], 'un dégradé : « image »');
  assert.deepEqual([ligneDemo('Nouveautés').mesures.fond, ligneDemo('Nouveautés').mesures.texte], ['#ffffff', '#b0182a'], 'le texte qu’on lit, dans son span');
  assert.deepEqual([ligneDemo('Nom').mesures.fond, ligneDemo('Nom').mesures.texte], ['#ffffff', '#222222'], 'un champ : la couleur de l’élément');
});

test('VV2 une version est l’apparence, le fond et le texte', () => {
  // Sur la démo : les trois cas de Quentin.
  assert.equal(typeDe(constatDemo, 'champ de texte').versions.length, 1, 'deux champs identiques, classes différentes : 1 version');
  assert.equal(typeDe(constatDemo, 'champ de texte').versions[0].fois, 2);
  assert.equal(typeDe(constatDemo, 'carte cliquable').versions.length, 2, 'deux cartes, mêmes classes, mesures différentes : 2 versions');
  assert.equal(typeDe(constatDemo, 'lien').versions.length, 2, 'deux liens de même forme, gris et bleu : 2 versions');
  // Presque identiques : un fond blanc et un fond à ΔE < 5 ne séparent pas ; un fond franchement autre, si.
  const fonds = (/** @type {string[]} */ f) => construireConstat(releve(f.map((fond) => ({ mesures: M(20, { fond }) })))).types[0].versions.length;
  assert.equal(fonds(['#ffffff', '#fafafa']), 1);
  assert.equal(fonds(['#ffffff', '#003373']), 2);
  // La hauteur : ignorée pour un lien sans surface à lui (un nom sur deux lignes), jamais pour un lien qui en a une, ni
  // pour une carte.
  const hauteurs = (/** @type {any} */ o) => construireConstat(releve([{ ...o, mesures: M(22) }, { ...o, mesures: M(44) }])).types[0].versions.length;
  assert.equal(hauteurs({}), 1, 'lien nu');
  assert.equal(hauteurs({ structure: { ...NU, surface: true } }), 2, 'lien à surface (habillé en bouton)');
  assert.equal(hauteurs({ structure: { ...NU, carte: true } }), 2, 'carte cliquable');
});

test('VV3 la classe et l’origine en détail : chaque écriture, ses classes, son origine, ses emplois', () => {
  const v = typeDe(constatDemo, 'champ de texte').versions[0];
  assert.deepEqual(
    v.ecritures.map((/** @type {any} */ e) => [e.classes.join(' '), e.origine, e.fois]),
    [['champ-a', 'Fait maison', 1], ['champ-b', 'Fait maison', 1]],
  );
  const dite = detteDe({ constat: constatDemo, audit: null }).composants.types.find((t) => t.affiche === 'TextField')?.versions[0];
  assert.equal(dite?.ecrite, 'Écrite de 2 façons dans le code : champ-a (Fait maison), 1 emploi ; champ-b (Fait maison), 1 emploi.');
  // Une seule écriture : où remplacer, sans compter les façons.
  const liens = detteDe({ constat: constatDemo, audit: null }).composants.types.find((t) => t.affiche === 'Link')?.versions ?? [];
  assert.equal(liens.find((x) => x.nom.startsWith('texte bleu'))?.ecrite, 'Dans le code : lien (Fait maison).');
  assert.equal(liens.find((x) => x.nom.startsWith('texte gris'))?.ecrite, 'Dans le code : lien lien--gris (Fait maison).');
});

test('VV4 le nom d’une version dit ce qui la distingue, puis un exemple ; les couleurs de même nom se départagent', () => {
  const liens = typeDe(constatDemo, 'lien').versions.map((/** @type {any} */ v) => v.libelle).sort();
  assert.deepEqual(liens, ['texte bleu, « Voir la carte »', 'texte gris, « Mentions légales »']);
  const gris = typeDe(constatDemo, 'lien').versions.find((/** @type {any} */ v) => v.libelle.startsWith('texte gris'));
  assert.deepEqual(gris.vu, { parts: [{ texte: 'texte gris', couleur: '#888888' }], exemple: 'Mentions légales' });
  // Des mesures, en mots.
  const cartes = typeDe(constatDemo, 'carte cliquable').versions.map((/** @type {any} */ v) => v.libelle);
  assert.ok(cartes.every((/** @type {string} */ l) => /^\d+ px de haut, « .+ »$/.test(l)), cartes.join(' | '));
  // Seule de son composant : son exemple suffit.
  assert.equal(typeDe(constatDemo, 'champ de texte').versions[0].libelle, '« Nom »');
  // Deux gris : clair et foncé ; trois : le code hex pour celui du milieu.
  const noms = (/** @type {string[]} */ t) =>
    construireConstat(releve(t.map((texte, i) => ({ nom: `L${i}`, mesures: M(20, { texte }) })))).types[0].versions.map((/** @type {any} */ v) => v.libelle).sort();
  assert.deepEqual(noms(['#333333', '#999999']), ['texte gris clair, « L1 »', 'texte gris foncé, « L0 »']);
  assert.deepEqual(noms(['#333333', '#666666', '#999999']), ['texte gris #666666, « L1 »', 'texte gris clair, « L2 »', 'texte gris foncé, « L0 »']);
  // Sans aucun texte : « sans texte », sans guillemets.
  assert.equal(construireConstat(releve([{ nom: '' }])).types[0].versions[0].libelle, 'sans texte');
});

test('VV5 une clé stable pour le fichier de décisions ; une ligne « garder » écrite avec l’ancien nom', () => {
  const t = typeDe(constatDemo, 'carte cliquable');
  for (const v of t.versions) assert.match(v.nom, /^carte cliquable \/ [0-9a-f]{8}$/);
  // La clé ne dépend que de ce qu'on voit : un autre texte, un autre chemin, une autre classe, la même clé.
  const a = construireConstat(releve([{ nom: 'Voir' }])).types[0].versions[0].nom;
  const b = construireConstat(releve([{ nom: 'Lire', chemin: 'footer:1>a:9', classes: ['autre'] }])).types[0].versions[0].nom;
  assert.equal(a, b);
  // L'ancien nom : une seule version contient cette écriture, la ligne s'y applique.
  const r = releve([{ classes: ['champ-a'], role: 'textbox', structure: undefined }, { classes: ['champ-b'], role: 'textbox', structure: undefined }]);
  const c = construireConstat(r, { garder: [{ type: 'champ de texte', version: 'champ de texte / Fait maison / champ-b' }], blocs: [] });
  assert.equal(c.types[0].garder, c.types[0].versions[0].nom);
  assert.deepEqual(c.decisionsSansCible, []);
  // Une écriture dans deux versions : la ligne n'est pas appliquée, et se liste.
  const d = construireConstat(releve([{ mesures: M(20) }, { mesures: M(20, { texte: '#888888' }) }]), { garder: [{ type: 'lien', version: 'lien / Fait maison / lien' }], blocs: [] });
  assert.equal(d.types[0].garder, null);
  assert.match(d.decisionsSansCible[0]?.texte ?? '', /« lien \/ Fait maison \/ lien » : écrite avec l'ancien nom, elle est dans 2 versions/);
});

test('VV6 les noms sous chaque image, quand une version en a plusieurs ; 6 au plus, puis « et n autres »', () => {
  const noms = ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept'];
  const r = releve([...noms.map((nom) => ({ nom, mesures: M(22) })), { nom: 'Le nom sur deux lignes', mesures: M(44) }]);
  const c = construireConstat(r);
  assert.equal(c.types[0].versions.length, 1, 'un lien nu sur deux lignes : la même version');
  const v = detteDe({ constat: c, audit: null }).composants.types[0].versions[0];
  assert.deepEqual(
    v.images.map((x) => [x.noms, x.nomsEnPlus]),
    [[['Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six'], 1], [['Le nom sur deux lignes'], 0]],
  );
  const html = ligneDeComposant(detteDe({ constat: c, audit: null }).composants.types[0], 'captures');
  assert.match(html, /<figure><img [^>]*><figcaption class="noms">Un, Deux, Trois, Quatre, Cinq, Six et 1 autre<\/figcaption><\/figure>/);
  assert.match(html, /<figcaption class="noms">Le nom sur deux lignes<\/figcaption>/);
  // Une seule image : les noms sous la rangée, comme avant.
  const seule = ligneDeComposant(detteDe({ constat: construireConstat(releve([{ nom: 'Un' }, { nom: 'Deux' }])), audit: null }).composants.types[0], 'captures');
  assert.doesNotMatch(seule, /<figure>/);
  assert.match(seule, /<p class="noms">Un et Deux<\/p>/);
});

test('VV7 la clé ne bouge pas quand une couleur nouvelle, ailleurs, change la représentante d’un groupe', () => {
  // Un lien gris foncé, deux fois #333333 et une fois #373839 (à ΔE < 5) : une version.
  const liens = [{ mesures: M(20, { texte: '#333333' }) }, { mesures: M(20, { texte: '#333333' }) }, { mesures: M(20, { texte: '#373839' }) }];
  const avant = construireConstat(releve(liens));
  // Ailleurs, cinq champs écrits en #373839 : sur tout le relevé, #373839 deviendrait la représentante du groupe.
  const champs = Array.from({ length: 5 }, () => ({ role: 'textbox', structure: undefined, classes: ['champ'], mesures: M(40, { fond: '#ffffff', texte: '#373839' }) }));
  const apres = construireConstat(releve([...liens, ...champs]));
  const lien = (/** @type {any} */ c) => typeDe(c, 'lien').versions;
  assert.equal(lien(avant).length, 1);
  assert.equal(lien(apres).length, 1);
  assert.equal(lien(apres)[0].nom, lien(avant)[0].nom, 'la même clé');
  assert.equal(lien(apres)[0].texte, '#333333', 'la couleur de la version : la plus employée de ses pièces');
});

test('VV8 une pastille de la couleur à côté de son nom, à l’écran de la dette', () => {
  const t = detteDe({ constat: constatDemo, audit: null }).composants.types.find((x) => x.affiche === 'Link');
  assert.ok(t);
  const html = ligneDeComposant(t, 'captures');
  assert.match(html, /<svg [^>]*aria-hidden="true"><rect [^>]*fill="#888888"[^>]*\/><\/svg>texte gris/);
  assert.match(html, /<svg [^>]*aria-hidden="true"><rect [^>]*fill="#1a56c4"[^>]*\/><\/svg>texte bleu/);
});

/** Texte visible, balises ôtées. @param {string} html */
const visible = (html) => html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** L'écran de la dette de la partie fixtures/parcours/constat, copiée ; `recente` : son constat refait depuis ce pas. @param {boolean} recente */
const ecranDette = (recente) => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'ds-lab-couleurs-')));
  cpSync(join(ROOT, 'fixtures', 'parcours', 'constat'), d, { recursive: true });
  if (recente) {
    const fc = join(d, 'sorties/composants/orbe/127.0.0.1_4173/2026-11-24T1330/constat.json');
    writeFileSync(fc, JSON.stringify({ ...JSON.parse(readFileSync(fc, 'utf8')), couleursRelevees: true }));
  }
  return visible(pageDuParcours(calculerEtat(lireProjet(join(d, 'projet.json')), { base: ROOT })));
};

test('VV9 une partie mesurée avant ce pas dit que les couleurs ne sont pas relevées, et quoi faire', () => {
  assert.equal(construireConstat(releve([{ mesures: { ...M(), fond: undefined, texte: undefined } }])).couleursRelevees, false);
  assert.equal(construireConstat(releve([{}])).couleursRelevees, true);
  assert.equal(constatDemo.couleursRelevees, true);
  const vieille = ecranDette(false);
  assert.ok(vieille.includes('Couleurs pas encore relevées'), vieille.slice(0, 600));
  assert.ok(vieille.includes('demande au chat de refaire la mesure'));
  assert.ok(vieille.indexOf('Couleurs pas encore relevées') > vieille.indexOf('Les composants'), 'en tête des composants');
  assert.doesNotMatch(ecranDette(true), /Couleurs pas encore relevées/);
});

test('VV10 le nom préfère la couleur, la hauteur, l’arrondi ; une marge n’est citée que si rien d’autre ne sépare', () => {
  /** Les noms de cartes cliquables, par leur texte. @param {Record<string, object>} vs */
  const noms = (vs) =>
    Object.fromEntries(
      construireConstat(releve(Object.entries(vs).map(([nom, x]) => ({ nom, structure: { ...NU, carte: true }, mesures: M(40, x) }))))
        .types[0].versions.map((/** @type {any} */ v) => [v.vu.exemple, v.libelle]),
    );
  // Une marge et une hauteur séparent : la hauteur.
  assert.deepEqual(noms({ A: { marges: [8, 8, 8, 8] }, B: { hauteur: 48, marges: [12, 12, 12, 12] } }), { A: '40 px de haut, « A »', B: '48 px de haut, « B »' });
  // Une marge et une taille de texte, une marge et une graisse : la taille, la graisse.
  assert.deepEqual(noms({ A: { marges: [8, 8, 8, 8] }, B: { taille: 16, marges: [12, 12, 12, 12] } }), { A: 'texte de 14 px, « A »', B: 'texte de 16 px, « B »' });
  assert.deepEqual(noms({ A: { marges: [8, 8, 8, 8] }, B: { graisse: 700, marges: [12, 12, 12, 12] } }), { A: 'texte normal, « A »', B: 'texte gras, « B »' });
  // Un arrondi et une bordure : l'arrondi.
  assert.deepEqual(noms({ A: {}, B: { rayons: [8, 8, 8, 8], bordures: [1, 1, 1, 1] } }), { A: 'coins droits, « A »', B: 'arrondi de 8 px, « B »' });
  // Une marge sépare A des deux autres d'un coup ; une hauteur et une taille, chacune d'une seule : les deux, pas la marge.
  assert.equal(
    noms({ A: { marges: [8, 8, 8, 8] }, B: { hauteur: 48 }, C: { taille: 16 } }).A,
    '40 px de haut, texte de 14 px, « A »',
  );
  // Rien d'autre ne sépare : la marge.
  assert.deepEqual(noms({ A: {}, B: { marges: [12, 12, 12, 12] } }), { A: 'sans marge intérieure, « A »', B: 'marge intérieure de 12 px, « B »' });
});

test('VV11 l’exemple d’un nom ne porte pas les glyphes d’une police d’icônes', () => {
  const libelles = (/** @type {string[]} */ ns) =>
    construireConstat(releve(ns.map((nom, i) => ({ nom, mesures: M(20, { texte: i ? '#888888' : '#1a56c4' }) })))).types[0].versions.map((/** @type {any} */ v) => v.libelle).sort();
  assert.deepEqual(libelles(['\u{F1180} Étudiant  Inscrivez-vous', '']), ['texte bleu, « Étudiant Inscrivez-vous »', 'texte gris, sans texte']);
  // Un nom fait d'un glyphe seul cède la place au nom suivant de la version.
  assert.equal(construireConstat(releve([{ nom: '' }, { nom: '' }, { nom: 'Voir' }])).types[0].versions[0].libelle, '« Voir »');
});
