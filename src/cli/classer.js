// @ts-check
/**
 * npm run classer -- <projet.json> [--site <id>]                          les groupes de boutons et de liens à classer
 * npm run classer -- <projet.json> --groupe <type> --motif <phrase>       un groupe regardé, d'un seul composant
 * npm run classer -- <projet.json> --pieces <id>[,<id>…] (--composant <nom> | --inconnu) --motif <phrase>
 *
 * Le classement des boutons et des liens (D110) : ce que les règles ne savent pas distinguer, l'IA du chat le classe,
 * une fois, entre deux commandes ; l'humain le corrige d'une phrase (--par designer), et sa correction gagne. Sans geste :
 * les groupes du dernier relevé, pièce par pièce, pour le chat. Avec un geste : l'entrée écrite dans le classement de la
 * partie, puis le constat refait depuis le dernier relevé, sans navigateur. Sortie 0 ; 2 sur une panne (D18).
 */
import { parseArgs } from 'node:util';
import { lancer } from './garde.js';
import { lireProjet } from '../parcours/projet.js';
import { classementDe, classer, dernierReleve, groupesDits, groupesDuReleve } from '../parcours/classer.js';

const USAGE = `Usage : npm run classer -- <projet.json> [--site <id>]
        npm run classer -- <projet.json> --groupe <type> --motif <phrase> [--par designer]
        npm run classer -- <projet.json> --pieces <id>[,<id>…] (--composant <nom> | --inconnu) --motif <phrase> [--par designer]

  Sans geste : les groupes de boutons et de liens du dernier relevé, pièce par pièce, avec leur conteneur, leurs voisins
  et leur image. Avec un geste : l'écrit dans le classement de la partie, puis refait le constat, sans navigateur.

Options :
  --site <id>          le site, quand le projet en a plusieurs
  --groupe <type>      un groupe regardé où l'on ne voit qu'un composant, par sa clé (« bouton avec texte »)
  --pieces <id,…>      des pièces du dernier relevé, par leur identifiant (p3-e12)
  --composant <nom>    leur composant, un nom de la table (Pagination, FilterChip…)
  --inconnu            elles ne sont pas reconnues : rien n'est forcé
  --motif <phrase>     pourquoi, en une phrase
  --par <qui>          ia (défaut) ou designer : la correction de l'humain, qui gagne toujours
  -h, --help           cette aide`;

await lancer('classer', async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      site: { type: 'string' },
      groupe: { type: 'string' },
      pieces: { type: 'string' },
      composant: { type: 'string' },
      inconnu: { type: 'boolean', default: false },
      motif: { type: 'string' },
      par: { type: 'string', default: 'ia' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (positionals.length !== 1) throw new Error(`un fichier de projet est attendu (usage : npm run classer -- <projet.json>)`);
  const projet = lireProjet(positionals[0]);
  const s = values.site ? projet.sites.find((x) => x.id === values.site) : projet.sites.length === 1 ? projet.sites[0] : undefined;
  if (!s) throw new Error(values.site ? `--site : aucun site « ${values.site} » dans le projet` : `--site <id> est attendu : le projet a ${projet.sites.length} sites`);
  if (values.par !== 'ia' && values.par !== 'designer') throw new Error(`--par : ia ou designer (reçu « ${values.par} »)`);
  if (values.composant !== undefined && values.inconnu) throw new Error('--composant ou --inconnu, pas les deux');

  if (values.groupe === undefined && values.pieces === undefined) {
    const dossier = dernierReleve(projet, s);
    if (!dossier) throw new Error(`site ${s.id} : aucun relevé des composants ; la mesure d’abord`);
    console.log(groupesDits(groupesDuReleve(dossier, classementDe(projet)), projet.sites.length > 1 ? s.id : undefined).join('\n'));
    return 0;
  }
  const r = await classer(projet, s, {
    groupe: values.groupe,
    pieces: values.pieces?.split(',').map((x) => x.trim()).filter(Boolean),
    composant: values.inconnu ? null : values.composant,
    motif: values.motif ?? '',
    par: values.par,
  });
  console.log(r.dir ? `${r.ecrites} entrée${r.ecrites > 1 ? 's' : ''} écrite${r.ecrites > 1 ? 's' : ''} ; constat refait : ${r.dir}` : 'Aucune entrée écrite ; le constat ne change pas.');
  for (const e of r.ecartees) console.log(`  ! écartée : ${e} ; sa correction gagne`);
  if (r.aClasser) console.log(r.aClasser.length ? `Reste à regarder : ${r.aClasser.join(', ')}` : 'Tous les groupes de boutons et de liens sont regardés.');
  return 0;
});
