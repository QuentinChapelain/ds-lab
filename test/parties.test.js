// @ts-check
/**
 * Le dossier des parties (D108) : un dossier posé une fois, d'où l'on ouvre chaque discussion ; chaque discussion y a
 * sa partie, un dossier daté et numéroté, retrouvé par l'identifiant de la discussion.
 *
 *   PA1 le dossier des parties posé une fois, sans rien effacer : le guide, le skill en lien, DS_LAB, DS_LAB_PARTIES, le
 *       Node du clone, le crochet de la description (D87), les crochets de début et de fin de discussion ; reposé, il
 *       garde les permissions et tout ce qu'il contient ; refus dans le clone, ou sur un guide qui n'est pas le sien ;
 *       son endroit par défaut est neutre, DS_LAB_PARTIES le change ; le README dit les trois gestes de qui arrive, et
 *       aucun fichier versionné ne porte le dossier de jeu d'un poste
 *   PA2 une seule entrée, la démo : « démo » joue le site fictif, avec sa cible et ses sources, dans une partie comme
 *       une autre ; refusée quand la partie a déjà son site ; le lancement le dit, aucune autre entrée n'existe
 *   PA3 le nom d'une partie : la date et un numéro, jamais un nom déjà pris
 *   PA4 deux discussions l'une après l'autre sur le même site : chacune sa partie, aucune ne reprend l'autre ; revenir
 *       dans la première retrouve sa partie et dit que son parcours n'est plus servi ; un projet écrit à la racine du
 *       dossier des parties est refusé, sans rien laisser tourner
 *   PA5 fermer la discussion arrête le parcours servi de sa partie, et seulement le sien
 *   PA6 « on supprime » arrête et efface la partie de la discussion, et rien d'autre
 *   PA7 « garde cette partie » et le ménage des 7 jours : seules les parties non gardées, sans activité depuis 7 jours,
 *       sont effacées ; un dossier sans la marque d'une partie n'est jamais touché
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MARQUE_PARTIE, MARQUE_RACINE, SERVI, SITE_DEMO, arreterServeur, dossierDesParties, etatDuServeur, garderPartie, menage, ouvrirPartie,
  partieDe, partieDemo, poserParties, refusALaRacine, supprimerPartie,
} from '../src/parcours/parties.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLONE = ROOT.replace(/\/$/, '');
const PARTIE = join(ROOT, 'src/cli/partie.js');
const vide = () => realpathSync(mkdtempSync(join(tmpdir(), 'ds-lab-parties-')));
/** Un dossier des parties posé dans un dossier temporaire. */
const racine = () => {
  const m = join(vide(), 'parties');
  poserParties(m, { depot: ROOT });
  return m;
};
const JOUR = 24 * 3600 * 1000;
const LE_3 = new Date(2026, 11, 3, 10, 0);

/**
 * Lance une commande sans bloquer ce processus : un parcours servi par ce test, arrêté par la commande, doit pouvoir
 * être ramassé pendant qu'elle attend sa fin.
 * @param {string} cmd @param {string[]} args @param {{ input?: string, env?: NodeJS.ProcessEnv }} [o]
 * @returns {Promise<{ status: number | null, stdout: string, stderr: string }>}
 */
function executer(cmd, args, { input = '', env = process.env } = {}) {
  return new Promise((ok) => {
    const p = spawn(cmd, args, { env });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (c) => (stdout += c));
    p.stderr.on('data', (c) => (stderr += c));
    p.on('close', (status) => ok({ status, stdout, stderr }));
    p.stdin.end(input);
  });
}

/**
 * Lance un crochet du dossier des parties comme Claude Code : la commande des réglages, l'appel sur l'entrée standard.
 * @param {string} m @param {'SessionStart' | 'SessionEnd'} evenement @param {Record<string, string>} appel @param {Record<string, string>} [env]
 */
function crochet(m, evenement, appel, env = {}) {
  const r = JSON.parse(readFileSync(join(m, '.claude/settings.local.json'), 'utf8'));
  const commande = r.hooks[evenement][0].hooks[0].command;
  return executer('sh', ['-c', commande], { input: JSON.stringify({ hook_event_name: evenement, cwd: m, ...appel }), env: { ...process.env, ...env } });
}

/** La commande partie, dans une discussion. @param {string} m @param {string} session @param {...string} args */
const partie = (m, session, ...args) => executer(process.execPath, [PARTIE, ...args], { env: { ...process.env, DS_LAB_PARTIES: m, DS_LAB_SESSION: session } });

