// @ts-check
/**
 * npm run parcours -- <projet.json> [--servir] [--port <n>] [--passer <écran>] [--revenir] [--ajouter-page <adresse>]
 *   [--retirer-page <chemin>] [--site <id>] (D72) ; npm run parcours -- --regarder <adresse> (D91) : lit le projet, calcule l'état du parcours
 * depuis ses sorties, écrit parcours.html à côté de projet.json et, dans le terminal, où on en est, qui a la main, quoi
 * faire et la commande suivante ; dessous, les faits du moment, que l'IA dit avec ses mots (D74).
 * --servir sert la page et les écrans sur 127.0.0.1, au port 4311, ou à un port libre s'il est pris (D75), jusqu'à
 * Ctrl+C. Avant le projet, il sert le lancement, qui se recharge seul jusqu'à ce que projet.json existe (D77) ; l'écran
 * des pages retire et ajoute par des formulaires, et sert la vignette de chaque page ; la marque change ses couleurs ;
 * la remise copie son message ; le guide de migration (D100), les fiches des composants (D101) et chaque page du site
 * en direct, ses feuilles ajoutées posées (D87).
 * Le passage d'un écran au suivant se fait dans le chat (D89, D92) : --passer <écran> (pages, dette, marque, fondations,
 * composants, rendu) fait ce que faisait le bouton de l'écran, seulement si cet écran est celui du moment : un second « ok » est
 * refusé, il ne saute pas un écran. --revenir, à l'avant et après, rouvre la revue. --ajouter-page et --retirer-page
 * changent la liste des pages, comme l'écran ; --site nomme le site quand le projet en a plusieurs. Un refus (un autre
 * moment, une liste vide, une marque refusée, une page refusée) se dit en une ligne et sort en 1.
 * --regarder, sans projet, regarde le site sans le montrer : la page donnée et celles du même site vers lesquelles elle
 * mène, dans le Chromium du clone, sans fenêtre ; une ligne par page, son titre et ses composants comptés ; un site qui
 * ne répond pas sort en 1.
 * Dans un dossier de jeu, un projet écrit pour une autre adresse que son site fictif est refusé dès qu'il est lu (D107) :
 * une ligne qui nomme la commande du dossier neutre, sortie 1 ; servi, l'écran le dit à la place du parcours.
 * À la racine du dossier des parties (D108), un projet est refusé, servi ou non : une ligne, sortie 1, rien ne reste
 * en cours. Servi, le parcours s'inscrit dans le dossier du projet (`.servi.json` : son numéro, son adresse) et retire
 * son inscription quand il s'arrête : la fin d'une discussion et « supprime cette partie » l'arrêtent par elle. Il note
 * la version du clone et s'éteint seul après --extinction secondes sans demande (900 par défaut) ; chaque écran donne un
 * signe de vie par minute. Quand le clone a avancé, une bande le dit sur chaque écran, et `parcours` sans --servir le
 * dit dans les faits (« Vieux code »). Avant de lire le site fictif (vignettes, page en direct, page ajoutée, --regarder),
 * il le lance s'il ne répond pas.
 * Sortie 0 ; 2 sur un projet illisible ou une sortie illisible (D18). Une sortie absente n'est pas une panne : c'est un état.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { lancer } from './garde.js';
import { lireProjet } from '../parcours/projet.js';
import { calculerEtat, lignesTerminal } from '../parcours/etat.js';
import { pageDuParcours } from '../parcours/page.js';
import { ecranDeLancement, dessinDeVignette } from '../parcours/ecrans.js';
import { faitsDuMoment } from '../parcours/faits.js';
import { servir, servirCopie } from '../parcours/serveur.js';
import { COPIE_DES_PAGES, manifesteDe, reponseDeCopie } from '../browser/copie.js';

/** Les copies des pages servies pour l'avant et après, une par site, le temps que le parcours tourne (D109). @type {Map<string, { origine: string, fermer: () => Promise<void> }>} */
const copiesServies = new Map();
import { ajouterPage, choisirCouleur, composantsVus, confirmerMarque, copierMessage, detteVue, echangerAccent, fondationsVues, retirerPage, rouvrirRevue, validerPages, validerRendu, vignettes } from '../parcours/pages.js';
import { ecranDesFiches, ecranDuGuide, ecranDuMauvaisDossier } from '../parcours/ecrans.js';
import { refusDuDossier } from '../parcours/jeu.js';
import { feuillesEnDirect, ficheDe, guide, pageEnDirect } from '../parcours/remise.js';
import { COMPOSANTS } from '../parcours/diapason.js';
import { lignesDuRegard, regarderSite } from '../parcours/regarder.js';
import { gesteDeLaRevue, revueServie } from '../parcours/revue-par-role.js';
import { SERVI, bandeDuVieuxCode, faitDuVieuxCode, refusALaRacine, versionDuClone } from '../parcours/parties.js';
import { assurerSiteDemo } from '../lib/site-demo.js';

