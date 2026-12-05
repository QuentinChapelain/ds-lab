// @ts-check
/**
 * La revue par rôle (D113) : l'écran d'une page, lu dans roles.json, et les décisions gardées dans la partie. Un piège
 * par point, écrits avant le code, sur les pages de démo fixtures/marque-demo/roles/une.html et deux.html :
 *   RP1 l'écran est lu dans roles.json : ses compteurs sont ceux du fichier ; la file porte exactement les choses
 *       proposées et à toi de l'étape, dans l'ordre de la page, chacune avec son nom en mots d'usage, sa raison, sa
 *       source en mots et son rôle proposé, jamais « IA » ; à droite, la capture de la page et un cadre à la boîte de la
 *       chose en cours ; « Avec les rôles », sans marque saisie, pose le nom des rôles et le dit ;
 *   RP2 le gabarit d'abord, une fois : l'écran s'ouvre sur lui ; tranché, il s'ouvre sur la page 1 et ne le redemande
 *       plus ;
 *   RP3 les décisions sont gardées dans la partie (sorties/decisions-roles.json) : accepté, changé (quel rôle), gardé
 *       hors du système ; une vue refaite depuis le fichier les retrouve ; un rôle qui n'existe pas est refusé ; le
 *       serveur renvoie l'écran où le geste a été fait ;
 *   RP4 « Déjà attribué » : replié, les choses d'office par source ; sans marque saisie, rien n'est marqué et c'est dit ;
 *       avec une marque, « Change l'aspect » seulement sur ce qui se voit ; une chose reprise passe dans la file, puis
 *       dans les décisions comme les autres ;
 *   RP5 « Tout accepter (n) » : n compte les proposées encore à décider du groupe ; le geste les accepte toutes, et
 *       rien d'autre ;
 *   RP6 « Plus tard » : gardé, la chose sort de ce qui reste, la fin de page la compte, et elle se rouvre ;
 *   RP7 la liste des rôles : ceux du genre de la chose, chacun avec la première phrase de sa définition, le reste au
 *       survol ;
 *   RP8 la fin de page : « Page terminée », combien de décisions, combien valent pour toutes les pages, puis « Page
 *       suivante » ; la dernière page le dit.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { startFixtureServers } from './helpers/serveur.js';
import { runComposants } from '../src/composants/run.js';
import { rolesDuReleve } from '../src/roles/roles.js';
import { deciderRole, lireDecisionsRoles, rolesAuChoix, vueDeLaRevue } from '../src/roles/revue.js';
import { ecranDeLaRevueParRole } from '../src/parcours/revue-par-role.js';
import { servir } from '../src/parcours/serveur.js';
import { FIN_JETONS } from '../src/parcours/ecrans.js';

/** @type {{ origin: string, close: () => Promise<void> }} */
let site;
/** @type {import('../src/roles/roles.js').Roles} */
let roles;
/** @type {any} */
let releve;
/** @type {string} */
let dir;

before(async () => {
  site = await startFixtureServers();
  const r = await runComposants({ addresses: [`${site.origin}/roles/une.html`, `${site.origin}/roles/deux.html`], outRoot: await mkdtemp(join(tmpdir(), 'ds-lab-revue-')), waitMs: 100 });
  dir = r.dir;
  roles = JSON.parse(await readFile(join(r.dir, 'roles.json'), 'utf8'));
  releve = JSON.parse(await readFile(join(r.dir, 'releve.json'), 'utf8'));
});
after(() => site?.close());

