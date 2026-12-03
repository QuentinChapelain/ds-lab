// @ts-check
/**
 * npm run parties -- [<dossier>] (D108) : pose le dossier des parties, une fois, ou le repose sans rien effacer. Sans
 * dossier : DS_LAB_PARTIES, ou ~/ds-lab-parties. Chaque discussion de Claude Code ouverte depuis ce dossier a sa
 * partie, posée par /ds-lab. Sortie 0 ; 2 si le dossier est dans le clone ou porte déjà un autre guide (D18).
 */
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { lancer } from './garde.js';
import { dossierDesParties, poserParties } from '../parcours/parties.js';

const USAGE = 'npm run parties -- [<dossier>]';

await lancer('parties', () => {
  const { positionals } = parseArgs({ allowPositionals: true, options: {} });
  if (positionals.length > 1) throw new Error(`un dossier au plus (usage : ${USAGE})`);
  const { dossier, repose } = poserParties(positionals[0] ?? dossierDesParties(), { depot: fileURLToPath(new URL('../..', import.meta.url)) });
  console.log(`${repose ? 'Dossier des parties reposé' : 'Dossier des parties posé'} : ${dossier}`);
  console.log('Dans Claude Code, ouvrir une nouvelle discussion depuis ce dossier, puis taper /ds-lab : chaque discussion a sa partie.');
  return 0;
});
