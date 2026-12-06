// @ts-check
/**
 * L'écran de la revue par rôle (D113, D114, D115), sur une page de la partie, lu dans roles.json : en tête, l'étape (le
 * gabarit, ou « Page n sur N ») et l'avancement ; à gauche, les compteurs du fichier, la chose en cours seule, avec ses
 * rôles par leur couleur dans la marque et ses gestes, le dernier geste avec « Annuler », la file, puis « Déjà
 * attribué », replié ; à droite, la capture de la page, la chose en cours encadrée, et l'aperçu repeint, Avant et Après.
 * Chaque geste est un formulaire envoyé au serveur (`/pages/roles`), qui revient sur l'étape ; le seul script, celui de
 * l'aperçu, ne fait que repeindre et changer des mots : sans lui, tout se décide. Le style ne porte que des variables,
 * des mots-clés, 0 et 100 % ; ce qui vient du site ou de la marque (la capture, les pastilles, les boîtes) est une donnée
 * du dessin. Le mot « IA » n'y paraît pas : l'outil n'en appelle aucune.
 */
import { esc, fr } from '../lib/format.js';
import { lireJson } from '../lib/fichiers.js';
import { filDe, gabarit, style } from './ecrans.js';
import { deciderRole, lireDecisionsRoles, vueDeLaRevue } from '../roles/revue.js';
import { valeursDeMarque } from '../roles/roles.js';
import { feuilleEcrite, REGLES_DES_ROLES } from '../roles/feuille.js';
import { couleurDe, rolesAuChoix, rolesPourLaChose, texteQuiSuit, textesPosesSur } from '../roles/choix.js';
import { repeindre } from './repeint.js';

/** @typedef {import('../roles/revue.js').Vue} Vue */
/** @typedef {import('../roles/revue.js').Ligne} Ligne */
/** @typedef {import('../roles/roles.js').Chose} Chose */
/** @typedef {import('../roles/roles.js').Marque} Marque */

/** La source d'une chose, en mots : jamais « par l'IA ». */
const SOURCES = /** @type {Record<string, string>} */ ({ composant: 'Par le composant', règle: 'Par une règle', proposé: 'Proposé', 'à toi': 'À toi, sans proposition' });

/** @param {number} n @param {string} un @param {string} plusieurs */
const nombre = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/** L'adresse d'une vue de l'écran. @param {{ etape: string, entiere?: boolean, chose?: string | null }} o */
const lien = (o) => `/roles?etape=${encodeURIComponent(o.etape)}${o.entiere ? '&entiere=1' : ''}${o.chose ? `&chose=${encodeURIComponent(o.chose)}` : ''}`;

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

/**
 * Ce qui a été décidé, en mots ; une décision reprise d'une autre chose dit laquelle (D117).
 * @param {import('../roles/revue.js').Decision} d @param {string} [dapres]  où la décision reprise a été prise
 */
const dite = (d, dapres) =>
  d.dapres && dapres ? `D’après ${dapres} : ${d.role ?? 'gardé hors du système'}` : d.suit ? `Suit le fond : ${d.role}` : d.geste === 'accepté' ? `Accepté : ${d.role}` : d.geste === 'changé' ? `Changé : ${d.role}` : d.geste === 'hors système' ? 'Gardé hors du système' : d.geste === 'plus tard' ? 'Plus tard' : 'Reprise';

/** La raison d'une chose, en une ligne : la classe de sa pièce, puis la raison de la table ou de la règle. @param {import('../roles/roles.js').Chose} c */
const raison = (c) => (c.composant ? `Classé ${c.groupe}${c.partie ? `, ${c.partie}` : ''} — ${c.raison}` : c.raison);

/** Le rôle proposé d'une ligne : celui de la chose, ou, reprise, son rôle d'office. @param {Ligne} l */
const proposeDe = (l) => (l.decision?.geste === 'repris' ? l.decision.role : l.chose.role);

/** Un contraste en mots, coupé vers le bas, jamais arrondi au-dessus de ce qu'il vaut : « 7,2:1 ». @param {number} k */
const ratio = (k) => `${fr(k, { decimales: 1, zeros: true, tronque: true })}:1`;

/**
 * Un rôle à choisir (D115) : bouton radio, pastille de sa couleur dans la marque, première phrase de sa définition (le
 * reste au survol), le nom de code en petit, après, puis le contraste avec la voisine ; l'effet en mots et le texte qui
 * suit, pour l'aperçu.
 * @param {import('../roles/choix.js').RoleMontre} r @param {boolean} coche @param {string} [marque]
 */