/** Un fichier de décisions neuf, dans un dossier de sorties à part. */
const neuf = () => join(mkdtempSync(join(tmpdir(), 'ds-lab-decisions-')), 'decisions-roles.json');
/** Texte visible, balises ôtées. @param {string} html */
const texte = (html) => html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** L'écran d'une vue, sans marque. @param {ReturnType<typeof vueDeLaRevue>} v @param {Partial<Parameters<typeof ecranDeLaRevueParRole>[1]>} [o] */
const ecran = (v, o = {}) => ecranDeLaRevueParRole(v, { produit: 'Orbe Café', fil: '<nav class="fil"></nav>', captures: '/sorties/m', marque: null, avec: false, ...o });
/** Les lignes de la file, dans l'ordre : une ligne ne contient aucune autre ligne. @param {string} h */
const lignes = (h) => [...h.matchAll(/<li class="chose[^"]*"[^>]*>(.*?)<\/li>/gs)].map((m) => m[1]);
/** Les choses de la file d'une étape. @param {'gabarit' | number} etape */
const file = (etape) =>
  roles.choses.filter((c) => (etape === 'gabarit' ? c.gabarit : !c.gabarit && c.premiere === roles.pages[etape - 1].rang) && (c.source === 'proposé' || c.source === 'à toi'));
/** Valeurs du style hors des jetons, ôtés variables, mots-clés, 0 et 100 %. @param {string} html */
const enDur = (html) => {
  const css = /** @type {RegExpExecArray} */ (/<style>(.*?)<\/style>/s.exec(html))[1];
  const reste = css.slice(css.indexOf(FIN_JETONS) + FIN_JETONS.length);
  return [...reste.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)]
    .map((m) => [m[1], m[2].replace(/var\(--[a-z0-9-]+\)/g, '').replace(/\b(?:0|100%)(?![\w.%])/g, '').replace(/\b[a-z]+(?:-[a-z]+)*\b/g, '').trim()])
    .filter(([, v]) => v);
};

