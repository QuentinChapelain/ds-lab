#!/usr/bin/env node
// @ts-check
/**
 * npm run roles -- <projet.json> [--site <id>]
 *
 * La feuille des rôles d'une partie (D118) : ce que la revue par rôle écrit pour le développeur. Lit le dernier relevé
 * du site, les décisions de la revue (`sorties/decisions-roles.json`) et la marque écrite ; trace chaque chose jusqu'à
 * sa déclaration, sur la copie des pages quand la partie en a une, sinon sur le site ; écrit dans
 * `sorties/feuille-des-roles/` les feuilles ajoutées, tokens.css, `regles.md` et le bilan que lit l'écran de fin. Aucune
 * feuille du site n'est touchée. C'est le chat qui la lance, à la demande de l'humain (D92).
 * Issues (D18) : 0 chaque chose qui porte un rôle est écrite en entier ; 1 il en reste une qui ne l'est pas, dite dans
 * regles.md ; 2 panne (projet illisible, mesure sans rôles, marque non écrite, page absente de la copie), rien d'écrit.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { lancer } from './garde.js';
import { lireProjet } from '../parcours/projet.js';
import { classementDe, dernierReleve } from '../parcours/classer.js';
import { COPIE_DES_PAGES, manifesteDe } from '../browser/copie.js';
import { RESOLVER } from '../tokens/resolver.js';
import { DECISIONS_ROLES } from '../roles/revue.js';
import { ecrireLaFeuilleDesRoles, FEUILLE_DES_ROLES, REGLES_DES_ROLES } from '../roles/feuille.js';

const USAGE = `Usage : npm run roles -- <projet.json> [--site <id>]

  Écrit la feuille des rôles de la partie : les feuilles ajoutées, tokens.css et les règles pour le développeur, dans
  sorties/feuille-des-roles/. Aucune feuille du site n'est touchée.

Options :
  --site <id>          le site, quand le projet en a plusieurs
  -h, --help           cette aide`;

await lancer('roles', async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { site: { type: 'string' }, help: { type: 'boolean', short: 'h', default: false } } });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (positionals.length !== 1) throw new Error('un fichier de projet est attendu (usage : npm run roles -- <projet.json>)');
  const projet = lireProjet(positionals[0]);
  const s = values.site ? projet.sites.find((x) => x.id === values.site) : projet.sites.length === 1 ? projet.sites[0] : undefined;
  if (!s) throw new Error(values.site ? `--site : aucun site « ${values.site} » dans le projet` : `--site <id> est attendu : le projet a ${projet.sites.length} sites`);
  const dossier = dernierReleve(projet, s);
  if (!dossier) throw new Error(`site ${s.id} : aucun relevé des composants ; la mesure d’abord`);
  if (!s.dossierMarque || !existsSync(join(s.dossierMarque, RESOLVER))) throw new Error(`site ${s.id} : la marque n’est pas écrite ; la revue par rôle s’ouvre après elle`);
  const copie = join(projet.dossier, COPIE_DES_PAGES, s.id);
  const sortie = join(projet.sorties, FEUILLE_DES_ROLES);
  const b = await ecrireLaFeuilleDesRoles({
    dossier,
    decisions: join(projet.sorties, DECISIONS_ROLES),
    marque: s.dossierMarque,
    sortie,
    produit: projet.produit,
    classement: classementDe(projet),
    ...(manifesteDe(copie) ? { copie } : {}),
  });
  const avecRole = b.choses.filter((c) => c.etat === 'rôle');
  const entieres = avecRole.filter((c) => c.ecrit === 'écrite').length;
  const attente = b.choses.filter((c) => c.etat === 'à décider' || c.etat === 'plus tard').length;
  console.log(`${b.ecrites} déclaration${b.ecrites > 1 ? 's' : ''} écrite${b.ecrites > 1 ? 's' : ''} dans ${b.feuilles.length} feuille${b.feuilles.length > 1 ? 's' : ''} ajoutée${b.feuilles.length > 1 ? 's' : ''} : ${sortie}`);
  console.log(`${avecRole.length} chose${avecRole.length > 1 ? 's' : ''} avec un rôle, dont ${entieres} écrite${entieres > 1 ? 's' : ''} en entier ; ${b.choses.filter((c) => c.etat === 'hors système').length} gardée(s) hors du système ; ${attente} en attente`);
  console.log(`Les règles pour le développeur : ${join(sortie, REGLES_DES_ROLES)} ; recharger l’écran de la revue, qui dit la feuille`);
  return entieres === avecRole.length ? 0 : 1;
});
