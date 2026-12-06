// @ts-check
/**
 * La feuille des rôles (D118) : ce que la revue par rôle écrit pour le développeur. Les pièges, écrits avant le code,
 * sur les pages de démo fixtures/marque-demo/roles/une.html (sa feuille, une.css) et deux.html (un bloc de style) :
 *   FR1 ce qui porte un rôle : l'office et les décisions ; hors système, plus tard et à décider n'en portent pas ;
 *   FR2 la feuille ajoutée : la règle de la source, sa propriété longue, la variable du rôle, la valeur d'aujourd'hui
 *       en repli ; tokens.css donne la valeur de la marque, sans renvoi ;
 *   FR3 posée sur la page, la feuille donne à la chose la couleur de son rôle, et ne touche pas ce qu'on a gardé ;
 *   FR4 une règle qui sert aussi à une chose sans rôle, ou d'un autre rôle, n'est pas écrite, et c'est dit ;
 *   FR5 un bloc de style dans la page n'est pas écrit, et c'est dit ;
 *   FR6 les règles pour le développeur : par composant et par endroit, ce qui est gardé, ce qui attend, ce qui n'est
 *       pas écrit et pourquoi ; aucun mot de l'outil ;
 *   FR7 l'écran de fin dit la feuille : à écrire, écrite, ou plus à jour après une décision ;
 *   FR8 le style d'un texte : taille, graisse et interligne du rôle, jamais la police ;
 *   FR9 la commande, sur une partie : elle lit le dernier relevé, les décisions et la marque du projet, écrit dans ses
 *       sorties, et sort en 1 tant qu'une chose n'est pas écrite en entier ; sans marque, une panne.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFixtureServers } from './helpers/serveur.js';
import { runComposants } from '../src/composants/run.js';
import { valeursDeMarque } from '../src/roles/roles.js';
import { deciderRole, lireDecisionsRoles, rolesTranches, vueDeLaRevue } from '../src/roles/revue.js';
import { ecrireLaFeuilleDesRoles, feuilleEcrite, REGLES_DES_ROLES } from '../src/roles/feuille.js';
import { ecranDeLaRevueParRole } from '../src/parcours/revue-par-role.js';
import { lancerChromium } from '../src/browser/lancement.js';

/** @type {{ origin: string, close: () => Promise<void> }} */
let site;
/** @type {import('../src/roles/roles.js').Roles} */
let roles;
/** @type {string} */
let dir;
/** Les décisions de la partie, et ce que l'outil a écrit. @type {string} */
let decisions;
/** @type {string} */
let sortie;
/** @type {Awaited<ReturnType<typeof ecrireLaFeuilleDesRoles>>} */
let bilan;

const ORBE = join(process.cwd(), 'tokens', 'orbe-cafe');
const marque = valeursDeMarque(ORBE);
/** @param {(c: import('../src/roles/roles.js').Chose) => boolean} f */
const chose = (f) => /** @type {import('../src/roles/roles.js').Chose} */ (roles.choses.find(f));
const encart = () => chose((c) => c.genre === 'aplat' && c.parametres.couleur === '#cfe3ff' && c.endroit === 'contenu');
const badge = () => chose((c) => c.genre === 'fond' && c.parametres.couleur === '#b0182a');
const doree = () => chose((c) => c.genre === 'fond' && c.parametres.couleur === '#f6e7c8');
const caseACocher = () => chose((c) => c.genre === 'paire' && c.exemple === 'Recevoir la lettre');
const titre = () => chose((c) => c.genre === 'paire' && c.emploi === 'titre 1');
/** @param {string} cle */
const dans = (cle) => /** @type {NonNullable<typeof bilan>['choses'][number]} */ (bilan.choses.find((x) => x.cle === cle));