const USAGE = 'npm run parcours -- --regarder <adresse> | <projet.json> [--servir] [--port <n>] [--extinction <secondes>] [--passer <écran>] [--revenir] [--ajouter-page <adresse>] [--retirer-page <chemin>] [--site <id>]';

/** Les écrans qu'on passe dans le chat, et le moment de chacun (D92). */
const PASSAGES = /** @type {const} */ ({ pages: 'pages', dette: 'dette', marque: 'marque', fondations: 'fondations', composants: 'composants', rendu: 'avant-apres' });

/** Le moment, nommé pour l'humain. */
const NOMS = /** @type {Record<string, string>} */ ({
  pages: 'les pages à mesurer',
  mesure: 'la mesure en cours',
  dette: 'la dette',
  marque: 'la marque',
  jetons: 'l’écriture des tokens',
  fondations: 'les fondations',
  composants: 'les composants à ta marque',
  'avant-apres': 'l’avant et après',
  remise: 'la remise',
  ecran: 'la revue',
  'sans-ecran': 'une étape sans écran',
});

await lancer('parcours', async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      servir: { type: 'boolean', default: false },
      port: { type: 'string' },
      extinction: { type: 'string' },
      passer: { type: 'string' },
      revenir: { type: 'boolean', default: false },
      'ajouter-page': { type: 'string' },
      'retirer-page': { type: 'string' },
      site: { type: 'string' },
      regarder: { type: 'string' },
    },
  });
  if (values.regarder !== undefined) {
    if (positionals.length || Object.entries(values).some(([k, v]) => k !== 'regarder' && v !== undefined && v !== false))
      throw new Error(`--regarder s'emploie seul, sans projet (usage : ${USAGE})`);
    await assurerSiteDemo([values.regarder]);
    const r = await regarderSite(values.regarder);
    if ('raison' in r) {
      console.log(r.raison);
      return 1;
    }
    for (const l of lignesDuRegard(r)) console.log(l);
    return 0;
  }
  const geste = /** @type {const} */ (['passer', 'revenir', 'ajouter-page', 'retirer-page']).filter((k) => values[k] !== undefined && values[k] !== false);
  if (positionals.length !== 1) throw new Error(`un fichier de projet et un seul (usage : ${USAGE})`);
  if (values.port !== undefined && !/^\d+$/.test(values.port)) throw new Error(`--port : un nombre est attendu (usage : ${USAGE})`);
  if (values.port !== undefined && !values.servir) throw new Error(`--port ne s'emploie qu'avec --servir (usage : ${USAGE})`);
  if (values.extinction !== undefined && (!values.servir || !/^\d+$/.test(values.extinction) || values.extinction === '0'))
    throw new Error(`--extinction : un nombre de secondes, avec --servir (usage : ${USAGE})`);
  if (geste.length > 1 || (geste.length && values.servir))
    throw new Error(`--passer, --revenir, --ajouter-page et --retirer-page s'emploient seuls, un à la fois (usage : ${USAGE})`);
  if (values.passer !== undefined && !Object.hasOwn(PASSAGES, values.passer))
    throw new Error(`--passer : un de ${Object.keys(PASSAGES).join(', ')} (usage : ${USAGE})`);
  if (values.site !== undefined && !values['ajouter-page'] && !values['retirer-page']) throw new Error(`--site ne s'emploie qu'avec --ajouter-page ou --retirer-page (usage : ${USAGE})`);
  const fichier = positionals[0];
  // La racine du dossier des parties n'a pas de projet (D108) : chaque partie a son dossier. Refusé avant tout, même servi.
  const aLaRacine = refusALaRacine(dirname(resolve(fichier)));
  if (aLaRacine) {
    console.log(aLaRacine);
    return 1;
  }
  // Le dossier de jeu ne joue que son site (D107) : une autre adresse est refusée dès que le projet est lu, avant tout
  // geste. Servi, l'écran le dit à la place du parcours.
  /** @returns {string | null} */
  const refus = () => (existsSync(fichier) ? refusDuDossier(lireProjet(fichier)) : null);
  const refuse = refus();
  if (refuse && !values.servir) {
    console.log(refuse);
    return 1;
  }
  // Le parcours servi de ce dossier, s'il tourne avec une autre version que le clone (D108) : un fait de plus.
  const vieuxCode = values.servir ? null : await faitDuVieuxCode(dirname(resolve(fichier)));
  /** Les faits du moment, précédés d'une ligne vide. @param {{ etat: import('../parcours/etat.js').Etat, projet: { sorties: string } }} r */
  const chat = (r) => {
    const l = faitsDuMoment(r.etat, { sorties: r.projet.sorties, vieuxCode });
    return l.length ? ['', ...l] : [];
  };
  /**
   * Relit le projet, recalcule l'état, écrit la page ; rend l'état et la page.
   * @param {URLSearchParams} [q]  le refus d'une page ajoutée : site, erreur, saisie ; un écran fait à revoir (voir, D88),
   *   qui n'écrit pas la page
   */
  const ecrire = (q) => {
    const projet = lireProjet(fichier);
    const etat = calculerEtat(projet);
    const erreur = q?.get('erreur') ? { site: q.get('site') ?? '', message: q.get('erreur') ?? '', saisie: q.get('saisie') ?? '' } : null;
    const copie = q?.get('copie') === 'ok' ? 'ok' : q?.get('copie') === 'non' ? 'non' : null;
    const voir = q?.get('voir') ?? null;
    const html = voir ? pageDuParcours(calculerEtat(projet, { voir }), { voir }) : pageDuParcours(etat, { erreur, copie });
    const page = join(projet.dossier, 'parcours.html');
    if (!erreur && !copie && !voir) writeFileSync(page, html);
    return { projet, etat, html, page: relative(process.cwd(), page) };
  };

  if (geste.length) {
    const raison = values.passer !== undefined || values.revenir ? passer(fichier, values) : await changerLesPages(fichier, values);
    if (raison) {
      console.log(raison);
      return 1;
    }
    const r = ecrire();
    for (const l of [...lignesTerminal(r.etat, { page: r.page }), ...chat(r)]) console.log(l);
    return 0;
  }

  // Avant le projet, seul --servir a un sens : il sert le lancement.
  const avant = !existsSync(fichier);
  const premier = (avant && values.servir) || refuse ? null : ecrire();
  if (!values.servir && premier) {
    for (const l of [...lignesTerminal(premier.etat, { page: premier.page }), ...chat(premier)]) console.log(l);
    return 0;
  }
  const v = vignettes();
  // La version du clone au lancement : quand le clone avance, une bande le dit sur chaque écran (D108).
  const lancee = versionDuClone();
  /** Le site fictif, lancé à la demande avant qu'on le lise (D108). @param {string} id */
  const siteDemo = (id) => assurerSiteDemo(lireProjet(fichier).sites.filter((x) => x.id === id).map((x) => x.origine));
  const s = await servir(
    {
      bande: () => bandeDuVieuxCode(lancee, versionDuClone()),
      page: (q) => {
        if (!existsSync(fichier)) return ecranDeLancement();
        const r = refus();
        return r ? ecranDuMauvaisDossier(r) : ecrire(q).html;
      },
      sorties: () => lireProjet(fichier).sorties,
      marques: () => Object.fromEntries(lireProjet(fichier).sites.filter((x) => x.dossierMarque).map((x) => [x.id, /** @type {string} */ (x.dossierMarque)])),
      vignette: (site, chemin) =>
        siteDemo(site).then(() => v.capture(fichier, site, chemin)).then(
          (png) => ({ type: 'image/png', corps: png }),
          () => ({ type: 'image/svg+xml', corps: dessinDeVignette() }),
        ),
      // Le guide de migration (D100), les fiches des composants (D101) et la page en direct (D87) : rendus à la demande.
      autre: async (chemin, q, ici) => {
        if (!existsSync(fichier)) return null;
        const fiche = /^\/fiches(?:\/([a-z-]+))?$/.exec(chemin);
        if (fiche) {
          const cle = fiche[1] ?? COMPOSANTS[0].cle;
          if (!COMPOSANTS.some((c) => c.cle === cle)) return null;
          return { type: 'text/html; charset=utf-8', corps: ecranDesFiches(ecrire().etat, cle, ficheDe(cle)) };
        }
        // La revue par rôle (D113), à côté de l'ancienne revue, dès qu'une mesure a ses rôles relevés.
        if (chemin === '/roles') {
          const h = revueServie(ecrire().etat, q);
          return h ? { type: 'text/html; charset=utf-8', corps: h } : null;
        }
        if (chemin === '/guide') {
          const { etat } = ecrire();
          return etat.remise && etat.bilan ? { type: 'text/html; charset=utf-8', corps: ecranDuGuide(etat, guide(etat.remise, etat.bilan)) } : null;
        }
        const m = /^\/direct\/([a-z0-9-]+)$/.exec(chemin);
        if (!m) return null;
        const projet = lireProjet(fichier);
        const site = projet.sites.find((x) => x.id === m[1]);
        const vue = calculerEtat(projet).avantApres;
        const p = q.get('page') ?? '';
        if (!site || !vue || !site.pages.includes(p)) return null;
        const adresse = new URL(p, site.origine).href;
        /** @param {string} c */
        const liens = (c) => (site.pages.includes(c) ? `${ici}/direct/${site.id}?page=${encodeURIComponent(c)}` : null);
        // Une partie figée (D109) : la page, ses feuilles et ses images viennent de la copie, servie à part, pas du site.
        const copie = join(projet.dossier, COPIE_DES_PAGES, site.id);
        const fige = manifesteDe(copie) ? reponseDeCopie(copie, adresse) : null;
        if (fige) {
          let servie = copiesServies.get(copie);
          if (!servie) copiesServies.set(copie, (servie = await servirCopie(copie)));
          return { type: 'text/html; charset=utf-8', corps: pageEnDirect(fige.texte, adresse, { ...feuillesEnDirect(vue.dossierAjout), liens, servie: servie.origine }) };
        }
        await assurerSiteDemo([adresse]);
        const r = await fetch(adresse, { signal: AbortSignal.timeout(10_000) });
        return { type: 'text/html; charset=utf-8', corps: pageEnDirect(await r.text(), r.url || adresse, { ...feuillesEnDirect(vue.dossierAjout), liens }) };
      },
      poster: async (chemin, c) => {
        if (chemin === '/pages/roles') return gesteDeLaRevue(ecrire().etat, c);
        if (chemin === '/pages/retirer') retirerPage(fichier, c.site ?? '', c.page ?? '');
        else if (chemin === '/pages/copier') return new URLSearchParams({ copie: copierMessage(fichier) ? 'ok' : 'non' });
        else if (chemin === '/pages/marque/echanger') echangerAccent(fichier);
        else if (chemin === '/pages/marque/couleur') {
          const raison = choisirCouleur(fichier, /** @type {any} */ (c.role), c.hex ?? '');
          if (raison) return new URLSearchParams({ site: c.role ?? '', erreur: raison, saisie: c.hex ?? '' });
        }
        else if (chemin === '/pages/ajouter') {
          await siteDemo(c.site ?? '');
          const r = await ajouterPage(fichier, c.site ?? '', c.adresse ?? '');
          if ('raison' in r) return new URLSearchParams({ site: c.site ?? '', erreur: r.raison, saisie: c.adresse ?? '' });
        }
        return null;
      },
    },
    values.port === undefined ? { port: 4311, libre: true } : { port: Number(values.port) },
  );
  if (premier) for (const l of [...lignesTerminal(premier.etat, { page: premier.page, adresse: s.adresse }), ...chat(premier)]) console.log(l);
  else if (refuse) console.log(`${refuse} L’écran le dit, sur ${s.adresse}.`);
  else console.log(`Lancement servi sur ${s.adresse} ; le projet n'existe pas encore (${fichier}) : l'écran des pages paraît dès qu'il est écrit.`);
  console.log('Ctrl+C pour arrêter.');
  // L'inscription dans le dossier du projet (D108), retirée à l'arrêt, si elle est encore la sienne.
  const inscription = join(dirname(resolve(fichier)), SERVI);
  if (existsSync(dirname(inscription)))
    writeFileSync(inscription, `${JSON.stringify({ pid: process.pid, port: Number(new URL(s.adresse).port), adresse: s.adresse, depuis: new Date().toISOString(), version: lancee }, null, 2)}\n`);
  const desinscrire = () => {
    try {
      if (JSON.parse(readFileSync(inscription, 'utf8')).pid === process.pid) rmSync(inscription);
    } catch {
      // Déjà retirée.
    }
  };
  process.on('exit', desinscrire);
  // Le Chromium des vignettes se ferme avec le serveur, sur Ctrl+C comme sur un arrêt demandé ; trois secondes au plus.
  const arreter = () => {
    desinscrire();
    Promise.race([Promise.all([s.fermer(), v.fermer(), ...[...copiesServies.values()].map((c) => c.fermer())]), new Promise((ok) => setTimeout(ok, 3000))]).then(() => process.exit(0));
  };
  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) process.on(signal, arreter);
  // L'extinction seule (D108) : sans demande depuis le délai, ni écran ouvert ni commande, le serveur s'arrête.
  const extinction = Number(values.extinction ?? 900) * 1000;
  setInterval(() => {
    if (Date.now() - s.derniere() <= extinction) return;
    console.log(`Éteint seul : aucun écran ouvert depuis ${extinction >= 60_000 ? `${Math.round(extinction / 60_000)} min` : `${extinction / 1000} s`}.`);
    arreter();
  }, Math.min(30_000, Math.max(250, extinction / 4)));
  return 0;
});

