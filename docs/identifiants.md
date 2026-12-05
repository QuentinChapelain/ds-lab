# Identifiants de règles

Les sorties de l'outil citent des règles par un identifiant court, entre parenthèses : « (R9) », « (M6) ». Cette page dit, pour chaque identifiant affiché, sa règle en une phrase, où elle est codée et où elle s'affiche. Les règles du langage produit sont dans `docs/regles.md` : design system (DS1 à DS17), nommage (NM1 à NM4), composants (CP1 à CP8), documentation (DOC1 à DOC5) ; les décisions (D01 à D57) dans `docs/decisions.md`.

Renommer un identifiant affiché change une sortie : c'est une décision à part, pas un nettoyage.

## Collisions

Un même identifiant désigne plusieurs choses. À lire avant de citer l'un d'eux.

| Identifiant | Sens | Où on le lit |
|---|---|---|
| **R1 à R9** | Règles de la **réduction** (classe d'une ligne) | `revue.html`, `migration.md`, `modifications.json`, `table.json` |
| | Conventions du **rendu de l'audit** (R1 à R18, avec des « bis ») | rapport d'audit (`src/report/differences.js`) |
| **D4** | Convention D4 du **déclaré de l'audit** : mots-clés globaux exclus | rapport d'audit |
| | **D04** de `docs/decisions.md` : règle des pleins | `$description` des jetons écrits par la saisie |
| | Ancienne règle des **conflits de déclarations** | attendus seulement ; le code dit « conflit » en clair |
| **D2, D7** | Conventions du déclaré de l'audit | rapport d'audit |
| | D02, D07 de `docs/decisions.md` (deux chiffres) | documentation |
| **C5** | Cas C5 de `test/candidats.test.js` : le défaut est le pas le plus proche de toute l'échelle | tests, commentaire de `dimensionRow` (`src/reduce/propose.js`), D20 de `docs/decisions.md` |
| | Cas C5 de `test/contraste-modes.test.js` (contrat de la saisie) | tests, `ARCHITECTURE.md`, D31 de `docs/decisions.md` |
| | Ancien renvoi du motif d'égalité, devenu D20 (les sorties ne citent plus C5) | attendus seulement |
| **B1 à B5** | Tests B1 à B5 de `test/bouton-jetons.test.js` : jetons du bouton, contrastes de l'icône | tests, `ARCHITECTURE.md`, D52 |
| | Trous B1 à B13 de la feuille de route (`docs/feuille-de-route.md`) | fiches, feuille de route, `KNOWN_ISSUES.md` |
| **R-1 à R-9** | Identifiant et titre d'une ligne, captures (revue) | commentaires et titres de tests, jamais affichés |

Dans le code, `D2` et `D4` sont aussi des noms de constantes de mise en forme (`{ decimales: 2 }`, `{ decimales: 4 }`), sans lien avec ces règles.

## Réduction et migration (`npm run reduce`)

| Id | Règle | Codée dans | Affichée dans |
|---|---|---|---|
| R1 | L'usage choisit la tranche (texte 11-12, bordure 6-8, fond 1-5, plein 9-10), la proximité choisit le pas | `src/reduce/propose.js` | — |
| R2 | Une ligne auto ou proche qui fait passer une paire sous son seuil devient une décision | `src/reduce/propose.js` | motif : `revue.html`, `migration.md`, `table.json` |
| R3 | Une ligne par valeur × usage | `src/rendered/aggregate.js`, `src/reduce/propose.js` | — |
| R4 | À plus de ΔE 10 de toute la valise : hors table, aucune échelle | `src/reduce/propose.js` | motif et section hors table : `revue.html`, `migration.md`, `modifications.json`, `table.json` |
| R5 | Une décision sans réponse, ou une ligne hors table, n'est pas appliquée | `src/reduce/propose.js`, `src/report/review.js` | `revue.html`, `migration.md` |
| R6 | Les éléments tiers sont exclus de la simulation | `src/browser/simulate.js` | — |
| R7 | Espacement négatif, au-delà de 64 px ou marge auto : hors table, mise en page ; un rayon d'au moins la moitié du plus petit côté est une pilule | `src/reduce/propose.js`, `src/rendered/aggregate.js` | motif : `revue.html`, `migration.md`, `modifications.json`, `table.json` |
| R8 | Fond plus sombre que le pas 10 le plus sombre de la valise : hors table ; un texte posé dessus est une décision | `src/reduce/propose.js` | motif : `revue.html`, `migration.md`, `modifications.json`, `table.json` |
| R9 | Correction : la paire la plus défavorable échoue avant et passe après ; appliquée par défaut, annulable | `src/reduce/propose.js` | `revue.html`, `migration.md`, `table.json` |
| D20 | À égale distance de deux pas, l'outil ne tranche pas : au designer de choisir (décision de `docs/decisions.md`) | `src/reduce/propose.js` | motif : `migration.md`, `table.json` |
| J1 | Un candidat qui échoue au contraste n'est jamais le défaut, et la revue ne le propose pas ; `table.json` et `migration.md` le gardent, avec sa raison (D85) | `src/reduce/propose.js`, `src/report/review.js` | motif : `revue.html`, `migration.md`, `table.json` |
| M1 | Un emplacement de marque gris (chroma OKLCH < 0,02) rejoint neutre | `src/brand/brand.js` | `migration.md` (marque déclarée) |
| M3 | La valeur d'un emplacement de marque, ou d'une variante, va sur l'échelle de cet emplacement ; l'usage choisit le pas | `src/brand/brand.js`, `src/reduce/propose.js` | `migration.md` (marque déclarée) |
| M4 | Les échelles de statut sont réservées aux vrais états (aria-invalid, role="alert", message relié) ; sinon, c'est une décision | `src/reduce/propose.js` | motif : `revue.html`, `table.json` |
| M5 | Une correction de couleur de marque à plus de ΔE 10 devient une décision | `src/reduce/propose.js` | motif : `revue.html`, `table.json` |
| M6 | Une décision propose aussi le pas proche, avec le fond de la paire en échec déplacé | `src/reduce/propose.js`, `src/report/consigne.js` | consigne de `migration.md` |
| M7 | Quand le back-office et la feuille du client se contredisent, c'est signalé et la cible tranche | `src/brand/brand.js`, `src/report/migration.js` | `migration.md` |
| M8 | Avec les couleurs de la marque (`--brand-colors`), une couleur qui n'a la teinte d'aucune échelle de la marque (primaire, accent) va, à toute distance, sur l'échelle de la palette qui a sa teinte (le rouge de l'erreur, le vert du succès), et au neutre si aucune ne l'a (D76, D85) | `src/reduce/propose.js`, `src/tokens/cible.js` | motif : `revue.html`, `table.json` |