test('RP1 l’écran est lu dans roles.json : ses chiffres, sa file dans l’ordre, la page et sa chose repérée', () => {
  for (const [etape, compte] of /** @type {const} */ ([['gabarit', roles.gabarit], [1, roles.pages[0]], [2, roles.pages[1]]])) {
    const v = vueDeLaRevue(roles, { decisions: {} }, { etape });
    const h = ecran(v);
    const t = texte(h);
    // Les compteurs sont ceux du fichier.
    assert.ok(t.includes(`${compte.propose + compte.aToi} À décider`), `${etape} : à décider`);
    assert.ok(t.includes(`${compte.composant + compte.regle} Déjà attribué, à consulter`), `${etape} : déjà attribué`);
    // La file : les proposées et les à toi de l'étape, dans l'ordre de la page, et rien d'autre.
    const attendues = file(etape).sort((a, b) => a.ordre - b.ordre);
    const l = lignes(h);
    assert.equal(l.length, attendues.length, `${etape} : la file`);
    assert.deepEqual(v.groupes.flatMap((g) => g.lignes.map((x) => x.chose.cle)).sort(), attendues.map((c) => c.cle).sort());
    // Les groupes viennent dans l'ordre de la page, les choses de chaque groupe aussi.
    const premiers = v.groupes.map((g) => g.lignes[0].chose.ordre);
    assert.deepEqual(premiers, [...premiers].sort((a, b) => a - b));
    for (const g of v.groupes) assert.deepEqual(g.lignes.map((x) => x.chose.ordre), g.lignes.map((x) => x.chose.ordre).sort((a, b) => a - b));
    assert.doesNotMatch(t, /\bIA\b|intelligence/);
    assert.doesNotMatch(h, /<script|\sstyle="/);
    assert.deepEqual(enDur(h), []);
  }
  // L'en-tête : le gabarit, puis « Page 1 sur 2 · une ».
  const g = ecran(vueDeLaRevue(roles, { decisions: {} }, { etape: 'gabarit' }));
  assert.match(texte(g), /Revue par rôle .*Le gabarit · vaut pour toutes les pages/);
  const v = vueDeLaRevue(roles, { decisions: {} }, { etape: 1 });
  const h = ecran(v);
  assert.match(texte(h), /Revue par rôle .*Page 1 sur 2 · une/);
  // Une ligne : le nom en mots d'usage, la raison, la source en mots, le rôle proposé.
  const bouton = roles.choses.find((c) => c.genre === 'fond' && c.composant === 'Button' && c.partie === 'plein');
  assert.ok(bouton && bouton.source === 'proposé');
  assert.equal(bouton.nom, 'Bouton « Commander », fond');
  const ligne = lignes(h).find((x) => x.includes('Bouton « Commander », fond'));
  assert.ok(ligne, 'la ligne du bouton plein');
  assert.match(texte(ligne), /Proposé/);
  assert.ok(texte(ligne).includes(String(bouton.role)));
  assert.ok(texte(ligne).includes(bouton.raison));
  const aToi = lignes(h).find((x) => /À toi, sans proposition/.test(x));
  assert.ok(aToi, 'une chose à toi');
  // Sans texte à elle, une chose se nomme par l'endroit et le genre : « Contenu, fond ».
  assert.ok(roles.choses.some((c) => c.genre === 'aplat' && c.nom === 'Contenu, fond'));
  // Un fond avec son texte : le texte posé dans l'encart se tranche avec les aplats ; un texte sur le fond de la page, non.
  const groupeDe = (/** @type {string} */ debut) => roles.choses.find((c) => c.genre === 'paire' && c.nom.startsWith(debut))?.groupe;
  assert.equal(groupeDe('Contenu, texte « Offre de bienvenue »'), 'Aplats et leurs textes');
  assert.equal(groupeDe('Contenu, texte « Torréfiés'), 'Contenu, texte');
  // À droite : la capture de la page, et un cadre à la boîte de la chose en cours.
  const ouverte = /** @type {NonNullable<typeof v.ouverte>} */ (v.ouverte);
  assert.ok(ouverte, 'une chose ouverte');
  const cap = /** @type {NonNullable<import('../src/roles/roles.js').PageDeRoles['capture']>} */ (roles.pages[0].capture);
  assert.ok(cap && existsSync(join(dir, cap.chemin)), 'la capture de la page est dans la mesure');
  assert.match(h, new RegExp(`<image href="/sorties/m/${cap.chemin}" width="${cap.largeur}" height="${cap.hauteur}"`));
  const b = ouverte.chose.boites.find((x) => x.page === roles.pages[0].rang);
  assert.ok(b, 'une boîte sur la page');
  assert.match(h, new RegExp(`<rect class="cadre-chose" x="${b.x}" y="${b.y}" width="${b.l}" height="${b.h}"`));
  // Les boîtes viennent du relevé : la chose y est à sa place.
  assert.ok(releve.elements.some((/** @type {any} */ e) => e.boite && e.boite.x === b.x && e.boite.y === b.y));
  // « Avec les rôles », sans marque : le nom des rôles posé sur la page, et c'est dit.
  const avec = ecran(v, { avec: true });
  assert.match(texte(avec), /Aucune marque saisie : la page montre le nom de chaque rôle, pas sa couleur\./);
  assert.match(avec, /<text class="etiquette"[^>]*>text\.default<\/text>/);
  assert.match(h, /href="\/roles\?etape=1&amp;avec=1[^"]*">Avec les rôles</);
});

test('RP2 le gabarit d’abord, une fois : tranché, il n’est plus redemandé', () => {
  const f = neuf();
  assert.equal(vueDeLaRevue(roles, lireDecisionsRoles(f), {}).etape.cle, 'gabarit');
  for (const c of file('gabarit')) assert.equal(deciderRole(f, roles, { geste: 'hors', cle: c.cle }), null);
  const v = vueDeLaRevue(roles, lireDecisionsRoles(f), {});
  assert.equal(v.etape.cle, '1');
  assert.ok(v.groupes.flatMap((g) => g.lignes).every((x) => !x.chose.gabarit), 'la page 1 ne redemande pas le gabarit');
  assert.ok(file(1).length > 0);
});

test('RP3 les décisions sont gardées dans la partie et retrouvées ; un rôle inconnu est refusé ; le serveur revient sur l’écran', async () => {
  const f = neuf();
  const [a, b, c] = file(1).filter((x) => x.source === 'proposé');
  const toi = file(1).find((x) => x.source === 'à toi');
  assert.ok(a && b && c && toi);
  assert.equal(deciderRole(f, roles, { geste: 'accepter', cle: a.cle }), null);
  assert.equal(deciderRole(f, roles, { geste: 'choisir', cle: b.cle, role: 'text.secondary' }), null);
  assert.equal(deciderRole(f, roles, { geste: 'hors', cle: toi.cle }), null);
  assert.match(String(deciderRole(f, roles, { geste: 'choisir', cle: c.cle, role: 'text.inexistant' })), /text\.inexistant/);
  assert.match(String(deciderRole(f, roles, { geste: 'accepter', cle: toi.cle })), /rien à accepter/);
  const lu = JSON.parse(readFileSync(f, 'utf8'));
  assert.deepEqual([lu.decisions[a.cle].geste, lu.decisions[a.cle].role], ['accepté', a.role]);
  assert.deepEqual([lu.decisions[b.cle].geste, lu.decisions[b.cle].role], ['changé', 'text.secondary']);
  assert.deepEqual([lu.decisions[toi.cle].geste, lu.decisions[toi.cle].role], ['hors système', null]);
  assert.equal(lu.decisions[c.cle], undefined);
  // Une vue refaite depuis le fichier, comme une partie reprise, les retrouve.
  const v = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 1 });
  const d = new Map(v.groupes.flatMap((g) => g.lignes).map((x) => [x.chose.cle, x.decision?.geste ?? null]));
  assert.deepEqual([d.get(a.cle), d.get(b.cle), d.get(toi.cle), d.get(c.cle)], ['accepté', 'changé', 'hors système', null]);
  assert.equal(v.reste, file(1).length - 3);
  const t = texte(ecran(v));
  assert.match(t, /Gardé hors du système/);
  assert.match(t, /Changé : text\.secondary/);
  // Le serveur renvoie l'écran où le geste a été fait.
  const s = await servir({ page: () => '', sorties: () => tmpdir(), marques: () => ({}), poster: async () => '/roles?etape=1' }, { port: 0 });
  try {
    const u = new URL(s.adresse);
    const loc = await new Promise((ok, ko) => {
      const r = request({ host: u.hostname, port: u.port, path: '/pages/roles', method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' } }, (res) => ok(res.headers.location));
      r.on('error', ko);
      r.end('geste=accepter');
    });
    assert.equal(loc, '/roles?etape=1');
  } finally {
    await s.fermer();
  }
});

test('RP4 déjà attribué : replié, par source ; change l’aspect seulement ce qui se voit ; une chose reprise passe dans les décisions', () => {
  const f = neuf();
  const v = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 1 });
  const office = roles.choses.filter((c) => !c.gabarit && c.premiere === roles.pages[0].rang && (c.source === 'composant' || c.source === 'règle'));
  assert.equal(v.deja.length, office.length);
  const h = ecran(v);
  assert.match(h, /<details class="deja"><summary>/);
  assert.match(texte(h), /Par le composant .*Par une règle/);
  assert.match(texte(h), /Aucune marque saisie : rien n’est marqué\./);
  assert.doesNotMatch(texte(h), /Change l’aspect/);
  // Avec une marque : seulement ce qui se voit.
  const marque = { couleurs: new Map([['text.default', '#222222'], ['background.inverse', '#000000'], ['text.on-inverse', '#ffffff'], ['text.secondary', '#666666']]), tailles: new Map([['typography.body.medium', 20]]), pas: [12, 14, 16, 18, 20, 24, 32] };
  const avec = rolesDuReleve(releve, { marque });
  const va = vueDeLaRevue(avec, { decisions: {} }, { etape: 1 });
  const ha = ecran(va);
  const changent = va.deja.filter((x) => x.chose.aspect?.mesure && x.chose.aspect.change).length;
  assert.ok(changent > 0 && changent < va.deja.length);
  assert.equal(ha.match(/<span class="aspect">Change l’aspect<\/span>/g)?.length, changent);
  assert.doesNotMatch(texte(ha), /Aucune marque saisie/);
  // Reprendre : la chose passe dans la file, puis dans les décisions.
  const r = office[0];
  assert.equal(deciderRole(f, roles, { geste: 'reprendre', cle: r.cle }), null);
  const v2 = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 1 });
  assert.ok(!v2.deja.some((x) => x.chose.cle === r.cle));
  const repris = v2.groupes.flatMap((g) => g.lignes).find((x) => x.chose.cle === r.cle);
  assert.ok(repris && repris.decision?.geste === 'repris');
  assert.equal(v2.reste, v.reste + 1);
  assert.equal(deciderRole(f, roles, { geste: 'accepter', cle: r.cle }), null);
  assert.deepEqual(lireDecisionsRoles(f).decisions[r.cle], { geste: 'accepté', role: r.role, nom: r.nom });
  // Une chose à décider ne se reprend pas : elle est déjà dans la file.
  assert.match(String(deciderRole(f, roles, { geste: 'reprendre', cle: file(1)[0].cle })), /déjà dans la file/);
});

