# Correctifs de l'audit d'ergonomie du 2026-11-14 — lots 0 à 7

Branche `correctifs-ux-2026-11`, ouverte depuis `main` le 2026-11-15 ; son premier commit pose le rapport et ce plan.
U-004 corrigé, lots 0 et 1 livrés le 2026-11-15, lots 2 et 3 le 2026-11-16, lots 4 à 7 le 2026-11-17. Les décisions du mainteneur sont prises (2026-11-15, ci-dessous) ; les
lots les appliquent.

Source : le [rapport d'audit du 2026-11-14](../audits/2026-11-14.md), premier audit d'ergonomie et d'accessibilité du
front. Il compte 63 constats `U-` (7 hauts, 37 moyens, 19 bas), dont 5 reportés (sources externes). Le rapport dit ce
qui ne va pas ; ce document dit dans quel ordre on le corrige, quel correctif est retenu et **quel test empêche chaque
défaut de revenir**, selon la [politique de tests](../tests.md). Tout se passe dans `web/`, sauf U-004 : le serveur y
rejoint le contrat de l'API (une liste vide est `[]`, pas `null`), sans changer `api/openapi.yaml`. Aucun lot ne touche
la base ni les paquets de domaine.

## Décisions du mainteneur

### Prises le 2026-11-15

- **Sources externes** : peu employées (contributeurs), leur accessibilité sera reprise à leur ouverture aux membres.
  U-007 et U-060 à U-063 restent ouverts, hors des lots (corrigés le 2026-12-24, lot 8 de la version 1.0).
- **Ajout d'un item à une collection** : parcours à revoir en plusieurs étapes, pour des dialogues plus clairs et
  utilisables (lot 3).
- Constats vus dans l'application : U-001, U-002, U-004 (captures : dialogue disparu, fond assombri), U-005, U-006.

| N° | Sujet | Décision | Lot |
| --- | --- | --- | --- |
| 1 | Suivi et audits suivants | Le préfixe `U-` et la dimension « ergonomie » restent dans [`suivi.md`](../audits/suivi.md). Une checklist `ergonomie` pour `/audit` attend la fin de l'essai des skills : piste notée dans [`idées.md`](../idées.md) | aucun |
| 2 | Contrôle d'accessibilité dans Vitest | **Retenu** : `axe-core` en dépendance de développement (licence MPL-2.0, rien d'embarqué), assistant `expectAccessible(wrapper)` appelé par les tests des composants touchés. Les règles de mise en page sont désactivées : jsdom ne calcule ni contraste ni taille | 0, puis tous |
| 3 | Tests de mise en page dans un navigateur | **Retenu** : Playwright (Apache-2.0, développement), **bien documenté** (§ « Documentation » du lot 0). Quelques pages du seed à 375, 768 et 1 280 px : aucun défilement horizontal, cibles à la taille de la décision 4, rien sous le bouton flottant ni sous la barre d'onglets. [tests.md](../tests.md) § 8 remettait ces tests à l'ouverture publique ; cet audit montre des défauts que les trois niveaux actuels ne voient pas (U-002, U-006, U-008 à U-013) | 0, 2 |
| 4 | Taille des cibles | **Recommandations d'accessibilité** : 44 px sur écran tactile (`@media (pointer: coarse)`, tablettes en paysage comprises), seuil du critère WCAG 2.5.5 (niveau AAA) et des guides d'Apple et de Google ; au moins 24 px partout ailleurs (WCAG 2.5.8, niveau AA) | 2 |
| 5 | Bordure des champs (U-014) | **Contraste adapté** à 3:1 : `#838c82` en clair, `#61747f` en sombre. Validation par le mainteneur sur **captures avant et après**, avant le commit du lot 2 | 2 |
| 6 | Actions rapides qui détruisent | **Confirmation** `confirm({ danger: true })`, déjà employée partout : ignorer une recommandation, bloquer par nom, révoquer un lien d'ami, supprimer une image ou un champ, refuser une proposition, promouvoir un compte, « Rendu aujourd'hui ». Pas d'annulation dans le message de succès | 2, 5, 6 |
| 7 | Sorties de « aucun résultat » dans l'ajout | **Plus tard** : « Chercher dans tous les types », « Créer cet item » sont notés dans [`idées.md`](../idées.md). Le lot 3 affiche le message seul ; le scanner reste à côté de la recherche | aucun |

## Vue d'ensemble

| Lot | Contenu | Constats | Effort |
| --- | --- | --- | --- |
| 0 | Filet : règle fausse corrigée, gardes G9 à G11, axe-core et Playwright (décisions 2 et 3), documentation | prépare tous les autres | moyen |
| 1 | Parcours bloqués et pertes de données | U-001, U-002, U-004, U-005, U-006, U-017, U-020, U-021, U-038, U-039 | petit à moyen |
| 2 | Tactile, mise en page et contrastes | U-008 à U-015, U-043 à U-045, U-059, U-064 | petit |
| 3 | Parcours d'ajout à une collection, en étapes | U-003, U-046 en partie (test d'U-004 gardé) | moyen |
| 4 | Focus, annonces et erreurs de chargement | U-026, U-027, U-028, U-031, U-032, U-033, U-056 | moyen |
| 5 | Formulaires et images | U-016, U-018, U-019, U-022, U-024, U-025, U-042, U-049, U-053, U-054 | moyen |
| 6 | Confirmations et état dans l'URL | U-023, U-029, U-030, U-040, U-041, U-051, U-052 | moyen |
| 7 | Sémantique et finitions | U-034 à U-037, U-046 à U-048, U-050, U-055, U-057, U-058 | petit |