/**
 * Sert le parcours d'une partie, comme le fait la conduite, et attend qu'il se soit inscrit dans la partie.
 * @param {string} dossier
 */
async function servir(dossier) {
  const p = spawn(process.execPath, [join(ROOT, 'src/cli/parcours.js'), join(dossier, 'projet.json'), '--servir', '--port', '0'], { stdio: 'ignore' });
  const fin = new Promise((ok) => p.once('exit', ok));
  for (let i = 0; i < 100 && !existsSync(join(dossier, SERVI)); i++) await new Promise((ok) => setTimeout(ok, 100));
  assert.ok(existsSync(join(dossier, SERVI)), `le parcours de ${dossier} ne s'est pas inscrit`);
  return { p, fin };
}

/** @param {Promise<unknown>} fin @param {number} ms */
const avant = (fin, ms) => Promise.race([fin.then(() => true), new Promise((ok) => setTimeout(() => ok(false), ms))]);

test('PA1 le dossier des parties posé une fois, sans rien effacer ; réglages, crochets, endroit neutre, README', () => {
  const m = join(vide(), 'parties');
  // Le dossier des parties se pose dans un dossier qui a déjà des parties d'avant : rien n'est effacé.
  mkdirSync(join(m, 'J-1'), { recursive: true });
  writeFileSync(join(m, 'J-1', 'projet.json'), '{}');
  assert.deepEqual(poserParties(m, { depot: ROOT }), { dossier: m, repose: false });
  assert.ok(existsSync(join(m, 'J-1', 'projet.json')));
  assert.equal(readFileSync(join(m, 'CLAUDE.md'), 'utf8'), readFileSync(join(ROOT, 'fixtures/parties/CLAUDE.md'), 'utf8'));
  assert.ok(existsSync(join(m, MARQUE_RACINE)));
  const skill = join(m, '.claude/skills/ds-lab');
  assert.ok(lstatSync(skill).isSymbolicLink());
  assert.equal(readlinkSync(skill), join(CLONE, 'skill/ds-lab'));
  const f = join(m, '.claude/settings.local.json');
  const r = JSON.parse(readFileSync(f, 'utf8'));
  assert.equal(r.env.DS_LAB, CLONE);
  assert.equal(r.env.DS_LAB_PARTIES, m);
  assert.equal(r.env.PATH.split(':')[0], dirname(process.execPath));
  assert.deepEqual(r.permissions.additionalDirectories, [CLONE]);
  // Le crochet de la description (D87), le même que celui du dossier de jeu.
  const d87 = r.hooks.PreToolUse[0];
  assert.equal(d87.matcher, 'Bash');
  const x = spawnSync('sh', ['-c', d87.hooks[0].command], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'true', description: 'Write the added sheets' } }), encoding: 'utf8' });
  assert.equal(x.status, 2, x.stderr);
  // Les crochets de début et de fin de discussion appellent la commande partie du clone, avec le dossier des parties.
  for (const [ev, option] of [['SessionStart', '--debut'], ['SessionEnd', '--fin']]) {
    const c = r.hooks[ev][0].hooks[0].command;
    assert.ok(c.includes(PARTIE) && c.includes(option) && c.includes(m), c);
  }
  // Reposée : les permissions accordées et le contenu restent.
  writeFileSync(f, JSON.stringify({ ...r, permissions: { ...r.permissions, allow: ['Bash(npm run parcours:*)'] } }));
  assert.equal(poserParties(m, { depot: ROOT }).repose, true);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')).permissions.allow, ['Bash(npm run parcours:*)']);
  assert.ok(existsSync(join(m, 'J-1', 'projet.json')));
  // Refus : dans le clone ; sur un guide qui n'est pas le sien, rien n'est écrit.
  assert.throws(() => poserParties(join(ROOT, 'local', 'parties'), { depot: ROOT }), /ne peut pas être dans le clone/);
  const autre = vide();
  writeFileSync(join(autre, 'CLAUDE.md'), '# Le guide de quelqu’un d’autre\n');
  assert.throws(() => poserParties(autre, { depot: ROOT }), /a déjà un CLAUDE\.md qui n'est pas celui d'un dossier des parties : rien n'est écrit/);
  assert.deepEqual(readdirSync(autre), ['CLAUDE.md']);
  const cli = spawnSync(process.execPath, [join(ROOT, 'src/cli/parties.js'), autre], { encoding: 'utf8' });
  assert.equal(cli.status, 2);
  assert.match(cli.stderr, /^parties : /);
  // L'endroit par défaut est neutre ; DS_LAB_PARTIES le change.
  assert.equal(dossierDesParties({}), join(homedir(), 'ds-lab-parties'));
  assert.equal(dossierDesParties({ DS_LAB_PARTIES: '/ailleurs/parties' }), '/ailleurs/parties');
  // Le README dit les trois gestes de qui arrive ; aucun fichier versionné ne porte le dossier de jeu d'un poste.
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  for (const geste of ['npm ci', 'npm run parties', '/ds-lab', '~/ds-lab-parties', 'DS_LAB_PARTIES']) assert.ok(readme.includes(geste), geste);
  for (const fichier of ['README.md', 'CLAUDE.md', 'fixtures/parties/CLAUDE.md', 'fixtures/parties/README.md', 'skill/ds-lab/conduire.md', 'docs/commandes.md', 'docs/parcours.md'])
    assert.doesNotMatch(readFileSync(join(ROOT, fichier), 'utf8'), /banc\/parcours/, fichier);
});

