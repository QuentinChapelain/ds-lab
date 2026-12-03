// @ts-check
/**
 * Le dossier des parties (D108) : un dossier posé une fois, hors du clone, d'où l'on ouvre chaque discussion de Claude
 * Code. Il porte les réglages du dossier de jeu (le skill en lien, DS_LAB, le Node du clone, le crochet de la
 * description, D87) et deux crochets de plus : au début d'une discussion, son identifiant passe aux commandes
 * (DS_LAB_SESSION) et le ménage des 7 jours se fait ; à sa fin, le parcours servi de sa partie s'arrête.
 * Chaque discussion y a sa partie : un dossier daté et numéroté (`2026-12-03-01`), marqué de l'identifiant de la
 * discussion, posé comme un dossier de projet neutre (la cible générique). Revenir dans une discussion retrouve sa
 * partie ; deux discussions n'en partagent jamais une. « démo » y met la cible et les sources du site fictif.
 * Un parcours servi s'inscrit dans sa partie (`.servi.json`) ; une inscription ne vaut que si le serveur répond, sur
 * `/vie`, avec le numéro inscrit : sans réponse, elle est périmée et retirée, et aucun processus n'est arrêté.
 * Rien n'est effacé hors d'une partie : ni le dossier des parties, ni un dossier sans la marque d'une partie.
 * Le titre d'une discussion nomme sa partie (« démo · 03/12 n°01 ») ; le crochet de chaque message le pose. Une
 * discussion supprimée dans l'app de bureau (son fil remplacé par `<id>.desktop-released.json`, raison « delete »)
 * efface sa partie, sauf gardée : à sa fin si l'app l'a déjà écrit, sinon au début de la discussion suivante. Une
 * discussion archivée garde la sienne ; son parcours s'arrête par le crochet de fin. Le parcours servi note la version du clone à son lancement : quand le
 * clone a avancé, une bande le dit à l'écran et une ligne dans les faits.
 */
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reglagesDuClone } from './jeu.js';

/** La marque du dossier des parties : sans elle, aucune partie ne s'y pose. */
export const MARQUE_RACINE = '.parties-ds-lab';
/** La marque d'une partie : l'identifiant de sa discussion, sa date, démo, gardée. */
export const MARQUE_PARTIE = '.partie.json';
/** L'inscription du parcours servi d'une partie. */
export const SERVI = '.servi.json';
/** La première page du site fictif, que joue « démo ». */
export const SITE_DEMO = 'http://127.0.0.1:4173/desordre/carte.html';

const CLONE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const SEPT_JOURS = 7 * 24 * 3600 * 1000;

/**
 * L'endroit du dossier des parties : DS_LAB_PARTIES, ou ~/ds-lab-parties.
 * @param {Record<string, string | undefined>} [env]
 */
export function dossierDesParties(env = process.env) {
  const v = env.DS_LAB_PARTIES?.trim();
  return v ? resolve(v.replace(/^~(?=\/|$)/, homedir())) : join(homedir(), 'ds-lab-parties');
}

/**
 * Pose le dossier des parties, ou le repose : le guide, le skill en lien, les réglages et les crochets. Rien n'est
 * effacé : les parties et les dossiers déjà là restent, les permissions accordées aussi.
 * @param {string} dossier
 * @param {{ depot: string, node?: string }} o  depot : le clone ; node : le dossier du Node à mettre devant
 * @returns {{ dossier: string, repose: boolean }}
 */