before(async () => {
  site = await startFixtureServers();
  const r = await runComposants({ addresses: [`${site.origin}/roles/une.html`, `${site.origin}/roles/deux.html`], outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-feuille-')), waitMs: 100 });
  dir = r.dir;
  roles = JSON.parse(await readFile(join(r.dir, 'roles.json'), 'utf8'));
  decisions = join(mkdtempSync(join(tmpdir(), 'ds-lab-decisions-')), 'decisions-roles.json');
  sortie = mkdtempSync(join(tmpdir(), 'ds-lab-feuille-ecrite-'));
  assert.equal(deciderRole(decisions, roles, { geste: 'choisir', cle: encart().cle, role: 'background.brand.subtle' }, marque), null);
  assert.equal(deciderRole(decisions, roles, { geste: 'hors', cle: badge().cle }, marque), null);
  assert.equal(deciderRole(decisions, roles, { geste: 'plus-tard', cle: doree().cle }, marque), null);
  bilan = await ecrireLaFeuilleDesRoles({ dossier: dir, decisions, marque: ORBE, sortie, produit: 'Orbe Café', waitMs: 100, now: new Date('2026-12-06T10:00:00Z') });
});
after(() => site?.close());

test('FR1 ce qui porte un rôle : l’office et les décisions ; hors système, plus tard et à décider n’en portent pas', () => {
  const t = rolesTranches(roles, lireDecisionsRoles(decisions));
  assert.equal(t.length, roles.choses.length);
  const de = (/** @type {string} */ cle) => /** @type {(typeof t)[number]} */ (t.find((x) => x.chose.cle === cle));
  assert.deepEqual([de(encart().cle).etat, de(encart().cle).role, de(encart().cle).par], ['rôle', 'background.brand.subtle', 'toi']);
  // La même chose à un autre endroit a suivi : elle porte le rôle, elle aussi.
  const suit = t.filter((x) => x.chose.genre === 'aplat' && x.chose.parametres.couleur === '#cfe3ff' && x.chose !== encart());
  assert.equal(suit.length, 1);
  assert.deepEqual([suit[0].etat, suit[0].role], ['rôle', 'background.brand.subtle']);
  // Une chose d'office que personne n'a reprise porte son rôle, par l'outil.
  assert.deepEqual([de(titre().cle).etat, de(titre().cle).role, de(titre().cle).par], ['rôle', 'text.default', 'office']);
  assert.deepEqual([de(badge().cle).etat, de(badge().cle).role], ['hors système', null]);
  assert.deepEqual([de(doree().cle).etat, de(doree().cle).role], ['plus tard', null]);
  assert.deepEqual([de(caseACocher().cle).etat, de(caseACocher().cle).role], ['à décider', null]);
  // Une chose d'office reprise attend sa décision : elle n'a plus de rôle.
  const f = join(mkdtempSync(join(tmpdir(), 'ds-lab-decisions-')), 'decisions-roles.json');
  deciderRole(f, roles, { geste: 'reprendre', cle: titre().cle }, marque);
  const repris = rolesTranches(roles, lireDecisionsRoles(f)).find((x) => x.chose.cle === titre().cle);
  assert.deepEqual([repris?.etat, repris?.role], ['à décider', null]);
});

test('FR2 la feuille ajoutée : la règle de la source, la variable du rôle, la valeur d’aujourd’hui en repli ; tokens.css sans renvoi', () => {
  const ajout = readFileSync(join(sortie, 'roles', 'une.ajout.css'), 'utf8');
  // Le raccourci `background` de la source est redit en propriété longue, sous son sélecteur.
  assert.match(ajout, /\.encart \{\n\s*background-color: var\(--background-brand-subtle, #cfe3ff\);/);
  // L'office s'écrit aussi : le pied, son fond et son texte.
  assert.match(ajout, /footer \{[^}]*background-color: var\(--background-inverse, #222222\);/s);
  assert.match(ajout, /footer \{[^}]*color: var\(--text-on-inverse, #ffffff\);/s);
  // Le commentaire dit la chose, en mots d'usage, jamais une clé.
  assert.ok(ajout.includes(encart().nom), 'le nom de la chose');
  assert.ok(!ajout.includes('["aplat"'), 'aucune clé');
  const tokens = readFileSync(join(sortie, 'roles', 'tokens.css'), 'utf8');
  const valeur = marque.couleurs.get('background.brand.subtle');
  assert.match(tokens, new RegExp(`--background-brand-subtle: ${valeur};`));
  assert.ok(!/var\(/.test(tokens), 'chaque variable porte sa valeur, sans renvoi à une autre');
  // Seules les variables employées.
  assert.ok(!tokens.includes('--text-disabled'));
  assert.ok(bilan.ecrites > 0);
  assert.equal(dans(encart().cle).ecrit, 'écrite');
});

test('FR3 posée sur la page, la feuille donne à la chose la couleur de son rôle, et ne touche pas ce qu’on a gardé', async () => {
  const browser = await lancerChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await page.goto(`${site.origin}/roles/une.html`);
    const lire = () =>
      page.evaluate(() => {
        const c = (/** @type {string} */ s, /** @type {string} */ p) => getComputedStyle(/** @type {Element} */ (document.querySelector(s))).getPropertyValue(p);
        return { encart: c('.encart', 'background-color'), badge: c('.badge', 'background-color'), doree: c('.carte--doree', 'background-color'), pied: c('footer', 'background-color') };
      });
    const avant = await lire();
    await page.addStyleTag({ content: readFileSync(join(sortie, 'roles', 'tokens.css'), 'utf8') });
    await page.addStyleTag({ content: readFileSync(join(sortie, 'roles', 'une.ajout.css'), 'utf8') });
    const apres = await lire();
    const rgb = (/** @type {string} */ h) => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
    assert.equal(apres.encart, rgb(String(marque.couleurs.get('background.brand.subtle'))));
    assert.equal(apres.pied, rgb(String(marque.couleurs.get('background.inverse'))));
    assert.notEqual(apres.encart, avant.encart);
    // Gardé hors du système, et remis à plus tard : la valeur d'aujourd'hui.
    assert.equal(apres.badge, avant.badge);
    assert.equal(apres.doree, avant.doree);
  } finally {
    await browser.close();
  }
});

test('FR4 une règle qui sert aussi à une chose sans rôle n’est pas écrite, et c’est dit', () => {
  // `body { color }` donne sa couleur au titre, d'office, et au texte de la case à cocher, qui attend sa décision.
  const ajout = readFileSync(join(sortie, 'roles', 'une.ajout.css'), 'utf8');
  assert.ok(!/(^|\n)body \{/.test(ajout), 'la règle de body n’est pas reprise');
  const t = dans(titre().cle);
  assert.equal(t.ecrit, 'non écrite');
  assert.ok(t.causes.some((c) => c.startsWith('règle partagée')), t.causes.join(' ; '));
  assert.ok(t.causes.some((c) => c.includes(caseACocher().nom)), 'la cause nomme la chose qui partage la règle');
});

test('FR5 un bloc de style dans la page n’est pas écrit, et c’est dit', () => {
  const suit = /** @type {NonNullable<typeof bilan>['choses'][number]} */ (bilan.choses.find((x) => x.role === 'background.brand.subtle' && x.cle !== encart().cle));
  assert.equal(suit.ecrit, 'non écrite');
  assert.ok(suit.causes.some((c) => c.startsWith('bloc de style')), suit.causes.join(' ; '));
  assert.ok(!existsSync(join(sortie, 'roles', 'deux.ajout.css')));
});

test('FR6 les règles pour le développeur : par composant et par endroit, ce qui est gardé, ce qui attend, ce qui n’est pas écrit', () => {
  const md = readFileSync(join(sortie, REGLES_DES_ROLES), 'utf8');
  for (const t of ['## Charger les feuilles', '## Par composant', '## Hors composant, par endroit', '## Gardé hors du système', '## En attente', '## Non écrit, et pourquoi']) assert.ok(md.includes(t), t);
  // Aucun titre n'est une couleur : une règle tient à un composant ou à un endroit.
  for (const h of md.split('\n').filter((l) => l.startsWith('#'))) assert.ok(!/#[0-9a-f]{6}/.test(h), h);
  assert.ok(md.includes('### Contenu'));
  assert.match(md, /\| Fond sous « Offre de bienvenue » \| #cfe3ff \| background\.brand\.subtle \| `--background-brand-subtle` \| oui \|/);
  const garde = md.slice(md.indexOf('## Gardé hors du système'), md.indexOf('## En attente'));
  assert.ok(garde.includes('Nouveau'), 'le badge gardé');
  const attente = md.slice(md.indexOf('## En attente'), md.indexOf('## Non écrit, et pourquoi'));
  assert.ok(attente.includes('Filtre du jour') && attente.includes('Recevoir la lettre'), 'plus tard et à décider');
  const non = md.slice(md.indexOf('## Non écrit, et pourquoi'));
  assert.match(non, /### Règle partagée \(\d+\)/);
  // Une déclaration, une ligne : sa règle, sa feuille, et les emplois qu'elle sert.
  assert.equal(non.split('\n').filter((l) => l.startsWith('- `body { color }`, roles/une.css')).length, 1);
  assert.match(non, /- `body \{ color \}`, roles\/une\.css : .*Recevoir la lettre.*pas encore décidé/);
  // Les mots du développeur : ni clé, ni mot de l'outil.
  for (const mot of ['["', 'à toi', 'd’office', 'IA']) assert.ok(!md.includes(mot), mot);
  assert.ok(md.includes('tokens.css') && md.includes('une.ajout.css'));
});

test('FR7 l’écran de fin dit la feuille : à écrire, écrite, ou plus à jour après une décision', () => {
  const texte = (/** @type {string} */ html) => html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // Une revue finie : tout ce qui attend est remis à plus tard.
  const f = join(mkdtempSync(join(tmpdir(), 'ds-lab-decisions-')), 'decisions-roles.json');
  for (let i = 0; i < 200; i++) {
    const v = vueDeLaRevue(roles, lireDecisionsRoles(f));
    if (!v.ouverte) break;
    deciderRole(f, roles, { geste: 'plus-tard', cle: v.ouverte.chose.cle }, marque);
  }
  const ecran = (/** @type {import('../src/roles/feuille.js').FeuilleEcrite} */ feuille) =>
    texte(ecranDeLaRevueParRole(vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 2 }), { produit: 'Orbe Café', fil: '<nav class="fil"></nav>', captures: '/sorties/m', marque, choses: roles.choses, feuille }));
  const s = mkdtempSync(join(tmpdir(), 'ds-lab-feuille-ecrite-'));
  const sans = ecran(feuilleEcrite(s, roles, lireDecisionsRoles(f)));
  assert.ok(sans.includes('La feuille de tes rôles'), sans.slice(0, 400));
  assert.ok(sans.includes('écris la feuille des rôles'), 'la phrase à dire dans le chat');
  // Écrite, pour ces décisions : l'écran compte, et dit où.
  const d = lireDecisionsRoles(decisions);
  const ecrite = feuilleEcrite(sortie, roles, d);
  assert.equal(ecrite.etat, 'à jour');
  const h = texte(ecranDeLaRevueParRole(vueDeLaRevue(roles, d, { etape: 2 }), { produit: 'Orbe Café', fil: '<nav class="fil"></nav>', captures: '/sorties/m', marque, choses: roles.choses, feuille: ecrite }));
  assert.ok(!h.includes('La feuille de tes rôles'), 'pas avant la fin de la dernière page');
  // Une décision de plus : la feuille n'est plus à jour.
  const g = join(mkdtempSync(join(tmpdir(), 'ds-lab-decisions-')), 'decisions-roles.json');
  deciderRole(g, roles, { geste: 'choisir', cle: encart().cle, role: 'background.brand.subtle' }, marque);
  assert.equal(feuilleEcrite(sortie, roles, lireDecisionsRoles(g)).etat, 'plus à jour');
  assert.equal(feuilleEcrite(s, roles, lireDecisionsRoles(g)).etat, 'à écrire');
  const fini = ecran({ ...ecrite, etat: 'à jour' });
  assert.ok(fini.includes(`${bilan.ecrites} déclarations écrites`), fini.slice(0, 600));
  assert.ok(fini.includes('Retour à la marque'));
  assert.ok(ecran({ ...ecrite, etat: 'plus à jour' }).includes('plus à jour'));
});

test('FR8 le style d’un texte : taille, graisse et interligne du rôle, jamais la police', () => {
  const ajout = readFileSync(join(sortie, 'roles', 'une.ajout.css'), 'utf8');
  // Le titre 1, d'office : sa règle n'est qu'à lui.
  assert.match(ajout, /h1 \{[^}]*font-size: var\(--typography-heading-1-font-size, 32px\);/s);
  assert.match(ajout, /h1 \{[^}]*line-height: var\(--typography-heading-1-line-height, 40px\);/s);
  // La police n'est ni écrite, ni demandée : ni dans la feuille, ni dans ce qui n'est pas écrit.
  for (const f of [ajout, readFileSync(join(sortie, REGLES_DES_ROLES), 'utf8'), JSON.stringify(bilan.choses)]) assert.ok(!f.includes('font-family'));
  const tokens = readFileSync(join(sortie, 'roles', 'tokens.css'), 'utf8');
  assert.match(tokens, /--typography-heading-1-font-size: [\d.]+(rem|px);/);
});

test('FR9 la commande, sur une partie : le dernier relevé, les décisions et la marque du projet ; sortie 1 tant qu’il reste à écrire', async () => {
  const partie = mkdtempSync(join(tmpdir(), 'ds-lab-partie-'));
  const projet = join(partie, 'projet.json');
  const ecrire = (/** @type {string | undefined} */ brand) =>
    writeFileSync(projet, JSON.stringify({ product: 'Orbe Café', outputs: 'sorties', sites: [{ id: 'site', url: site.origin, pages: ['/roles/une.html', '/roles/deux.html'], ...(brand ? { brand } : {}) }] }));
  // Sans bloquer ce processus : il sert les pages de démo.
  const lancer = () =>
    /** @type {Promise<{ status: number | null, stdout: string, stderr: string }>} */ (
      new Promise((resolve) => {
        const p = spawn(process.execPath, ['src/cli/roles.js', projet]);
        let [stdout, stderr] = ['', ''];
        p.stdout.on('data', (x) => (stdout += x));
        p.stderr.on('data', (x) => (stderr += x));
        p.on('close', (status) => resolve({ status, stdout, stderr }));
      })
    );
  ecrire(join(ORBE, 'marque.resolver.json'));
  // Sans mesure : une panne, rien d'écrit.
  const sans = await lancer();
  assert.equal(sans.status, 2, sans.stderr);
  await runComposants({ addresses: [`${site.origin}/roles/une.html`, `${site.origin}/roles/deux.html`], outRoot: join(partie, 'sorties', 'composants', 'site'), waitMs: 100 });
  writeFileSync(join(partie, 'sorties', 'decisions-roles.json'), readFileSync(decisions));
  const r = await lancer();
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, new RegExp(`^${bilan.ecrites} déclarations écrites dans 1 feuille ajoutée`));
  for (const f of ['roles/une.ajout.css', 'roles/tokens.css', REGLES_DES_ROLES]) assert.ok(existsSync(join(partie, 'sorties', 'feuille-des-roles', f)), f);
  assert.equal(feuilleEcrite(join(partie, 'sorties', 'feuille-des-roles'), roles, lireDecisionsRoles(decisions)).etat, 'à jour');
  // Sans marque écrite : une panne.
  ecrire(undefined);
  const sansMarque = await lancer();
  assert.equal(sansMarque.status, 2);
  assert.match(sansMarque.stderr + sansMarque.stdout, /la marque n’est pas écrite/);
});