test('PA2 une seule entrée : « démo » joue le site fictif dans une partie comme une autre', async () => {
  const m = racine();
  const { dossier } = ouvrirPartie(m, 'A', { maintenant: LE_3 });
  partieDemo(dossier, { depot: ROOT });
  assert.equal(readFileSync(join(dossier, 'cible.json'), 'utf8'), readFileSync(join(ROOT, 'fixtures/marque-demo/cible-valise.json'), 'utf8'));
  assert.equal(readFileSync(join(dossier, 'sources.json'), 'utf8'), readFileSync(join(ROOT, 'fixtures/marque-demo/sources.json'), 'utf8'));
  assert.equal(JSON.parse(readFileSync(join(dossier, MARQUE_PARTIE), 'utf8')).demo, true);
  assert.equal(SITE_DEMO, 'http://127.0.0.1:4173/desordre/carte.html');
  // La commande dit l'adresse du site fictif.
  const { dossier: b } = ouvrirPartie(m, 'B', { maintenant: LE_3 });
  const r = await partie(m, 'B', '--demo');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(SITE_DEMO), r.stdout);
  // Une partie qui a déjà son site ne devient pas une démo.
  writeFileSync(join(b, 'projet.json'), '{}');
  assert.throws(() => partieDemo(b, { depot: ROOT }), /a déjà son site/);
  // Le lancement dit la démo ; il n'y a pas d'autre entrée que /ds-lab.
  const lancement = /<!-- lancement -->([\s\S]*)<!-- \/lancement -->/.exec(readFileSync(join(ROOT, 'skill/ds-lab/contexte.md'), 'utf8'))?.[1] ?? '';
  assert.match(lancement, /\bdis démo\b/);
  const conduire = readFileSync(join(ROOT, 'skill/ds-lab/conduire.md'), 'utf8');
  assert.ok(conduire.includes('--demo'));
  for (const f of ['skill/ds-lab/SKILL.md', 'skill/ds-lab/conduire.md', 'fixtures/parties/CLAUDE.md', 'README.md'])
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /\/ds-lab jeu/, f);
});

test('PA3 le nom d’une partie : la date et un numéro, jamais un nom pris', () => {
  const m = racine();
  assert.equal(basename(ouvrirPartie(m, 'A', { maintenant: LE_3 }).dossier), '2026-12-03-01');
  assert.equal(basename(ouvrirPartie(m, 'B', { maintenant: LE_3 }).dossier), '2026-12-03-02');
  mkdirSync(join(m, '2026-12-03-03'));
  assert.equal(basename(ouvrirPartie(m, 'C', { maintenant: LE_3 }).dossier), '2026-12-03-04');
  assert.equal(basename(ouvrirPartie(m, 'D', { maintenant: new Date(2026, 11, 4, 9, 0) }).dossier), '2026-12-04-01');
  // La même discussion retrouve sa partie, elle n'en pose pas une autre.
  assert.deepEqual(ouvrirPartie(m, 'A', { maintenant: new Date(2026, 11, 4) }), { dossier: join(m, '2026-12-03-01'), nouvelle: false });
});

