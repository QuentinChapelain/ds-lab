// @ts-check
/**
 * Ce qui tourne (D108) : les parties du dossier des parties, une ligne chacune (le numéro, le site, le jour, servie ou
 * non, son port, depuis quand, la version de son code, gardée ou non, sa discussion supprimée), puis ce qui tourne hors
 * d'elles : un parcours servi ailleurs (un dossier de jeu, un dossier de projet, une partie effacée) et le site fictif.
 * Les processus se lisent dans `ps`, pas seulement dans les inscriptions : un parcours lancé avant ces inscriptions
 * paraît aussi, sa version inconnue. Un orphelin, c'est ce que plus rien n'arrêtera : un parcours hors des parties, celui
 * d'une partie dont la discussion est supprimée, une copie du site fictif lancée depuis un dossier de jeu. Le site
 * fictif lancé à la demande, et le parcours d'une partie vivante, s'éteignent seuls : ils ne sont pas orphelins.
 */
import { spawnSync } from 'node:child_process';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discussionSupprimee, etatDuServeur, parties, titreDe, versionDuClone } from './parties.js';

const CLONE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');

/**
 * @typedef {{ pid: number, depuis: Date, sorte: 'parcours' | 'site', dossier: string | null, duClone: boolean }} Processus
 *   dossier : celui du projet servi ; duClone : le site fictif lancé depuis le clone, qui s'éteint seul
 */

/**
 * Les parcours servis et les sites fictifs qui tournent, lus dans `ps`.
 * @param {string} [sortie]  la sortie de `ps -Ao pid=,lstart=,args=` (les tests la donnent)
 * @returns {Processus[]}
 */
export function processusServis(sortie = spawnSync('ps', ['-Ao', 'pid=,lstart=,args='], { encoding: 'utf8' }).stdout ?? '') {
  return sortie.split('\n').flatMap(lireLigne);
}

/**
 * Une ligne de `ps` : un parcours servi, un site fictif, ou rien.
 * @param {string} l
 * @returns {Processus[]}
 */
function lireLigne(l) {
  const m = /^\s*(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.+)$/.exec(l);
  if (!m) return [];
  const mots = m[3].trim().split(/\s+/);
  if (basename(mots[0]) !== 'node') return [];
  const pid = Number(m[1]);
  const depuis = new Date(m[2].replace(/\s+/g, ' '));
  const i = mots.findIndex((w) => /(?:^|\/)src\/cli\/parcours\.js$/.test(w));
  if (i >= 0 && mots.includes('--servir')) {
    const projet = mots[i + 1] && !mots[i + 1].startsWith('--') ? mots[i + 1] : null;
    return [{ pid, depuis, sorte: 'parcours', dossier: projet ? dirname(isAbsolute(projet) ? projet : resolve(CLONE, projet)) : null, duClone: false }];
  }
  const site = mots.find((w) => /(?:^|\/)site\.mjs$/.test(w));
  return site ? [{ pid, depuis, sorte: 'site', dossier: null, duClone: site === join(CLONE, 'fixtures', 'jeu', 'site.mjs') }] : [];
}

/** L'heure d'un lancement, avec le jour s'il n'est pas aujourd'hui. @param {Date | string | null} d */
function quand(d) {
  if (!d) return 'une heure inconnue';
  const t = new Date(d);
  const deux = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const heure = `${t.getHours()} h ${deux(t.getMinutes())}`;
  return t.toDateString() === new Date().toDateString() ? heure : `le ${deux(t.getDate())}/${deux(t.getMonth() + 1)} à ${heure}`;
}

/**
 * La liste des parties et de ce qui tourne, et les orphelins à arrêter.
 * @param {string} racine  le dossier des parties
 * @param {{ processus?: Processus[] }} [o]
 * @returns {Promise<{ lignes: string[], orphelins: number[] }>}
 */
export async function listeDesParties(racine, { processus = processusServis() } = {}) {
  const actuelle = versionDuClone();
  /** @type {string[]} */
  const lignes = [];
  /** @type {number[]} */
  const orphelins = [];
  const vus = new Set();
  /** @param {string | null} v */
  const code = (v) => (v ? `code ${v}${actuelle && v !== actuelle ? ` (le clone est à ${actuelle})` : ''}` : 'code inconnu');
  for (const { dossier, marque } of parties(resolve(racine)).sort((a, b) => a.dossier.localeCompare(b.dossier))) {
    const [site, jourEtNumero] = titreDe(dossier).split(' · ');
    const [jour, numero] = jourEtNumero.split(' ');
    const s = await etatDuServeur(dossier);
    const p = processus.find((x) => x.sorte === 'parcours' && x.dossier === dossier);
    if (s) vus.add(s.pid);
    if (p) vus.add(p.pid);
    const supprimee = discussionSupprimee(marque);
    const etat = s ? `servie sur le port ${s.port}, depuis ${quand(s.depuis)}, ${code(s.version)}` : p ? `servie, port inconnu, depuis ${quand(p.depuis)}, code inconnu` : 'pas servie';
    const orphelin = (s || p) && supprimee;
    if (orphelin) orphelins.push(/** @type {number} */ (s?.pid ?? p?.pid));
    lignes.push(`${numero} · ${site} · ${jour} : ${etat} ; ${marque.gardee ? 'gardée' : 'non gardée'}${supprimee ? ' ; discussion supprimée' : ''}${orphelin ? ' : orphelin' : ''}`);
  }
  for (const p of processus.filter((x) => !vus.has(x.pid))) {
    if (p.sorte === 'site') {
      lignes.push(`Site fictif : depuis ${quand(p.depuis)}, ${p.duClone ? 'lancé à la demande, il s’éteint seul' : 'une copie lancée depuis un dossier de jeu : orphelin'}`);
      if (!p.duClone) orphelins.push(p.pid);
      continue;
    }
    const s = p.dossier ? await etatDuServeur(p.dossier) : null;
    const meme = s && s.pid === p.pid ? s : null;
    lignes.push(`Hors des parties : le parcours de ${p.dossier ?? 'un dossier inconnu'}, ${meme ? `port ${meme.port}` : 'port inconnu'}, depuis ${quand(p.depuis)}, ${code(meme?.version ?? null)} : orphelin`);
    orphelins.push(p.pid);
  }
  lignes.push(orphelins.length ? `${orphelins.length} ${orphelins.length > 1 ? 'orphelins' : 'orphelin'} : npm run serveurs -- --arreter ${orphelins.length > 1 ? 'les arrête' : 'l’arrête'}.` : 'Rien d’orphelin.');
  return { lignes, orphelins };
}

/**
 * Arrête les orphelins d'une liste ; rend le nombre arrêtés.
 * @param {{ orphelins: number[] }} liste
 */
export async function arreterOrphelins({ orphelins }) {
  let n = 0;
  for (const pid of orphelins)
    try {
      process.kill(pid, 'SIGTERM');
      n++;
    } catch {
      // Déjà arrêté.
    }
  return n;
}
