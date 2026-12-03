// Le site fictif d'Orbe Café, servi pour que ds-lab le mesure : les pages de $DS_LAB/fixtures/marque-demo/ sur
// http://127.0.0.1:4173, et la feuille tierce du bandeau de cookies sur une seconde origine, http://localhost:4174.
// Ports fixes : projet.json nomme cette adresse (DS_LAB_SITE_PORT et DS_LAB_SITE_PORT_DISTANT les changent, pour les
// tests). Il s'éteint seul après 15 min sans demande (DS_LAB_EXTINCTION_S, en secondes) : les commandes qui le lisent
// le relancent à la demande (D108). Lancement : node site.mjs (en tâche de fond) ; Ctrl+C pour arrêter.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const DS_LAB = process.env.DS_LAB;
if (!DS_LAB) {
  console.error('site : DS_LAB n’est pas posée');
  process.exit(2);
}
const PRINCIPAL = Number(process.env.DS_LAB_SITE_PORT || 4173);
const DISTANT = Number(process.env.DS_LAB_SITE_PORT_DISTANT || PRINCIPAL + 1);
const EXTINCTION = Number(process.env.DS_LAB_EXTINCTION_S || 900) * 1000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let derniere = Date.now();

/** @param {string} racine */
const servir = (racine) => async (req, res) => {
  derniere = Date.now();
  const chemin = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  const f = normalize(join(racine, chemin.endsWith('/') ? `${chemin}index.html` : chemin));
  if (!f.startsWith(racine + sep)) return res.writeHead(404).end();
  try {
    let corps = await readFile(f);
    if (extname(f) === '.html') corps = Buffer.from(corps.toString('utf8').replaceAll('{{ORIGINE_DISTANTE}}', `http://localhost:${DISTANT}`));
    res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(corps);
  } catch {
    res.writeHead(404).end();
  }
};

const racine = join(DS_LAB, 'fixtures', 'marque-demo');
for (const [port, dossier] of [[PRINCIPAL, racine], [DISTANT, join(racine, 'distant')]]) {
  const s = createServer(servir(dossier));
  s.on('error', (e) => {
    console.error(`site : port ${port} : ${e.code === 'EADDRINUSE' ? 'déjà pris (le site tourne peut-être déjà)' : e.message}`);
    process.exit(2);
  });
  s.listen(port, '127.0.0.1');
}
setInterval(() => {
  if (Date.now() - derniere > EXTINCTION) {
    console.log(`Site fictif éteint après ${Math.round(EXTINCTION / 60000)} min sans demande.`);
    process.exit(0);
  }
}, Math.min(30_000, Math.max(250, EXTINCTION / 4)));
console.log(`Site fictif d'Orbe Café : http://127.0.0.1:${PRINCIPAL}/ (feuille tierce sur http://localhost:${DISTANT}/)`);
