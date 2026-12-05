// @ts-check
/**
 * L'écran de la revue par rôle (D113), sur une page de la partie, lu dans roles.json : en tête, l'étape (le gabarit, ou
 * « Page n sur N ») et deux compteurs, ceux du fichier ; à gauche, la file, par groupe dans l'ordre de la page, la chose
 * ouverte avec ses gestes, puis « Déjà attribué », replié, puis la fin de page ; à droite, la capture de la page, la
 * chose en cours encadrée, et « Avec les rôles ». Sans script : chaque geste est un formulaire envoyé au serveur
 * (`/pages/roles`), qui revient sur l'étape. Le style ne porte que des variables, des mots-clés, 0 et 100 % ; ce qui
 * vient du site (la capture, les pastilles, les boîtes) est une donnée du dessin. Le mot « IA » n'y paraît pas : l'outil
 * n'en appelle aucune.
 */
import { esc } from '../lib/format.js';
import { lireJson } from '../lib/fichiers.js';
import { filDe, gabarit, style } from './ecrans.js';
import { deciderRole, lireDecisionsRoles, rolesAuChoix, vueDeLaRevue } from '../roles/revue.js';
import { valeursDeMarque } from '../roles/roles.js';

/** @typedef {import('../roles/revue.js').Vue} Vue */
/** @typedef {import('../roles/revue.js').Ligne} Ligne */

/** La source d'une chose, en mots : jamais « par l'IA ». */
const SOURCES = /** @type {Record<string, string>} */ ({ composant: 'Par le composant', règle: 'Par une règle', proposé: 'Proposé', 'à toi': 'À toi, sans proposition' });

/** @param {number} n @param {string} un @param {string} plusieurs */
const nombre = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/** L'adresse d'une vue de l'écran. @param {{ etape: string, avec?: boolean, entiere?: boolean, chose?: string | null }} o */
const lien = (o) => `/roles?etape=${encodeURIComponent(o.etape)}${o.avec ? '&avec=1' : ''}${o.entiere ? '&entiere=1' : ''}${o.chose ? `&chose=${encodeURIComponent(o.chose)}` : ''}`;

/** Un formulaire d'un seul bouton. @param {Record<string, string>} champs @param {string} libelle @param {string} [classe] */
const geste = (champs, libelle, classe = '') =>
  `<form method="post" action="/pages/roles">${Object.entries(champs).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('')}<button type="submit"${classe ? ` class="${classe}"` : ''}>${esc(libelle)}</button></form>`;

