#!/usr/bin/env node
// @ts-check
/**
 * npm run composants -- <adresse> [<chemin>…] [options]
 * npm run composants -- --releve <dossier> [--decisions <fichier>] [--classement <fichier>] [--marque <dossier>] [--nom <texte>] [--out <dossier>]
 *
 * Constat des composants d'un site (D46) : il ne juge rien. D18 : sort en 0, ou en 2 sur une panne (fichier absent ou
 * illisible, option inconnue, page qui ne se charge pas : constat écrit sans elle ; aucune page relevée : rien d'écrit).
 */
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { runComposants, recalculer } from '../composants/run.js';
import { DEFAULT_WAIT_MS } from '../browser/navigate.js';
import { lancer } from './garde.js';
import { assurerSiteDemo } from '../lib/site-demo.js';
import { noterReleve } from '../lib/avancement.js';

const USAGE = `Usage : npm run composants -- <adresse> [<adresse ou chemin relatif>…] [options]
        npm run composants -- --releve <dossier> [--decisions <fichier>] [--classement <fichier>] [--marque <dossier>] [--nom <texte>] [--out <dossier>]

  Regarde les pages d'une même origine, au repos, et rend un constat de leurs pièces d'interface :
  types, versions, origine, rendu, poids, captures, code ; cinq scores en « x sur y ». Il ne juge rien.

Options :
  --signatures <fichier>     table de signatures d'un framework (config/signatures/vuetify.json) ; répétable ;
                             sans elle : aucun framework reconnu, tout marche pareil
  --decisions <fichier>      décisions du designer : versions à garder, sort des blocs non identifiés
  --classement <fichier>     boutons et liens classés par l'IA ou par l'humain, écrit par npm run classer
  --marque <dossier>         marque saisie (son resolver) : les rôles d'office disent ce qui change l'aspect
  --releve <dossier>         refaire le constat depuis un relevé écrit (releve.json, captures/), sans navigateur
  --nom <texte>              nom du site affiché dans le constat (défaut : l'hôte de l'adresse)
  --viewport <LxH>           fenêtre (défaut : 1366x900) ; une seule largeur par constat
  --wait-ms <ms>             délai après load et networkidle (défaut : ${DEFAULT_WAIT_MS})
  --storage-state <fichier>  session enregistrée par npm run login (.auth/<nom>.json)
  --copie <dossier>          copie des pages posée par npm run figer : les pages y sont lues, pas sur le réseau
  --out <dossier>            racine des sorties (défaut : local/composants)
  --avancement <fichier>     note l'état du relevé (en cours, fait, pas fait), pour l'écran de la mesure du parcours
  -h, --help                 cette aide`;

/** @param {string[]} argv */
export function parseComposantsArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      signatures: { type: 'string', multiple: true },
      decisions: { type: 'string' },
      classement: { type: 'string' },
      marque: { type: 'string' },
      nom: { type: 'string' },
      releve: { type: 'string' },
      viewport: { type: 'string', default: '1366x900' },
      'wait-ms': { type: 'string', default: String(DEFAULT_WAIT_MS) },
      'storage-state': { type: 'string' },
      copie: { type: 'string' },
      out: { type: 'string', default: 'local/composants' },
      avancement: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return { help: true };
  const vp = /^(\d+)x(\d+)$/.exec(String(values.viewport));
  if (!vp) throw new Error(`--viewport : format LxH attendu (reçu « ${values.viewport} »)`);
  const waitMs = Number(values['wait-ms']);
  if (!Number.isFinite(waitMs) || waitMs < 0) throw new Error(`--wait-ms : nombre positif attendu (reçu « ${values['wait-ms']} »)`);
  if (values.releve && positionals.length) throw new Error('--releve refait un constat sans navigateur : aucune adresse attendue');
  if (values.releve && values.signatures?.length) throw new Error('--releve : la table de signatures est celle du relevé ; un relevé neuf est à faire pour en changer');
  if (!values.releve && !positionals.length) throw new Error('au moins une adresse est attendue, ou --releve <dossier>');
  return {
    help: false,
    releve: values.releve,
    avancement: values.avancement,
    options: {
      addresses: positionals,
      signatures: values.signatures ?? [],
      decisions: values.decisions,
      classement: values.classement,
      marque: values.marque,
      nom: values.nom,
      viewport: { width: Number(vp[1]), height: Number(vp[2]) },
      waitMs,
      storageState: values['storage-state'],
      copie: values.copie,
      outRoot: String(values.out),
    },
  };
}

async function main() {
  const parsed = parseComposantsArgs(process.argv.slice(2));
  if (parsed.help || !parsed.options) {
    console.log(USAGE);
    return 0;
  }
  const { options } = parsed;
  const av = parsed.avancement;
  // Le site fictif, lancé à la demande s'il est visé et ne répond pas (D108) ; une copie des pages ne le demande pas (D109).
  if (!options.copie) await assurerSiteDemo(options.addresses);
  if (av) noterReleve(av, options.outRoot, 'en cours');
  /** @type {Awaited<ReturnType<typeof runComposants>>} */
  let r;
  try {
    r = parsed.releve
      ? await recalculer({ releve: parsed.releve, decisions: options.decisions, classement: options.classement, marque: options.marque, nom: options.nom, outRoot: options.outRoot })
      : await runComposants({ ...options, log: (m) => console.log(m) });
  } catch (e) {
    if (av) noterReleve(av, options.outRoot, 'pas fait', String(/** @type {any} */ (e)?.message ?? e).split('\n')[0]);
    throw e;
  }
  if (av) noterReleve(av, options.outRoot, r.tombees.length ? 'pas fait' : 'fait');
  console.log(`\n${r.constat.phrase}`);
  for (const d of r.constat.decisionsSansCible) console.log(`  ! décision sans cible : ${d.texte}`);
  if (r.imagesTombees) console.log(`  ! ${r.imagesTombees} image(s) non prise(s) : un dessin les remplace, la raison est dans releve.json`);
  console.log(`\n${r.fichiers.join('\n')}`);
  if (r.tombees.length) throw new Error(`${r.tombees.length} page(s) non relevée(s) : ${r.tombees.join(', ')} ; constat écrit, incomplet`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await lancer('composants', main);