Les règles M0 à M7 ne s'affichent qu'avec une marque déclarée (bloc `brand` de la cible) ; M8, qu'avec les couleurs de la marque (`--brand-colors`). Définitions d'origine : R1 à R9 dans l'en-tête de `src/reduce/propose.js`, `fixtures/marque-demo/expected-desordre-valise.json` et `fixtures/marque-demo/expected-pieges.json` ; M0 à M7 (il n'y a pas de M2) dans `fixtures/marque-demo/expected-marque.json`.

Dans le seul script de `revue.html`, des commentaires citent P3, C7, C10, C12, J1 et J7 ; ce sont des sorties, mais pas des textes lus par le designer.

## Audit (`npm run audit`)

Le rapport d'audit compare l'outil au script v1 et cite ses conventions.

| Id | Règle | Codée dans | Affichée dans |
|---|---|---|---|
| D2 | Une occurrence est un composant de valeur tel qu'écrit : les raccourcis ne sont pas développés | `src/declared/analyze.js` | rapport d'audit |
| D4 | Les mots-clés globaux (inherit, initial, unset, revert, revert-layer) sont exclus de toutes les familles | `src/lib/values.js` | rapport d'audit |
| D7 | Couleurs : toutes les déclarations, propriétés personnalisées comprises ; transparent est exclu | `src/lib/values.js`, `src/declared/analyze.js` | rapport d'audit |
| R1 bis | Les éléments à opacity 0, ou sous un ancêtre à opacity 0, sont écartés du rendu | `src/browser/rendered.js` | rapport d'audit |
| R3 bis | La valeur d'un champ, et le texte indicatif d'un champ vide, sont du texte | `src/browser/rendered.js` | rapport d'audit |
| R5 bis, R6 bis | Couleurs rendues : chaque couleur de bordure distincte, contour, ombres, soulignement, dégradés, fill et stroke | `src/browser/rendered.js` | rapport d'audit |
| R15 | Survol, focus et actif forcés sur un échantillon, rapportés à part | `src/browser/states.js` | rapport d'audit |
| R17 | Les composants tiers du fichier de sources sont écartés du rendu | `src/browser/rendered.js` | rapport d'audit |