test('PA4 deux discussions sur le même site : chacune sa partie ; revenir retrouve la sienne', async () => {
  const m = racine();
  const projet = JSON.stringify({ product: 'Un produit', sites: [{ id: 'site', url: 'https://exemple.test/accueil', pages: ['/'] }], target: 'cible.json', outputs: 'sorties' });
  // Première discussion : sa partie, son projet.
  const env = join(vide(), 'env');
  const debutA = await crochet(m, 'SessionStart', { session_id: 'A', source: 'startup' }, { CLAUDE_ENV_FILE: env });
  assert.equal(debutA.status, 0, debutA.stderr);
  assert.match(readFileSync(env, 'utf8'), /^export DS_LAB_SESSION='A'$/m);
  const a = await partie(m, 'A');
  assert.equal(a.status, 0, a.stderr);
  const dossierA = /** @type {string} */ (partieDe(m, 'A'));
  assert.ok(a.stdout.includes(`Partie : ${dossierA}`), a.stdout);
  writeFileSync(join(dossierA, 'projet.json'), projet);
  // Seconde discussion, sans « on supprime », sur le même site : une autre partie, vide.
  const b = await partie(m, 'B');
  const dossierB = /** @type {string} */ (partieDe(m, 'B'));
  assert.notEqual(dossierB, dossierA);
  assert.ok(b.stdout.includes(`Partie : ${dossierB}`) && b.stdout.includes('pas encore écrit'), b.stdout);
  assert.ok(!existsSync(join(dossierB, 'projet.json')));
  writeFileSync(join(dossierB, 'projet.json'), projet);
  // Le parcours de A s'est éteint sans se désinscrire (une discussion tuée) : son inscription est périmée.
  writeFileSync(join(dossierA, SERVI), JSON.stringify({ pid: 999_999, port: 1, adresse: 'http://127.0.0.1:1/' }));
  // Revenir dans A : le crochet retrouve sa partie et dit que son parcours n'est plus servi.
  const env2 = join(vide(), 'env');
  const retour = await crochet(m,'SessionStart', { session_id: 'A', source: 'resume' }, { CLAUDE_ENV_FILE: env2 });
  assert.equal(retour.status, 0, retour.stderr);
  assert.ok(retour.stdout.includes(dossierA) && /n.est plus servi/.test(retour.stdout), retour.stdout);
  assert.ok(!retour.stdout.includes(dossierB));
  assert.match(readFileSync(env2, 'utf8'), /^export DS_LAB_SESSION='A'$/m);
  assert.ok(!existsSync(join(dossierA, SERVI)), 'l’inscription périmée est retirée');
  const encore = await partie(m, 'A');
  assert.ok(encore.stdout.includes(`Partie : ${dossierA}`) && encore.stdout.includes('Parcours : pas servi'), encore.stdout);
  // Relancé, il se dit servi, à sa partie seulement.
  const s = await servir(dossierA);
  try {
    assert.match(/** @type {any} */ (await etatDuServeur(dossierA))?.adresse ?? '', /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal(await etatDuServeur(dossierB), null);
  } finally {
    s.p.kill('SIGTERM');
    await s.fin;
  }
  assert.ok(!existsSync(join(dossierA, SERVI)), 'arrêté, il se désinscrit');
  // Un projet à la racine du dossier des parties est refusé, en une ligne, même servi : rien ne reste en cours.
  assert.match(/** @type {string} */ (refusALaRacine(m)), /^Ce dossier est celui des parties/);
  assert.equal(refusALaRacine(dossierA), null);
  writeFileSync(join(m, 'projet.json'), projet);
  for (const args of [[], ['--servir']]) {
    const r = spawnSync(process.execPath, [join(ROOT, 'src/cli/parcours.js'), join(m, 'projet.json'), ...args], { encoding: 'utf8', timeout: 10_000 });
    assert.equal(r.status, 1, `${args} ${r.stderr}`);
    assert.match(r.stdout, /^Ce dossier est celui des parties.*\n$/);
  }
  assert.ok(!existsSync(join(m, 'parcours.html')));
});

test('PA5 fermer la discussion arrête le parcours servi de sa partie, et seulement le sien', async () => {
  const m = racine();
  const a = ouvrirPartie(m, 'A', { maintenant: LE_3 }).dossier;
  const b = ouvrirPartie(m, 'B', { maintenant: LE_3 }).dossier;
  const sa = await servir(a);
  const sb = await servir(b);
  try {
    const fin = await crochet(m,'SessionEnd', { session_id: 'A', reason: 'other' });
    assert.equal(fin.status, 0, fin.stderr);
    assert.ok(await avant(sa.fin, 5000), 'le parcours de A tourne encore');
    assert.ok(!existsSync(join(a, SERVI)));
    assert.ok(await etatDuServeur(b), 'le parcours de B ne répond plus');
    // Une inscription qui ne répond pas n'arrête aucun processus : le numéro a pu passer à un autre.
    writeFileSync(join(a, SERVI), JSON.stringify({ pid: process.pid, port: 1, adresse: 'http://127.0.0.1:1/' }));
    assert.equal(await arreterServeur(a), false);
    assert.ok(!existsSync(join(a, SERVI)));
  } finally {
    sb.p.kill('SIGTERM');
    await sb.fin;
  }
});

test('PA6 « on supprime » arrête et efface la partie de la discussion, et rien d’autre', async () => {
  const m = racine();
  const a = ouvrirPartie(m, 'A', { maintenant: LE_3 }).dossier;
  const b = ouvrirPartie(m, 'B', { maintenant: LE_3 }).dossier;
  mkdirSync(join(m, 'J-1'));
  const s = await servir(a);
  const r = await partie(m, 'A', '--supprimer');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(await avant(s.fin, 5000), 'le parcours de A tourne encore');
  assert.ok(!existsSync(a));
  assert.ok(existsSync(b) && existsSync(join(m, 'J-1')) && existsSync(join(m, MARQUE_RACINE)));
  assert.equal(partieDe(m, 'A'), null);
  // Plus de partie : la commande le dit, sortie 1.
  const encore = await partie(m, 'A', '--supprimer');
  assert.deepEqual([encore.status, encore.stdout], [1, 'Aucune partie pour cette discussion.\n']);
  // Jamais un dossier sans la marque d'une partie, ni le dossier des parties, ni un dossier hors de lui.
  for (const d of [join(m, 'J-1'), m, b.replace(m, vide())]) await assert.rejects(supprimerPartie(m, d), /n'est pas une partie de ce dossier des parties : rien n'est effacé/, d);
  assert.ok(existsSync(join(m, 'J-1')));
  // Sans discussion, la commande ne devine pas.
  const sans = spawnSync(process.execPath, [PARTIE, '--supprimer'], { encoding: 'utf8', env: { ...process.env, DS_LAB_PARTIES: m, DS_LAB_SESSION: '' } });
  assert.equal(sans.status, 2);
  assert.match(sans.stderr, /^partie : aucune discussion/);
});

test('PA7 « garde cette partie » et le ménage des 7 jours, sur les seules parties', async () => {
  const m = racine();
  const maintenant = new Date(2026, 11, 20, 12, 0);
  /** Vieillit un dossier : chaque fichier et chaque dossier dedans. @param {string} d @param {number} jours */
  const vieillir = (d, jours) => {
    const t = new Date(maintenant.getTime() - jours * JOUR);
    for (const f of readdirSync(d, { recursive: true, withFileTypes: true })) utimesSync(join(f.parentPath, f.name), t, t);
    utimesSync(d, t, t);
  };
  /** @param {string} session @param {number} jours */
  const poser = (session, jours) => {
    const { dossier } = ouvrirPartie(m, session, { maintenant: new Date(maintenant.getTime() - jours * JOUR) });
    mkdirSync(join(dossier, 'sorties'), { recursive: true });
    writeFileSync(join(dossier, 'sorties', 'pages.json'), '{}');
    return dossier;
  };
  const vieille = poser('vieille', 9);
  const gardee = poser('gardee', 9);
  const recente = poser('recente', 9);
  const courante = poser('courante', 9);
  const sansMarque = join(m, 'J-1');
  mkdirSync(sansMarque);
  writeFileSync(join(sansMarque, 'projet.json'), '{}');
  const r = await partie(m, 'gardee', '--garder');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(join(gardee, MARQUE_PARTIE), 'utf8')).gardee, true);
  for (const d of [vieille, gardee, courante, sansMarque]) vieillir(d, 8);
  vieillir(recente, 8);
  // Une activité récente, au fond des sorties, suffit à la garder.
  const t = new Date(maintenant.getTime() - 2 * JOUR);
  utimesSync(join(recente, 'sorties', 'pages.json'), t, t);
  assert.deepEqual(await menage(m, { maintenant, sauf: 'courante' }), [vieille]);
  assert.ok(!existsSync(vieille));
  for (const d of [gardee, recente, courante, sansMarque]) assert.ok(existsSync(d), d);
  // garderPartie est la même chose que la commande.
  garderPartie(recente);
  assert.equal(JSON.parse(readFileSync(join(recente, MARQUE_PARTIE), 'utf8')).gardee, true);
});
