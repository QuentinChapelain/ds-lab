#!/usr/bin/env node
// @ts-check
/**
 * npm run figer -- <adresse> [<chemin>…] --copie <dossier> [options]
 *
 * Pages figées (D109) : charge chaque page une fois, la fait défiler, et garde ses réponses dans une copie que toute mesure
 * suivante lit (--copie d'audit, composants, reduce, ajout et verify). La copie remplace celle du dossier, d'un coup.
 * D18 : sort en 0 ; 2 sur une panne (option inconnue, aucune page figée : rien d'écrit ; une page qui ne se charge pas :
 * copie écrite sans elle).
 */
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { figer } from '../browser/copie.js';
import { DEFAULT_WAIT_MS } from '../browser/navigate.js';
import { lancer } from './garde.js';
import { assurerSiteDemo } from '../lib/site-demo.js';

const USAGE = `Usage : npm run figer -- <adresse> [<adresse ou chemin relatif>…] --copie <dossier> [options]

  Garde une copie des pages d'une origine : chaque page chargée une fois, défilée jusqu'en bas, ses réponses enregistrées.
  Toute mesure qui reçoit --copie lit ensuite la copie, sans réseau : deux mesures de suite donnent les mêmes chiffres.
  Les cookies et les en-têtes d'identité ne sont pas gardés. La copie remplace celle du dossier.

Options :
  --copie <dossier>   dossier de la copie (le parcours : copie-des-pages/<site> du dossier du projet)
  --viewport <LxH>    fenêtre (défaut : 1366x900)
  --wait-ms <ms>      délai après load et networkidle (défaut : ${DEFAULT_WAIT_MS})
  -h, --help          cette aide`;

/** @param {string[]} argv */
function parseFigerArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      copie: { type: 'string' },
      viewport: { type: 'string', default: '1366x900' },
      'wait-ms': { type: 'string', default: String(DEFAULT_WAIT_MS) },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return { help: true };
  if (!values.copie) throw new Error('--copie <dossier> est attendu');
  if (!positionals.length) throw new Error('au moins une adresse est attendue');
  const vp = /^(\d+)x(\d+)$/.exec(String(values.viewport));
  if (!vp) throw new Error(`--viewport : format LxH attendu (reçu « ${values.viewport} »)`);
  const waitMs = Number(values['wait-ms']);
  if (!Number.isFinite(waitMs) || waitMs < 0) throw new Error(`--wait-ms : nombre positif attendu (reçu « ${values['wait-ms']} »)`);
  return { help: false, options: { addresses: positionals, dossier: values.copie, viewport: { width: Number(vp[1]), height: Number(vp[2]) }, waitMs } };
}

async function main() {
  const parsed = parseFigerArgs(process.argv.slice(2));
  if (parsed.help || !parsed.options) {
    console.log(USAGE);
    return 0;
  }
  await assurerSiteDemo(parsed.options.addresses);
  const r = await figer({ ...parsed.options, log: (m) => console.log(m) });
  console.log(`\nCopie des pages : ${r.pages.length} page(s), ${r.demandes} réponse(s) gardée(s), dans ${r.dossier}`);
  if (r.tombees.length) throw new Error(`${r.tombees.length} page(s) non figée(s) : ${r.tombees.join(', ')} ; copie écrite sans elle(s)`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await lancer('figer', main);
