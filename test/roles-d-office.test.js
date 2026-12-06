// @ts-check
/**
 * Les rôles d'office (D112) : ce qui attend un rôle sur chaque page, compté par sa source, sans écran. Un piège par
 * point, écrits avant le code, sur les pages de démo fixtures/marque-demo/roles/une.html et deux.html :
 *   RO1 la chose à décider est un emploi avec ses paramètres, jamais la valeur seule : un titre et un paragraphe de même
 *       couleur font deux choses ; le même texte dans le contenu et dans l'en-tête aussi ; le même titre sur deux pages
 *       en fait une ;
 *   RO2 la table composant vers rôles est une donnée (tokens/commun/roles-des-composants.json) : chaque rôle qu'elle cite
 *       existe ; le champ reçoit ses rôles d'office, et la liste déroulante suit le champ ;
 *   RO3 les règles hors composant sont une donnée (tokens/commun/roles-hors-composant.json) : huit règles, leurs seuils
 *       écrits et dits « proposés » ; chacune tranche sur la démo ;
 *   RO4 quatre sources : par le composant, par une règle, proposé, à toi ; les cinq choix sur la table : bouton plein et
 *       à contour proposés, nu d'office ; carte blanche d'office, colorée proposée ; titre et appoint d'une carte d'office,
 *       son badge à toi ; lien teinté d'office, sans teinte proposé, de menu proposé en texte par défaut, sans style à
 *       lui ; la liste déroulante d'office, la case à cocher proposée ;
 *   RO5 le gabarit : ce qui est sur chaque page, au même endroit avec le même texte (l'en-tête, le menu, le pied), compté
 *       une fois, à part, et hors des pages ;
 *   RO6 « change l'aspect », seulement ce qui se voit, pour ce qui est attribué d'office : une couleur au-delà de ΔE 5, ou
 *       deux pas de taille ; un pas de taille seul, ou la graisse seule, rien ; sans marque saisie, « non mesuré » ;
 *   RO7 ce qui sort : roles.json, à côté du constat, par page dans l'ordre de la mesure, chaque chose comptée sur la
 *       première page où elle paraît, par son rang (deux pages peuvent avoir le même nom) ; un relevé d'avant le dit,
 *       « non relevés » ; une phrase dans les faits du chat.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixtureServers } from './helpers/serveur.js';
import { runComposants } from '../src/composants/run.js';
import { flattenTokens } from '../src/tokens/roles.js';
import { rolesDuReleve, phraseDesRoles, valeursDeMarque } from '../src/roles/roles.js';
import { deltaE, toLab } from '../src/lib/color.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const lire = (/** @type {string} */ f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));

/** @type {{ origin: string, close: () => Promise<void> }} */
let site;
/** @type {any} */
let roles;
/** @type {any} */
let releve;

