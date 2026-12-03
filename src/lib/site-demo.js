// @ts-check
/**
 * Le site fictif à la demande (D108) : avant une commande qui lit un site, si ses adresses sont celles du site fictif
 * (127.0.0.1 ou localhost, sur son port) et qu'il ne répond pas, il est lancé, détaché de toute partie et de toute
 * discussion, depuis `fixtures/jeu/site.mjs` du clone ; il s'éteint seul après un délai sans demande (15 min par
 * défaut). Une adresse d'un autre site ne lance rien. S'il ne répond toujours pas après quelques secondes, la commande
 * continue et échoue d'elle-même, avec son message.
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLONE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const HOTES = ['127.0.0.1', 'localhost'];

/** @param {string} url */
const repond = (url) =>
  fetch(url, { signal: AbortSignal.timeout(1000) }).then(
    () => true,
    () => false,
  );

/**
 * Lance le site fictif s'il est visé et ne répond pas.
 * @param {string[]} adresses  les adresses d'une commande : la première entière, les autres parfois en chemin
 * @param {{ port?: number, portDistant?: number, extinction?: number, attente?: number }} [o]  extinction : en secondes
 * @returns {Promise<'déjà' | 'lancé' | 'muet' | null>}  null : ce n'est pas le site fictif
 */
export async function assurerSiteDemo(adresses, { port = 4173, portDistant = port + 1, extinction, attente = 8000 } = {}) {
  const vise = adresses.some((a) => {
    try {
      const u = new URL(a);
      return HOTES.includes(u.hostname) && u.port === String(port);
    } catch {
      return false;
    }
  });
  if (!vise) return null;
  const racine = `http://127.0.0.1:${port}/`;
  if (await repond(racine)) return 'déjà';
  const env = { ...process.env, DS_LAB: CLONE, DS_LAB_SITE_PORT: String(port), DS_LAB_SITE_PORT_DISTANT: String(portDistant), ...(extinction ? { DS_LAB_EXTINCTION_S: String(extinction) } : {}) };
  spawn(process.execPath, [join(CLONE, 'fixtures', 'jeu', 'site.mjs')], { detached: true, stdio: 'ignore', env }).unref();
  for (const fin = Date.now() + attente; Date.now() < fin; await new Promise((ok) => setTimeout(ok, 150))) if (await repond(racine)) return 'lancé';
  return 'muet';
}