test('RP5 « Tout accepter (n) » : les proposées encore à décider du groupe, et rien d’autre', () => {
  const f = neuf();
  const v = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 1 });
  // Un groupe d'au moins deux proposées : n les compte, une décidée sort du compte, le geste accepte les autres.
  const g = v.groupes.find((x) => x.toutAccepter >= 2);
  assert.ok(g, 'un groupe d’au moins deux proposées');
  const proposees = g.lignes.filter((l) => l.chose.source === 'proposé' && l.chose.role);
  assert.equal(g.toutAccepter, proposees.length);
  assert.match(texte(ecran(v)), new RegExp(`Tout accepter \\(${g.toutAccepter}\\)`));
  assert.equal(deciderRole(f, roles, { geste: 'hors', cle: proposees[0].chose.cle }), null);
  const g2 = /** @type {any} */ (vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 1 }).groupes.find((x) => x.titre === g.titre));
  assert.equal(g2.toutAccepter, proposees.length - 1);
  assert.equal(deciderRole(f, roles, { geste: 'tout-accepter', groupe: g.titre, etape: '1' }), null);
  let d = lireDecisionsRoles(f).decisions;
  assert.equal(d[proposees[0].chose.cle].geste, 'hors système', 'une décision prise reste');
  for (const l of proposees.slice(1)) assert.deepEqual([d[l.chose.cle].geste, d[l.chose.cle].role], ['accepté', l.chose.role]);
  assert.equal(Object.keys(d).length, proposees.length);
  // Un groupe qui mêle des proposées et des choses à toi : seules les proposées sont acceptées.
  const m = v.groupes.find((x) => x.toutAccepter >= 1 && x.lignes.some((l) => l.chose.source === 'à toi'));
  assert.ok(m, 'un groupe mêlé');
  assert.equal(deciderRole(f, roles, { geste: 'tout-accepter', groupe: m.titre, etape: '1' }), null);
  d = lireDecisionsRoles(f).decisions;
  for (const l of m.lignes) assert.equal(d[l.chose.cle]?.geste, l.chose.source === 'proposé' ? 'accepté' : undefined, l.chose.nom);
  // Un groupe qui n'est pas sur la page : refusé.
  assert.match(String(deciderRole(f, roles, { geste: 'tout-accepter', groupe: 'Rien', etape: '1' })), /n’est pas sur cette page/);
});