before(async () => {
  site = await startFixtureServers();
  const r = await runComposants({ addresses: [`${site.origin}/roles/une.html`, `${site.origin}/roles/deux.html`], outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-roles-')), waitMs: 100 });
  roles = JSON.parse(await readFile(join(r.dir, 'roles.json'), 'utf8'));
  releve = JSON.parse(await readFile(join(r.dir, 'releve.json'), 'utf8'));
});
after(() => site?.close());

/** Les choses qui répondent à tous les champs donnés. @param {Record<string, any>} q */
const choses = (q) =>
  roles.choses.filter((/** @type {any} */ c) => Object.entries(q).every(([k, v]) => (k in c.parametres ? c.parametres[k] : c[k]) === v));
/** La seule chose qui répond. @param {Record<string, any>} q */
const chose = (q) => {
  const l = choses(q);
  assert.equal(l.length, 1, `${JSON.stringify(q)} : ${l.length} choses\n${JSON.stringify(roles.choses.map((/** @type {any} */ c) => [c.genre, c.emploi, c.endroit, c.parametres]), null, 0)}`);
  return l[0];
};
/** Source et rôle d'une chose. @param {Record<string, any>} q */
const dite = (q) => {
  const c = chose(q);
  return [c.source, c.role];
};

test('RO1 la chose est un emploi avec ses paramètres, jamais la valeur seule', () => {
  assert.ok(Array.isArray(releve.elements) && releve.elements.length > 0, 'le relevé garde les éléments');
  // Même couleur, même fond : un titre et un paragraphe font deux choses.
  const titre = chose({ genre: 'paire', emploi: 'titre 1', endroit: 'contenu' });
  const texte = chose({ genre: 'paire', emploi: 'texte', endroit: 'contenu', texte: '#222222', fond: '#ffffff' });
  assert.deepEqual([titre.parametres.texte, titre.parametres.fond], [texte.parametres.texte, texte.parametres.fond]);
  // Le même texte dans l'en-tête : une autre chose.
  assert.ok(chose({ genre: 'paire', emploi: 'texte', endroit: 'en-tête', texte: '#222222', fond: '#ffffff' }));
  // Le titre 1 sur les deux pages : une seule chose, comptée sur la première.
  assert.deepEqual([titre.page, titre.pages], ['une', ['une', 'deux']]);
});

test('RO2 la table composant vers rôles est une donnée ; le champ d’office, la liste déroulante le suit', () => {
  const table = lire('tokens/commun/roles-des-composants.json');
  const sem = flattenTokens(lire('tokens/commun/semantique.tokens.json'));
  const cites = Object.values(table.composants).flatMap((/** @type {any} */ c) => Object.values(c.parties).flatMap((/** @type {any} */ p) => [p.fond, p.texte, p.bordure, p.style].filter(Boolean)));
  assert.deepEqual(cites.filter((r) => !sem.has(r)), []);
  for (const c of Object.values(table.composants)) for (const p of Object.values(/** @type {any} */ (c).parties)) assert.ok(['composant', 'proposé'].includes(p.source) && p.raison);
  assert.deepEqual(dite({ genre: 'fond', composant: 'TextField' }), ['composant', 'background.surface']);
  assert.deepEqual(dite({ genre: 'bordure', composant: 'TextField' }), ['composant', 'border.strong']);
  assert.deepEqual(dite({ genre: 'paire', composant: 'TextField' }), ['composant', 'text.default']);
  assert.deepEqual(dite({ genre: 'style', composant: 'TextField' }), ['composant', 'typography.body.medium']);
  assert.deepEqual(dite({ genre: 'fond', composant: 'Select' }), ['composant', 'background.surface']);
});

test('RO3 les règles hors composant sont une donnée, leurs seuils dits proposés ; chacune tranche', () => {
  const r = lire('tokens/commun/roles-hors-composant.json');
  assert.deepEqual(r.regles.map((/** @type {any} */ g) => g.id), ['RG1', 'RG2', 'RG3', 'RG4', 'RG5', 'RG6', 'RG7', 'RG8']);
  for (const s of Object.values(r.seuils)) assert.equal(/** @type {any} */ (s).statut, 'proposé');
  const regle = (/** @type {Record<string, any>} */ q) => {
    const c = chose(q);
    return [c.source, c.regle, c.role];
  };
  assert.deepEqual(regle({ genre: 'style', emploi: 'titre 1', endroit: 'contenu' }), ['règle', 'RG1', 'typography.heading.1']);
  assert.deepEqual(regle({ genre: 'style', emploi: 'texte', endroit: 'contenu', taille: 16 }), ['règle', 'RG2', 'typography.body.medium']);
  assert.deepEqual(regle({ genre: 'style', emploi: 'libellé', endroit: 'contenu' }), ['règle', 'RG3', 'typography.label']);
  assert.deepEqual(regle({ genre: 'style', emploi: 'texte d’appoint', endroit: 'contenu' }), ['règle', 'RG4', 'typography.supporting-text']);
  assert.deepEqual(regle({ genre: 'paire', emploi: 'titre 1', endroit: 'contenu' }), ['règle', 'RG5', 'text.default']);
  assert.deepEqual(regle({ genre: 'paire', emploi: 'texte d’appoint', endroit: 'contenu' }), ['règle', 'RG5', 'text.secondary']);
  assert.deepEqual(regle({ genre: 'paire', emploi: 'texte', endroit: 'pied' }), ['règle', 'RG6', 'text.on-inverse']);
  assert.deepEqual(regle({ genre: 'aplat', endroit: 'contenu', source: 'règle' }), ['règle', 'RG7', 'background.subtle']);
  assert.deepEqual(regle({ genre: 'aplat', endroit: 'pied', couleur: '#222222' }), ['règle', 'RG7', 'background.inverse']);
  assert.deepEqual(regle({ genre: 'bordure', endroit: 'en-tête' }), ['règle', 'RG8', 'border.subtle']);
});

test('RO4 quatre sources ; les cinq choix sur la table', () => {
  // 1. La variante d'un bouton : plein et contour proposés, nu d'office ; son libellé d'office.
  assert.deepEqual(dite({ genre: 'fond', composant: 'Button', partie: 'plein' }), ['proposé', 'background.interactive.strong']);
  assert.deepEqual(dite({ genre: 'bordure', composant: 'Button', partie: 'contour' }), ['proposé', 'border.strong']);
  assert.deepEqual(dite({ genre: 'paire', composant: 'Button', partie: 'nu' }), ['composant', 'text.interactive']);
  assert.ok(choses({ genre: 'style', composant: 'Button' }).every((/** @type {any} */ c) => c.source === 'composant' && c.role === 'typography.label'));
  // 2. La carte blanche d'office, la carte colorée proposée.
  assert.deepEqual(dite({ genre: 'fond', composant: 'CardLink', partie: 'surface' }), ['composant', 'background.surface']);
  assert.deepEqual(dite({ genre: 'fond', composant: 'CardLink', partie: 'surface colorée' }), ['proposé', 'background.surface']);
  // 3. Titre et appoint d'une carte d'office ; son badge à toi.
  assert.ok(choses({ genre: 'style', composant: 'CardLink', partie: 'titre' }).every((/** @type {any} */ c) => c.source === 'composant' && c.role === 'typography.heading.3'));
  assert.deepEqual(dite({ genre: 'paire', composant: 'CardLink', partie: 'appoint' }), ['composant', 'text.secondary']);
  assert.deepEqual(dite({ genre: 'paire', composant: 'CardLink', partie: null, fond: '#b0182a' }), ['à toi', null]);
  // 4. Les liens : teinté d'office, sans teinte proposé, de menu proposé en texte par défaut ; aucun style à eux.
  assert.deepEqual(dite({ genre: 'paire', composant: 'Link', partie: 'teinté' }), ['composant', 'text.interactive']);
  assert.deepEqual(dite({ genre: 'paire', composant: 'Link', partie: 'sans teinte' }), ['proposé', 'text.interactive']);
  assert.deepEqual(dite({ genre: 'paire', composant: 'Link', partie: 'menu' }), ['proposé', 'text.default']);
  assert.deepEqual(choses({ genre: 'style', composant: 'Link' }), []);
  // 5. La liste déroulante d'office, la case à cocher proposée.
  assert.deepEqual(dite({ genre: 'paire', composant: 'Select' }), ['composant', 'text.default']);
  assert.deepEqual(dite({ genre: 'paire', composant: 'Checkbox' }), ['proposé', 'text.default']);
  // À toi : ce que ni le composant ni une règle ne tranchent.
  assert.deepEqual(dite({ genre: 'aplat', endroit: 'contenu', couleur: '#cfe3ff' }), ['à toi', null]);
  assert.deepEqual(dite({ genre: 'paire', emploi: 'titre 2', endroit: 'contenu' }), ['à toi', null]);
  assert.deepEqual([...new Set(roles.choses.map((/** @type {any} */ c) => c.source))].sort(), ['composant', 'proposé', 'règle', 'à toi']);
});

test('RO7 roles.json, par page dans l’ordre ; une chose comptée sur sa première page ; un relevé d’avant le dit', () => {
  assert.equal(roles.releves, true);
  assert.deepEqual(roles.pages.map((/** @type {any} */ p) => p.nom), ['une', 'deux']);
  for (const p of roles.pages) {
    const ici = roles.choses.filter((/** @type {any} */ c) => c.premiere === p.rang && !c.gabarit);
    assert.deepEqual(
      [p.choses, p.composant, p.regle, p.propose, p.aToi],
      [ici.length, ...['composant', 'règle', 'proposé', 'à toi'].map((s) => ici.filter((/** @type {any} */ c) => c.source === s).length)],
    );
  }
  assert.equal(roles.pages.reduce((/** @type {number} */ s, /** @type {any} */ p) => s + p.choses, 0) + roles.gabarit.choses, roles.choses.length);
  // La page deux n'apporte que ce qu'elle a de neuf : son titre 2 bleu, sa couleur et son style ; et son encart à côté,
  // le même aplat que celui de la page une à un autre endroit, avec son texte (D117).
  assert.deepEqual(
    roles.choses.filter((/** @type {any} */ c) => c.page === 'deux').map((/** @type {any} */ c) => [c.genre, c.emploi]).sort(),
    [['aplat', 'aplat'], ['paire', 'texte'], ['paire', 'titre 2'], ['style', 'texte'], ['style', 'titre 2']],
  );
  // Deux pages du même nom (un index et un autre index) : chacune compte les siennes.
  const memeNom = rolesDuReleve({ ...releve, pages: releve.pages.map((/** @type {any} */ p) => ({ ...p, nom: 'index' })) });
  assert.deepEqual(memeNom.pages.map((p) => p.choses), roles.pages.map((/** @type {any} */ p) => p.choses));
  // Un relevé d'avant n'a pas d'éléments : les rôles ne sont pas relevés.
  const vieux = rolesDuReleve({ ...releve, elements: undefined });
  assert.deepEqual([vieux.releves, vieux.pages, vieux.choses], [false, [], []]);
  // La phrase des faits : le gabarit, puis chaque page, dans l'ordre.
  assert.match(
    phraseDesRoles(roles),
    /^gabarit, une fois : \d+ d’office \(\d+ par composant, \d+ par règle\), \d+ proposées?, \d+ à toi ; page 1, une : \d+ d’office \(\d+ par composant, \d+ par règle\), \d+ proposées?, \d+ à toi ; page 2, deux : 2 d’office \(0 par composant, 2 par règle\), 0 proposée, 3 à toi ; change l’aspect : non mesuré, aucune marque saisie$/,
  );
  assert.equal(phraseDesRoles(vieux), 'non relevés : partie mesurée avant ; à la demande de l’humain, mesurer de nouveau ses pages');
  assert.equal(phraseDesRoles(null), phraseDesRoles(vieux));
});

test('RO5 le gabarit : l’en-tête, le menu et le pied comptés une fois, à part', () => {
  const g = (/** @type {Record<string, any>} */ q) => chose(q).gabarit;
  assert.equal(g({ genre: 'paire', emploi: 'texte', endroit: 'en-tête' }), true);
  assert.equal(g({ genre: 'paire', composant: 'Link', partie: 'menu' }), true);
  assert.equal(g({ genre: 'aplat', endroit: 'pied' }), true);
  assert.equal(g({ genre: 'bordure', endroit: 'en-tête' }), true);
  assert.equal(g({ genre: 'paire', emploi: 'titre 1', endroit: 'contenu' }), false, 'un autre texte sur chaque page');
  const dans = roles.choses.filter((/** @type {any} */ c) => c.gabarit);
  assert.deepEqual(
    [roles.gabarit.choses, roles.gabarit.composant, roles.gabarit.regle, roles.gabarit.propose, roles.gabarit.aToi],
    [dans.length, ...['composant', 'règle', 'proposé', 'à toi'].map((s) => dans.filter((/** @type {any} */ c) => c.source === s).length)],
  );
  assert.ok(roles.gabarit.choses >= 7);
  // Une seule page : pas de gabarit.
  const seule = rolesDuReleve({ ...releve, pages: [releve.pages[0]], lignes: releve.lignes.filter((/** @type {any} */ l) => l.page === 0), elements: releve.elements.filter((/** @type {any} */ e) => e.page === 0) });
  assert.equal(seule.gabarit.choses, 0);
});

test('RO6 change l’aspect : ce qui se voit, d’office ; sans marque, non mesuré', () => {
  // Sans marque : chaque chose d'office dit « non mesuré » ; une chose proposée ou à toi ne dit rien.
  for (const c of roles.choses)
    assert.deepEqual(c.aspect, c.source === 'composant' || c.source === 'règle' ? { mesure: false, raison: 'non mesuré, aucune marque saisie' } : null);
  // Une marque écrite à la main : les valeurs de ses rôles et ses pas de taille.
  const marque = {
    couleurs: new Map([['text.default', '#222222'], ['background.inverse', '#000000'], ['text.on-inverse', '#ffffff']]),
    tailles: new Map([['typography.heading.1', 32], ['typography.supporting-text', 12], ['typography.body.medium', 20], ['typography.label', 16]]),
    pas: [12, 14, 16, 18, 20, 24, 32],
  };
  const avec = rolesDuReleve(releve, { marque });
  const a = (/** @type {Record<string, any>} */ q) => {
    const l = avec.choses.filter((/** @type {any} */ c) => Object.entries(q).every(([k, v]) => (k in c.parametres ? c.parametres[k] : c[k]) === v));
    assert.equal(l.length, 1, JSON.stringify(q));
    return l[0].aspect;
  };
  assert.equal(a({ genre: 'paire', emploi: 'titre 1', endroit: 'contenu' }).change, false, 'la même couleur');
  assert.equal(a({ genre: 'aplat', endroit: 'pied' }).change, true, 'ΔE au-delà de 5');
  assert.equal(a({ genre: 'style', emploi: 'texte d’appoint', endroit: 'contenu' }).change, false, 'un pas de taille seul');
  assert.equal(a({ genre: 'style', emploi: 'texte', endroit: 'contenu', taille: 16 }).change, true, 'deux pas de taille');
  assert.equal(a({ genre: 'style', composant: 'Button' }).change, false, 'la graisse seule');
  assert.deepEqual(a({ genre: 'bordure', endroit: 'en-tête' }), { mesure: false, raison: 'non mesuré, le rôle n’a pas de valeur dans la marque' });
  for (const c of avec.choses.filter((/** @type {any} */ c) => c.aspect?.mesure && c.genre !== 'style')) {
    const v = /** @type {string} */ (marque.couleurs.get(c.role));
    const p = c.genre === 'paire' ? c.parametres.texte : c.parametres.couleur;
    assert.equal(c.aspect.change, deltaE(toLab(p), toLab(v)) > 5, `${c.emploi} ${p} → ${v}`);
  }
  // Une marque écrite : ses rôles et ses pas se lisent dans ses jetons.
  const orbe = valeursDeMarque(join(ROOT, 'tokens', 'orbe-cafe'));
  assert.match(String(orbe.couleurs.get('text.default')), /^#[0-9a-f]{6}$/);
  assert.equal(orbe.tailles.get('typography.body.medium'), 16);
  assert.ok(orbe.pas.length > 4 && orbe.pas.every((x, i) => i === 0 || x > orbe.pas[i - 1]));
});
