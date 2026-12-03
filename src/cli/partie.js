// @ts-check
/**
 * npm run partie -- [--demo | --garder | --supprimer] (D108) : la partie de la discussion en cours, dans le dossier des
 * parties (DS_LAB_PARTIES). L'identifiant de la discussion vient de DS_LAB_SESSION, que pose le crochet de début.
 * Sans option : retrouve la partie, ou la pose (datée et numérotée), et dit son dossier, son projet et si son parcours
 * est servi. --demo : la partie joue le site fictif. --garder : le ménage des 7 jours ne l'efface pas. --supprimer :
 * arrête son parcours servi et efface son dossier. --garder et --supprimer, sans partie : une ligne et sortie 1.
 * Les crochets du dossier des parties, que Claude Code lance avec l'appel sur l'entrée standard (--racine <dossier>) :
 * --debut passe l'identifiant aux commandes (CLAUDE_ENV_FILE), fait le ménage, et, quand la discussion a déjà sa
 * partie, la dit à l'IA, avec son parcours servi ou non ; --fin arrête le parcours servi de sa partie. Un crochet sort
 * toujours en 0 : une panne ne doit bloquer aucune discussion.
 * Sortie 0 ; 2 sans discussion, ou sur une panne (D18).
 */
import { appendFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { lancer } from './garde.js';
import {
  MARQUE_RACINE, SITE_DEMO, arreterServeur, dossierDesParties, etatDuServeur, garderPartie, menage, ouvrirPartie, partieDe, partieDemo,
  supprimerPartie,
} from '../parcours/parties.js';

const USAGE = 'npm run partie -- [--demo | --garder | --supprimer]';

await lancer('partie', async () => {
  const { values, positionals } = parseArgs({
    options: {
      demo: { type: 'boolean', default: false },
      garder: { type: 'boolean', default: false },
      supprimer: { type: 'boolean', default: false },
      debut: { type: 'boolean', default: false },
      fin: { type: 'boolean', default: false },
      racine: { type: 'string' },
    },
  });
  if (positionals.length) throw new Error(`aucun argument (usage : ${USAGE})`);
  const gestes = /** @type {const} */ (['demo', 'garder', 'supprimer', 'debut', 'fin']).filter((k) => values[k]);
  if (gestes.length > 1) throw new Error(`une option à la fois (usage : ${USAGE})`);
  const racine = values.racine ? resolve(values.racine) : dossierDesParties();
  if (values.debut || values.fin) return crochet(racine, values.debut ? 'debut' : 'fin');

  const session = process.env.DS_LAB_SESSION?.trim();
  if (!session) throw new Error('aucune discussion : DS_LAB_SESSION n’est pas posée ; ouvrir la discussion depuis le dossier des parties (npm run parties)');
  if (values.supprimer || values.garder) {
    const d = partieDe(racine, session);
    if (!d) {
      console.log('Aucune partie pour cette discussion.');
      return 1;
    }
    if (values.garder) {
      garderPartie(d);
      console.log(`Partie gardée : ${d} ; le ménage des 7 jours ne l’efface pas.`);
    } else {
      await supprimerPartie(racine, d);
      console.log(`Partie supprimée : ${d}`);
    }
    return 0;
  }
  const { dossier } = ouvrirPartie(racine, session);
  if (values.demo) {
    partieDemo(dossier);
    console.log(`Démo : le site fictif, ${SITE_DEMO} ; sa cible et ses sources sont dans la partie.`);
  }
  const s = await etatDuServeur(dossier);
  const projet = join(dossier, 'projet.json');
  console.log(`Partie : ${dossier}`);
  console.log(`Projet : ${projet}, ${existsSync(projet) ? 'écrit' : 'pas encore écrit'}`);
  console.log(`Parcours : ${s ? `servi sur ${s.adresse}` : 'pas servi'}`);
  return 0;
});

/**
 * Un crochet du dossier des parties : l'appel de Claude Code sur l'entrée standard. Toujours 0.
 * @param {string} racine @param {'debut' | 'fin'} geste
 * @returns {Promise<number>}
 */
async function crochet(racine, geste) {
  try {
    let entree = '';
    for await (const c of process.stdin) entree += c;
    const session = String(JSON.parse(entree || '{}').session_id ?? '');
    if (!session || !existsSync(join(racine, MARQUE_RACINE))) return 0;
    if (geste === 'fin') {
      const d = partieDe(racine, session);
      if (d) await arreterServeur(d);
      return 0;
    }
    const env = process.env.CLAUDE_ENV_FILE;
    if (env) appendFileSync(env, `export DS_LAB_SESSION='${session.replaceAll("'", "'\\''")}'\n`);
    await menage(racine, { sauf: session });
    const d = partieDe(racine, session);
    if (d) {
      const s = await etatDuServeur(d);
      console.log(
        `Cette discussion a sa partie de ds-lab : ${d}. ${s ? `Son parcours est servi sur ${s.adresse} : le rouvrir dans le panneau.` : 'Son parcours n’est plus servi : le relancer (« Au début, avec un projet » de la conduite), puis le rouvrir dans le panneau.'}`,
      );
    }
  } catch (e) {
    console.error(`partie : ${/** @type {Error} */ (e).message}`);
  }
  return 0;
}
