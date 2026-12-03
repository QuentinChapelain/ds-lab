// @ts-check
/**
 * npm run serveurs -- [--arreter] [<dossier des parties>] (D108) : les parties et ce qui tourne, une ligne chacun ; le
 * numéro, le site, le jour, servie ou non, le port, depuis quand, la version du code, gardée ou non. Puis ce qui tourne
 * hors des parties : un parcours servi ailleurs, le site fictif. --arreter arrête les orphelins, et eux seuls. Sans
 * dossier : DS_LAB_PARTIES, ou ~/ds-lab-parties. Sortie 0 ; 2 sur une panne (D18).
 */
import { parseArgs } from 'node:util';
import { lancer } from './garde.js';
import { dossierDesParties } from '../parcours/parties.js';
import { arreterOrphelins, listeDesParties } from '../parcours/serveurs.js';

const USAGE = 'npm run serveurs -- [--arreter] [<dossier des parties>]';

await lancer('serveurs', async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { arreter: { type: 'boolean', default: false } } });
  if (positionals.length > 1) throw new Error(`un dossier au plus (usage : ${USAGE})`);
  const liste = await listeDesParties(positionals[0] ?? dossierDesParties());
  for (const l of liste.lignes) console.log(l);
  if (values.arreter) {
    const n = await arreterOrphelins(liste);
    console.log(n ? `${n} ${n > 1 ? 'orphelins arrêtés' : 'orphelin arrêté'}.` : 'Rien à arrêter.');
  }
  return 0;
});