test('RP6 « Plus tard » : gardé, hors de ce qui reste, compté à la fin, et la chose se rouvre', () => {
  const f = neuf();
  const [p, ...reste] = file(2);
  assert.equal(deciderRole(f, roles, { geste: 'plus-tard', cle: p.cle }), null);
  assert.equal(lireDecisionsRoles(f).decisions[p.cle].geste, 'plus tard');
  const v = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 2 });
  assert.equal(v.reste, file(2).length - 1);
  assert.notEqual(v.ouverte?.chose.cle, p.cle, 'la suivante s’ouvre');
  for (const c of reste) assert.equal(deciderRole(f, roles, { geste: 'hors', cle: c.cle }), null);
  const fin = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 2 });
  assert.equal(fin.reste, 0);
  assert.equal(fin.fin?.plusTard, 1);
  assert.match(texte(ecran(fin)), /dont 1 plus tard/);
  // Elle se rouvre, et se tranche.
  const rouverte = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 2, chose: p.cle });
  assert.equal(rouverte.ouverte?.chose.cle, p.cle);
  assert.equal(deciderRole(f, roles, { geste: 'hors', cle: p.cle }), null);
  assert.equal(vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 2 }).fin?.plusTard, 0);
});

test('RP7 la liste des rôles : ceux du genre, la première phrase de la définition, le reste au survol', () => {
  const paire = rolesAuChoix('paire');
  assert.ok(paire.length > 5 && paire.every((r) => r.role.startsWith('text.')));
  assert.ok(rolesAuChoix('aplat').every((r) => r.role.startsWith('background.')));
  assert.ok(rolesAuChoix('bordure').every((r) => r.role.startsWith('border.')));
  assert.ok(rolesAuChoix('style').every((r) => r.role.startsWith('typography.')));
  assert.ok(!paire.some((r) => /hover|pressed|disabled|focus/.test(r.role)), 'les états ne sont pas relevés');
  const h1 = /** @type {any} */ (rolesAuChoix('style').find((r) => r.role === 'typography.heading.1'));
  assert.deepEqual([h1.phrase, h1.reste], ['Titre de page.', 'Ligne visée 40 px en large, 32 px en étroit.']);
  const v = vueDeLaRevue(roles, { decisions: {} }, { etape: 1 });
  const h = ecran(v);
  // Dans l'écran : la chose ouverte a sa liste, une phrase par rôle, le reste dans le titre.
  const o = /** @type {NonNullable<typeof v.ouverte>} */ (v.ouverte);
  for (const r of rolesAuChoix(o.chose.genre)) assert.ok(h.includes(`value="${r.role}"`), r.role);
  if (o.chose.genre === 'style') assert.match(h, /<span title="Ligne visée 40 px en large, 32 px en étroit\.">Titre de page\.<\/span>/);
  const s = ecran(vueDeLaRevue(roles, { decisions: {} }, { etape: 1, chose: /** @type {any} */ (roles.choses.find((c) => c.genre === 'style' && file(1).includes(c))).cle }));
  assert.match(s, /<span title="Ligne visée 40 px en large, 32 px en étroit\.">Titre de page\.<\/span>/);
});