/** La pastille d'une chose : sa couleur, ou son texte sur son fond. @param {import('../roles/roles.js').Chose} c */
function pastille(c) {
  const p = c.parametres;
  const hex = (/** @type {unknown} */ x) => (typeof x === 'string' && /^#[0-9a-f]{6}$/.test(x) ? x : null);
  if (c.genre === 'paire' && hex(p.fond) && hex(p.texte))
    return `<svg class="pastille" width="28" height="20" viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" rx="4" fill="${p.fond}"/><text x="14" y="15" text-anchor="middle" font-size="12" font-weight="600" fill="${p.texte}">Aa</text></svg>`;
  if (c.genre === 'bordure' && hex(p.couleur)) return `<svg class="pastille" width="28" height="20" viewBox="0 0 28 20" aria-hidden="true"><rect x="1" y="1" width="26" height="18" rx="4" fill="none" stroke="${p.couleur}" stroke-width="2"/></svg>`;
  if (hex(p.couleur)) return `<svg class="pastille" width="28" height="20" viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" rx="4" fill="${p.couleur}"/></svg>`;
  return '';
}

/** Ce qui a été décidé, en mots. @param {import('../roles/revue.js').Decision} d */
const dite = (d) =>
  d.geste === 'accepté' ? `Accepté : ${d.role}` : d.geste === 'changé' ? `Changé : ${d.role}` : d.geste === 'hors système' ? 'Gardé hors du système' : d.geste === 'plus tard' ? 'Plus tard' : 'Reprise';

/** La raison d'une chose, en une ligne : la classe de sa pièce, puis la raison de la table ou de la règle. @param {import('../roles/roles.js').Chose} c */
const raison = (c) => (c.composant ? `Classé ${c.groupe}${c.partie ? `, ${c.partie}` : ''} — ${c.raison}` : c.raison);

/** Le rôle proposé d'une ligne : celui de la chose, ou, reprise, son rôle d'office. @param {Ligne} l */
const proposeDe = (l) => (l.decision?.geste === 'repris' ? l.decision.role : l.chose.role);

/** Un rôle à choisir : bouton radio, nom de code, première phrase de sa définition, le reste au survol. @param {{ role: string, phrase: string, reste: string }} r @param {boolean} coche @param {string} [marque] */
const roleAChoisir = (r, coche, marque = '') =>
  `<label class="role-choix"><input type="radio" name="role" value="${esc(r.role)}"${coche ? ' checked' : ''}><span class="role">${esc(r.role)}</span>${marque ? `<span class="marque-role">${esc(marque)}</span>` : ''}<span${r.reste ? ` title="${esc(r.reste)}"` : ''}>${esc(r.phrase)}</span></label>`;

/**
 * La chose en cours, seule (D114) : sa source, son nom, sa raison, ses rôles, ses gestes. Proposée : « Accepter » en
 * principal, « Choisir un autre rôle » replié. Rien de proposé : la liste ouverte, « Choisis un rôle ». Garder la valeur
 * d'aujourd'hui et « Plus tard » : toujours discrets. Le geste de groupe, s'il reste au moins deux propositions.
 * @param {Vue} v @param {Ligne} l
 */
function panneau(v, l) {
  const c = l.chose;
  const d = l.decision;
  const propose = proposeDe(l);
  const retenu = d && (d.geste === 'accepté' || d.geste === 'changé') ? d.role : propose;
  const etape = v.etape.cle;
  const tous = rolesAuChoix(c.genre);
  const source = `${SOURCES[c.source]}${d?.geste === 'repris' ? ', reprise : rôle d’office' : ''}`;
  const liste = propose
    ? `<fieldset class="roles"><legend>${esc(d?.geste === 'repris' ? 'Le rôle d’office' : 'Le rôle proposé')}</legend>${tous
        .filter((r) => r.role === propose)
        .map((r) => roleAChoisir(r, retenu === r.role, 'proposé'))
        .join('')}</fieldset>
<details class="autre"${retenu && retenu !== propose ? ' open' : ''}><summary>Choisir un autre rôle</summary><fieldset class="roles"><legend>Les autres rôles, chacun avec sa définition</legend>${tous
        .filter((r) => r.role !== propose)
        .map((r) => roleAChoisir(r, retenu === r.role))
        .join('\n')}</fieldset></details>`
    : `<fieldset class="roles"><legend>Choisis un rôle</legend>${tous.map((r) => roleAChoisir(r, retenu === r.role)).join('\n')}</fieldset>`;
  const principal = propose ? 'Accepter' : retenu ? 'Valider' : 'Choisis un rôle';
  const deja = d && d.geste !== 'repris' ? `<p class="decision">${esc(`Décidé : ${dite(d)}`)}</p>` : '';
  const g = v.groupes.find((x) => x.lignes.includes(l));
  const groupe =
    g && g.toutAccepter >= 2 && attendLigne(l)
      ? `<form method="post" action="/pages/roles"><input type="hidden" name="geste" value="tout-accepter"><input type="hidden" name="groupe" value="${esc(g.titre)}"><input type="hidden" name="etape" value="${esc(etape)}"><button type="submit" class="groupe">${esc(`Accepter les ${g.toutAccepter} propositions`)}</button><small>${esc(g.titre)}</small></form>`
      : '';
  return `<section class="panneau" aria-labelledby="t-chose"><p class="source">${esc(source)}</p><h2 id="t-chose">${pastille(c)}<span>${esc(c.nom)}</span></h2><p class="raison">${esc(raison(c))}</p>${deja}
<form method="post" action="/pages/roles" class="decider"><input type="hidden" name="cle" value="${esc(c.cle)}"><input type="hidden" name="etape" value="${esc(etape)}">
${liste}
<div class="gestes"><button type="submit" name="geste" value="choisir" class="principal">${esc(principal)}</button><button type="submit" name="geste" value="hors" class="discret">Garder la valeur d’aujourd’hui</button><button type="submit" name="geste" value="plus-tard" class="discret">Plus tard</button></div></form>${groupe}</section>`;
}

/** Une ligne qui attend encore : pas de décision, ou reprise sans décision. @param {Ligne} l */
const attendLigne = (l) => !l.decision || l.decision.geste === 'repris';

/**
 * Une ligne de la file : son rang ou « ✓ », sa pastille, son nom, ce qui est décidé ; un lien qui l'ouvre.
 * @param {Ligne} l @param {number} i @param {boolean} ouverte @param {{ etape: string }} o
 */
function ligne(l, i, ouverte, o) {
  const d = l.decision;
  const faite = !attendLigne(l);
  const etat = d && d.geste !== 'repris' ? dite(d) : d ? 'reprise' : l.chose.source === 'à toi' ? 'à toi' : '';
  return `<li class="chose${ouverte ? ' ouverte' : ''}${faite ? ' faite' : ''}"><a class="nom-chose" href="${esc(lien({ ...o, chose: l.chose.cle }))}"${ouverte ? ' aria-current="true"' : ''}><span class="rang-chose"${faite ? ' aria-label="fait"' : ''}>${faite ? '✓' : i + 1}</span>${pastille(l.chose)}<span class="nom-ligne">${esc(l.chose.nom)}</span>${etat ? `<span class="etat-chose">${esc(etat)}</span>` : ''}</a></li>`;
}

/**
 * La page à droite : sa capture, la chose ouverte encadrée ; avec les rôles, le nom du rôle de chaque chose de l'étape
 * posé sur sa première boîte. Autour de la chose, sauf si la page entière est demandée.
 * @param {Vue} v @param {{ captures: string, avec: boolean, entiere: boolean, marque: import('../roles/roles.js').Marque | null }} o
 */
function apercu(v, o) {
  const p = v.etape.page;
  const cap = p?.capture;
  if (!p || !cap) return '<p class="encart">Pas de capture de cette page : elle a été mesurée avant. Pour la voir ici, demande au chat de mesurer de nouveau ses pages.</p>';
  const W = cap.largeur;
  const H = cap.hauteur;
  const boites = (/** @type {import('../roles/roles.js').Chose} */ c) => c.boites.filter((b) => b.page === p.rang);
  const ici = v.ouverte ? boites(v.ouverte.chose) : [];
  const h = Math.min(H, Math.round(W * 1.25));
  const centre = ici.length ? ici[0].y + ici[0].h / 2 : 0;
  const y0 = o.entiere || !ici.length ? 0 : Math.max(0, Math.min(H - h, Math.round(centre - h / 2)));
  const vue = o.entiere || !ici.length ? `0 0 ${W} ${H}` : `0 ${y0} ${W} ${h}`;
  const reperes = ici.map((b) => `<rect class="cadre-chose" x="${b.x}" y="${b.y}" width="${b.l}" height="${b.h}" vector-effect="non-scaling-stroke"/>`).join('');
  let etiquettes = '';
  if (o.avec) {
    const fs = Math.round(W / 70);
    const vus = new Set();
    for (const l of [...v.groupes.flatMap((g) => g.lignes), ...v.deja]) {
      const d = l.decision;
      const role = d && (d.geste === 'accepté' || d.geste === 'changé' || d.geste === 'repris') ? d.role : d ? null : l.chose.role;
      const b = boites(l.chose)[0];
      if (!role || !b || vus.has(`${b.x},${b.y},${role}`)) continue;
      vus.add(`${b.x},${b.y},${role}`);
      const valeur = o.marque?.couleurs.get(role);
      const dx = valeur ? fs * 1.2 : 0;
      etiquettes += `<g><rect class="fond-etiquette" x="${b.x}" y="${b.y}" width="${Math.round(role.length * fs * 0.6 + dx + fs * 0.6)}" height="${Math.round(fs * 1.4)}"/>${valeur ? `<rect x="${b.x + Math.round(fs * 0.3)}" y="${b.y + Math.round(fs * 0.2)}" width="${fs}" height="${fs}" fill="${esc(valeur)}"/>` : ''}<text class="etiquette" x="${Math.round(b.x + fs * 0.3 + dx)}" y="${Math.round(b.y + fs * 1.05)}" font-size="${fs}">${esc(role)}</text></g>`;
    }
  }
  const dit = o.avec
    ? o.marque
      ? '<p class="discret">Le nom du rôle de chaque chose, et sa couleur dans ta marque.</p>'
      : '<p class="discret">Aucune marque saisie : la page montre le nom de chaque rôle, pas sa couleur.</p>'
    : '';
  const chose = v.ouverte?.chose.cle ?? null;
  const bascules = `<p class="bascules"><a href="${esc(lien({ etape: v.etape.cle, avec: !o.avec, entiere: o.entiere, chose }))}">${o.avec ? 'Sans les rôles' : 'Avec les rôles'}</a><a href="${esc(lien({ etape: v.etape.cle, avec: o.avec, entiere: !o.entiere, chose }))}">${o.entiere ? 'Autour de la chose' : 'La page entière'}</a></p>`;
  return `${bascules}${dit}<svg class="apercu" viewBox="${vue}" role="img" aria-label="${esc(`La page ${p.nom}${ici.length ? ', la chose en cours encadrée' : ''}`)}"><image href="${esc(`${o.captures}/${cap.chemin}`)}" width="${W}" height="${H}"/>${reperes}${etiquettes}</svg>`;
}

/** « Déjà attribué » : replié, sauf demandé ; ouvert, les choses d'office par source, chacune reprenable. @param {Vue} v @param {boolean} ouvert */
function deja(v, ouvert) {
  const sansMarque = v.deja.some((l) => l.chose.aspect?.mesure === false && l.chose.aspect.raison.endsWith('aucune marque saisie'));
  const parSource = ['composant', 'règle']
    .map((s) => [s, v.deja.filter((l) => l.chose.source === s)])
    .filter(([, l]) => l.length)
    .map(
      ([s, l]) =>
        `<h3>${esc(SOURCES[/** @type {string} */ (s)])}</h3><ul class="attribuees">${/** @type {Ligne[]} */ (l)
          .map(
            (x) =>
              `<li class="attribuee">${pastille(x.chose)}<span class="quoi"><span>${esc(x.chose.nom)}</span><small><span class="role">${esc(String(x.chose.role))}</span>${x.chose.aspect?.mesure && x.chose.aspect.change ? ' <span class="aspect">Change l’aspect</span>' : ''}</small></span>${geste({ cle: x.chose.cle, etape: v.etape.cle, geste: 'reprendre' }, 'Reprendre', 'retirer')}</li>`,
          )
          .join('')}</ul>`,
    )
    .join('');
  return `<details class="deja" id="deja"${ouvert ? ' open' : ''}><summary>${esc(`Déjà attribué, à consulter (${v.deja.length})`)}</summary>${sansMarque ? '<p class="discret">Aucune marque saisie : rien n’est marqué.</p>' : ''}${parSource}</details>`;
}

/** La fin d'une étape : ce qui a été décidé, ce qui vaut pour toutes les pages, la suivante. @param {Vue} v */
function fin(v) {
  const f = v.fin;
  if (!f) return '';
  const dit = `${nombre(f.decisions, 'décision', 'décisions')}, ${f.pourToutes} ${f.pourToutes > 1 ? 'valent' : 'vaut'} pour toutes les pages${f.plusTard ? `, dont ${f.plusTard} plus tard` : ''}.`;
  const suite = f.suivante
    ? `<a class="suivante" href="${esc(lien({ etape: f.suivante }))}">${v.etape.gabarit ? 'Page 1' : 'Page suivante'}</a>`
    : '<p>Dernière page de la mesure.</p>';
  return `<section class="fin" aria-labelledby="t-fin"><h2 id="t-fin">${v.etape.gabarit ? 'Gabarit terminé' : 'Page terminée'}</h2><p>${esc(dit)}</p>${suite}</section>`;
}

const REGLES = `
main { max-width: none; }
.tete-revue { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--gap-between-blocks) var(--gap-between-groups); }
.pages-revue { display: flex; flex-wrap: wrap; gap: var(--gap-between-blocks) var(--gap-between-components); ${style('label')} }
.pages-revue a { color: var(--text-info); }
.pages-revue [aria-current] { color: var(--text-default); }
.avancement { display: flex; align-items: center; gap: var(--gap-between-blocks); color: var(--text-secondary); ${style('label')} }
.avancement progress { accent-color: var(--text-info); }
.ecran-revue { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--gap-between-groups); }
.file { display: flex; flex: none; flex-direction: column; gap: var(--gap-between-components); width: var(--width-column); max-width: 100%; }
.colonne-page { display: flex; flex: auto; flex-direction: column; width: var(--width-column); gap: var(--gap-between-components); max-width: 100%; position: sticky; top: 0; }
.compteurs { display: flex; flex-wrap: wrap; gap: var(--gap-between-blocks); }
.groupe-cas { display: flex; flex: auto; flex-direction: column; gap: var(--gap-within-component); }
.groupe-cas h3 { color: var(--text-secondary); ${style('body-small')} }
.cases { display: flex; gap: var(--gap-within-component); }
.cas { display: flex; flex: auto; flex-direction: column; padding: var(--gap-within-component) var(--padding-tag); border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); color: var(--text-secondary); text-decoration: none; ${style('body-small')} }
a.cas:hover { border-color: var(--text-info); }
.cas b { color: var(--text-default); ${style('heading-3')} }
.panneau { display: flex; flex-direction: column; gap: var(--gap-between-blocks); }
.source, .raison { color: var(--text-secondary); ${style('body-small')} }
.panneau h2 { display: flex; align-items: center; gap: var(--gap-between-blocks); ${style('heading-3')} }
.decision { color: var(--text-info); ${style('body-small')} }
.decider { display: flex; flex-direction: column; gap: var(--gap-between-blocks); }
fieldset { display: flex; flex-direction: column; gap: var(--gap-within-component); margin: 0; padding: 0; border: 0; }
legend { padding: 0 0 var(--gap-within-component); color: var(--text-secondary); ${style('body-small')} }
.role-choix { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--gap-within-component) var(--gap-between-blocks); padding: var(--gap-within-component) var(--padding-tag); border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); cursor: pointer; ${style('body-small')} }
.role-choix:has(input:checked) { border-color: var(--text-info); background: var(--background-subtle); }
.role-choix span[title] { text-decoration: underline dotted; }
.marque-role { color: var(--text-secondary); }
.autre summary, .deja summary { color: var(--text-info); cursor: pointer; ${style('label')} }
.autre > fieldset { padding-top: var(--gap-between-blocks); }
.gestes { display: flex; flex-wrap: wrap; align-items: center; gap: var(--gap-between-blocks); }
.gestes .principal { flex: auto; }
button.discret, button.lien { border-color: transparent; background: none; color: var(--text-secondary); }
button.discret:hover, button.lien:hover { color: var(--text-default); text-decoration: underline; }
button.lien { min-height: var(--height-control-small); padding: 0; color: var(--text-default); text-decoration: underline; }
button.groupe { width: 100%; }
.panneau form small { color: var(--text-secondary); ${style('body-small')} }
.dernier { display: flex; align-items: center; justify-content: space-between; gap: var(--gap-between-blocks); color: var(--text-secondary); ${style('body-small')} }
.choses, .attribuees { display: flex; flex-direction: column; gap: var(--gap-within-component); margin: 0; padding: 0; list-style: none; }
.nom-chose { display: flex; align-items: center; gap: var(--gap-between-blocks); min-height: var(--height-control-medium); padding: 0 var(--padding-tag); border: var(--border-width-default) solid transparent; border-radius: var(--border-radius-control); color: var(--text-default); text-decoration: none; ${style('body-small')} }
.nom-chose:hover { border-color: var(--border-subtle); }
.ouverte .nom-chose { border-color: var(--text-info); background: var(--background-subtle); }
.faite .nom-chose { color: var(--text-secondary); }
.rang-chose { flex: none; width: var(--gap-between-components); color: var(--text-secondary); }
.nom-ligne { flex: auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.etat-chose { flex: none; overflow: hidden; color: var(--text-secondary); text-overflow: ellipsis; white-space: nowrap; }
.pastille { flex: none; }
.role { color: var(--text-default); font-family: monospace; }
.deja { display: flex; flex-direction: column; gap: var(--gap-between-blocks); }
.deja h3 { padding-top: var(--gap-between-blocks); color: var(--text-secondary); ${style('label')} }
.attribuee { display: flex; align-items: center; gap: var(--gap-between-blocks); }
.quoi { display: flex; flex: auto; flex-direction: column; min-width: 0; ${style('body-small')} }
.aspect { color: var(--text-warning); }
.discret { color: var(--text-secondary); ${style('body-small')} }
.erreur-revue { color: var(--text-error); ${style('label')} }
.fin, .sans-marque { display: flex; flex-direction: column; align-items: flex-start; gap: var(--gap-between-blocks); padding: var(--padding-component); border-radius: var(--border-radius-surface); background: var(--background-subtle); }
.suivante { display: inline-flex; align-items: center; min-height: var(--height-control-medium); padding: 0 var(--padding-component); border-radius: var(--border-radius-control); background: var(--background-interactive-strong); color: var(--text-on-interactive); text-decoration: none; ${style('label')} }
.suivante:hover { background: var(--background-interactive-strong-hover); }
.bascules { display: flex; flex-wrap: wrap; gap: var(--gap-between-components); ${style('label')} }
.bascules a { color: var(--text-info); }
.apercu { display: block; width: 100%; height: auto; border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); }
.cadre-chose { fill: none; stroke: var(--text-info); stroke-width: var(--border-width-focus); }
.fond-etiquette { fill: var(--background-app); }
.etiquette { fill: var(--text-default); font-family: monospace; }
a:focus-visible, summary:focus-visible, .role-choix:has(input:focus-visible) { outline: var(--border-width-focus) solid var(--text-info); outline-offset: var(--offset-focus); }
`;

/**
 * Les compteurs, en deux groupes (D114) : à décider (à toi, proposé), chacun mène à sa première chose qui attend ; déjà
 * attribué (règle, composant), chacun ouvre « Déjà attribué », avec combien changent l'aspect.
 * @param {Vue} v @param {{ etape: string, avec: boolean, entiere: boolean }} o
 */
function compteurs(v, o) {
  const premiere = (/** @type {string} */ source) => v.file.find((l) => attendLigne(l) && l.chose.source === source)?.chose.cle ?? null;
  const visibles = (/** @type {string} */ source) => v.deja.filter((l) => l.chose.source === source && l.chose.aspect?.mesure && l.chose.aspect.change).length;
  const cas = (/** @type {string} */ titre, /** @type {number} */ n, /** @type {string | null} */ href, note = '') =>
    `${href ? `<a class="cas" href="${esc(href)}">` : '<span class="cas">'}<span>${esc(titre)}</span><b>${n}</b>${note ? `<small>${esc(note)}</small>` : ''}${href ? '</a>' : '</span>'}`;
  const aDecider = (/** @type {string} */ titre, /** @type {string} */ source, /** @type {number} */ n) => {
    const k = premiere(source);
    return cas(titre, n, k ? lien({ ...o, chose: k }) : null);
  };
  const office = (/** @type {string} */ titre, /** @type {string} */ source, /** @type {number} */ n) => {
    const x = visibles(source);
    return cas(titre, n, `${lien({ ...o, chose: v.ouverte?.chose.cle ?? null })}&deja=1#deja`, x ? `${x} ${x > 1 ? 'visibles' : 'visible'}` : '');
  };
  const c = v.compteurs;
  return `<div class="compteurs"><div class="groupe-cas"><h3>À décider</h3><div class="cases">${aDecider('À toi', 'à toi', c.aToi)}${aDecider('Proposé', 'proposé', c.propose)}</div></div><div class="groupe-cas"><h3>Déjà attribué, à consulter</h3><div class="cases">${office('Règle', 'règle', c.regle)}${office('Composant', 'composant', c.composant)}</div></div></div>`;
}

/** Le dernier geste, s'il touche l'étape, et « Annuler ». @param {Vue} v */
function dernier(v) {
  if (!v.dernier) return '';
  return `<form class="dernier" method="post" action="/pages/roles"><input type="hidden" name="geste" value="annuler"><input type="hidden" name="etape" value="${esc(v.etape.cle)}"><span>${esc(v.dernier.texte)}</span><button type="submit" class="lien">Annuler</button></form>`;
}

/**
 * L'écran de la revue par rôle.
 * @param {Vue} v
 * @param {{ produit: string, fil: string, captures: string, marque: import('../roles/roles.js').Marque | null, avec: boolean, entiere?: boolean, deja?: boolean, erreur?: string | null }} o
 *   captures : l'adresse du dossier de la mesure (`/sorties/…`) ; marque : les valeurs des rôles de la marque saisie ;
 *   deja : « Déjà attribué » ouvert
 */
export function ecranDeLaRevueParRole(v, o) {
  const etape = v.etape.cle;
  const opts = { etape, avec: o.avec, entiere: o.entiere ?? false };
  const pages = `<nav class="pages-revue" aria-label="Les étapes de la revue">${v.etapes.map((x) => (x.cle === etape ? `<span aria-current="page">${esc(x.titre)}</span>` : `<a href="${esc(lien({ etape: x.cle, avec: o.avec }))}">${esc(x.titre)}</a>`)).join('')}</nav>`;
  const a = v.avancement;
  const avancement = `<p class="avancement"><progress max="${Math.max(1, a.total)}" value="${a.faites}" aria-label="Choses tranchées sur l’étape"></progress><span>${a.faites} / ${a.total}</span></p>`;
  const ouverte = v.ouverte?.chose.cle;
  const file = v.file.length ? `<ol class="choses">${v.file.map((l, i) => ligne(l, i, l.chose.cle === ouverte, { etape })).join('\n')}</ol>` : '<p class="discret">Rien à décider ici : tout est attribué d’office.</p>';
  const erreur = o.erreur ? `<p class="erreur-revue" role="alert">${esc(o.erreur)}</p>` : '';
  return gabarit({
    titre: 'Revue par rôle',
    onglet: `Revue par rôle · ${o.produit}`,
    phrase: v.etape.gabarit ? 'Le gabarit · vaut pour toutes les pages' : `Page ${v.etape.numero} sur ${v.etape.total} · ${v.etape.nom}`,
    sousTete: `<div class="tete-revue">${pages}${avancement}</div>`,
    fil: o.fil,
    corps: `<div class="ecran-revue"><section class="file" aria-label="La file">${compteurs(v, opts)}${erreur}${v.ouverte ? panneau(v, v.ouverte) : fin(v)}${dernier(v)}${file}${deja(v, o.deja ?? false)}</section><section class="colonne-page" aria-label="La page">${apercu(v, { captures: o.captures, avec: o.avec, entiere: o.entiere ?? false, marque: o.marque })}</section></div>`,
    regles: REGLES,
  });
}

/**
 * Les valeurs des rôles de la marque d'un site, si elle est écrite ; sinon null, et l'écran le dit.
 * @param {import('./projet.js').Site} site
 */
function marqueDe(site) {
  if (!site.dossierMarque) return null;
  try {
    return valeursDeMarque(site.dossierMarque);
  } catch {
    return null;
  }
}

/**
 * L'écran servi sur `/roles`, avec les paramètres de son adresse (etape, chose, avec, entiere, erreur) ; null quand
 * aucune mesure n'a ses rôles relevés.
 * @param {import('./etat.js').Etat} e @param {URLSearchParams} q
 */
export function revueServie(e, q) {
  const r = e.revueParRole;
  if (!r) return null;
  /** @type {import('../roles/roles.js').Roles} */
  const roles = lireJson(r.roles);
  // Le nom que le projet donne à chaque page, sinon celui de son adresse.
  const nomDe = (/** @type {string} */ adresse) => {
    const chemin = r.site.pages.find((x) => new URL(x, r.site.origine).href === adresse);
    return chemin ? r.site.noms[chemin] : undefined;
  };
  for (const p of roles.pages) p.nom = nomDe(p.adresse) ?? p.nom;
  // La marque d'abord (D114) : chaque rôle se montre par sa couleur dans la marque ; sans elle, l'écran mène à la saisie.
  const marque = marqueDe(r.site);
  if (!marque) return ecranSansMarque(e);
  const v = vueDeLaRevue(roles, lireDecisionsRoles(r.decisions), { etape: q.get('etape') ?? undefined, chose: q.get('chose') ?? undefined });
  return ecranDeLaRevueParRole(v, { produit: e.produit, fil: filDe(e, 'Revue par rôle'), captures: r.captures, marque, avec: q.get('avec') === '1', entiere: q.get('entiere') === '1', deja: q.get('deja') === '1', erreur: q.get('erreur') });
}

/**
 * La revue sans marque saisie (D114) : elle ne fait pas choisir à l'aveugle ; elle dit pourquoi, et mène à la marque.
 * @param {import('./etat.js').Etat} e
 */
function ecranSansMarque(e) {
  const href = e.revoir.includes('marque') ? '/?voir=marque' : '/';
  return gabarit({
    titre: 'Revue par rôle',
    onglet: `Revue par rôle · ${e.produit}`,
    phrase: 'Ta marque d’abord.',
    fil: filDe(e, 'Revue par rôle'),
    corps: `<section class="encart sans-marque"><strong>La revue s’ouvre quand ta marque est saisie</strong><p>Chaque rôle s’y montre par sa couleur dans ta marque, et chaque choix se voit tout de suite sur ta page. Sans marque, tu choisirais à l’aveugle.</p><a class="suivante" href="${esc(href)}">Aller à ta marque</a></section>`,
    regles: REGLES,
  });
}

/**
 * Un geste de l'écran (`/pages/roles`), gardé dans les décisions de la partie ; rend l'adresse du retour : la même
 * étape, avec le refus s'il y en a un.
 * @param {import('./etat.js').Etat} e @param {Record<string, string>} champs
 */
export function gesteDeLaRevue(e, champs) {
  const r = e.revueParRole;
  if (!r) return '/';
  // Annuler revient sur la chose défaite ; un refus garde la chose ouverte.
  const defaite = champs.geste === 'annuler' ? (lireDecisionsRoles(r.decisions).dernier?.cles[0] ?? null) : null;
  const refus = deciderRole(r.decisions, lireJson(r.roles), champs);
  return `${lien({ etape: champs.etape ?? '', chose: defaite ?? (refus ? (champs.cle ?? null) : null) })}${refus ? `&erreur=${encodeURIComponent(refus)}` : ''}`;
}