/**
 * Passer un écran dans le chat (D92), ou revenir sur une décision à l'avant et après : ce que faisait le bouton de
 * l'écran, seulement au moment de cet écran. Rend la raison d'un refus en une phrase, ou null.
 * @param {string} fichier @param {{ passer?: string, revenir?: boolean }} v
 * @returns {string | null}
 */
function passer(fichier, v) {
  const projet = lireProjet(fichier);
  const e = calculerEtat(projet, { base: projet.dossier });
  const ecran = v.revenir ? 'rendu' : /** @type {keyof typeof PASSAGES} */ (v.passer);
  if (e.moment !== PASSAGES[ecran]) return `Ce n’est pas le moment : l’écran du moment est ${NOMS[e.moment] ?? e.moment}.`;
  if (v.revenir) return rouvrirRevue(fichier), null;
  if (ecran === 'pages') {
    if (projet.sites.some((s) => !s.pages.length)) return projet.sites.length > 1 ? 'Il faut une page au moins par site.' : 'Il faut une page au moins.';
    validerPages(fichier);
  } else if (ecran === 'dette') detteVue(fichier);
  else if (ecran === 'marque') {
    const motifs = e.marque?.apercu.motifs ?? [];
    if (motifs.length) {
      const blocs = [...new Set(motifs.map((m) => m.bloc))];
      const nom = { primary: 'la couleur primaire', accent: 'l’accent', marque: 'la marque' };
      return `La marque est refusée : change ${blocs.map((b) => nom[b]).join(' et ')} à l’écran, puis confirme.`;
    }
    confirmerMarque(fichier);
  } else if (ecran === 'fondations') fondationsVues(fichier);
  else if (ecran === 'composants') composantsVus(fichier);
  else validerRendu(fichier);
  return null;
}