export function poserParties(dossier, { depot, node = dirname(process.execPath) }) {
  const d = resolve(dossier);
  const clone = resolve(depot);
  if (d === clone || d.startsWith(`${clone}/`)) throw new Error(`le dossier des parties ne peut pas être dans le clone (${clone})`);
  const repose = existsSync(join(d, MARQUE_RACINE));
  if (!repose && existsSync(join(d, 'CLAUDE.md'))) throw new Error(`${d} a déjà un CLAUDE.md qui n'est pas celui d'un dossier des parties : rien n'est écrit ; choisir un autre dossier`);
  const lien = join(d, '.claude', 'skills', 'ds-lab');
  const ancienLien = lstatOuNull(lien);
  if (ancienLien && !ancienLien.isSymbolicLink()) throw new Error(`${lien} existe et n'est pas un lien vers le skill : rien n'est écrit`);
  const fReglages = join(d, '.claude', 'settings.local.json');
  /** @type {any} */
  const anciens = existsSync(fReglages) ? JSON.parse(readFileSync(fReglages, 'utf8')) : {};

  mkdirSync(join(d, '.claude', 'skills'), { recursive: true });
  copyFileSync(join(clone, 'fixtures', 'parties', 'CLAUDE.md'), join(d, 'CLAUDE.md'));
  if (ancienLien) unlinkSync(lien);
  symlinkSync(join(clone, 'skill', 'ds-lab'), lien);
  const partie = (/** @type {string} */ geste) => [{ hooks: [{ type: 'command', command: `"${join(node, 'node')}" "${join(clone, 'src', 'cli', 'partie.js')}" ${geste} --racine "${d}"` }] }];
  const hooks = { SessionStart: partie('--debut'), UserPromptSubmit: partie('--message'), SessionEnd: partie('--fin') };
  const reglages = reglagesDuClone(anciens, { clone, node }, { env: { DS_LAB_PARTIES: d }, hooks });
  writeFileSync(fReglages, `${JSON.stringify(reglages, null, 2)}\n`);
  writeFileSync(join(d, MARQUE_RACINE), 'Dossier des parties de ds-lab : chaque discussion ouverte ici a sa partie, un dossier daté et numéroté. npm run parties le repose sans rien effacer.\n');
  return { dossier: d, repose };
}

/** @param {string} f */
function lstatOuNull(f) {
  try {
    return lstatSync(f);
  } catch {
    return null;
  }
}

/**
 * @typedef {{ session: string, creee: string, fil?: string, demo?: boolean, gardee?: boolean }} Marque  fil : le fil de la
 *   discussion, tel que Claude Code le donne aux crochets
 */

/**
 * La marque d'une partie, ou null.
 * @param {string} dossier
 * @returns {Marque | null}
 */