const roleAChoisir = (r, coche, marque = '') => {
  const couleur = r.valeur && r.valeur.startsWith('#') ? r.valeur : null;
  const pastilleRole = couleur
    ? `<svg class="pastille-role" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="0.5" y="0.5" width="19" height="19" rx="4" fill="${couleur}"/></svg>`
    : `<span class="pastille-role taille">${esc(r.valeur ?? '')}</span>`;
  const contraste = r.contraste === null ? '' : `<span class="contraste${r.contraste < r.seuil ? ' insuffisant' : ''}">${esc(`${ratio(r.contraste)}${r.contraste < r.seuil ? ' insuffisant' : ''}`)}</span>`;
  const suit = r.suit ? `Le texte posé dessus suit : ${r.suit.role}${r.suit.contraste === null ? '' : `, ${ratio(r.suit.contraste)}`}.` : '';
  return `<label class="role-choix" data-role="${esc(r.role)}" data-effet="${esc(r.effet)}" data-suit="${esc(suit)}"><input type="radio" name="role" value="${esc(r.role)}"${coche ? ' checked' : ''}>${pastilleRole}<span class="def"><span${r.reste ? ` title="${esc(r.reste)}"` : ''}>${esc(r.phrase)}</span> <small class="role">${esc(r.role)}</small>${marque ? ` <small class="marque-role">${esc(marque)}</small>` : ''}</span>${contraste}</label>`;
};

/** Le rôle montré, sans marque : sa phrase seule. @param {{ role: string, phrase: string, reste: string }} r @returns {import('../roles/choix.js').RoleMontre} */
const sansValeur = (r) => ({ ...r, valeur: null, contraste: null, seuil: 4.5, effet: '', suit: null });

/**
 * La chose en cours, seule (D114) : sa source, son nom, sa raison, ses rôles, ses gestes. Proposée : « Accepter » en
 * principal, « Choisir un autre rôle » replié. Rien de proposé : la liste ouverte, « Choisis un rôle ». Garder la valeur
 * d'aujourd'hui et « Plus tard » : toujours discrets. Le geste de groupe, s'il reste au moins deux propositions. Les
 * rôles : les cinq du sens de la chose, le reste sous « Tous les rôles » (D115).
 * @param {Vue} v @param {Ligne} l @param {{ montres: import('../roles/choix.js').RoleMontre[], autres: import('../roles/choix.js').RoleMontre[] }} choix
 */
