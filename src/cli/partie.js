// @ts-check
/**
 * npm run partie -- [--demo | --garder | --supprimer | --arreter] (D108) : la partie de la discussion en cours, dans le
 * dossier des parties (DS_LAB_PARTIES). L'identifiant de la discussion vient de DS_LAB_SESSION, que pose le crochet de
 * début, avec son fil (DS_LAB_FIL).
 * Sans option : retrouve la partie, ou la pose (datée et numérotée), et dit son titre, son dossier, son projet, son
 * parcours servi ou non, son site et l'entrée de sa marque : l'IA n'a rien à vérifier à la main. --demo : la partie joue
 * le site fictif. --garder : ni le ménage ni la suppression de sa discussion ne l'effacent. --supprimer : arrête son
 * parcours servi, efface son dossier et nomme la partie effacée. --arreter : arrête son parcours servi, pour le relancer.
 * --garder, --supprimer et --arreter, sans partie : une ligne et sortie 1.
 * Les crochets du dossier des parties, que Claude Code lance avec l'appel sur l'entrée standard (--racine <dossier>) :
 * --debut passe l'identifiant et le fil aux commandes (CLAUDE_ENV_FILE), fait le ménage, et, quand la discussion a
 * déjà sa partie, la dit à l'IA et redonne son titre ; --message, à chaque message, pose la partie sur /ds-lab et donne
 * à la discussion le titre de sa partie ; --fin arrête le parcours servi de sa partie et l'efface si l'app a déjà dit
 * la discussion supprimée. Un crochet sort toujours en 0 : une panne ne doit bloquer aucune discussion.
 * Sortie 0 ; 2 sans discussion, ou sur une panne (D18).
 */
import { appendFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { lancer } from './garde.js';
import {
  MARQUE_RACINE, SITE_DEMO, arreterServeur, dossierDesParties, etatDuServeur, finDeDiscussion, garderPartie, lancementDe, menage, noterFil,
  ouvrirPartie, partieDe, partieDemo, supprimerPartie, titreDe,
} from '../parcours/parties.js';

const USAGE = 'npm run partie -- [--demo | --garder | --supprimer | --arreter]';
const GESTES = /** @type {const} */ (['demo', 'garder', 'supprimer', 'arreter', 'debut', 'message', 'fin']);

await lancer('partie', async () => {
  const oui = /** @type {const} */ ({ type: 'boolean', default: false });
  const { values, positionals } = parseArgs({
    options: { demo: oui, garder: oui, supprimer: oui, arreter: oui, debut: oui, message: oui, fin: oui, racine: { type: 'string' } },
  });
  if (positionals.length) throw new Error(`aucun argument (usage : ${USAGE})`);
  const gestes = GESTES.filter((k) => values[k]);
  if (gestes.length > 1) throw new Error(`une option à la fois (usage : ${USAGE})`);
  const racine = values.racine ? resolve(String(values.racine)) : dossierDesParties();
  if (values.debut || values.message || values.fin) return crochet(racine, values.debut ? 'debut' : values.message ? 'message' : 'fin');

  const session = process.env.DS_LAB_SESSION?.trim();
  if (!session) throw new Error('aucune discussion : DS_LAB_SESSION n’est pas posée ; ouvrir la discussion depuis le dossier des parties (npm run parties)');
  if (values.supprimer || values.garder || values.arreter) {
    const d = partieDe(racine, session);
    if (!d) {
      console.log(`Cette discussion n’a pas de partie : rien à ${values.supprimer ? 'effacer' : values.garder ? 'garder' : 'arrêter'}.`);
      return 1;
    }
    const titre = titreDe(d);
    if (values.garder) {
      garderPartie(d);
      console.log(`Partie gardée : ${titre} ; rien ne l’efface seul.`);
    } else if (values.arreter) {
      console.log(`${(await arreterServeur(d)) ? 'Parcours arrêté' : 'Parcours déjà arrêté'} : ${titre}.`);
    } else {
      await supprimerPartie(racine, d);
      console.log(`Partie supprimée : ${titre}.`);
    }
    return 0;
  }
  const { dossier } = ouvrirPartie(racine, session, { fil: process.env.DS_LAB_FIL || undefined });
  if (values.demo) partieDemo(dossier);
  const s = await etatDuServeur(dossier);
  const l = await lancementDe(dossier);
  const projet = join(dossier, 'projet.json');
  console.log(`Partie : ${dossier}`);
  console.log(`Titre : ${titreDe(dossier)}`);
  console.log(`Projet : ${projet}, ${existsSync(projet) ? 'écrit' : 'pas encore écrit'}`);
  console.log(`Parcours : ${s ? `servi sur ${s.adresse}` : 'pas servi'}`);
  console.log(`Site : ${l.site}`);
  console.log(`Marque : ${l.marque}`);
  if (values.demo) console.log(`Démo : le site fictif, ${SITE_DEMO}, avec sa cible et ses sources dans la partie.`);
  return 0;
});

/**
 * Un crochet du dossier des parties : l'appel de Claude Code sur l'entrée standard. Toujours 0.
 * @param {string} racine @param {'debut' | 'message' | 'fin'} geste
 * @returns {Promise<number>}
 */
async function crochet(racine, geste) {
  try {
    let entree = '';
    for await (const c of process.stdin) entree += c;
    const appel = JSON.parse(entree || '{}');
    const session = String(appel.session_id ?? '');
    const fil = typeof appel.transcript_path === 'string' ? appel.transcript_path : '';
    if (!session || !existsSync(join(racine, MARQUE_RACINE))) return 0;
    if (geste === 'fin') {
      await finDeDiscussion(racine, session);
      return 0;
    }
    if (geste === 'message') {
      // /ds-lab pose la partie ; tout message redonne à la discussion le titre de sa partie.
      if (String(appel.prompt ?? '').trim().startsWith('/ds-lab')) ouvrirPartie(racine, session, { fil: fil || undefined });
      const d = partieDe(racine, session);
      if (d) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', sessionTitle: titreDe(d) } }));
      return 0;
    }
    const env = process.env.CLAUDE_ENV_FILE;
    /** @param {string} v */
    const cite = (v) => `'${v.replaceAll("'", "'\\''")}'`;
    if (env) appendFileSync(env, `export DS_LAB_SESSION=${cite(session)}\n${fil ? `export DS_LAB_FIL=${cite(fil)}\n` : ''}`);
    await menage(racine, { sauf: session });
    const d = partieDe(racine, session);
    if (d) {
      if (fil) noterFil(d, fil);
      const s = await etatDuServeur(d);
      const contexte = `Cette discussion a sa partie de ds-lab : ${d}. ${s ? `Son parcours est servi sur ${s.adresse} : le rouvrir dans le panneau.` : 'Son parcours n’est plus servi : le relancer (« Au début, avec un projet » de la conduite), puis le rouvrir dans le panneau.'}`;
      console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: contexte, sessionTitle: titreDe(d) } }));
    }
  } catch (e) {
    console.error(`partie : ${/** @type {Error} */ (e).message}`);
  }
  return 0;
}