function marqueDe(dossier) {
  try {
    return JSON.parse(readFileSync(join(dossier, MARQUE_PARTIE), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Le titre d'une partie, celui de sa discussion : le site (son hôte, sans www), « démo », ou « partie » tant que le
 * site n'est pas donné ; puis le jour et le numéro de son dossier.
 * @param {string} dossier
 */
export function titreDe(dossier) {
  const m = /(\d{4})-(\d{2})-(\d{2})-(\d{2})$/.exec(basename(dossier));
  const quand = m ? `${m[3]}/${m[2]} n°${m[4]}` : basename(dossier);
  let site = 'partie';
  if (marqueDe(dossier)?.demo) site = 'démo';
  else
    try {
      site = new URL(JSON.parse(readFileSync(join(dossier, 'projet.json'), 'utf8')).sites[0].url).hostname.replace(/^www\./, '');
    } catch {
      // Pas encore de site.
    }
  return `${site} · ${quand}`;
}

/**
 * La discussion de la partie a-t-elle été supprimée dans l'app de bureau ? Son fil est remplacé par
 * `<id>.desktop-released.json`, raison « delete ». Une autre raison, ou un fil encore là : non.
 * @param {Marque} marque
 */
export function discussionSupprimee(marque) {
  if (!marque.fil) return false;
  try {
    return JSON.parse(readFileSync(join(dirname(marque.fil), `${marque.session}.desktop-released.json`), 'utf8')).reason === 'delete';
  } catch {
    return false;
  }
}

/**
 * Note le fil de la discussion dans la marque de sa partie.
 * @param {string} dossier @param {string} fil
 */
export function noterFil(dossier, fil) {
  if (fil && marqueDe(dossier)?.fil !== fil) marquer(dossier, { fil });
}

/**
 * La version du clone : le commit de sa tête, en sept signes ; null si elle ne se lit pas. DS_LAB_GIT nomme un autre
 * dossier git (les tests).
 * @param {string} [git]
 */
export function versionDuClone(git = process.env.DS_LAB_GIT || join(CLONE, '.git')) {
  try {
    const tete = readFileSync(join(git, 'HEAD'), 'utf8').trim();
    const ref = /^ref: (.+)$/.exec(tete)?.[1];
    let sha = ref ? null : tete;
    if (ref) {
      sha = existsSync(join(git, ref))
        ? readFileSync(join(git, ref), 'utf8').trim()
        : (readFileSync(join(git, 'packed-refs'), 'utf8').split('\n').find((l) => l.endsWith(` ${ref}`))?.split(' ')[0] ?? null);
    }
    return sha && /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : null;
  } catch {
    return null;
  }
}

/**
 * La bande du vieux code, en tête d'un écran servi, ou null quand la version n'a pas bougé (ou ne se lit pas).
 * @param {string | null} lancee @param {string | null} actuelle
 */
export function bandeDuVieuxCode(lancee, actuelle) {
  return lancee && actuelle && lancee !== actuelle
    ? `<p data-ds-lab="vieux-code" role="status">Cet écran vient d’une version plus ancienne de ds-lab (${lancee} ; le clone est à ${actuelle}) : dis relance dans le chat.</p>`
    : null;
}

/**
 * Le fait du vieux code : le parcours servi de la partie répond, avec une autre version que le clone. Null sinon.
 * @param {string} dossier @param {string | null} [actuelle]
 * @returns {Promise<string | null>}
 */
export async function faitDuVieuxCode(dossier, actuelle = versionDuClone()) {
  const s = await etatDuServeur(dossier);
  return s?.version && actuelle && s.version !== actuelle
    ? `le parcours servi tourne avec ${s.version}, le clone est à ${actuelle} ; l’arrêter (partie --arreter), le relancer, puis recharger l’écran`
    : null;
}

/**
 * Ce que dit le lancement d'une partie : son site, et l'entrée de sa marque. L'IA n'a rien à vérifier à la main.
 * @param {string} dossier
 * @returns {Promise<{ site: string, marque: string }>}
 */
export async function lancementDe(dossier) {
  /** @type {any} */
  let projet = null;
  try {
    projet = JSON.parse(readFileSync(join(dossier, 'projet.json'), 'utf8'));
  } catch {
    // Pas encore de projet.
  }
  const s = projet?.sites?.[0];
  const marque = s?.brand && existsSync(resolve(dossier, s.brand)) ? 'entrée écrite' : 'pas encore d’entrée';
  if (marqueDe(dossier)?.demo) return { site: `le site fictif, ${SITE_DEMO}, lancé seul par la commande qui le lit`, marque };
  if (!s?.url) return { site: 'pas encore donné', marque };
  const repond = await fetch(s.url, { signal: AbortSignal.timeout(3000) }).then(
    () => true,
    () => false,
  );
  return { site: `${s.url}, ${repond ? 'répond' : 'ne répond pas'}`, marque };
}

/**
 * Les parties : chaque dossier qui porte la marque d'une partie, avec cette marque.
 * @param {string} racine
 * @returns {{ dossier: string, marque: Marque }[]}
 */
export function parties(racine) {
  if (!existsSync(racine)) return [];
  return readdirSync(racine, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(racine, e.name, MARQUE_PARTIE)))
    .flatMap((e) => {
      const dossier = join(racine, e.name);
      try {
        return [{ dossier, marque: JSON.parse(readFileSync(join(dossier, MARQUE_PARTIE), 'utf8')) }];
      } catch {
        return [];
      }
    });
}

/**
 * La partie d'une discussion, ou null.
 * @param {string} racine @param {string} session
 * @returns {string | null}
 */
export function partieDe(racine, session) {
  return parties(resolve(racine)).find((p) => p.marque.session === session)?.dossier ?? null;
}

/**
 * La partie d'une discussion : retrouvée, ou posée, datée et numérotée, avec la cible générique du dossier de projet.
 * @param {string} racine @param {string} session
 * @param {{ maintenant?: Date, fil?: string }} [o]  fil : le fil de la discussion, noté dans la marque
 * @returns {{ dossier: string, nouvelle: boolean }}
 */
export function ouvrirPartie(racine, session, { maintenant = new Date(), fil } = {}) {
  const r = resolve(racine);
  if (!session) throw new Error('aucune discussion : une partie se lie à l’identifiant de sa discussion');
  if (!existsSync(join(r, MARQUE_RACINE))) throw new Error(`${r} n'est pas un dossier des parties : le poser par npm run parties`);
  const deja = partieDe(r, session);
  if (deja) {
    if (fil) noterFil(deja, fil);
    return { dossier: deja, nouvelle: false };
  }
  const deux = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const jour = `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
  let n = 1;
  while (existsSync(join(r, `${jour}-${deux(n)}`))) n++;
  const dossier = join(r, `${jour}-${deux(n)}`);
  mkdirSync(dossier);
  copyFileSync(join(CLONE, 'fixtures', 'projet', 'cible.json'), join(dossier, 'cible.json'));
  ecrireMarque(dossier, { session, creee: maintenant.toISOString(), ...(fil ? { fil } : {}) });
  return { dossier, nouvelle: true };
}

/** @param {string} dossier @param {Record<string, unknown>} marque */
function ecrireMarque(dossier, marque) {
  writeFileSync(join(dossier, MARQUE_PARTIE), `${JSON.stringify(marque, null, 2)}\n`);
}

/** @param {string} dossier @param {Record<string, unknown>} enPlus */
function marquer(dossier, enPlus) {
  ecrireMarque(dossier, { ...JSON.parse(readFileSync(join(dossier, MARQUE_PARTIE), 'utf8')), ...enPlus });
}

/**
 * « démo » : la partie joue le site fictif, avec sa cible et ses sources. Refusée quand la partie a déjà son site.
 * @param {string} dossier @param {{ depot?: string }} [o]
 */
export function partieDemo(dossier, { depot = CLONE } = {}) {
  if (existsSync(join(dossier, 'projet.json'))) throw new Error(`la partie ${dossier} a déjà son site : « on supprime », puis « démo » dans une nouvelle discussion`);
  const demo = join(resolve(depot), 'fixtures', 'marque-demo');
  copyFileSync(join(demo, 'cible-valise.json'), join(dossier, 'cible.json'));
  copyFileSync(join(demo, 'sources.json'), join(dossier, 'sources.json'));
  marquer(dossier, { demo: true });
}

/**
 * « garde cette partie » : le ménage des 7 jours ne l'efface pas.
 * @param {string} dossier
 */
export function garderPartie(dossier) {
  marquer(dossier, { gardee: true });
}

/**
 * Le parcours servi d'une partie, s'il répond avec le numéro inscrit ; sinon null, et l'inscription périmée est retirée.
 * @param {string} dossier
 * @returns {Promise<{ adresse: string, pid: number, port: number, depuis: string | null, version: string | null } | null>}
 */
export async function etatDuServeur(dossier) {
  const f = join(dossier, SERVI);
  if (!existsSync(f)) return null;
  try {
    const i = JSON.parse(readFileSync(f, 'utf8'));
    const r = await fetch(new URL('vie', i.adresse), { signal: AbortSignal.timeout(1500) });
    if (r.ok && (await r.text()).trim() === String(i.pid)) return { adresse: i.adresse, pid: i.pid, port: i.port, depuis: i.depuis ?? null, version: i.version ?? null };
  } catch {
    // Pas de réponse : l'inscription est périmée.
  }
  rmSync(f, { force: true });
  return null;
}

/**
 * Arrête le parcours servi d'une partie, s'il répond ; rend vrai s'il a été arrêté.
 * @param {string} dossier
 * @returns {Promise<boolean>}
 */
export async function arreterServeur(dossier) {
  const s = await etatDuServeur(dossier);
  if (!s) return false;
  process.kill(s.pid, 'SIGTERM');
  for (let i = 0; i < 50 && vivant(s.pid); i++) await new Promise((ok) => setTimeout(ok, 100));
  rmSync(join(dossier, SERVI), { force: true });
  return true;
}

/** @param {number} pid */
function vivant(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * « on supprime » : arrête le parcours servi de la partie et efface son dossier. Refus, sans rien effacer, pour tout
 * dossier qui n'est pas une partie de ce dossier des parties.
 * @param {string} racine @param {string} dossier
 */
export async function supprimerPartie(racine, dossier) {
  const d = resolve(dossier);
  if (dirname(d) !== resolve(racine) || !existsSync(join(d, MARQUE_PARTIE))) throw new Error(`${d} n'est pas une partie de ce dossier des parties : rien n'est effacé`);
  await arreterServeur(d);
  rmSync(d, { recursive: true, force: true });
}

/**
 * Le ménage : efface les parties non gardées dont la discussion a été supprimée, leur parcours arrêté, et celles dont
 * rien n'a changé depuis 7 jours et dont le parcours ne répond pas ; jamais celle de la discussion en cours. Rend les
 * dossiers effacés.
 * @param {string} racine
 * @param {{ maintenant?: Date, sauf?: string | null }} [o]  sauf : l'identifiant de la discussion en cours
 * @returns {Promise<string[]>}
 */
export async function menage(racine, { maintenant = new Date(), sauf = null } = {}) {
  const effacees = [];
  for (const { dossier, marque } of parties(resolve(racine))) {
    if (marque.gardee || (sauf && marque.session === sauf)) continue;
    if (discussionSupprimee(marque)) await arreterServeur(dossier);
    else if (maintenant.getTime() - derniereActivite(dossier) <= SEPT_JOURS || (await etatDuServeur(dossier))) continue;
    rmSync(dossier, { recursive: true, force: true });
    effacees.push(dossier);
  }
  return effacees.sort();
}

/**
 * La fin d'une discussion : son parcours servi arrêté ; sa partie effacée si l'app a déjà dit la discussion supprimée,
 * et qu'elle n'est pas gardée. Rend vrai si la partie est effacée.
 * @param {string} racine @param {string} session
 * @returns {Promise<boolean>}
 */
export async function finDeDiscussion(racine, session) {
  const d = partieDe(racine, session);
  if (!d) return false;
  await arreterServeur(d);
  const marque = marqueDe(d);
  if (!marque || marque.gardee || !discussionSupprimee(marque)) return false;
  rmSync(d, { recursive: true, force: true });
  return true;
}

/**
 * La dernière activité d'une partie : le changement le plus récent, du dossier à ses sorties.
 * @param {string} dossier
 */
function derniereActivite(dossier) {
  let t = lstatSync(dossier).mtimeMs;
  for (const e of readdirSync(dossier, { recursive: true, withFileTypes: true })) {
    const s = lstatOuNull(join(e.parentPath, e.name));
    if (s && s.mtimeMs > t) t = s.mtimeMs;
  }
  return t;
}

/**
 * Un projet écrit à la racine du dossier des parties : refusé, en une phrase. Null ailleurs.
 * @param {string} dossier  le dossier du projet
 * @returns {string | null}
 */
export function refusALaRacine(dossier) {
  return existsSync(join(dossier, MARQUE_RACINE))
    ? 'Ce dossier est celui des parties : un projet ne s’y écrit pas. Chaque discussion a sa partie, un dossier à elle que donne npm run partie ; le projet s’écrit dans ce dossier.'
    : null;
}
