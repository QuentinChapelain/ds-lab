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
  d.geste === 'accepté' ? `Accepté : ${d.role}` : d.geste === 'changé' ? `Changé : ${d.role}` : d.geste === 'hors système' ? 'Gardé hors du système' : d.geste === 'plus tard' ? 'Plus tard' : `Repris, rôle d’office : ${d.role ?? 'aucun'}`;

/** La raison d'une chose, en une ligne : la classe de sa pièce, puis la raison de la table ou de la règle. @param {import('../roles/roles.js').Chose} c */
const raison = (c) => (c.composant ? `Classé ${c.groupe}${c.partie ? `, ${c.partie}` : ''} — ${c.raison}` : c.raison);

/**
 * Une ligne de la file ; ouverte, avec ses gestes et la liste des rôles.
 * @param {Ligne} l @param {boolean} ouverte @param {{ etape: string, avec: boolean, entiere: boolean }} o
 */
function ligne(l, ouverte, o) {
  const c = l.chose;
  const d = l.decision;
  const role = d?.geste === 'repris' ? d.role : c.role;
  const meta = [
    `<span class="source">${esc(SOURCES[c.source] + (d?.geste === 'repris' ? ', repris' : ''))}</span>`,
    role ? `<span>${esc(d?.geste === 'repris' ? 'rôle d’office' : 'rôle proposé')} <span class="role">${esc(role)}</span></span>` : '',
  ].join('');
  const decision = d ? `<span class="decision">${esc(dite(d))}</span>` : '';
  const champs = { cle: c.cle, etape: o.etape };
  const gestes = ouverte
    ? `<div class="gestes">${role ? geste({ ...champs, geste: 'accepter' }, `Accepter ${role}`, 'principal') : ''}${geste({ ...champs, geste: 'hors' }, 'Garder la valeur d’aujourd’hui, hors du système')}${geste({ ...champs, geste: 'plus-tard' }, 'Plus tard')}
<details class="autre"><summary>Choisir un autre rôle</summary><form method="post" action="/pages/roles"><input type="hidden" name="cle" value="${esc(c.cle)}"><input type="hidden" name="etape" value="${esc(o.etape)}"><input type="hidden" name="geste" value="choisir"><fieldset><legend>Les rôles, chacun avec sa définition</legend>
${rolesAuChoix(c.genre)
  .map((r) => `<label class="role-choix"><input type="radio" name="role" value="${esc(r.role)}"${r.role === role ? ' checked' : ''}><span class="role">${esc(r.role)}</span><span${r.reste ? ` title="${esc(r.reste)}"` : ''}>${esc(r.phrase)}</span></label>`)
  .join('\n')}
</fieldset><button type="submit">Choisir ce rôle</button></form></details></div>`
    : '';
  return `<li class="chose${ouverte ? ' ouverte' : ''}${d && d.geste !== 'repris' ? ' faite' : ''}"><a class="nom-chose" href="${esc(lien({ ...o, chose: c.cle }))}"${ouverte ? ' aria-current="true"' : ''}>${pastille(c)}<span>${esc(c.nom)}</span></a><small>${esc(raison(c))}</small><p class="meta">${meta}${decision}</p>${gestes}</li>`;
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

/** « Déjà attribué » : replié ; ouvert, les choses d'office par source, chacune reprenable. @param {Vue} v */
function deja(v) {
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
  return `<details class="deja"><summary>${esc(`Déjà attribué, à consulter (${v.deja.length})`)}</summary>${sansMarque ? '<p class="discret">Aucune marque saisie : rien n’est marqué.</p>' : ''}${parSource}</details>`;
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
.compteurs { display: flex; flex-wrap: wrap; gap: var(--gap-between-components) var(--gap-between-groups); color: var(--text-secondary); ${style('label')} }
.compteurs b { display: block; color: var(--text-default); ${style('heading-1')} }
.pages-revue { display: flex; flex-wrap: wrap; gap: var(--gap-between-blocks) var(--gap-between-components); ${style('label')} }
.pages-revue a { color: var(--text-info); }
.pages-revue [aria-current] { color: var(--text-default); }
.ecran-revue { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--gap-between-groups); }
.file, .colonne-page { display: flex; flex: auto; flex-direction: column; gap: var(--gap-between-components); width: var(--width-column); max-width: 100%; }
.colonne-page { position: sticky; top: 0; }
.groupe-revue { display: flex; flex-direction: column; gap: var(--gap-between-blocks); }
.tete-groupe { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--gap-between-blocks); }
.tete-groupe h3 { color: var(--text-secondary); ${style('label')} }
.choses, .attribuees { display: flex; flex-direction: column; gap: var(--gap-within-component); }
.chose { display: flex; flex-direction: column; gap: var(--gap-within-component); padding: var(--gap-between-blocks) var(--padding-tag); border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); background: var(--background-surface); }
.chose.ouverte { border-color: var(--text-info); }
.chose.faite .nom-chose { color: var(--text-secondary); }
.nom-chose { display: flex; align-items: center; gap: var(--gap-between-blocks); color: var(--text-default); text-decoration: none; ${style('label')} }
.nom-chose:hover { text-decoration: underline; }
.pastille { flex: none; }
.meta { display: flex; flex-wrap: wrap; gap: var(--gap-within-component) var(--gap-between-components); color: var(--text-secondary); ${style('body-small')} }
.role { color: var(--text-default); font-family: monospace; }
.decision { color: var(--text-info); }
.gestes { display: flex; flex-wrap: wrap; gap: var(--gap-between-blocks); padding-top: var(--gap-within-component); }
.autre { flex-basis: 100%; }
.autre summary, .deja summary { color: var(--text-info); cursor: pointer; ${style('label')} }
.autre form { display: flex; flex-direction: column; gap: var(--gap-between-blocks); padding-top: var(--gap-between-blocks); }
fieldset { display: flex; flex-direction: column; gap: var(--gap-within-component); margin: 0; padding: 0; border: 0; }
legend { padding: 0 0 var(--gap-within-component); color: var(--text-secondary); ${style('label')} }
.role-choix { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--gap-within-component) var(--gap-between-blocks); ${style('body-small')} }
.role-choix span[title] { text-decoration: underline dotted; }
.deja { display: flex; flex-direction: column; gap: var(--gap-between-blocks); }
.deja h3 { padding-top: var(--gap-between-blocks); color: var(--text-secondary); ${style('label')} }
.attribuee { display: flex; align-items: center; gap: var(--gap-between-blocks); }
.quoi { display: flex; flex: auto; flex-direction: column; min-width: 0; ${style('body-small')} }
.aspect { color: var(--text-warning); }
.discret { color: var(--text-secondary); ${style('body-small')} }
.erreur-revue { color: var(--text-error); ${style('label')} }
.fin { display: flex; flex-direction: column; align-items: flex-start; gap: var(--gap-between-blocks); padding: var(--padding-component); border-radius: var(--border-radius-surface); background: var(--background-subtle); }
.suivante { display: inline-flex; align-items: center; min-height: var(--height-control-medium); padding: 0 var(--padding-component); border-radius: var(--border-radius-control); background: var(--background-interactive-strong); color: var(--text-on-interactive); text-decoration: none; ${style('label')} }
.suivante:hover { background: var(--background-interactive-strong-hover); }
.bascules { display: flex; flex-wrap: wrap; gap: var(--gap-between-components); ${style('label')} }
.bascules a { color: var(--text-info); }
.apercu { display: block; width: 100%; height: auto; border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); }
.cadre-chose { fill: none; stroke: var(--text-info); stroke-width: var(--border-width-focus); }
.fond-etiquette { fill: var(--background-app); }
.etiquette { fill: var(--text-default); font-family: monospace; }
a:focus-visible, summary:focus-visible { outline: var(--border-width-focus) solid var(--text-info); outline-offset: var(--offset-focus); }
`;

/**
 * L'écran de la revue par rôle.
 * @param {Vue} v
 * @param {{ produit: string, fil: string, captures: string, marque: import('../roles/roles.js').Marque | null, avec: boolean, entiere?: boolean, erreur?: string | null }} o
 *   captures : l'adresse du dossier de la mesure (`/sorties/…`) ; marque : les valeurs des rôles de la marque saisie
 */
export function ecranDeLaRevueParRole(v, o) {
  const etape = v.etape.cle;
  const opts = { etape, avec: o.avec, entiere: o.entiere ?? false };
  const pages = `<nav class="pages-revue" aria-label="Les étapes de la revue">${v.etapes.map((x) => (x.cle === etape ? `<span aria-current="page">${esc(x.titre)}</span>` : `<a href="${esc(lien({ etape: x.cle, avec: o.avec }))}">${esc(x.titre)}</a>`)).join('')}</nav>`;
  const compteurs = `<p class="compteurs"><span><b>${v.compteurs.aDecider}</b> À décider</span><span><b>${v.compteurs.deja}</b> Déjà attribué, à consulter</span><span><b>${v.reste}</b> ${v.reste > 1 ? 'restent' : 'reste'}</span></p>`;
  const ouverte = v.ouverte?.chose.cle;
  const groupes = v.groupes
    .map(
      (g) =>
        `<div class="groupe-revue"><div class="tete-groupe"><h3>${esc(g.titre)}</h3>${g.toutAccepter ? geste({ geste: 'tout-accepter', groupe: g.titre, etape }, `Tout accepter (${g.toutAccepter})`) : ''}</div><ul class="choses">${g.lignes.map((l) => ligne(l, l.chose.cle === ouverte, opts)).join('\n')}</ul></div>`,
    )
    .join('\n');
  const vide = v.groupes.length ? '' : '<p class="discret">Rien à décider ici : tout est attribué d’office.</p>';
  const erreur = o.erreur ? `<p class="erreur-revue" role="alert">${esc(o.erreur)}</p>` : '';
  return gabarit({
    titre: 'Revue par rôle',
    onglet: `Revue par rôle · ${o.produit}`,
    phrase: v.etape.gabarit ? 'Le gabarit · vaut pour toutes les pages' : `Page ${v.etape.numero} sur ${v.etape.total} · ${v.etape.nom}`,
    sousTete: `${compteurs}${pages}`,
    fil: o.fil,
    corps: `<div class="ecran-revue"><section class="file" aria-label="La file">${erreur}${fin(v)}${groupes}${vide}${deja(v)}</section><section class="colonne-page" aria-label="La page">${apercu(v, { captures: o.captures, avec: o.avec, entiere: o.entiere ?? false, marque: o.marque })}</section></div>`,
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
  const v = vueDeLaRevue(roles, lireDecisionsRoles(r.decisions), { etape: q.get('etape') ?? undefined, chose: q.get('chose') ?? undefined });
  return ecranDeLaRevueParRole(v, { produit: e.produit, fil: filDe(e, 'Revue par rôle'), captures: r.captures, marque: marqueDe(r.site), avec: q.get('avec') === '1', entiere: q.get('entiere') === '1', erreur: q.get('erreur') });
}

/**
 * Un geste de l'écran (`/pages/roles`), gardé dans les décisions de la partie ; rend l'adresse du retour : la même
 * étape, avec le refus s'il y en a un.
 * @param {import('./etat.js').Etat} e @param {Record<string, string>} champs
 */
export function gesteDeLaRevue(e, champs) {
  const r = e.revueParRole;
  if (!r) return '/';
  const refus = deciderRole(r.decisions, lireJson(r.roles), champs);
  return `${lien({ etape: champs.etape ?? '' })}${refus ? `&erreur=${encodeURIComponent(refus)}` : ''}`;
}
