# Correctifs de l'audit d'ergonomie du 2026-11-14 — lots 0 à 7

**État** : terminé. Lots 0 et 1 livrés le 2026-11-15, lots 2 et 3 le 2026-11-16, lots 4 à 7 le 2026-11-17 ; deux
vérifications restent à faire à la main. Le détail de chaque correctif et de ses tests est dans l'historique git de ce
fichier.

Source : le [rapport d'audit du 2026-11-14](../audits/2026-11-14.md), premier audit d'ergonomie et d'accessibilité du
front : 63 constats `U-` (7 hauts, 37 moyens, 19 bas). L'état de chaque constat est dans
[`suivi.md`](../audits/suivi.md). Ce document garde les décisions, les règles qui en sont sorties et ce qui reste ouvert.

## Décisions du mainteneur

Prises le 2026-11-15.

| N° | Sujet | Décision | Lot |
| --- | --- | --- | --- |
| 1 | Suivi et audits suivants | Le préfixe `U-` et la dimension « ergonomie » restent dans le suivi. Une checklist `ergonomie` pour `/audit` attend la fin de l'essai des skills ([`idées.md`](../idées.md)) | aucun |
| 2 | Accessibilité dans Vitest | **axe-core**, en développement seulement (MPL-2.0, rien d'embarqué). Ses règles de mise en page sont coupées : jsdom ne calcule ni contraste ni taille | 0, puis tous |
| 3 | Mise en page dans un navigateur | **Playwright**, bien documenté ([tests.md](../tests.md) § 1), à 375, 768 et 1 280 px. Les autres niveaux de tests ne voient pas ces défauts | 0, 2 |
| 4 | Taille des cibles | **44 px sur écran tactile**, tablettes en paysage comprises (WCAG 2.5.5, guides d'Apple et de Google) ; **24 px au moins** à la souris (WCAG 2.5.8) | 2 |
| 5 | Bordure des champs (U-014) | **Contraste de 3:1** : `#838c82` en clair, `#61747f` en sombre. Validée le 2026-11-16 sur captures avant et après | 2 |
| 6 | Actions rapides qui détruisent | **Confirmation avant l'action**, pas d'annulation dans le message de succès | 2, 5, 6 |
| 7 | Recherche d'ajout sans résultat | **Plus tard** : « Chercher dans tous les types » et « Créer cet item » sont notés dans [`idées.md`](../idées.md). Le dialogue affiche le message seul | aucun |

Deux autres décisions du même jour :

- **L'ajout d'un item à une collection se fait en plusieurs étapes**, pour des dialogues plus clairs (lot 3).
- **L'accessibilité des sources externes attend leur ouverture aux membres**, car seuls les contributeurs les emploient.
  Ces cinq constats (U-007, U-060 à U-063) sont corrigés le 2026-12-24 par le lot 8 de la [version 1.0](version-1.md).

À la validation des captures (2026-11-16), le mainteneur demande aussi que les boutons collés à un champ (scanner, loupe)
prennent la bordure du champ au lieu de l'ombre des autres boutons.

## Règles générales

Elles valent pour toute nouvelle page.

**Choisir et agir**

- Une ligne d'`ElTable` ne reçoit pas le focus. Une ligne cliquable porte un lien ; un choix parmi des résultats se fait
  par boutons radio natifs (garde G9).
- Une liste vide renvoyée par l'API est `[]`, jamais `null` : le front la parcourt sans précaution.
- Une vue paginée montre sa pagination (G11) : sans elle, la suite de la liste reste invisible.
- Une seule action d'administration tourne à la fois, et rien ne s'enregistre pendant l'envoi d'une image.
- Une action rapide qui détruit se confirme (décision 6) : écarter une recommandation, bloquer par nom, révoquer un lien d'ami,
  supprimer une image ou un champ, refuser une proposition, donner un rôle de modérateur ou d'administrateur, retirer
  celui d'administrateur, clore un prêt. De membre à contributeur et retour, aucune question n'est posée.
- Un dialogue de saisie demande confirmation avant de perdre ce qui est saisi (`useCloseGuard`). Un lien montré une seule
  fois la demande tant qu'il n'est pas copié.

**Formulaires**

- Une erreur se dit sous le champ, en toutes lettres, reliée au champ, et le focus va au premier champ en erreur. Un
  message éphémère ou une couleur seule ne suffisent pas.
- Un champ vide se montre vide : un curseur sans valeur affiche « — », pas son minimum.
- Une date s'enregistre à la sortie du champ ou à Entrée : au clavier, chaque frappe donne une date intermédiaire.
- Un envoi d'image en échec se reprend avec l'image déjà recadrée.

**Mise en page**

- Rien ne finit sous un élément fixe (bouton flottant, barres du mobile), y compris la cible qui reçoit le focus.
- Aucun texte sous 11 px (G12). Un titre long passe à la ligne au lieu d'être tronqué.
- Champs, sélecteurs et boutons d'une même rangée ont la même hauteur (retour du mainteneur du 2026-11-18). Element Plus
  fixe en dur celle du sélecteur : `main.css` la ramène à celle des champs.
- Les couleurs des jetons atteignent 4,5:1 pour un texte et 3:1 pour un graphique ou un contour (G10).

**Focus, annonces et navigation**

- Chaque page a son titre et reçoit le focus sur son contenu, sauf quand seule la requête de l'URL change.
- Un chargement en échec affiche `LoadError` et « Réessayer ». Il ne se confond ni avec une liste vide ni avec
  « introuvable ».
- Une annonce passe par une région permanente (`useAnnounce`) : une région insérée avec son contenu n'est pas lue.
- Après une action qui retire un élément, le focus va à celui qui prend sa place.
- L'état d'une page (recherche, tri, onglet, page) vit dans l'URL (`useQueryState`), pour que le retour arrière le retrouve.
  Les codes du scanner restent dans `sessionStorage`, effacés à la déconnexion : un autre compte peut ouvrir l'onglet.
- Un nom accessible commence par le texte visible et nomme son objet (« Installer : Livres »). Le sens d'une relation, un
  retard, un graphique ou un graphe se lisent aussi en mots.
- Les animations suivent le réglage « réduire les animations ».

**Ce qu'Element Plus ne fait pas**, et que l'application prend en charge

- `ElPopover` ne place ni ne retient le focus : le panneau des notifications le gère lui-même.
- `ElSelect` et `ElInputNumber` gardent les attributs ARIA sur leur conteneur : la directive `v-control-aria` les pose sur
  le champ intérieur.
- Les petites variantes des composants restent sous 44 px au toucher : un bloc de `main.css` les agrandit.

## Lots

| Lot | Contenu | Constats |
| --- | --- | --- |
| 0 — Filet | Gardes G9 à G11, axe-core dans les tests de montage, contrôles Playwright sur une pile jetable, pour ne rien toucher de la base ni des conteneurs du développeur. | aucun, prépare les autres |
| 1 — Parcours bloqués et pertes de données | Les constats hauts d'abord : listes tronquées, recherche vide qui casse le dialogue, notifications hors du clavier, saisies perdues. U-004 est corrigé avant le lot 0, car il casse deux parcours en service. | U-001, U-002, U-004 à U-006, U-017, U-020, U-021, U-038, U-039 |
| 2 — Tactile, mise en page et contrastes | Cibles de 44 px au toucher, contrastes, en-tête public, colonne d'actions fixe, onglets à la ligne, déconnexion à part. | U-008 à U-015, U-043 à U-045, U-059, U-064 |
| 3 — Ajout à une collection | Un dialogue en étapes (Trouver, Exemplaires, Détails), utilisable au clavier. L'étape Détails disparaît quand il n'y a rien à y saisir. | U-003, U-046 en partie |
| 4 — Focus, annonces et erreurs de chargement | Les briques communes que les lots suivants emploient : titre et focus de page, `LoadError`, région d'annonce ; visionneuse, modération et graphe. | U-026 à U-028, U-031 à U-033, U-056 |
| 5 — Formulaires et images | Erreurs reliées aux champs, reprise d'un envoi, fermetures confirmées, recadrage par boutons, aide des champs JSON, pavé numérique des codes. | U-016, U-018, U-019, U-022, U-024, U-025, U-042, U-049, U-053, U-054 |
| 6 — Confirmations et état dans l'URL | La décision 6 appliquée partout, l'état des pages dans l'URL, la liste du scanner gardée. | U-023, U-029, U-030, U-040, U-041, U-051, U-052 |
| 7 — Sémantique et finitions | Noms accessibles, niveaux de titres, page active, résumé et tableau des graphiques, animations réduites, couleur de la barre du navigateur. | U-034 à U-037, U-046 à U-048, U-050, U-055, U-057, U-058 |

Les retours du 2026-11-18 sur la hauteur des rangées font entrer le catalogue dans les contrôles Playwright. Ils y
trouvent U-065 et U-066, corrigés le même jour.

## Constats sans test automatique

Deux vérifications **restent à faire**, faute de simulateur iOS et de Firefox ou Safari sur le poste :

- la zone de sécurité de l'iPhone (U-002, U-043) ;
- la saisie d'une date au clavier dans Firefox et Safari (U-021).

Deux autres sont faites à la main : les animations réduites (U-057), dans Chromium en émulant le réglage, et le rendu de
la bordure des champs (U-014), sur captures.

## Hors de ces lots

- **Lecteurs d'écran réels** : un passage de NVDA, VoiceOver et TalkBack sur les parcours principaux (connexion, ajout à
  une collection, fiche, prêt) avant l'ouverture publique. L'audit déduit les annonces des rôles et des attributs.
- **Couleurs `success`, `warning` et `info` d'Element Plus** : G10 ne les mesure pas, à y ajouter si elles servent à du
  texte.
- **Dans [`idées.md`](../idées.md)** : la checklist « ergonomie » de `/audit` et les sorties d'une recherche d'ajout sans
  résultat (décisions 1 et 7).