function panneau(v, l, choix) {
  const c = l.chose;
  const d = l.decision;
  const propose = proposeDe(l);
  const retenu = d && (d.geste === 'accepté' || d.geste === 'changé') ? d.role : propose;
  const etape = v.etape.cle;
  const source = `${SOURCES[c.source]}${d?.geste === 'repris' ? ', reprise : rôle d’office' : ''}`;
  const rangee = (/** @type {import('../roles/choix.js').RoleMontre[]} */ rs) => rs.map((r) => roleAChoisir(r, retenu === r.role, r.role === propose ? 'proposé' : '')).join('\n');
  const autres = choix.montres.filter((r) => r.role !== propose);
  const tous = choix.autres.length ? `<details class="tous"><summary>Tous les rôles (${choix.autres.length})</summary><fieldset class="roles"><legend>Les autres rôles, chacun avec sa définition</legend>${rangee(choix.autres)}</fieldset></details>` : '';
  const entete = '<p class="entete-roles"><span>Rôle</span><span>Contraste</span></p>';
  const liste = propose
    ? `<fieldset class="roles"><legend>${esc(d?.geste === 'repris' ? 'Le rôle d’office' : 'Le rôle proposé')}</legend>${entete}${rangee(choix.montres.filter((r) => r.role === propose))}</fieldset>
<details class="autre"${retenu && retenu !== propose ? ' open' : ''}><summary>Choisir un autre rôle</summary><fieldset class="roles"><legend>Les plus proches</legend>${rangee(autres)}</fieldset>${tous}</details>`
    : `<fieldset class="roles"><legend>Choisis un rôle</legend>${entete}${rangee(choix.montres)}</fieldset>${tous}`;
  const principal = propose ? 'Accepter' : retenu ? 'Valider' : 'Choisis un rôle';
  const deja = d && d.geste !== 'repris' ? `<p class="decision">${esc(`Décidé : ${dite(d, l.dapres)}`)}</p>` : '';
  const montre = [...choix.montres, ...choix.autres].find((r) => r.role === retenu);
  const suit = montre?.suit ? `Le texte posé dessus suit : ${montre.suit.role}${montre.suit.contraste === null ? '' : `, ${ratio(montre.suit.contraste)}`}.` : '';
  const effets = `<p class="effet" aria-live="polite">${esc(montre?.effet ?? '')}</p>${c.genre === 'fond' || c.genre === 'aplat' ? `<p class="suit-texte">${esc(suit)}</p>` : ''}`;
  const g = v.groupes.find((x) => x.lignes.includes(l));
  const groupe =
    g && g.toutAccepter >= 2 && attendLigne(l)
      ? `<form method="post" action="/pages/roles"><input type="hidden" name="geste" value="tout-accepter"><input type="hidden" name="groupe" value="${esc(g.titre)}"><input type="hidden" name="etape" value="${esc(etape)}"><button type="submit" class="groupe">${esc(`Accepter les ${g.toutAccepter} propositions`)}</button><small>${esc(g.titre)}</small></form>`
      : '';
  return `<section class="panneau" aria-labelledby="t-chose"><p class="source">${esc(source)}</p><h2 id="t-chose">${pastille(c)}<span>${esc(c.nom)}</span></h2><p class="raison">${esc(raison(c))}</p>${deja}
<form method="post" action="/pages/roles" class="decider"${propose ? ` data-propose="${esc(propose)}"` : ''}><input type="hidden" name="cle" value="${esc(c.cle)}"><input type="hidden" name="etape" value="${esc(etape)}">
${liste}${effets}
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
  const etat = d && d.geste !== 'repris' ? dite(d, l.dapres) : d ? 'reprise' : l.chose.source === 'à toi' ? 'à toi' : '';
  return `<li class="chose${ouverte ? ' ouverte' : ''}${faite ? ' faite' : ''}"><a class="nom-chose" href="${esc(lien({ ...o, chose: l.chose.cle }))}"${ouverte ? ' aria-current="true"' : ''}><span class="rang-chose"${faite ? ' aria-label="fait"' : ''}>${faite ? '✓' : i + 1}</span>${pastille(l.chose)}<span class="nom-ligne">${esc(l.chose.nom)}</span>${etat ? `<span class="etat-chose">${esc(etat)}</span>` : ''}</a></li>`;
}

/** Une couleur en trois nombres, pour le repeint. @param {string | null | undefined} h @returns {[number, number, number] | null} */
const rvb = (h) => (typeof h === 'string' && /^#[0-9a-f]{6}$/.test(h) ? [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] : null);

/**
 * Ce que l'aperçu repeint sur la page (D115) : les choses qui ont un rôle, d'office ou décidé, dans l'ordre (les fonds,
 * les contours, puis les textes qui ne sont pas sur un fond repeint) ; la chose ouverte à part, avec la couleur de chacun
 * de ses rôles. Un texte posé sur un fond repeint passe avec lui : le fond emmène son texte.
 * @param {Vue} v @param {Chose[]} choses @param {Marque} marque @param {number} rang
 * @param {Map<string, import('../roles/choix.js').RoleMontre>} montres  les rôles montrés de la chose ouverte
 */
function donneesDeLApercu(v, choses, marque, rang, montres) {
  const ici = (/** @type {Chose} */ c) => c.boites.filter((b) => b.page === rang).map(({ x, y, l, h }) => ({ x, y, l, h }));
  const ouverte = v.ouverte?.chose ?? null;
  // Le rôle qui vaut pour chaque chose : décidé, sinon d'office ; rien pour ce qui attend.
  const decisions = new Map(v.file.map((l) => [l.chose.cle, l.decision]));
  const roleDe = (/** @type {Chose} */ c) => {
    const d = decisions.get(c.cle);
    if (d) return d.geste === 'accepté' || d.geste === 'changé' ? d.role : null;
    return c.source === 'composant' || c.source === 'règle' ? c.role : null;
  };
  const surLaPage = choses.filter((c) => c !== ouverte && ici(c).length && c.genre !== 'style');
  const fonds = surLaPage.filter((c) => (c.genre === 'fond' || c.genre === 'aplat') && marque.couleurs.get(String(roleDe(c))));
  /** Le fond repeint, ou ouvert, sous un texte. @type {Map<string, Chose>} */
  const fondDe = new Map();
  for (const f of [...fonds, ...(ouverte && (ouverte.genre === 'fond' || ouverte.genre === 'aplat') ? [ouverte] : [])]) for (const t of textesPosesSur(f, choses)) fondDe.set(t.cle, f);
  const valeurDuTexte = (/** @type {Chose} */ t, /** @type {string} */ roleDuFond) => {
    const r = roleDe(t);
    const d = decisions.get(t.cle);
    if (r && !d?.suit) return marque.couleurs.get(r) ?? null;
    const s = texteQuiSuit(roleDuFond, couleurDe(t), marque);
    return s ? (marque.couleurs.get(s) ?? null) : null;
  };
  const etapes = [];
  for (const f of fonds.sort((a, b) => ici(b).reduce((n, x) => n + x.l * x.h, 0) - ici(a).reduce((n, x) => n + x.l * x.h, 0))) {
    const role = /** @type {string} */ (roleDe(f));
    const texte = textesPosesSur(f, choses)[0] ?? null;
    const dessus = ouverte && texte?.cle === ouverte.cle ? null : texte;
    etapes.push({ cle: f.cle, boites: ici(f), vieux: rvb(couleurDe(f)), nouveau: rvb(marque.couleurs.get(role)), autre: rvb(texte ? couleurDe(texte) : null), autreNouveau: rvb(dessus ? valeurDuTexte(dessus, role) : null) });
  }
  for (const c of surLaPage) {
    const role = roleDe(c);
    const valeur = role ? marque.couleurs.get(role) : null;
    if (!valeur || fonds.includes(c) || fondDe.has(c.cle)) continue;
    if (c.genre === 'bordure') etapes.push({ cle: c.cle, boites: ici(c), vieux: rvb(couleurDe(c)), nouveau: rvb(valeur), autre: 'dominante' });
    if (c.genre === 'paire') etapes.push({ cle: c.cle, boites: ici(c), vieux: rvb(couleurDe(c)), nouveau: rvb(valeur), autre: rvb(String(c.parametres.fond)) });
  }
  let o = null;
  if (ouverte && ici(ouverte).length) {
    const fond = fondDe.get(ouverte.cle);
    const roles = Object.fromEntries([...montres].map(([k, r]) => [k, { nouveau: rvb(r.valeur), suit: rvb(r.suit?.valeur) }]));
    const texte = textesPosesSur(ouverte, choses)[0] ?? null;
    const decideAPart = texte && decisions.get(texte.cle) && !decisions.get(texte.cle)?.suit ? rvb(valeurDuTexte(texte, '')) : null;
    o = {
      cle: ouverte.cle,
      genre: ouverte.genre,
      boites: ici(ouverte),
      vieux: rvb(couleurDe(ouverte)),
      autre: ouverte.genre === 'bordure' ? 'dominante' : ouverte.genre === 'paire' ? rvb(String(ouverte.parametres.fond)) : rvb(texte ? couleurDe(texte) : null),
      // Un texte sur un fond repeint : on change ce que le fond emmène, pas un repeint à part.
      dansLeFond: fond ? etapes.findIndex((e) => e.cle === fond.cle) : -1,
      // Un texte posé sur une image : la mesure le sait, rien n'est repeint.
      image: ouverte.genre === 'paire' && ouverte.parametres.fond === 'image',
      texteDecide: decideAPart,
      roles,
    };
  }
  return { etapes, ouverte: o };
}

/**
 * Le script de l'aperçu (D115), recopié dans la page : la capture dans une toile, repeinte à chaque rôle survolé, pris au
 * clavier ou choisi ; « Avant » montre la capture telle quelle. Il change aussi l'effet en mots et le geste principal.
 * @param {typeof repeindre} repeint
 */
function apercuClient(repeint) {
  const d = JSON.parse(/** @type {HTMLElement} */ (document.getElementById('donnees-apercu')).textContent ?? '{}');
  const svg = document.querySelector('svg.apercu');
  const calque = svg?.querySelector('.repeints');
  const note = document.querySelector('.note-apercu');
  const form = /** @type {HTMLFormElement | null} */ (document.querySelector('form.decider'));
  const principal = form?.querySelector('button.principal');
  const effet = document.querySelector('.effet');
  const suit = document.querySelector('.suit-texte');
  let mode = 'apres';
  /** @type {string | null} */
  let survol = null;
  const coche = () => /** @type {HTMLInputElement | null} */ (form?.querySelector('input[name=role]:checked'))?.value ?? null;
  const image = new Image();
  const toile = document.createElement('canvas');
  const ctx = toile.getContext('2d', { willReadFrequently: true });
  const rendre = () => {
    if (!calque || !ctx || !image.naturalWidth) return;
    calque.replaceChildren();
    const role = survol ?? coche();
    const r = role && d.ouverte ? d.ouverte.roles[role] : null;
    if (effet && form) {
      const l = role ? form.querySelector(`label[data-role="${role}"]`) : null;
      effet.textContent = l?.getAttribute('data-effet') ?? '';
      if (suit) suit.textContent = l?.getAttribute('data-suit') ?? '';
    }
    if (mode === 'avant') {
      if (note) note.textContent = '';
      return;
    }
    toile.width = image.naturalWidth;
    toile.height = image.naturalHeight;
    ctx.drawImage(image, 0, 0);
    const etapes = d.etapes.map((/** @type {any} */ e) => ({ ...e }));
    const o = d.ouverte;
    /** @type {any} */
    let propre = null;
    if (o && r?.nouveau && !o.image) {
      if (o.dansLeFond >= 0) etapes[o.dansLeFond].autreNouveau = r.nouveau;
      else propre = { ...o, nouveau: r.nouveau, autreNouveau: o.genre === 'paire' || o.genre === 'bordure' ? undefined : (o.texteDecide ?? r.suit ?? undefined) };
    }
    const touchees = [];
    let refus = false;
    for (const e of [...etapes, ...(propre ? [propre] : [])]) {
      if (!e.vieux || !e.nouveau) continue;
      for (const b of e.boites) {
        if (b.l < 1 || b.h < 1) continue;
        const px = ctx.getImageData(b.x, b.y, b.l, b.h);
        const fait = repeint(px.data, e, b.l);
        if (fait.repeint) {
          ctx.putImageData(px, b.x, b.y);
          touchees.push(b);
        } else if (e === propre) refus = true;
      }
    }
    if (note) note.textContent = o && o.genre === 'style' ? 'L’aperçu ne montre pas les tailles : seulement les couleurs.' : refus || o?.image ? 'Pas d’aperçu ici : la chose porte une image ou un dégradé.' : '';
    for (const b of touchees) {
      const c = document.createElement('canvas');
      c.width = b.l;
      c.height = b.h;
      c.getContext('2d')?.drawImage(toile, b.x, b.y, b.l, b.h, 0, 0, b.l, b.h);
      const im = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      for (const [k, x] of [['x', b.x], ['y', b.y], ['width', b.l], ['height', b.h]]) im.setAttribute(String(k), String(x));
      im.setAttribute('href', c.toDataURL());
      calque.append(im);
    }
  };
  let attente = 0;
  const bientot = () => {
    cancelAnimationFrame(attente);
    attente = requestAnimationFrame(rendre);
  };
  image.onload = bientot;
  image.src = d.capture;
  for (const b of document.querySelectorAll('.bascule-apercu button')) {
    b.addEventListener('click', () => {
      mode = b.getAttribute('data-mode') ?? 'apres';
      for (const x of document.querySelectorAll('.bascule-apercu button')) x.setAttribute('aria-pressed', String(x === b));
      const l = document.querySelector('.legende-apercu');
      if (l) l.textContent = mode === 'avant' ? 'Aujourd’hui' : 'Aperçu, avec les rôles';
      bientot();
    });
  }
  document.querySelector('.bascule-apercu')?.removeAttribute('hidden');
  if (form) {
    const propose = form.getAttribute('data-propose');
    const libelle = () => {
      const c = coche();
      if (principal) principal.textContent = c ? (c === propose ? 'Accepter' : 'Valider') : 'Choisis un rôle';
    };
    for (const l of form.querySelectorAll('label[data-role]')) {
      const role = l.getAttribute('data-role');
      l.addEventListener('mouseenter', () => ((survol = role), bientot()));
      l.addEventListener('mouseleave', () => ((survol = null), bientot()));
      l.addEventListener('focusin', () => ((survol = role), bientot()));
      l.addEventListener('focusout', () => ((survol = null), bientot()));
    }
    form.addEventListener('change', () => (libelle(), bientot()));
  }
}

/**
 * La page à droite : la capture, la chose ouverte encadrée, et l'aperçu repeint par-dessus, avec « Avant » et « Après ».
 * Autour de la chose, sauf si la page entière est demandée.
 * @param {Vue} v @param {{ captures: string, entiere: boolean, marque: Marque | null, choses: Chose[], montres: Map<string, import('../roles/choix.js').RoleMontre> }} o
 */
function apercu(v, o) {
  const p = v.etape.page;
  const cap = p?.capture;
  if (!p || !cap) return '<p class="encart">Pas de capture de cette page : elle a été mesurée avant. Pour la voir ici, demande au chat de mesurer de nouveau ses pages.</p>';
  const W = cap.largeur;
  const H = cap.hauteur;
  const boites = (/** @type {Chose} */ c) => c.boites.filter((b) => b.page === p.rang);
  const ici = v.ouverte ? boites(v.ouverte.chose) : [];
  const h = Math.min(H, Math.round(W * 1.25));
  const centre = ici.length ? ici[0].y + ici[0].h / 2 : 0;
  const y0 = o.entiere || !ici.length ? 0 : Math.max(0, Math.min(H - h, Math.round(centre - h / 2)));
  const vue = o.entiere || !ici.length ? `0 0 ${W} ${H}` : `0 ${y0} ${W} ${h}`;
  const reperes = ici.map((b) => `<rect class="cadre-chose" x="${b.x}" y="${b.y}" width="${b.l}" height="${b.h}" vector-effect="non-scaling-stroke"/>`).join('');
  const chose = v.ouverte?.chose.cle ?? null;
  const image = `${o.captures}/${cap.chemin}`;
  const donnees = o.marque ? { capture: image, ...donneesDeLApercu(v, o.choses, o.marque, p.rang, o.montres) } : null;
  const bascules = `<div class="bascules"><div class="bascule-apercu" hidden><button type="button" data-mode="avant" aria-pressed="false">Avant</button><button type="button" data-mode="apres" aria-pressed="true">Après</button></div><span class="legende-apercu">Aperçu, avec les rôles</span><a href="${esc(lien({ etape: v.etape.cle, entiere: !o.entiere, chose }))}">${o.entiere ? 'Autour de la chose' : 'La page entière'}</a></div>`;
  const tiers = p.consentement ? '<p class="discret">Une fenêtre de consentement aux cookies est laissée de côté : posée par un tiers, elle n’est pas à revoir.</p>' : '';
  const dit = `<p class="discret">Aperçu : la capture repeinte aux couleurs de ta marque, pas la page rendue. <span class="note-apercu" aria-live="polite"></span></p>${tiers}`;
  const script = donnees ? `<script type="application/json" id="donnees-apercu">${JSON.stringify(donnees).replace(/</g, '\\u003c')}</script><script>${repeindre.toString()}\n(${apercuClient.toString()})(repeindre);</script>` : '';
  return `${bascules}${dit}<svg class="apercu" viewBox="${vue}" role="img" aria-label="${esc(`La page ${p.nom}${ici.length ? ', la chose en cours encadrée' : ''}`)}"><image href="${esc(image)}" width="${W}" height="${H}"/><g class="repeints"></g>${reperes}</svg>${script}`;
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
function fin(v, feuille = null) {
  const f = v.fin;
  if (!f) return '';
  const reprises = f.dapres ? `, dont ${nombre(f.dapres, 'reprise', 'reprises')} d’une décision déjà prise` : '';
  const dit = `${nombre(f.decisions, 'décision', 'décisions')}${reprises}, ${f.pourToutes} ${f.pourToutes > 1 ? 'valent' : 'vaut'} pour toutes les pages${f.plusTard ? `, dont ${f.plusTard} plus tard` : ''}.`;
  const suite = f.suivante
    ? `<a class="suivante" href="${esc(lien({ etape: f.suivante }))}">${v.etape.gabarit ? 'Page 1' : 'Page suivante'}</a>`
    : '<p>Dernière page de la mesure.</p>';
  return `<section class="fin" aria-labelledby="t-fin"><h2 id="t-fin">${v.etape.gabarit ? 'Gabarit terminé' : 'Page terminée'}</h2><p>${esc(dit)}</p>${suite}</section>${f.suivante || !feuille ? '' : laFeuille(feuille)}`;
}

/**
 * La feuille des rôles (D118), à la fin de la dernière page : à écrire, écrite, ou plus à jour depuis une décision.
 * Elle s'écrit dans le chat, comme tout passage (D92) : l'écran dit la phrase.
 * @param {import('../roles/feuille.js').FeuilleEcrite & { regles?: string, marque?: string }} f  regles : l'adresse des
 *   règles pour le développeur ; marque : celle de l'écran de la marque
 */
function laFeuille(f) {
  const attente = f.aDecider ? `<p>${f.aDecider > 1 ? `${f.aDecider} choses attendent encore, plus tard compris : elles gardent leur valeur d’aujourd’hui, rien n’est écrit pour elles.` : '1 chose attend encore, plus tard compris : elle garde sa valeur d’aujourd’hui, rien n’est écrit pour elle.'}</p>` : '';
  const dire = '<p class="dire">Dis dans le chat : « écris la feuille des rôles ».</p>';
  const retour = `<a class="suivante" href="${esc(f.marque ?? '/')}">Retour à la marque</a>`;
  let corps;
  if (f.etat === 'à écrire') corps = `<p>Tes rôles peuvent s’écrire : une feuille de style à poser à côté du code du site, sans y toucher, et les règles pour le développeur.</p>${attente}${dire}`;
  else {
    const ecrit = `<p>${nombre(f.ecrites, 'déclaration écrite', 'déclarations écrites')} dans ${nombre(f.feuilles.length, 'feuille ajoutée', 'feuilles ajoutées')}.${f.nonEcrites ? ` ${nombre(f.nonEcrites, 'chose n’est pas écrite', 'choses ne sont pas écrites')} en entier : les règles pour le développeur disent pourquoi, et quoi faire.` : ''}</p>`;
    const ou = `<p>Dans <code>${esc(f.dossier)}</code>${f.regles ? ` · <a href="${esc(f.regles)}">Les règles pour le développeur</a>` : ''}</p>`;
    corps = f.etat === 'à jour' ? `${ecrit}${attente}${ou}${retour}` : `<p>La feuille n’est plus à jour : une décision a changé depuis qu’elle est écrite.</p>${dire}${ou}`;
  }
  return `<section class="fin" aria-labelledby="t-feuille"><h2 id="t-feuille">La feuille de tes rôles</h2>${corps}</section>`;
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
.role-choix { display: flex; align-items: center; gap: var(--gap-between-blocks); min-height: var(--height-control-medium); padding: var(--gap-within-component) var(--padding-tag); border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); cursor: pointer; ${style('body-small')} }
.role-choix:hover { border-color: var(--border-default); }
.role-choix input { margin: 0; }
.pastille-role { flex: none; }
.pastille-role rect { stroke: var(--border-default); }
.pastille-role.taille { color: var(--text-secondary); }
.def { flex: auto; min-width: 0; }
.def small { display: inline; }
.contraste { flex: none; color: var(--text-secondary); }
.contraste.insuffisant { color: var(--text-error); }
.entete-roles { display: flex; justify-content: space-between; padding: 0 var(--padding-tag); color: var(--text-secondary); ${style('body-small')} }
.effet { color: var(--text-default); ${style('label')} }
.suit-texte { color: var(--text-secondary); ${style('body-small')} }
.effet:empty, .suit-texte:empty { display: none; }
.tous summary { color: var(--text-info); cursor: pointer; ${style('body-small')} }
.tous > fieldset { padding-top: var(--gap-between-blocks); }
.role-choix:has(input:checked) { border-color: var(--text-info); background: var(--background-subtle); }
.role-choix span[title] { text-decoration: underline dotted; }
.marque-role { color: var(--text-secondary); }
.autre summary, .deja summary { color: var(--text-info); cursor: pointer; ${style('label')} }
.autre { display: flex; flex-direction: column; gap: var(--gap-between-blocks); }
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
.fin .dire { ${style('label')} }
.fin code { overflow-wrap: anywhere; }
.fin a:not(.suivante) { color: var(--text-info); }
.suivante:hover { background: var(--background-interactive-strong-hover); }
.bascules { display: flex; flex-wrap: wrap; align-items: center; gap: var(--gap-between-components); ${style('label')} }
.bascules a { color: var(--text-info); }
.bascule-apercu { display: flex; padding: var(--gap-within-component); border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); }
.bascule-apercu[hidden] { display: none; }
.bascule-apercu button { border-color: transparent; background: none; color: var(--text-secondary); }
.bascule-apercu button[aria-pressed="true"] { background: var(--background-subtle); color: var(--text-default); }
.legende-apercu { color: var(--text-secondary); }
.note-apercu { color: var(--text-warning); }
.apercu { display: block; width: 100%; height: auto; border: var(--border-width-default) solid var(--border-subtle); border-radius: var(--border-radius-control); }
.cadre-chose { fill: none; stroke: var(--text-info); stroke-width: var(--border-width-focus); }
a:focus-visible, summary:focus-visible, .bascule-apercu button:focus-visible, .role-choix:has(input:focus-visible) { outline: var(--border-width-focus) solid var(--text-info); outline-offset: var(--offset-focus); }
`;

/**
 * Les compteurs, en deux groupes (D114) : à décider (à toi, proposé), chacun mène à sa première chose qui attend ; déjà
 * attribué (règle, composant), chacun ouvre « Déjà attribué », avec combien changent l'aspect.
 * @param {Vue} v @param {{ etape: string, entiere: boolean }} o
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
 * @param {{ produit: string, fil: string, captures: string, marque: Marque | null, entiere?: boolean, deja?: boolean, erreur?: string | null, choses?: Chose[],
 *   feuille?: (import('../roles/feuille.js').FeuilleEcrite & { regles?: string, marque?: string }) | null }} o
 *   captures : l'adresse du dossier de la mesure (`/sorties/…`) ; marque : les valeurs des rôles de la marque saisie ;
 *   deja : « Déjà attribué » ouvert ; choses : toutes celles de la mesure, pour les textes posés sur un fond ; feuille :
 *   ce que la fin de la dernière page dit de la feuille des rôles (D118)
 */
export function ecranDeLaRevueParRole(v, o) {
  const etape = v.etape.cle;
  const choses = o.choses ?? v.file.map((l) => l.chose);
  // Les rôles de la chose ouverte, chacun par sa couleur dans la marque (D115) ; sans marque, leur phrase seule.
  const ouv = v.ouverte;
  const choix = ouv
    ? o.marque
      ? rolesPourLaChose(ouv.chose, o.marque, { propose: proposeDe(ouv), texteDessus: couleurDe(textesPosesSur(ouv.chose, choses)[0] ?? null) })
      : { montres: rolesAuChoix(ouv.chose.genre).map(sansValeur), autres: [] }
    : { montres: [], autres: [] };
  const montres = new Map([...choix.montres, ...choix.autres].map((r) => [r.role, r]));
  const opts = { etape, entiere: o.entiere ?? false };
  const pages = `<nav class="pages-revue" aria-label="Les étapes de la revue">${v.etapes.map((x) => (x.cle === etape ? `<span aria-current="page">${esc(x.titre)}</span>` : `<a href="${esc(lien({ etape: x.cle }))}">${esc(x.titre)}</a>`)).join('')}</nav>`;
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
    corps: `<div class="ecran-revue"><section class="file" aria-label="La file">${compteurs(v, opts)}${erreur}${v.ouverte ? panneau(v, v.ouverte, choix) : fin(v, o.feuille ?? null)}${dernier(v)}${file}${deja(v, o.deja ?? false)}</section><section class="colonne-page" aria-label="La page">${apercu(v, { captures: o.captures, entiere: o.entiere ?? false, marque: o.marque, choses, montres })}</section></div>`,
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
 * L'écran servi sur `/roles`, avec les paramètres de son adresse (etape, chose, entiere, deja, erreur) ; null quand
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
  const d = lireDecisionsRoles(r.decisions);
  const v = vueDeLaRevue(roles, d, { etape: q.get('etape') ?? undefined, chose: q.get('chose') ?? undefined });
  const ecrite = feuilleEcrite(r.feuille, roles, d);
  const feuille = { ...ecrite, marque: e.revoir.includes('marque') ? '/?voir=marque' : '/', ...(ecrite.etat === 'à écrire' ? {} : { regles: `${r.feuilleServie}/${REGLES_DES_ROLES}` }) };
  return ecranDeLaRevueParRole(v, {
    feuille, produit: e.produit, fil: filDe(e, 'Revue par rôle'), captures: r.captures, marque, choses: roles.choses, entiere: q.get('entiere') === '1', deja: q.get('deja') === '1', erreur: q.get('erreur') });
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
  const refus = deciderRole(r.decisions, lireJson(r.roles), champs, marqueDe(r.site));
  return `${lien({ etape: champs.etape ?? '', chose: defaite ?? (refus ? (champs.cle ?? null) : null) })}${refus ? `&erreur=${encodeURIComponent(refus)}` : ''}`;
}
