# Le dossier des parties

Le dossier d'où l'on ouvre chaque discussion de ds-lab. Chaque discussion a sa partie : un dossier à elle, daté et numéroté, rangé ici, où va tout ce que l'outil produit (le projet, les sorties, la remise). Le skill du clone (`$DS_LAB`) conduit (section « Conduire »).

## La partie de la discussion

- Rien ne s'écrit à la racine de ce dossier : ni projet, ni sortie. `parcours` refuse un projet écrit ici.
- Le dossier de la partie, c'est `node "$DS_LAB/src/cli/partie.js"` qui le donne : il retrouve la partie de cette discussion, ou la pose, et dit son dossier, son projet et si son parcours est servi. Le lancer au premier message, sans le dire ; partout où la conduite dit « le dossier de la partie », c'est ce dossier.
- Une discussion ne touche jamais la partie d'une autre, même sur le même site.
- Revenir dans une discussion : le début de la discussion dit sa partie. Si son parcours n'est plus servi, le relancer (« Au début, avec un projet » de la conduite) et le rouvrir dans le panneau, avant de répondre.

## Le site

- Son adresse se donne dans le chat : un site en ligne, ou une app servie sur le poste par l'humain. Une app locale doit répondre pendant toute la partie ; si elle ne répond pas, le dire en une phrase, avec l'adresse, et demander de la relancer ; ne pas la lancer soi-même.
- « démo » : `node "$DS_LAB/src/cli/partie.js" --demo`, puis jouer le site fictif, à l'adresse que la commande donne, avec la cible et les sources qu'elle a posées (`target`, `sources`). Avant toute commande qui le lit, et avant de le regarder, s'il ne répond pas, le lancer en tâche de fond : `node "$DS_LAB/fixtures/jeu/site.mjs"`.

## Finir

- « on supprime » : `node "$DS_LAB/src/cli/partie.js" --supprimer`, sans demander : il arrête le parcours servi et efface la partie. Ne pas fermer les onglets du panneau. Dire en une phrase que la partie est effacée ; une nouvelle partie se pose au prochain /ds-lab.
- « garde cette partie » : `node "$DS_LAB/src/cli/partie.js" --garder`. Sinon, une partie dont rien n'a changé depuis 7 jours s'efface seule.
- « on repart de zéro » : « on supprime », puis comme au premier message (« Avant le projet » de la conduite).
- Fermer la discussion arrête son parcours servi.

Ne rien dire des commandes ni de ce qu'elles ont effacé.

## Les tâches

Chaque commande lancée se décrit en français, avec les mots de l'humain, en fond ou non : « retrouver ta partie », « servir le site de démo », « ranger tes choix et les appliquer ». Jamais en anglais. Le texte écrit entre deux outils s'affiche dans le chat : en français, à l'humain, ou rien.

## Regarder le site

Sans l'ouvrir dans le panneau : `npm run parcours -- --regarder <adresse>`, depuis le clone (« Avant le projet » de la conduite).