/**
 * Les pages par le chat (D89) : en ajouter une, en retirer une. Rend la raison d'un refus en une phrase, ou null.
 * @param {string} fichier
 * @param {{ 'ajouter-page'?: string, 'retirer-page'?: string, site?: string }} v
 * @returns {Promise<string | null>}
 */
async function changerLesPages(fichier, v) {
  const projet = lireProjet(fichier);
  if (calculerEtat(projet).moment !== 'pages') return 'Les pages ne changent plus : la mesure est lancée ou faite.';
  if (v.site === undefined && projet.sites.length > 1) return `Plusieurs sites : nomme le site par --site (${projet.sites.map((s) => s.id).join(', ')}).`;
  const id = v.site ?? projet.sites[0].id;
  const s = projet.sites.find((x) => x.id === id);
  if (!s) return `Aucun site ${id} dans le projet (${projet.sites.map((x) => x.id).join(', ')}).`;
  if (v['ajouter-page'] !== undefined) {
    // Le site fictif, lancé à la demande s'il est l'adresse donnée et ne répond pas (D108).
    await assurerSiteDemo([v['ajouter-page']]);
    const r = await ajouterPage(fichier, id, v['ajouter-page']);
    return 'raison' in r ? r.raison : null;
  }
  // Une adresse entière se ramène à son chemin, comme la liste du projet.
  const saisie = /** @type {string} */ (v['retirer-page']).trim();
  const chemin = /^[a-z]+:\/\//i.test(saisie) ? ((u) => `${u.pathname}${u.search}`)(new URL(saisie)) : saisie;
  if (!s.pages.includes(chemin)) return 'Cette page n’est pas dans la liste.';
  retirerPage(fichier, id, chemin);
  return null;
}