Définitions d'origine : D1 à D15 et R1 à R14 dans `fixtures/marque-demo/expected.json` ; R1 bis à R18 dans `fixtures/marque-demo/expected-cas-limites.json`.

## Jetons et valise

| Id | Règle | Codée dans | Affichée dans |
|---|---|---|---|
| DS1, DS6 | Règles du design system (`docs/regles.md`) | `src/tokens/pleins.js`, `src/tokens/resolver.js` | `$description` des jetons écrits par la saisie |
| DF1 à DF7, CS1 à CS5 | Défauts et consignes détachés d'une règle (`docs/regles.md`, D65) | `src/tokens/resolver.js` (DF2) | `$description` du modificateur de largeur des resolvers, descriptions de la table du thème (DF1) |
| D04, D05 | Décisions (`docs/decisions.md`) | `src/tokens/pleins.js`, `src/tokens/saisie.js`, `src/report/calibrage.js` | `$description` des jetons écrits par la saisie ; D04 aussi dans la page de calibrage |
| G5 | La valise n'est écrite que si elle passe tous ses contrôles (checkValise) | `src/valise/generate.js` | message d'erreur de la génération |

## Identifiants des commentaires et des tests

Les autres identifiants ne sortent pas de l'outil ; ils nomment des cas de test et relient un commentaire au test qui le vérifie. Chacun est défini dans l'en-tête de son fichier de test ou dans l'attendu de ses fixtures :

