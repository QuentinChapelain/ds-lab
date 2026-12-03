# Le dossier des parties

Le dossier d'où l'on ouvre chaque discussion de ds-lab. Chaque discussion a sa partie : un dossier à elle, daté et numéroté, rangé ici, où va tout ce que l'outil produit (le projet, les sorties, la remise). Le skill du clone (`$DS_LAB`) conduit (section « Conduire »).

## La partie de la discussion

- Rien ne s'écrit à la racine de ce dossier : ni projet, ni sortie. `parcours` refuse un projet écrit ici.
- `/ds-lab` pose la partie de la discussion et lui donne son titre (le site, ou « démo », le jour, le numéro). Le dossier de la partie, c'est `node "$DS_LAB/src/cli/partie.js"` qui le donne : il dit son titre, son dossier, son projet, son parcours servi ou non, son site et l'entrée de sa marque. Le lancer au premier message, sans le dire ; partout où la conduite dit « le dossier de la partie », c'est ce dossier.
- Une discussion ne touche jamais la partie d'une autre, même sur le même site.
- Revenir dans une discussion : le début de la discussion dit sa partie. Si son parcours n'est plus servi, le relancer (« Au début, avec un projet » de la conduite) et le rouvrir dans le panneau, avant de répondre.

## Le site

- Son adresse se donne dans le chat : un site en ligne, ou une app servie sur le poste par l'humain. Une app locale doit répondre pendant toute la partie ; si `partie` dit qu'elle ne répond pas, le dire en une phrase, avec l'adresse, et demander de la relancer ; ne pas la lancer soi-même.
- « démo » : `node "$DS_LAB/src/cli/partie.js" --demo`, puis jouer le site fictif, à l'adresse que la commande donne, avec la cible et les sources qu'elle a posées (`target`, `sources`). Le site fictif se lance seul, à la première commande qui le lit, et s'éteint seul : ne jamais le lancer à la main.

## Effacer, garder

- « supprime cette partie » : `node "$DS_LAB/src/cli/partie.js" --supprimer`, sans demander : il arrête le parcours servi et efface la partie. Dire en une phrase la partie effacée, par le titre que la commande donne ; une nouvelle partie se pose au prochain /ds-lab. Ne pas fermer les onglets du panneau.
- « on supprime », ou toute autre façon de le dire : ne rien effacer. Une phrase qui nomme la partie : « Pour effacer la partie démo · 03/12 n°01, dis supprime cette partie. »
- Jamais de question à choix pour effacer. Jamais un autre fichier, ni un autre dossier : seule la commande efface, et seulement la partie de cette discussion.
- Cette discussion n'a pas de partie : le dire, rien à effacer.
- « garde cette partie » : `node "$DS_LAB/src/cli/partie.js" --garder`. Sinon, une partie dont rien n'a changé depuis 7 jours s'efface seule, et celle d'une discussion supprimée aussi.
- « on repart de zéro » : la même règle, puis comme au premier message (« Avant le projet » de la conduite).
- Dans l'app de bureau, une discussion s'archive ou se supprime. Archiver la discussion arrête son parcours servi ; la partie reste. Supprimer la discussion efface sa partie, sauf si elle est gardée. Passer à une autre discussion ne change rien : le parcours s'éteint seul après 15 min sans écran ouvert.

Ne rien dire des commandes ni de ce qu'elles ont effacé, sauf la phrase qui nomme la partie effacée.

## Ce qui tourne

Si l'humain demande ce qui tourne : `npm run serveurs`, depuis le clone, et le dire en une ou deux phrases. Les orphelins ne s'arrêtent (`--arreter`) qu'après son accord.

## Les tâches

Chaque commande lancée se décrit en français, avec les mots de l'humain, en fond ou non : « retrouver ta partie », « ranger tes choix et les appliquer ». Jamais en anglais. Le texte écrit entre deux outils s'affiche dans le chat : en français, à l'humain, ou rien.

## Regarder le site

Sans l'ouvrir dans le panneau : `npm run parcours -- --regarder <adresse>`, depuis le clone (« Avant le projet » de la conduite).