test('RP8 la fin de page : page terminée, les décisions et ce qui vaut pour toutes les pages, puis la suivante', () => {
  const f = neuf();
  for (const c of file(1)) assert.equal(deciderRole(f, roles, { geste: c.role ? 'accepter' : 'hors', cle: c.cle }), null);
  const v = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 1 });
  assert.equal(v.reste, 0);
  assert.equal(v.ouverte, null);
  const toutes = file(1).filter((c) => c.rangs.length === roles.pages.length).length;
  assert.deepEqual([v.fin?.decisions, v.fin?.pourToutes, v.fin?.suivante], [file(1).length, toutes, '2']);
  const t = texte(ecran(v));
  assert.ok(t.includes(`Page terminée ${file(1).length} décisions, ${toutes} ${toutes > 1 ? 'valent' : 'vaut'} pour toutes les pages`), t);
  assert.match(ecran(v), /<a class="suivante" href="\/roles\?etape=2">Page suivante<\/a>/);
  for (const c of file(2)) deciderRole(f, roles, { geste: 'hors', cle: c.cle });
  const dernier = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 2 });
  assert.equal(dernier.fin?.suivante, null);
  assert.match(texte(ecran(dernier)), /Dernière page de la mesure/);
  // Le gabarit terminé : toutes ses décisions valent pour toutes les pages.
  for (const c of file('gabarit')) deciderRole(f, roles, { geste: 'hors', cle: c.cle });
  const g = vueDeLaRevue(roles, lireDecisionsRoles(f), { etape: 'gabarit' });
  assert.deepEqual([g.fin?.decisions, g.fin?.pourToutes, g.fin?.suivante], [file('gabarit').length, file('gabarit').length, '1']);
});