Ordre : le lot 0 d'abord, pour que chaque correctif retire une entrée d'une liste d'exceptions. Exception : U-004 ne
dépend d'aucun garde et casse deux parcours en production (ajout d'un item, page « Scanner ») : il est corrigé en
premier sur la branche, dans un commit à part avant le lot 0, et le lot 1 n'aura plus qu'à le cocher. Le lot 1
corrige les constats hauts et les pertes de données sans attendre les refontes ; le lot 3 garde le test d'U-004. Le
lot 2 (tailles, retour à la ligne des radios) précède le lot 3, qui en profite. Le lot 4 crée les composants communs
(erreur de chargement, région d'annonce, focus au changement de page) que les lots 5 à 7 emploient.

## Règles communes aux lots

1. **Le test d'abord.** Pour chaque constat : écrire le test de non-régression, le voir échouer, corriger
   ([tests.md](../tests.md) § 3). Le test porte un commentaire `// Audit U-004`.
2. **Les listes d'exceptions ne font que fondre.** Corriger un constat couvert par un garde, c'est retirer son entrée.
3. **La couverture ne baisse pas** ; un composant nouveau arrive avec son test de montage (garde G5).
4. **Un commit par lot** : `Lot 1 (audit UX 2026-11-14) : parcours bloqués et pertes de données`.
5. **Suivi.** Le commit du lot passe ses constats à `corrigé` dans [`suivi.md`](../audits/suivi.md) ; la colonne
   « Suite » nomme le lot et le test.
6. **Vérification visuelle.** Tout lot qui touche la mise en page est vérifié à 375, 768 et 1 280 px, en clair et en
   sombre, sur écran tactile quand la cible change. Les contrôles Playwright (décision 3) le font ; ce qu'ils ne
   couvrent pas est vérifié à la main et consigné par le lot.
7. **Textes** : toute chaîne nouvelle en `fr` et en `en` (`i18n.test.ts`) ; pas de texte en dur.
8. **Avant le dernier commit de la branche** : toute la CI côté web (`lint`, `format:check`, `type-check`,
   `test:coverage`, `build`, `budget`), `npm audit --audit-level=high`, et les deux images (`docker build`).

## Lot 0 — Filet

Livré le 2026-11-15.

- [x] **Règle fausse de [web/CLAUDE.md](../../web/CLAUDE.md#L66)** : « tableaux cliquables en `highlight-current-row`
      (navigation clavier) » devient « les lignes d'`ElTable` ne prennent pas le focus (Element Plus 2.14) : une ligne
      cliquable porte un `RouterLink`, un choix parmi des résultats se fait par radios ».
- [x] **G9 — Sélection par ligne de tableau** (`web/src/conventions.test.ts`) : un `ElTable` qui porte
      `@current-change` ou `@row-click` contient un `RouterLink` dans une de ses colonnes (balise ouvrante lue jusqu'au
      `>` hors guillemets : `(row) => …` n'y met pas fin). Le `@current-change` d'une `ElPagination` n'est pas visé.
      Liste `web/tests/row-selection.json` : `CollectionAddItemDialog` (U-003, lot 3), `ExternalWorkSearch` (U-007,
      reporté). Vu en échec en retirant les entrées.
- [x] **G10 — Contrastes des jetons** : le test lit `main.css` (Vitest rend vide un CSS importé, même en `?raw` :
      `test.css.include` laisse passer ce fichier), extrait les couleurs de `:root` et de `html.dark` (le sombre
      reprend les valeurs claires qu'il ne redéfinit pas), et compare les 20 couples de
      `web/tests/contrast-pairs.json` à leur seuil (texte 4,5:1, graphique et contour 3:1), dans les deux thèmes.
      Exceptions dans le même fichier, exactement celles prévues : contour des champs `--el-border-color` sur surface et
      fond, deux thèmes (U-014) ; texte indicatif, deux thèmes, et étoile moyenne en clair (U-059). Vu en échec en
      retirant l'étoile moyenne (2,48:1 pour 3:1).
- [x] **G11 — Une vue paginée montre sa pagination** : tout `.vue` qui appelle `usePagination` contient une
      `ElPagination` (`web/tests/pagination.json` : `CollectionsView`, U-001, retirée au lot 1). Vu en échec en vidant
      la liste.
- [x] **axe-core (décision 2)** : axe-core 4.14.0 en dépendance de développement (MPL-2.0), assistant
      `web/tests/a11y.ts` (`expectAccessible(racine, sujet)` ; règles coupées : contrastes, taille des cibles,
      défilement, `region`). Étalonné sur la coquille entière (`AppLayout`, qui rend aussi `AppTabBar`, `AppSidebar` et
      `AppTopBar`) et sur le panneau ouvert de `NotificationBell`. Une seule violation, propre à jsdom
      (`landmark-unique` : menu latéral et barre d'onglets ne sont jamais affichés ensemble), dans
      `web/tests/a11y-known.json`. axe ne voit pas U-005 (infobulle, focus resté dehors) : son test du lot 1 reste
      nécessaire. Un cas de détection (bouton sans nom) garde l'assistant.
- [x] **Playwright (décision 3)** : `web/e2e/`. Pages d'une collection de 25 lots, de la fiche de Breaking Bad, des
      membres (demande d'ami au nom long) et de la page publique de la collection, à 375 et 768 px (tactile) et
      1 280 px (souris) :
  - aucun défilement horizontal ;
  - aucune cible sous 44 px au toucher, sous 24 px à la souris (décision 4 ; exception d'espacement de WCAG 2.5.8 à la
    souris, lien dans une phrase exempté, cible répétée comptée une fois) ;
  - rien sous un élément fixe (bouton flottant, barre d'onglets, barre du haut).

  **Écart au plan** : pas de stack compose. Une pile jetable (`web/e2e/stack.sh` : PostgreSQL du flake dans un dossier
  temporaire, migrations, paquets et seed, serveur compilé) et `vite preview` du bundle de production, lancées et
  arrêtées par Playwright, la même en local et dans le job CI `e2e` : rien ne touche la base ni les conteneurs du
  développeur, et la CI n'a pas à construire les images. Le projet `données` crée par l'API ce que le seed n'a pas.
  Écarts connus dans `web/e2e/connus.json` : 44 à 375 px, 45 à 768 px, aucun à 1 280 px ; U-002 et U-012 y sont
  **confirmés** (pagination sous le bouton flottant ; page publique de 472 px pour 375), le reste relève d'U-008
  (composants Element Plus sous 44 px au toucher : boutons, onglets, champs, sélecteurs, cases, pagination) et d'U-009
  (cibles maison : titres des lots, fil d'Ariane, logo, pastilles, menu d'un lot). Les captures
  (`npm run e2e:captures`, cinq scènes, deux thèmes, deux largeurs) servent au lot 2 pour U-014 (décision 5).
- [x] **Documentation de Playwright** (décision 3, « bien documenté ») :
  - [tests.md](../tests.md) § 1 : niveau « navigateur » (ce qu'il vérifie, ce qu'il ne vérifie pas, la pile, le
    navigateur, les captures, quand ajouter un contrôle) et accessibilité des tests de montage ; § 4 et § 7 : gardes et
    job ; § 8 ne remet plus le navigateur à l'ouverture publique, seulement les parcours ;
  - `web/CLAUDE.md` : organisation de `web/e2e/`, commandes, pièges rencontrés en écrivant le lot ;
  - `CLAUDE.md` racine (« Commandes », règles 4 et 8) et README : lancer les contrôles, produire les captures ;
  - Chromium fourni par le flake (`playwright-driver.browsers-chromium`, shell `nix develop .#e2e` pour que les autres
    jobs ne le téléchargent pas), jamais par `npx playwright install` ; `@playwright/test` épinglé en 1.64.1, la
    version de nixpkgs, que le flake exporte (`PLAYWRIGHT_DRIVER_VERSION`) et qu'un garde compare.

**Vérification** : G9, G10 et G11 échouent sur une entrée retirée de leur liste ; `npm run test:coverage` passe ; les
contrôles Playwright passent deux fois de suite en local (13 tests, environ 40 s après la compilation), ne laissent
rien tourner, et échouent quand on retire l'entrée d'U-002 (pagination « sous bouton « Ajouter un item » »). Le job CI
`e2e` reste à voir passer sur la première pull request.

## Lot 1 — Parcours bloqués et pertes de données

Livré le 2026-11-15. Chaque test ci-dessous a été vu en échec sur l'ancien code ; tous portent `// Audit U-0nn`.

- [x] **U-001 — « Mes collections » paginée.** `ElPagination` sous la liste, comme `CollectionDetailView` ; un
      changement de page garde le filtre par type. Test : `CollectionsView.test.ts`, 25 collections, la page 2 montre
      les 5 dernières. G11 : entrée retirée, liste vide.
- [x] **U-002 — Bouton flottant.** Sous `md`, la page réserve `calc(2.5rem + env(safe-area-inset-bottom))` en plus
      des 7 rem de la coquille (bouton de 3,5 rem posé à 5,5 rem au-dessus de la zone de sécurité) ; pagination centrée
      sous `md`. Tests : `CollectionDetailView.test.ts` (marge et pagination) ; contrôles Playwright, entrées
      « masqué » d'U-002 retirées de `connus.json`. **Reste à voir à la main** : la zone de sécurité dans un simulateur
      d'iPhone.
- [x] **U-004 — Liste vide renvoyée en `null`.** Corrigé le 2026-11-15, premier commit de correctifs de la branche,
      avant le lot 0.
  - **Serveur** : `model.NewPaginatedResponse` remplace un slice `nil` par un slice vide de même type ; le handler
    `ListTags` (réponse sans enveloppe) remplace `nil` par `[]`, comme `ListItemCollections`. La correction à la main
    de `ListModerationQueue` disparaît. Recensement fait : aucune autre réponse ne sérialise un slice `nil` (les
    autres listes partent de `[]T{}`, les champs `tags` et `required` sont en `omitempty`).
  - **Dialogue** : chaque recherche repart d'un tableau neuf et sans choix ; « Aucun item ne correspond à « … » »
    s'affiche sous le champ, en `role="status"`.
  - **Tests**, chacun vu en échec, avec le commentaire `// Audit U-004` :
    - `model` : `TestNewPaginatedResponse_DataIsAlwaysAnArray` (`[]model.Item(nil)` s'encode `"data":[]`) ;
    - handlers : `TestListItems_NoMatchIsEmptyArray`, `TestListTags_NoMatchIsEmptyArray` ;
    - `CollectionAddItemDialog.test.ts` : chercher, choisir, chercher sans résultat → « Ajouter » désactivé, plus
      d'attributs, message affiché.

    La page « Scanner » n'avait pas de défaut propre : son test d'un code inconnu (`data: []`) passait déjà, il nomme
    désormais l'audit. Ces tests restent dans la refonte du lot 3. Les `?? []` du front deviennent inutiles ; ils
    peuvent rester.
- [x] **U-005 — Panneau des notifications.** Vérifié en ouvrant le lot : `ElPopover` transmet `role` (la cloche
      reçoit alors `aria-haspopup="dialog"`, `aria-expanded` et `aria-controls`, le panneau `role="dialog"` et
      `aria-modal="false"`) et le nom (`aria-label` passé en attribut), mais **pas** `focus-on-show` ni `trapping`
      (Element Plus 2.14 : `ElTooltipContent` ne les relaie pas). Le composant gère donc le focus : à la fin de
      l'ouverture (`after-enter`), il va sur la première cible du panneau ; Tab et Maj+Tab restent dedans ; Échap
      ferme et rend le focus à la cloche. Test : `NotificationBell.test.ts` (rôle, nom, `aria-expanded`, focus dans le
      panneau, Tab retenu, Échap) ; transitions réelles dans ce test (`stubs: { transition: false }`), sinon
      `after-enter` ne vient jamais.
- [x] **U-006 — Demandes d'ami.** Ligne en `flex-wrap`, boutons sous le nom sous `sm` ; le nom n'est plus tronqué,
      il passe à la ligne s'il est long (« sur une ligne » ne tient pas à 375 px pour un nom de 48 caractères : 411 px
      pour 235) ; une action à la fois par demande (`:loading`, boutons voisins désactivés, appel refusé). Tests :
      `FriendsPanel.test.ts` (double toucher sur « Accepter » → un seul appel) ; deux règles ajoutées à `mesures.ts`,
      chacune vue en échec : **coupé** (une cible dépasse d'un ancêtre en `overflow: hidden` ou `clip` : « Bloquer
      l'auteur » sortait de la carte, rogné par `el-tabs__content`) et **tronqué** (les textes qu'une page désigne,
      ici le nom de l'expéditeur, se lisent en entier : vu en échec en remettant `truncate`).
- [x] **U-017 — Envoi d'image en cours.** `ImageGalleryField` émet `busy`, `DynamicForm` l'agrège, l'émet et
      l'expose, et refuse `validate()` pendant un envoi avec un avertissement : tous les formulaires à galerie qui
      valident avant d'enregistrer sont protégés (lots, ajout à une collection, cadeau reçu…). `ItemEditDialog`
      désactive en plus « Créer » / « Enregistrer ». Vignette d'attente « Envoi de l'image… » en `role="status"` ;
      contrôles d'image déplacés dans `composables/useImageVerdict.ts` pour garder la galerie sous 400 lignes (G6).
      Tests : `ItemEditDialog.test.ts` (envoi en attente → « Créer » désactivé, puis réactivé), `DynamicForm.test.ts`,
      `useImageVerdict.test.ts`.
- [x] **U-020 — Curseur vide.** « — » et curseur atténué tant que la valeur manque, « Non renseigné » pour les
      lecteurs d'écran (`format-value-text`) ; « Effacer » sur un champ facultatif renseigné. Test :
      `DynamicForm.test.ts`.
- [x] **U-021 — Date de retour.** Composant `common/DateField.vue` pour les prêts et les cadeaux : saisie gardée,
      enregistrée à la sortie du champ ou à Entrée, une seule fois ; une date incomplète (`badInput`), ou vide quand
      elle est requise (cadeau), revient à la date enregistrée. Tests : `DateField.test.ts`, `LoanCard.test.ts` et
      `GiftCard.test.ts` (trois `change` → aucun appel, puis un seul). **Reste à voir à la main** dans Firefox et
      Safari.
- [x] **U-038 — Second lancement.** Toutes les actions d'une section désactivées tant que `busy !== null`, et chaque
      action refusée si une autre tourne (`ImportExportView` : « Simuler », « Importer » et le fichier ;
      `ImagesView` ; `DomainsView` : toute la page). Tests : `ImportExportView.test.ts`, `ImagesView.test.ts`,
      `DomainsView.test.ts`.
- [x] **U-039 — Champ sans clé.** Clé vide ou en double en erreur sous la saisie (`aria-invalid`, message relié par
      `aria-describedby`) et « À corriger » sur la ligne repliée ; `SchemaBuilder` émet `invalid`, que
      `TypeEditorView` compte comme modification (« non enregistré », garde de sortie) ; l'enregistrement est refusé
      avec un message et déplie les champs à corriger. Tests : `SchemaBuilder.test.ts`, `TypeEditorView.test.ts`.

**Vu en plus par la règle « coupé »** : U-013 confirmé (à 768 et 1 280 px, « Modifier » et « ⋮ » des 20 lots hors de
la partie visible du tableau) et un constat nouveau, **U-064** (à 375 px, « Avis », « Actualités » et « Historique »
de la fiche cachés derrière les flèches d'Element Plus, sans nom ni taille de cible). Les deux sont inscrits dans
`web/e2e/connus.json` ; U-064 va au lot 2 (décision du mainteneur, 2026-11-15).

**Vérification** : `npm run lint`, `format:check`, `type-check`, `test:coverage` (1 093 tests ; couverture
82,8 / 80,3 / 73,5 / 84,5 %, au-dessus des planchers) ; contrôles Playwright deux fois de suite (13 tests, 34 s),
rien ne reste lancé.

## Lot 2 — Tactile, mise en page et contrastes

Livré le 2026-11-16. Tests vus en échec sur l'ancien code, commentaire `// Audit U-0nn`. Les contrôles Playwright
passent avec `web/e2e/connus.json` **vide** dans les trois projets.

- [x] **U-008 — Composants Element Plus au toucher.** Un bloc `@media (pointer: coarse)` de `main.css` porte à 44 px
      les boutons de toutes variantes (petits, texte, lien, cercle), les onglets, la pagination, les cases, radios,
      interrupteurs et radio-boutons, les champs (`--el-component-size` et `-small`), les sélecteurs (leur hauteur
      est fixée à 32 px par Element Plus, hors de `--el-component-size`), la fermeture d'un dialogue (40 px à 768 px).
      Les nombres perdent leurs flèches empilées (`controls-position="right"`, 32 × 15 px : sous 24 px même à la
      souris, relevé par la scène du dialogue) au profit de − et + de part et d'autre, 44 px au toucher
      (`DynamicForm`, `InvitationsCard`, `ItemSearchFilters`, `TypeEditorView`). Vérification : entrées U-008
      retirées.
- [x] **U-009 — Cibles maison**, variante `pointer-coarse:` (la souris garde ses tailles) : logo de la barre du haut,
      liens de retour et fil d'Ariane (44 × 44 px, « Série » compris), pastilles de la fiche et
      `RelationCollectionsBadge`, résumé des avis, titres des lots (cartes et tableau), « ⋮ » d'un lot à 768 px
      (`md:pointer-fine:size-8`), « Items liés » et « ⋮ » de `RelationTree`, propriétaire d'une page publique,
      `FilterChip`, `ReviewReactions` (`gap-2`), onglets de langue d'`I18nTextField` (état « renseigné » / « vide » en
      `sr-only`, ● et ○ en `aria-hidden`), pastilles d'`OfflineView`. Tests : entrées U-009 retirées ; classes
      affirmées dans `ItemsView`, `ReviewReactions`, `I18nTextField`, `OfflineView` (pages hors des contrôles).
- [x] **U-010 — Vignettes d'image.** Au toucher, supprimer et recadrer passent sous la vignette, à 44 px ; à la souris,
      transparents seulement sous `pointer-fine` (`lg:pointer-fine:opacity-0`) ; suppression confirmée (décision
      6). Test : `ImageGalleryField.test.ts`, la suppression attend la confirmation.
- [x] **U-011 — Radios sur plusieurs lignes.** Règle globale `.el-radio, .el-checkbox` (hauteur libre, `white-space:
      normal`) ; groupe de `ProposalConflicts` nommé par le libellé du champ (`aria-labelledby`), en grille au lieu de
      `contents`. Tests : `ProposalConflicts.test.ts` (nom du groupe, axe) ; **contrôle Playwright** : scène « cadeau
      reçu » (dialogue « Bien reçu » ouvert sur la liste d'envies de shinsaber, cadeau remis par `camille`, compte
      invité par `donnees.setup.ts`), mesure limitée au dialogue (`racine`) et règle « défilement · dialogue ». Vu en
      échec sans la règle globale : corps du dialogue de 490 px pour 375, choix coupés.
- [x] **U-012 — En-tête public.** Logo sans son nom sous `sm`, `flex-wrap`, langue, thème et logo à 44 px au toucher.
      Tests : `PublicLayout.test.ts` ; entrées U-012 retirées (défilement compris).
- [x] **U-013 — Colonne d'actions.** `fixed="right"`, 120 px (deux boutons de 44 px). Vérification : entrées « coupé »
      d'U-013 retirées, à 768 et 1 280 px.
- [x] **U-014 — Bordure des champs** (décision 5) : `--el-border-color` à `#838c82` en clair et `#61747f` en sombre ;
      G10 compare aussi la barre. Captures avant et après (`e2e/captures/`, page `comparaison.html`) soumises au
      mainteneur le 2026-11-16, **validées** après une retouche demandée : les boutons collés à un champ (scanner,
      loupe de l'ajout d'un item) prennent la bordure du champ au lieu de l'ombre, sans la marge d'Element Plus
      (classe `field-btn`, portée par `ScanButton`) ; dans l'`append` d'un champ `x-identifier`, ni bordure ni ombre ;
      tuiles « Ajouter » et « Photo » de la galerie au contour des champs. Les autres boutons gardent l'ombre de
      l'identité. G10 : entrées retirées.
- [x] **U-015 — Déconnexion.** « Se déconnecter » libellé, sous un séparateur, hors de la grille langue / thème ; sans
      réseau, confirmation qui dit que la copie hors ligne sera effacée. Test : `AppUserCard.test.ts`.
- [x] **U-043 — `scroll-padding-block`** sur `html` sous `lg` (5 rem en haut, 6 rem et la zone de sécurité en bas ;
      9,5 rem sous `md` quand la page a un bouton flottant, `html:has([data-fab])`). **Règle « focus »** ajoutée aux
      contrôles Playwright : chaque cible reçoit le focus dans l'ordre de la page, le navigateur l'amène dans la vue
      (marge comprise), elle ne doit pas finir sous une barre fixe (WCAG 2.4.11). Vue en échec sans la marge : lots
      focalisés sous la barre d'onglets et sous « Ajouter un item ».
- [x] **U-044 — Textes de 9 à 11 px.** Pastilles « Par défaut » à 11 px (capitales), « Nouveau », versions des domaines,
      images à purger, contrôles d'image, journal de modération à 12 px ; badge de la cloche et couverture hors ligne à
      11 px. **Garde G12** (`conventions.test.ts`) : aucun `text-[Npx]` sous 11 px hors d'une icône, sans liste
      d'exceptions ; vu en échec sur l'ancien `ItemGallery`.
- [x] **U-045 — Troncature** : `line-clamp-2 break-words` dans `RelationTree` et `OfflineItemRow`. Tests :
      `RelationTree.test.ts`, `OfflineView.test.ts`.
- [x] **U-059 — Texte indicatif et étoile** : `#6b7480` / `#8796a0`, étoile moyenne `#bd7a10` en clair ; libellé
      visible « Bloquer un membre par son nom d'utilisateur ». G10 vide ; test : `BlocksCard.test.ts`.
- [x] **U-064 — Onglets de la fiche sur téléphone** (constat du lot 1) : classe `tabs-wrap` sous `sm`, les onglets
      passent à la ligne sans les flèches d'Element Plus, l'onglet actif est souligné à sa place. Vérification : entrée
      U-064 retirée.

**Vérification** : G10 et `connus.json` vides, G12 en place ; `npm run lint`, `format:check`, `type-check`,
`test:coverage` ; contrôles Playwright (cinq pages, trois projets) deux fois de suite ; captures validées.

## Lot 3 — Parcours d'ajout à une collection

Livré le 2026-11-16. Refonte demandée par le mainteneur : l'ancien dialogue empilait type, recherche, tableau de
résultats, choix du lot, quantité et attributs ; il ne se maniait pas au clavier (U-003).

- [x] **Étapes** dans le même `ElDialog` (feuille du bas sur mobile), « Étape 2 sur 3 · Exemplaires » en `h3` sous le
      titre, le nombre d'étapes recalculé (2 ou 3) :
  1. **Trouver** (`collection/ItemSearchPicker.vue`) : type si la collection en limite, recherche, scanner ; résultats
     en **cartes radio natives** d'un `fieldset` (vignette `ItemCover`, libellé, type en mono), comme
     `AddToCollectionDialog`. Tab entre dans le groupe, les flèches passent d'un résultat à l'autre, Entrée valide.
     Région `role="status"` : « 3 résultats pour « Tome » », « Aucun item ne correspond à « … » » (message seul,
     décision 7), ou au-delà de 10 : « Les 10 premiers résultats sur 37 : affinez la recherche. ». Toute nouvelle
     recherche vide la sélection (U-004).
  2. **Exemplaires** : rappel de l'item choisi avec « Changer », qui revient à l'étape 1 sans perdre la recherche
     (le composant reste monté, `v-show`) ; `LotTargetPicker` si l'item est déjà dans la collection ; quantité.
  3. **Détails** : `DynamicForm` du CollectionType, pour un nouveau lot et si le schéma a des propriétés ; sinon
     l'étape 2 est la dernière et son bouton dit « Ajouter ».
- [x] **Commun aux étapes** : pied « Annuler » (texte), « Retour » (dès l'étape 2), « Suivant » ou « Ajouter »
      (principal, `:loading` pendant le chargement des lots et l'ajout) ; focus sur la recherche à l'ouverture
      (`@opened`), sur le titre de l'étape à chaque changement ; fermeture (croix, Échap, voile, « Annuler »)
      confirmée dès qu'un item est choisi : composable `useCloseGuard`, créé ici et repris au lot 5.
- [x] **Découpage** : `CollectionAddItemDialog` orchestre ; `ItemSearchPicker` porte l'étape 1. Les étapes 2 et 3 ne
      forment pas un composant commun avec `AddToCollectionDialog` : ils partagent déjà `LotTargetPicker` et
      `DynamicForm`, et le dialogue de la fiche, d'un seul écran, garde son comportement.
- [x] **U-046 (en partie)** : le `h4` du dialogue devient le `h3` de l'étape ; `LotSplitDialog`, `ReceiveGiftDialog` et
      la fiche restent au lot 7.

**Tests**, chacun vu en échec sur l'ancien dialogue quand il porte sur un défaut : `CollectionAddItemDialog.test.ts`
réécrit (parcours complet au clavier, U-003 ; recherche vide, test d'U-004 conservé ; « Changer » garde la recherche ;
2 ou 3 étapes selon le schéma et les lots ; focus sur la recherche à l'ouverture et sur le titre d'étape ; fermeture
confirmée ; échecs de l'ajout et du chargement des lots ; `expectAccessible` à chaque étape) ;
`ItemSearchPicker.test.ts` (radios d'un même groupe, annonces, choix effacé, type limité, scanner, échec) ;
`useCloseGuard.test.ts`. G9 : entrée `CollectionAddItemDialog` retirée. Contrôles Playwright : page « ajout d'un item »
(dialogue ouvert, résultats affichés, mesure limitée au dialogue) aux trois largeurs, sans écart. Parcours au clavier
vérifié dans Chromium (focus dans la recherche, Tab jusqu'aux résultats, flèche, Entrée vers l'étape 2, focus sur son
titre).

## Lot 4 — Focus, annonces et erreurs de chargement

Livré le 2026-11-17. Chaque test ci-dessous a été vu en échec sur l'ancien code.

- [x] **U-026 — Titre et focus au changement de page.** Titre par nom de route dans `layout.titles` (plutôt qu'un
      `meta.title` route par route : tout au même endroit, et le test du routeur exige un titre pour chaque route
      nommée) ; `afterEach` pose « Titre · Collectionnard » et place le focus sur `#contenu` (ajouté à
      `PublicLayout`), sauf au premier chargement et quand seule la requête change ; titre propre par
      `usePageTitle` (fiche, collection, profil public, collection publique ou partagée), qui suit la langue. Tests :
      `router/index.test.ts`, `usePageTitle.test.ts` ; vérifié dans Chromium.
- [x] **U-027 — Erreur de chargement.** `common/LoadError.vue` (`role="alert"`, message de l'API, « Réessayer », lien
      de retour facultatif ; un 404 reste « introuvable », sans « Réessayer »), posé aux onze emplacements : fiche,
      catalogue, collection, statistiques et celles d'une collection, prêts et cadeaux, inscription (une coupure n'est
      plus une invitation invalide), collection publique ou partagée, profil public, lien d'ami, graphe. Il remplace le
      toast éphémère. Un cas « échec puis Réessayer » dans le test de chaque vue, et `LoadError.test.ts`. Le fil
      d'Ariane de la fiche passe dans `item/ItemBreadcrumb.vue` pour garder `ItemDetailView` sous 400 lignes (G6).
- [x] **U-028 — Annonces.** `common/AnnounceRegion` (`role="status"` permanent) dans `AppLayout` et `PublicLayout`,
      alimentée par `useAnnounce()` (vidée puis remplie : une même phrase est redite) : total du catalogue après chaque
      chargement, lots trouvés par le filtrage d'une collection. Dans le scanner, région permanente qui englobe le code
      lu et le slot du scan continu, dans le dialogue même (`aria-modal` isole le reste de la page). Tests :
      `AnnounceRegion.test.ts`, `ItemsView`, `CollectionDetailView`, `ScanButton`.
- [x] **U-031 — Visionneuse.** À l'ouverture, le déclencheur est mémorisé et les autres enfants de `body` deviennent
      inertes (un dialogue dessous compris) : Tab reste dans la visionneuse ; à la fermeture, focus rendu au
      déclencheur ; flèches qui déplacent l'image agrandie (ajustée, elles changent d'image). Test :
      `ImageLightbox.test.ts`.
- [x] **U-032 — Modération.** La file reste affichée pendant le rechargement (`aria-busy`), puis le focus passe à la
      cible qui prend la place de la décidée, ou au message de file vide (`lib/focus.ts`, `focusItem`) ; idem dans
      `PendingArticles`. Tests : `ModerationView.test.ts`, `PendingArticles.test.ts`, `focus.test.ts`.
- [x] **U-033 — Graphe.** `role="img"` et résumé (« 2 nœuds, 1 lien ») sur le conteneur ; dessous, la liste des nœuds
      par profondeur en boutons qui ouvrent `GraphNodeDialog`, repliée dans un `details`, et un lien vers la fiche
      (`graph/GraphNodeList.vue`) ; `LoadError` d'U-027. Tests : `GraphView.test.ts`, `GraphNodeList.test.ts`.
- [x] **U-056 — Rapports d'import et de domaine** annoncés par `useAnnounce` ; le `role="status"` inséré avec son
      contenu dans `DomainReport` est retiré. Tests : `ImportExportView.test.ts`, `DomainsView.test.ts`.

**Vérification** : lint, format, types, `test:coverage` ; contrôles Playwright deux fois de suite, sans écart.

## Lot 5 — Formulaires et images

Livré le 2026-11-17. Chaque test ci-dessous a été vu en échec sur l'ancien code.

- [x] **U-016 — Erreurs des formulaires générés.** Chaque contrôle porte `aria-required`, `aria-invalid` et son message
      relié par `aria-describedby`. ElSelect et ElInputNumber gardent les attributs reçus sur leur `div` racine : la
      directive `v-control-aria` (`lib/controlAria.ts`) les pose sur l'`input` intérieur. Le contour en erreur est
      coloré par `main.css`, qu'Element Plus ne colore que dans un `ElFormItem`. Écart au plan : `validate()` place
      lui-même le focus sur le premier champ en erreur, ce qui couvre les dix formulaires qui l'appellent (fiche,
      lots, relations, cadeaux, propositions, sources externes, ajout en étapes du lot 3) au lieu de trois ;
      `focusFirstError()` reste exposé, et `ItemEditDialog` l'appelle après les erreurs de champ du serveur. La
      lecture des champs du schéma passe dans `lib/formFields.ts`, testée par cas, pour garder `DynamicForm` sous
      400 lignes. Tests : `DynamicForm.test.ts`, `ItemEditDialog.test.ts`, `controlAria.test.ts`.
- [x] **U-018 — Reprise d'un envoi.** Le dernier fichier préparé est gardé par catégorie (le résultat du recadrage,
      pas l'image d'origine) ; une tuile « Réessayer » le renvoie tel quel et disparaît au succès. La vignette d'une
      image passe dans `common/GalleryImageTile.vue` (G6). Tests : `ImageGalleryField.test.ts`,
      `GalleryImageTile.test.ts`.
- [x] **U-019 — Garde de fermeture** (`useCloseGuard` du lot 3) sur `ItemEditDialog` (modifications ou titre de
      proposition) et `TextProposalDialog` (titre ou texte) ; `OneTimeLinkDialog` ne se ferme plus par le voile, et
      demande confirmation tant que « Copier » n'a pas servi, avec sa propre question (troisième argument de
      `useCloseGuard`). Tests, vus en échec, dans les trois fichiers et `useCloseGuard.test.ts`.
- [x] **U-022 — Mot de passe** : « Trop court : 8 caractères au moins » remplace la consigne, en `role="alert"` avec
      une icône ; consigne et erreurs reliées à leur champ, `aria-invalid` sur les deux champs. Test :
      `PasswordFields.test.ts`.
- [x] **U-024 — Retouche d'image.** Groupe « Cadre » : agrandir, réduire (`$zoom`) et déplacer de 10 px (`$move`) le
      cadre, dans `common/ImageCropToolbar.vue` ; dans le redressement, anneau de focus sombre puis clair autour du
      coin (visible sur toute photo), aide des flèches reliée par `aria-describedby`. La loupe passe dans
      `common/PerspectiveLoupe.vue` (G6). Tests : `ImageCropDialog.test.ts`, `ImageCropToolbar.test.ts`,
      `PerspectiveEditor.test.ts`, `PerspectiveLoupe.test.ts`.
- [x] **U-025 — Avatar** : `ElButton` qui ouvre l'entrée de fichier, elle-même hors de l'ordre de tabulation. Test :
      `ProfileView.test.ts`.
- [x] **U-042 — Éditeur de type** : nom requis vérifié avant l'envoi, 409 dit sous le champ (« Ce nom est déjà pris
      par un autre type. »), focus dessus, sans toast. L'identité du type passe dans
      `components/admin/TypeIdentityCard.vue`. Tests : `TypeEditorView.test.ts`, `TypeIdentityCard.test.ts`.
- [x] **U-049 — Noms des champs** : prop `aria-label` d'`ElSlider` dans `ReviewForm` (« Note sur 10 »), libellé
      « Modifier le commentaire » de la zone de modification. Tests : `ReviewForm.test.ts`, `CommentThread.test.ts`.
- [x] **U-053 — Champs JSON** : exemple tiré des `properties` sous le champ, relié (`jsonExample`) ; ligne et colonne
      de l'erreur quand le navigateur les donne (`jsonErrorPosition`, `lib/validateValue.ts`) ; un champ sans valeur
      est vide (il montrait `""`, le « Pays d'origine » noté au lot 4). Tests par cas, et `DynamicForm.test.ts`.
- [x] **U-054 — Clavier numérique** : `inputmode="numeric"` quand le `pattern` n'accepte que des chiffres
      (`isNumericPattern`, testée par cas : ISBN-13, EAN, identifiant TVmaze oui ; QID, ISBN-10 avec X non).

**Vérification** : lint, format, types, `test:coverage` (planchers relevés à 84 / 81 / 75 / 85 %, branches de
`src/lib` à 87 %, `docs/tests.md` § 2 ; le lot 4 aurait déjà dû relever fonctions et lignes) ; contrôles Playwright
deux fois de suite, sans écart. Nouvelle scène « recadrage » (image choisie dans la fiche, seul le dialogue du recadrage
mesuré, `layout.spec.ts` et `captures.spec.ts`) : elle a trouvé les étapes « Redresser | Recadrer » à 23 px au toucher,
la règle du lot 2 perdant contre celle d'Element Plus pour la petite taille (`.el-radio-button--small`, corrigé dans
`main.css`). Vu sur captures à 375 et 1 280 px, en clair et en sombre : à 1 280 × 900, la barre du cadre passait sous
le pied du dialogue ; la zone de recadrage est ramenée à 416 px de haut au plus (`md:max-h-104`).

## Lot 6 — Confirmations et état dans l'URL

Livré le 2026-11-17. Chaque test ci-dessous a été vu en échec sur l'ancien code. Les tests répondent aux
confirmations par `tests/messageBox.ts` (dernière boîte ouverte ; l'effet s'attend par `vi.waitFor`, la promesse de la
boîte ne se résolvant qu'après sa transition de sortie).

- [x] **U-023, U-040, U-041, U-051 — Confirmations** (décision 6) :
      - écarter une recommandation (le bouton montre son attente, et s'écarte de « Ouvrir la fiche ») ;
      - bloquer un membre par son nom (même question que `BlockButton`) ;
      - révoquer un lien d'ami ;
      - supprimer un champ du schéma (sa clé dans la question), puis focus sur la carte qui prend sa place, ou la
        précédente, ou « Ajouter un champ » ; après un déplacement, focus sur la même flèche de la carte déplacée, ou
        sur l'autre quand elle se désactive en tête ou en fin de liste ;
      - promouvoir vers modérateur ou administrateur, retirer le rôle administrateur (de membre à contributeur et
        retour : sans question) ;
      - refuser une proposition : bouton à l'écart (`sm:ml-auto`), commentaire requis dit sous le champ
        (`role="alert"`, `aria-invalid`, focus) au lieu d'un toast, consigne reliée au champ.
      Tests, vus en échec (refus de la confirmation → aucun appel) : `RecommendationsView`, `BlocksCard`,
      `FriendLinksCard`, `SchemaBuilder`, `UsersView`, `ProposalDetailView`.
- [x] **U-052 — « Rendu aujourd'hui »** : confirmation (décision 6), qui nomme l'emprunteur et dit que le prêt clos ne
      se rouvre pas. Tests : `LoanCard`, `LoansView`, `LotLoansDialog`.
- [x] **U-029 — État dans l'URL.** `composables/useQueryState(clé, défaut)` : lu dans `route.query` à la création et
      au retour arrière, écrit par `router.replace` ; une valeur égale au défaut quitte la requête ; les écritures d'un
      même tour partent en un seul `replace` (une recherche et le retour en page 1 ne s'écrasent pas). Collection :
      `q`, `type`, `multiple`, `sort` (seulement s'il diffère du tri par défaut), `page` (`useLotQueryUrl`) et `tab` ;
      fiche : `tab` et `rpage` (lue par `useItemRelations`) ; modération : `tab`, `page` et `lpage` (journal) ; listes
      de types : `page`, transmise à l'éditeur (`from`) qui y ramène par son lien et après l'enregistrement. Tests :
      `useQueryState.test.ts` (cas) ; dans chaque vue, état lu au montage et écrit au changement.
- [x] **U-030 — Page « Scanner »** : écart au plan, sans store Pinia : les codes lus sont gardés dans `sessionStorage`
      (`lib/scanEntries.ts`) et relus au montage de la page, qui seule les emploie ; une recherche interrompue en
      quittant la page est relancée. « Vider la liste » existait ; la liste est aussi effacée à la déconnexion et quand
      le serveur ferme la session (comme la copie hors ligne, audit S-012), un autre compte pouvant ouvrir l'onglet.
      Tests : `ScanView.test.ts` (entrées retrouvées après remontage), `scanEntries.test.ts`, `AppUserCard.test.ts`,
      `sessionExpiry.test.ts`.

**Vérification** : lint, format, types, `test:coverage` (planchers tenus, aucun relèvement dû) ; contrôles Playwright
deux fois de suite, sans écart. `CollectionDetailView` reste sous 400 lignes grâce à `useLotQueryUrl`.

## Lot 7 — Sémantique et finitions

Livré le 2026-11-17. Chaque test ci-dessous a été vu en échec sur l'ancien code (27 tests).

- [x] **U-034** — le bouton du résumé des avis n'a plus d'`aria-label` : son nom est son texte (note, nombre d'avis,
      la mienne) suivi de « Voir les avis » en `sr-only` ; les étoiles de la moyenne, qui redisent la note écrite,
      sont masquées. `ReviewHeaderSummary.test.ts`, nouveau : son entrée de `tests/untested.json` (G5) est retirée.
- [x] **U-035** — sens de chaque relation en `sr-only` : « Lien depuis cette fiche : », « Lien vers cette fiche : ».
      Test : `RelationTree`.
- [x] **U-036** — « · En retard » en texte visible dans `LoanFlag` ; l'infobulle est retirée. Test : `LoanFlag`.
- [x] **U-037** — une courbe (toujours une chronologie mensuelle) résume ses 12 derniers mois, et le dit (« les 12
      derniers sur 24 ») ; barres et anneau, leurs 12 premières valeurs ; sous chaque graphique, toutes les valeurs dans
      un tableau replié (`details`, légende et en-têtes). Test : `StatsChart` sur 24 mois.
- [x] **U-046** — un `h2` par panneau d'onglet de la fiche : les cartes en mode `bare` gardent le leur en `sr-only`
      (collections, images, historique), avis et actualités en ont un, les relations aussi ; `h3` au lieu de `h4` dans
      les dialogues de scission d'un lot et de remise d'un cadeau. Tests des panneaux, des dialogues et de la fiche.
      `ItemDetailView` reste sous 400 lignes : le chargement des collections de l'item passe dans
      `composables/useItemCollections.ts`.
- [x] **U-047** — `aria-current="page"` calculé par `isNavActive` dans les trois navigations (sous-pages comprises),
      `aria-current="true"` sur « Plus » quand il contient la page. Tests : `navigation`, `AppSidebar`,
      `AppMoreSheet`.
- [x] **U-048** — noms qui commencent par le texte visible et nomment leur objet : « Plus d'actions sur la
      collection », « Simuler : Livres », « Installer : Livres », « Lien de réinitialisation pour lou » (avec
      `:loading`, un seul lien à la fois), « Rétablir : Avis par camille », « camille : voir son historique » (journal
      et signaleurs) ; groupes nommés : emprunteur (`aria-labelledby`), filtres hors ligne. Tests dans chaque composant,
      `CollectionMoreMenu.test.ts` nouveau.
- [x] **U-050** — lien stylé en bouton (classes d'`ElButton`, comme `PublicLayout`) ; sans jeton, le formulaire laisse
      place au message « lien incomplet ». Test : `ResetPasswordView`.
- [x] **U-055** — « Aucune décision pour l'instant. » dans le journal vide. Test : `ModerationLog`.
- [x] **U-057** — bloc `@media (prefers-reduced-motion: reduce)` dans `main.css` : transitions et animations
      ramenées à 0,01 ms (Element Plus et visionneuse compris : elles se terminent toujours, les composants qui
      attendent leur fin se ferment) ; défilement de la fiche et animation des graphiques par `prefersReducedMotion()`
      (`useMediaQuery.ts`). Vérifié dans Chromium en émulant le réglage : transition d'un bouton de 0,1 s à 0,01 ms.
- [x] **U-058** — `applyTheme` donne la couleur du thème choisi aux deux balises `theme-color` d'`index.html`. Test :
      `useTheme`.

**Vérification** : lint, format, types, `test:coverage` (planchers tenus, aucun relèvement dû) ; contrôles Playwright
deux fois de suite, sans écart.

## Retours après les lots

- **2026-11-18 — Hauteur des sélecteurs.** Vu par le mainteneur dans le catalogue et la page d'une collection : à la
  souris, le champ de recherche faisait 40 px et les sélecteurs voisins 32 px (44 et 40 en grande taille). Écart
  ancien, venu de la refonte graphique : `main.css` règle `--el-component-size` (40 px), que suivent champs et boutons,
  mais Element Plus fixe en dur la hauteur du sélecteur ; seul le bloc `pointer: coarse` du lot 2 l'alignait au toucher.
  Le sélecteur suit désormais `--el-component-size` (grande et petite tailles comprises) partout, et les règles du bloc
  tactile qui le visaient sont retirées. Nouvelle règle des contrôles Playwright, `rangees` : champs, sélecteurs et
  boutons d'une même rangée ont une seule hauteur (barre d'outils d'une collection, recherche du dialogue d'ajout,
  barre du catalogue) ; vue en échec sur l'ancien `main.css` (bureau : 40, 32, 32 px).
- **2026-11-18 — Bouton du scanner du catalogue.** Même défaut côté bouton, signalé ensuite par le mainteneur : la règle
  de la refonte fixait tout bouton à 40 px à la souris, le grand champ de recherche en faisant 44 (44 contre 48 au
  toucher). Le grand bouton prend la hauteur du grand champ (`--el-component-size-large`, 48 px au toucher). Le
  catalogue entre dans les pages des contrôles Playwright, règle `rangees` comprise (vue en échec : 44, 40, 44 px) ; au
  toucher, il montre deux écarts jamais mesurés, corrigés : U-065, bouton « Afficher les filtres » à 40 px ; U-066, titres
  de la liste à 23 px sur tablette (`pointer-coarse:min-h-11`, comme la liste d'une collection). Captures avant et
  après du catalogue et d'une collection, à 375 et 1 280 px.

## Constats sans test automatique

Les contrôles Playwright voient U-002, U-008, U-009 et U-012 depuis le lot 0, U-006, U-013 et U-064 depuis le lot 1
(règles « coupé » et « tronqué »), U-011 et U-043 depuis le lot 2 (scène « cadeau reçu », défilement d'un dialogue ;
règle « focus »), les boutons du recadrage (U-024) depuis le lot 5 (scène « recadrage »). Restent sans test
automatique :
- la zone de sécurité de l'iPhone (U-002, U-043), vérifiée dans un simulateur ;
- la saisie d'une date au clavier dans Firefox et Safari (U-021) ;
- `prefers-reduced-motion` (U-057), vérifié dans Chromium en émulant le réglage (lot 7) ;
- le rendu de la bordure (U-014), validé sur captures par le mainteneur.

Chacun est vérifié à la main (règle commune 6) et le lot consigne ce qui a été vu. Au 2026-11-17, après le lot 7, deux
vérifications restent à faire, faute de simulateur iOS et de Firefox ou Safari sur le poste : la zone de sécurité de
l'iPhone (U-002, U-043) et la saisie d'une date au clavier (U-021).

## Hors de ces lots

- **Sources externes** (décision du 2026-11-15) : U-007, U-060 à U-063, corrigés le 2026-12-24 par le lot 8 de la
  version 1.0 ; la liste d'exceptions de G9 est vide.
- **Dans [`idées.md`](../idées.md)** (décisions 1 et 7) : la dimension « ergonomie » de `/audit`, et les sorties
  d'une recherche d'ajout sans résultat (« Chercher dans tous les types », « Créer cet item »).
- **Lecteurs d'écran réels** : un passage NVDA, VoiceOver et TalkBack sur les parcours principaux (connexion, ajout à
  une collection, fiche, prêt) avant l'ouverture publique ; l'audit déduit les annonces des rôles et attributs.
- **Couleurs d'Element Plus non surchargées** (`success`, `warning`, `info`) : non mesurées ; à ajouter à G10 si elles
  servent à du texte.