| Famille | Sujet | Défini dans |
|---|---|---|
| A1 à A7 | Règle des initiales de `DsAvatar`, jetons, contrastes et variables `ds-` de `DsAvatar` et `DsTag` dans les dix thèmes ; A5 et A6, fonds teintés, emplacements, valeurs et rapports (D59) ; A7, fond de `DsAvatar` (D63) | `test/avatar-etiquette.test.js` |
| AD1 à AD6 | Adresse stable des couches communes : écriture, lecture dans les quatre contextes, marque copiée hors du dépôt, pannes, ancien `$ref` relatif, feuille CSS (D66) | `test/adresse-commune.test.js` |
| AF1 à AF5 | App fictive du banc d'essai : versions de l'atelier, ni `Ds…` ni annuaire ni ds-lab, les dix membres en tête et les champs du brief, entrées des trois marques, 295 membres rejouables (D67, D68) | `test/app-fictive.test.js` |
| B1 à B5 | Jetons du bouton dans les dix thèmes, contrastes de l'icône du bouton à icône | `test/bouton-jetons.test.js` |
| BN1 à BN8 | Banc d'essai : exercice demandé, passage du bras A posé (copie cachée et sans historique, app de départ, skill, réglages, briefs), passage du bras B (hook, carnet), deux poses identiques, `verifier` depuis la copie (D67), passage d'Inventorier posé et relevé (D69), réglages sans chemin hors du passage (D70), `TMPDIR` du passage et consigne du terminal (D71) | `test/banc.test.js`, BN2 dans `test/relecteur.test.js` |
| CB1 à CB4 | Cible prise dans la marque : couleurs, dimensions, jetons, option `--brand-colors`, M8 : la teinte de l'erreur va sur son échelle, une teinte absente de la palette au neutre (D76, D85) | `test/cible-marque.test.js` |
| C1 à C13 | Fenêtre des candidats, grisé des marges, bilan par usage | `test/candidats.test.js`, `test/e2e-candidats-revue.test.js`, `fixtures/marque-demo/expected-candidats.json` |
| CR1, CR2 | Crochet de la description d'une commande : les descriptions anglaises d'une partie refusées, les mêmes en français jamais (D87) | `test/description-crochet.test.js` |
| CM1 à CM4 | Cible prise dans la marque, sur les pages en désordre : aucune ligne non arrivée, nuances proposées toutes dans la cible, troisième couleur au neutre, terracottas sur le rouge avec le sable en accent, revue sans `error-` ni `neutre-` (D76, D85) | `test/e2e-cible-marque.test.js` (CM1, CM3), `test/e2e-cible-marque-autres-marques.test.js` (CM2, CM4) |
| CN1 | Carnet : ligne datée par la commande, cellules échappées, choix ou réponse, carnet cherché dans les parents, pannes (D71) | `test/relecteur.test.js` |
| EC1 à EC33 | Écrans du parcours ; EC33, une page d'un autre hôte jouée avec les sources du site fictif : le chat le dit (D107) ; EC28 à EC32, la remise dit vrai (D106) : contrôle pas passé, ni « posés », ni « tu as vérifié », ni le calcul seul en tête, ni « pages vérifiées » au guide ; les sorties du site fictif sans choix orphelin ; EC24 à EC27, l'écran dit vrai (D105) : un contrôle qui n'est pas passé ne produit jamais « vérifiées », la remise dit les couleurs en trois chiffres, la décision qui reste et le choix orphelin sont nommés, aucun fait d'un autre moment ; EC22, les composants à la marque (D101) ; EC23, la mesure arrêtée (D104) ; et : le lancement, l'écran des pages (un site, plusieurs, refus à côté du champ), retirer, ajouter après vérification, valider, la mesure en cours (D78), la commande avant le projet, les formulaires (D77) ; les pages par le chat : `--ajouter-page`, `--retirer-page` et leurs refus (D89) ; chaque passage par le chat, `--passer`, `--revenir`, ni barre ni bouton de passage sur aucun écran (D92) ; le départ, « Où j'en suis » de la mesure et de l'écriture des tokens, le fichier d'avancement (D93) ; le site regardé sans le montrer, `--regarder` (D91) ; la dette, ses valeurs et ses composants en lignes, une note chacune, le total en parts (D79, D94) ; la marque lue par la règle, montrée, confirmée ou refusée (D80), modifiée (D81), en lignes, le ruban et son pas marqué, Diapason sans lien avant les fondations (D96) ; l'écriture des jetons, les fondations calculées pour la marque du projet, « Comparer mon site » (D83), en lignes, sans cartes ni encarts (D97) ; l'avant et après, ses onglets, sa bascule, la légende qui la suit, le total, « Ce qui change » en lignes (D98), « Valider le rendu », « Revenir sur une décision » (D86) ; la remise, « À installer », le message copié, la page en direct (D87) ; le fil, ses trois états et ses liens, l'écran fait revu en lecture seule, l'envoi refusé (D88) | `test/parcours-ecrans.test.js` |
| E1 à E12 | Gardes des enveloppes (bouton, champ de texte, carte, bouton à icône, avatar, étiquette), découpage d'un composant `.vue` | `test/enveloppe-bouton.test.js` |
| EX1 à EX10 | Points de départ des exercices du banc : fichiers qui diffèrent d'un départ à l'autre, `verifier` à 0, composants et fiches copiés, aplat et exceptions du gabarit égaux aux jetons, pages dans le gabarit (D68), départ, brief et liste de référence d'Inventorier (D69) | `test/exercices.test.js` |
| G0 à G8 | Générateur de valise | `src/valise/generate.js`, `test/valise-generate.test.js`, `test/gris-neutre.test.js` |
| H1 à H4 | Jetons du champ de texte et de la carte dans les dix thèmes | `test/champ-carte-jetons.test.js` |
| I1 à I7 | Rattacher les valeurs inchangées à leur jeton | `test/e2e-migration.test.js`, `test/e2e-migration-decisions.test.js` (I3) |
| J1 à J9 | Captures, contraste des candidats, texte sur plein et sur image, panneau de la revue | `test/candidats-contraste.test.js`, `test/captures-hors-page.test.js`, `test/texte-sur-plein-candidats.test.js`, `test/revue-apercu.test.js`, `test/fond-sous-image.test.js` |
| JE1 à JE4 | Dossier de jeu : posé, remis à son départ, refusé (D75) ; le crochet de la description dans ses réglages (D87) ; JE4, un projet écrit pour une autre adresse que son site fictif est refusé dès qu'il est lu (D107) | `test/jeu.test.js` |
| K1 à K6 | Cartes « Texte sur plein » | `test/cartes-plein.test.js`, `test/cartes-plein-lignes-certaines.test.js` |
| L1 à L4 | Modules : aucune pièce de Vuetify (CP9), style de mise en page seulement (CP10), passage par la fabrique, refus de `MemberCard` et de `MemberList` mot pour mot (D61) | `test/modules.test.js` |
| MQ1 à MQ3 | Dossier des marques des trois contrôles (`--marques`) : un bloc par marque, les deux options ensemble, dossier vide ou absent (D66) | `test/dossier-des-marques.test.js` |
| P1 à P4 | Proximité des marges | `fixtures/marque-demo/expected-proximite.json` |
| CJ1 à CJ6 | Composants justes (D109) : l'affichage de chaque pièce et son motif (vue, à confirmer, non affichée, écartée, fondue) ; le constat ne compte que les vues et les à confirmer, liste les autres à part, la dette les dit ; un relevé d'avant se refait sans rien écarter ; CJ4 à CJ6, une structure par groupe, une seule table des noms du métier en anglais à l'écran, l'image d'un lien coupé limitée à ses lignes | `test/composants-justes.test.js` |
| CL1 à CL21 | L'IA classe, l'humain corrige (D110), sur la page de gestion du site fictif et un classement écrit à la main : le conteneur et les voisins d'un bouton ou d'un lien ; le classement appliqué, « proposé par l'IA » et son motif à la dette, la règle pour le reste, ce qui n'est pas reconnu, les groupes que personne n'a regardés, les totaux inchangés ; la correction de l'humain gagne, l'IA écartée sur elle ; un fichier mal formé refusé ; sans classement, rien ne change à l'écran ; CL6 à CL10, la ligne d'un composant empilée, les noms de toutes les pièces d'un groupe, aucune version sans image, qui a classé dans le constat, un motif de plus de 100 caractères refusé ; CL11 à CL14, la dette dit les groupes pas encore classés et se recharge seule 5 minutes au plus ; CL15 à CL21, une rangée par version, une image par apparence (4 au plus), les noms des pièces en texte (6 au plus), les pièces de toutes les pages dites non comptées, une pièce claire visible, une même échelle, une capture par pièce gardée à la mesure | `test/classement.test.js` |
| FT1 à FT3 | Le fond touché (D109) : chaque texte jugé sur le fond qu'il touche, une carte posée sans être le parent, un aplat que rien ne touche, un texte sur dégradé ou image non mesurable, un voile composé, ce qui couvre un texte n'est pas son fond ; la revue ne juge aucun texte sur un aplat qu'il ne touche pas ; l'avant et après lit la copie | `test/fond-touche.test.js` |
| FG1 à FG5 | Pages figées (D109) : figer puis lire la copie le site éteint, la même page et les mêmes lignes de relevé ; l'horloge part de la date de la copie et avance ; une page absente arrête, une demande absente est refusée et comptée, une lecture directe vient de la copie ; ni cookie ni en-tête d'identité, rien de suivi par git ; le parcours fige d'abord, puis chaque commande prend `--copie` | `test/copie-des-pages.test.js` |
| PA1 à PA17 | Dossier des parties (D108) : posé une fois sans rien effacer, ses réglages et ses crochets, son endroit par défaut ; une seule entrée, la démo ; le nom d'une partie ; deux discussions sur le même site, chacune sa partie, et le retour dans la première ; la fin d'une discussion arrête son parcours servi, et seulement le sien ; effacer ; « garde cette partie » et le ménage des 7 jours ; PA8 à PA16 : le titre de la discussion, « supprime cette partie », le refus D107 sans commande, ce que dit le lancement, la discussion supprimée, l'extinction seule, la liste de ce qui tourne, le vieux code, le site fictif à la demande ; PA17, archiver ou supprimer, jamais « fermer » | `test/parties.test.js` |
| PC1 à PC19 | Parcours : projet, état, accord et mots, page, commande, serveur (D72) ; choix reportés, fichier voisin, compte des décisions, main de la pose (D73) ; PC10 à PC12 (dialogue) retirés, jamais repris ; faits du moment, ce qui n'est pas arrivé et temps écoulé (D74), port libre (D75) | `test/parcours.test.js` |
| PG1 à PG5 | La page du parcours dans Chromium, à 640 px, le système en clair et en sombre, la page en sombre seul (D72, D88) ; le lancement, l'écran des pages, la dette, la marque et les fondations, la barre au bas de la fenêtre, les vignettes et les captures chargées, les planches servies (D77, D79, D80, D83) ; l'avant et après, sa bascule et ses onglets sans script (D86) ; la page en direct, ses feuilles, ses images et ses liens (D87) | `test/parcours-page.test.js` |
| R-1 à R-9 | Identifiant et titre d'une ligne, captures par version | `test/e2e-identifiants.test.js`, `test/e2e-versions.test.js` |
| RG1 à RG8 | Règles hors composant des rôles d'office, une ligne chacune, avec leurs seuils proposés : titre, texte courant par sa taille, libellé, texte d'appoint, texte sans teinte sur fond clair, texte clair sur fond foncé, aplat sans teinte, bordure sans teinte (D112) ; elles sortent dans `roles.json` (`regle`) | `tokens/commun/roles-hors-composant.json`, `src/roles/roles.js` |
| RL1 à RL12 | Relecteur : marque cassée relue, `.vue` propre ou en dur, autre fichier, pose fusionnée, sans effet relancée, pose d'avant remplacée, sans `DS_LAB` ou entrée illisible, page intouchée tue (D67), écriture par le shell, fin du tour et sa seule relance, mémoire hors du dépôt et par session, repli sur le fichier de l'outil, deux appels lancés ensemble, sans entrée, racine du projet, panne au journal (D71) | `test/relecteur.test.js` |
| RO1 à RO7 | Rôles d'office : la chose, la table, les règles, les quatre sources et les cinq choix, le gabarit, ce qui change l'aspect, ce qui sort (D112) | `test/roles-d-office.test.js` |
| RP1 à RP8 | Revue par rôle : l'écran lu dans roles.json, le gabarit d'abord et une fois, les décisions gardées et retrouvées, « Déjà attribué » et la chose reprise, « Tout accepter (n) », « Plus tard », la liste des rôles, la fin de page (D113) | `test/revue-par-role.test.js` |
| RP9 à RP13 | Revue par rôle, reprises : la marque d'abord, une chose à la fois et « Annuler », l'avancement en un compte, la hiérarchie des gestes, « Accepter les n propositions » (D114) | `test/revue-par-role.test.js` |
| RP14 à RP18 | Revue par rôle, chaque rôle par sa couleur : pastille, contraste et phrase, le tri par sens, l'aperçu repeint Avant et Après, l'effet en mots, le texte qui suit son fond (D115) | `test/revue-par-role.test.js` |
| RP19 à RP21 | Revue par rôle, noms et raisons : deux choses d'une étape jamais du même nom, la raison qui dit ce que le choix change, la fenêtre de consentement laissée de côté (D116) | `test/revue-par-role.test.js` |
| RV1 à RV14 | Relevé d'un passage du banc : composants, pièces de Vuetify, gabarit, signaux de ce que le brief remet à plus tard, commande entière (D68), inventaire face à sa liste, ce que la session a lu, mode libre marqué (D69), catalogue à part des pièces créées, traces (session du brief, écritures, `/tmp`, carnet, relecteur, charge), commande entière du bras B et son code de sortie, appels du carnet par appel du shell, pannes du relecteur, notification de tâche de fond, `>` entre guillemets (D71) | `test/releve.test.js` |
| S1 à S4 | Modifications et `npm run apply` | `test/e2e-apply.test.js` |
| SK1 à SK11 | Textes du skill : fraîcheur, règles et défauts avec leur contrôle dans le dépôt de l'équipe, comptes, consignes et techniques, `SKILL.md`, retrait des choix de ds-lab, phrase de priorité, commande qui lit `DS_LAB` (D66, D67, D70) ; section « Conduire » (D72), la voix sans rien à réciter, Node (D73, D74) ; la fiche de contexte et son lancement (D74) ; le panneau, la marque lue sur le site, la remise, aucune question proposée (D75, D87) | `test/skill.test.js` |
| T0 à T5 | Rôles de couleur, paires, planche | `test/roles-statuts.test.js`, `test/roles-semantique.test.js`, `test/roles-paires.test.js`, `test/roles-planche.test.js` |
| U1 à U14 | Fiches des composants et des modules : en-tête et blocs générés, refus, anatomie, contrastes, marques, parties écrites, exemple, index et glossaire, mots refusés et plafond, table des noms ; U14, fiches des modules (D56, D57, D61) | `test/fiches.test.js` |
| VR1 à VR11 | `verifier` dans un dépôt fictif : tout passe, paire cassée en sombre, échelle redéfinie, valeur en dur, pannes, « À faire » de chaque bloc, dossier de lancement, copie du skill, pas d'échelle cassé en un bloc, style par fichier, bilan et forme des messages (D66, D67) | `test/verifier.test.js` |
| W1 à W9 | Fabrique commune des enveloppes et menus ; W9, CP1 : un composant sans événement refuse les attributs `on…` | `test/fabrique-enveloppes.test.js` |
| Y1 à Y3 | Parts de la CI : chaque fichier de test dans une part et une seule, aucun fichier absent, matrice de la CI et liste d'accord (D58) | `test/parts-de-la-ci.test.js` |

Ces identifiants de cas se répètent d'un fichier de test à l'autre avec un autre sens : G1 à G7 (`test/police-garde-fous.test.js` et `test/valise-generate.test.js`), C1 à C5 (`test/contraste-modes.test.js` et `test/candidats.test.js`), S1 à S7 (`test/saisie.test.js` et `test/e2e-apply.test.js`), J1 et J2 (`test/reduce-jetons.test.js` et la famille J), R1 à R5 (`test/resolver.test.js` et les règles R) ; E1, P1 et L1 désignent chacun des cas différents dans plusieurs fichiers. Un identifiant de cas n'a de sens que dans son fichier.
