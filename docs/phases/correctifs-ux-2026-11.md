# Correctifs de l'audit d'ergonomie du 2026-11-14 — lots 0 à 7

Branche `correctifs-ux-2026-11`, ouverte depuis `main` le 2026-11-15 ; son premier commit pose le rapport et ce plan.
**Aucun lot commencé.** Les décisions du mainteneur sont prises (2026-11-15, ci-dessous) ; les lots les appliquent.

Source : le [rapport d'audit du 2026-11-14](../audits/2026-11-14.md), premier audit d'ergonomie et d'accessibilité du
front. Il compte 63 constats `U-` (7 hauts, 37 moyens, 19 bas), dont 5 reportés (sources externes). Le rapport dit ce
qui ne va pas ; ce document dit dans quel ordre on le corrige, quel correctif est retenu et **quel test empêche chaque
défaut de revenir**, selon la [politique de tests](../tests.md). Tout se passe dans `web/`, sauf U-004 : le serveur y
rejoint le contrat de l'API (une liste vide est `[]`, pas `null`), sans changer `api/openapi.yaml`. Aucun lot ne touche
la base ni les paquets de domaine.

## Décisions du mainteneur

### Prises le 2026-11-15

- **Sources externes** : peu employées (contributeurs), leur accessibilité sera reprise à leur ouverture aux membres.
  U-007 et U-060 à U-063 restent ouverts, hors des lots.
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
| 2 | Tactile, mise en page et contrastes | U-008 à U-015, U-043 à U-045, U-059 | petit |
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

- [ ] **Règle fausse de [web/CLAUDE.md](../../web/CLAUDE.md#L66)** : « tableaux cliquables en `highlight-current-row`
      (navigation clavier) » devient « les lignes d'`ElTable` ne prennent pas le focus (Element Plus 2.14) : une ligne
      cliquable porte un lien, une sélection se fait par radios ».
- [ ] **G9 — Sélection par ligne de tableau** (`web/src/conventions.test.ts`) : un `ElTable` qui porte
      `@current-change` ou `@row-click` contient un `RouterLink` dans une de ses colonnes. Le `@current-change` d'une
      `ElPagination` n'est pas visé. Liste `web/tests/row-selection.json` : `CollectionAddItemDialog` (U-003, lot 3),
      `ExternalWorkSearch` (U-007, reporté). Vu en échec en retirant une entrée.
- [ ] **G10 — Contrastes des jetons** : le test lit `main.css`, extrait les variables de `:root` et de `html.dark`, et
      compare les couples de `web/tests/contrast-pairs.json` à leur seuil (texte 4,5:1, graphique et contrôle 3:1),
      dans les deux thèmes. Couples : textes et liens sur leurs fonds, boutons, étoiles, placeholder, bordure des
      champs. Exceptions initiales : bordure (U-014), placeholder et étoile moyenne (U-059), retirées au lot 2.
- [ ] **G11 — Une vue paginée montre sa pagination** : tout `.vue` qui appelle `usePagination` contient une
      `ElPagination`. Exception initiale : `CollectionsView` (U-001), retirée au lot 1. C'est la classe du défaut
      d'U-001, pas seulement le cas.
- [ ] **axe-core (décision 2)** : dépendance de développement, assistant `web/tests/a11y.ts`
      (`expectAccessible(wrapper)`, règles `color-contrast` et `region` désactivées). Étalonné sur la coquille
      (`AppLayout`, `AppTabBar`, `NotificationBell`) ; les violations connues vont dans `web/tests/a11y-known.json`,
      chacune rattachée à son constat, et la liste fond avec les lots.
- [ ] **Playwright (décision 3)** : `web/e2e/`, lancé contre la stack et le seed. Pages d'une collection, de la fiche,
      des membres et d'une page publique, à 375, 768 et 1 280 px :
  - aucun défilement horizontal ;
  - aucune cible sous 44 px en émulation tactile, sous 24 px à la souris (décision 4) ;
  - rien sous le bouton flottant ni sous la barre d'onglets.

  Exceptions initiales : les constats ouverts du lot 2, dans une liste qui fond comme les autres. Job CI à part, sur
  la stack compose. Un script de captures (`npm run e2e:captures`) produit les images avant et après d'un changement
  visuel, en clair et en sombre : le lot 2 s'en sert pour U-014 (décision 5).
- [ ] **Documentation de Playwright** (décision 3, « bien documenté ») :
  - [tests.md](../tests.md) : nouveau niveau « navigateur » (ce qu'il vérifie, ce qu'il ne vérifie pas, quand ajouter
    un contrôle) ; le § 8 ne le remet plus à l'ouverture publique ;
  - `web/CLAUDE.md` : organisation de `web/e2e/`, commandes, pièges rencontrés en écrivant le lot ;
  - `CLAUDE.md` racine (section « Commandes ») et README (tests) : lancer la stack, lancer les contrôles, produire
    les captures ;
  - navigateurs fournis par le flake (`playwright-driver.browsers` de nixpkgs), en local comme en CI (qui passe par
    `nix develop`), jamais par `npx playwright install` ; `@playwright/test` épinglé sur la version de nixpkgs, les
    deux devant correspondre, avec un garde de version comme pour Node.

**Vérification** : les gardes échouent sur une entrée retirée de leur liste ; `npm run test:coverage` passe ; les
contrôles Playwright passent en local et dans leur job CI, et échouent sur un défaut connu remis exprès (U-002).

## Lot 1 — Parcours bloqués et pertes de données

- [ ] **U-001 — « Mes collections » paginée.** `ElPagination` sous la liste, comme `CollectionDetailView`. Test, vu en
      échec : `CollectionsView.test.ts`, 25 collections, la page 2 montre les 5 dernières. G11 : entrée retirée.
- [ ] **U-002 — Bouton flottant.** Sous `md`, marge basse de la page égale à la hauteur du bouton plus la zone de
      sécurité quand le bouton est affiché ; pagination centrée sous `md`. Test : la classe de marge est posée quand le
      bouton l'est ; contrôle Playwright à 375 px (rien sous le bouton flottant) ; zone de sécurité vérifiée à la main
      dans un simulateur d'iPhone.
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
- [ ] **U-005 — Panneau des notifications.** Panneau en `role="dialog"` nommé, focus placé dedans à l'ouverture et
      retenu, rendu à la cloche à la fermeture ; `aria-haspopup="dialog"` et `aria-expanded` sur la cloche. À vérifier
      en ouvrant le lot : `ElPopover` transmet-il `role`, `focus-on-show` et `trapping` ? Sinon, panneau maison
      (`Teleport`) ou `ElDrawer`, comme la feuille « Plus ». Test, vu en échec : `NotificationBell.test.ts`, rôle,
      `aria-expanded`, focus dans le panneau puis rendu après Échap.
- [ ] **U-006 — Demandes d'ami.** Ligne en `flex-wrap`, boutons sous le nom sous `sm` ; un état de chargement par
      demande. Tests, vus en échec : `FriendsPanel.test.ts`, double clic sur « Accepter » → un seul appel ; contrôle
      Playwright à 375 px, le nom de l'expéditeur visible en entier sur une ligne.
- [ ] **U-017 — Envoi d'image en cours.** `ImageGalleryField` émet son état d'envoi, `DynamicForm` l'agrège et
      l'expose (`busy`), `ItemEditDialog` désactive l'enregistrement ; vignette d'attente en `role="status"`. Test, vu
      en échec : `ItemEditDialog.test.ts`, envoi simulé en attente → « Créer » désactivé.
- [ ] **U-020 — Curseur vide.** Valeur absente affichée « — » avec un curseur atténué ; « Effacer » pour un champ non
      requis. Test : `DynamicForm.test.ts`.
- [ ] **U-021 — Date de retour.** Enregistrement à la sortie du champ ou à Entrée, plus de `PUT` par `change`. Test, vu
      en échec : `LoanCard.test.ts` et `GiftCard.test.ts`, trois `change` successifs → aucun appel avant la validation,
      un seul après. Vérifier aussi dans Firefox et Safari.
- [ ] **U-038 — Second lancement.** Toutes les actions d'une section désactivées tant que `busy !== null`
      (`ImportExportView`, `ImagesView`, `DomainsView`). Tests, vus en échec : pendant l'import réel, « Simuler »,
      « Importer » et le fichier sont désactivés ; idem pour la purge et l'installation d'un domaine.
- [ ] **U-039 — Champ sans clé.** Clé vide ou en double en erreur sous le champ (`aria-invalid`, message relié),
      comptée dans `dirty`, enregistrement bloqué. Test, vu en échec : `SchemaBuilder.test.ts` et
      `TypeEditorView.test.ts`.

## Lot 2 — Tactile, mise en page et contrastes

- [ ] **U-008 — Petites variantes.** Dans `main.css`, sous `@media (pointer: coarse)` (décision 4) : boutons texte et
      lien d'au moins 44 px de haut, `--el-component-size-small` à 44 px (`ElInputNumber`), boutons de pagination
      (`--el-pagination-button-height` et `--el-pagination-button-width`) et radio-boutons à 44 px ; `gap-2` au moins
      entre actions voisines dans les listes citées par le rapport. À la souris, rien sous 24 px.
- [ ] **U-009 — Cibles maison.** `FilterChip`, `RelationTree` (« Items liés », « ⋮ »), pastilles d'`OfflineView`,
      onglets de langue d'`I18nTextField` (et texte `sr-only` « rempli » ou « vide »), `ReviewReactions`,
      `LotActionsMenu` : 44 px sur écran tactile, ou zone de touche élargie par un pseudo-élément ; 24 px au moins à la
      souris.
- [ ] **U-010 — Vignettes d'image.** Boutons visibles sur écran tactile (`pointer-coarse:opacity-100`), zone de touche
      de 44 px, suppression confirmée (décision 6). Test, vu en échec : `ImageGalleryField.test.ts`, la suppression
      attend la confirmation.
- [ ] **U-011 — Radios sur plusieurs lignes.** Règle globale `.el-radio` (`white-space: normal`, hauteur libre, rond
      aligné en haut) ; groupe de `ProposalConflicts` nommé par le libellé du champ, grille au lieu de `contents`. Test :
      `ProposalConflicts.test.ts` (nom du groupe).
- [ ] **U-012 — En-tête public.** Logo sans son nom sous `sm`, langue et thème regroupés. Vérification à 375 px.
- [ ] **U-013 — Colonne d'actions.** `fixed="right"` sur la colonne d'actions de `CollectionItemList`. Vérification à
      768 et 1 280 px.
- [ ] **U-014 — Bordure des champs** (décision 5) : `--c-border` à `#838c82` en clair et `#61747f` en sombre (3:1 sur
      la surface). **Avant le commit**, captures avant et après (`npm run e2e:captures`) en clair et en sombre : un
      formulaire de fiche, la recherche du catalogue, un dialogue sur mobile, des cases et des radios ; soumises au
      mainteneur, qui valide ou ajuste les teintes. G10 : entrée retirée.
- [ ] **U-015 — Déconnexion.** Bouton libellé, à part en bas de la feuille ; quand le serveur est injoignable,
      avertissement « la copie hors ligne sera effacée ». Test, vu en échec : `AppUserCard.test.ts`.
- [ ] **U-043 — `scroll-padding`** sur `html` sous `lg` (hauteur des deux barres et zones de sécurité).
- [ ] **U-044 — Textes de 10 ou 11 px** passés à 12 px au moins ; les étiquettes en capitales de l'identité restent à
      11 px.
- [ ] **U-045 — Troncature** : `line-clamp-2` dans `RelationTree` et `OfflineItemRow`.
- [ ] **U-059 — Placeholder et étoile** : `#6b7480` / `#8796a0`, étoile moyenne `#bd7a10` en clair ; libellé visible
      pour le blocage par nom. G10 : entrées retirées ; test : `BlocksCard.test.ts` (libellé visible).

**Vérification** : G10 vide ; exceptions Playwright du lot 2 retirées (tailles, défilement, en-tête public, colonne
d'actions) ; captures d'U-014 validées par le mainteneur.

## Lot 3 — Parcours d'ajout à une collection

Refonte demandée par le mainteneur. Aujourd'hui, un seul dialogue empile type, recherche, tableau de résultats, choix du
lot, quantité et attributs ; il ne se manie pas au clavier (U-003) et ne dit rien d'une recherche vide (U-004). Le
dialogue d'ajout de la fiche (`item/AddToCollectionDialog`) a déjà les bons éléments : cartes radio de 56 px pour le
choix, `LotTargetPicker`, `DynamicForm`.

**Étapes** (dans le même `ElDialog`, feuille du bas sur mobile) :

1. **Trouver** — type (si la collection en limite), recherche et scanner. Les résultats sont des **cartes radio
   natives** dans un `fieldset` (vignette `ItemCover`, libellé, type en mono), comme `AddToCollectionDialog` : Tab
   entre dans le groupe, les flèches passent d'un résultat à l'autre, Entrée valide. Une région `role="status"` dit
   « 3 résultats pour « Tome » » ou « Aucun item ne correspond à « … » » (message seul, décision 7). Toute nouvelle
   recherche vide la sélection. Au-delà de 10 résultats : « Affinez la recherche ».
2. **Exemplaires** — rappel de l'item choisi (vignette, titre, type) avec « Changer », qui revient à l'étape 1 sans
   perdre la recherche ; `LotTargetPicker` si l'item est déjà dans la collection ; quantité.
3. **Détails** — attributs du CollectionType (`DynamicForm`), pour un nouveau lot seulement, et si le schéma a des
   propriétés. Sinon, l'étape 2 est la dernière et son bouton dit « Ajouter ».

**Commun aux étapes** : « Étape 2 sur 3 · Exemplaires » écrit sous le titre (le nombre d'étapes se recalcule, 2 ou 3) ;
pied « Annuler » (texte), « Retour » (dès l'étape 2), « Suivant » ou « Ajouter » (principal, `:loading`) ; focus sur
le titre de l'étape à chaque changement, sur la recherche à l'ouverture ; fermeture confirmée quand une saisie serait
perdue (composable `useCloseGuard`, créé ici et repris au lot 5).

**Découpage** : `CollectionAddItemDialog` orchestre ; `ItemSearchPicker.vue` (étape 1) ; les étapes 2 et 3 en un
composant commun avec `AddToCollectionDialog` si le code s'y prête (à juger en ouvrant le lot, sans changer le
comportement de la fiche).

**Tests** : `CollectionAddItemDialog.test.ts` réécrit (parcours complet au clavier ; recherche vide, test d'U-004
conservé ; « Changer » garde la recherche ; 2 ou 3 étapes selon le schéma et les lots ; focus sur le titre d'étape ;
fermeture confirmée) ; `ItemSearchPicker.test.ts` (radios, annonce, message d'« aucun résultat ») ;
`expectAccessible` sur chaque étape. G9 : entrée `CollectionAddItemDialog` retirée. U-046 : les `h4` du dialogue
deviennent des `h3`.

## Lot 4 — Focus, annonces et erreurs de chargement

- [ ] **U-026 — Titre et focus au changement de page.** `meta.title` (clé i18n) sur chaque route ; `afterEach` qui pose
      « Titre · Collectionnard » et place le focus sur `#contenu`, sauf quand seule la requête change ; titre dynamique
      (fiche, collection, profil) par un composable `usePageTitle`. Test, vu en échec : `router/index.test.ts`.
- [ ] **U-027 — Erreur de chargement.** Composant `LoadError.vue` (`role="alert"`, message de l'API, « Réessayer »,
      lien de retour facultatif) ; un 404 reste « introuvable », les autres erreurs disent l'échec. Posé aux onze
      emplacements du rapport. Tests : un cas « échec puis Réessayer » dans le test de chaque vue, vu en échec.
- [ ] **U-028 — Annonces.** Région `role="status"` permanente dans `AppLayout` et `PublicLayout`, alimentée par
      `useAnnounce()` : total du catalogue après chaque chargement, résultats filtrés d'une collection, résultat d'un
      scan (région permanente qui englobe le slot du scan continu). Tests : texte de la région.
- [ ] **U-031 — Visionneuse.** Focus rendu au déclencheur, Tab bouclé (`inert` sur `#app` pendant l'ouverture),
      flèches pour déplacer l'image agrandie. Test : `ImageLightbox.test.ts`.
- [ ] **U-032 — Modération.** Liste gardée pendant le rechargement (indicateur en surimpression), focus sur la carte
      suivante après une décision ; idem dans `PendingArticles`. Test : `ModerationView.test.ts`.
- [ ] **U-033 — Graphe.** `role="img"` et résumé sur le conteneur ; sous le graphe, liste des nœuds par profondeur en
      boutons qui ouvrent `GraphNodeDialog` ; lien vers la fiche ; `LoadError`. Test : `GraphView.test.ts`.
- [ ] **U-056 — Rapports d'import** annoncés par `useAnnounce`.

## Lot 5 — Formulaires et images

- [ ] **U-016 — Erreurs des formulaires générés.** Message relié (`aria-describedby`), `aria-invalid`, `aria-required`
      sur chaque contrôle ; règle `.is-error` en couleur `danger` ; `focusFirstError()` exposé par `DynamicForm`,
      appelé par `ItemEditDialog`, `ProposalChanges` et le lot 3 quand `validate()` échoue. Tests, vus en échec :
      `DynamicForm.test.ts`, `ItemEditDialog.test.ts`.
- [ ] **U-018 — Reprise d'un envoi.** Dernier fichier préparé gardé par catégorie, « Réessayer » sur la tuile en échec.
      Test : `ImageGalleryField.test.ts`.
- [ ] **U-019 — Garde de fermeture** (`useCloseGuard` du lot 3) sur `ItemEditDialog` et `TextProposalDialog` ;
      `OneTimeLinkDialog` ne se ferme plus par le voile, et confirme tant que « Copier » n'a pas servi. Tests, vus en
      échec, dans les trois fichiers.
- [ ] **U-022 — Mot de passe** : message d'erreur en `role="alert"`, relié, `aria-invalid`. Test : `PasswordFields.test.ts`.
- [ ] **U-024 — Retouche d'image.** Boutons de zoom et de déplacement du cadre (`$zoom`, `$move`) ; anneau de focus
      contrasté sur les coins du redressement, aide reliée par `aria-describedby`. Tests : `ImageCropDialog.test.ts`,
      `PerspectiveEditor.test.ts`.
- [ ] **U-025 — Avatar** : `ElButton` qui déclenche l'entrée de fichier. Test : `ProfileView.test.ts`.
- [ ] **U-042 — Éditeur de type** : nom validé avant l'envoi, erreur du serveur sous le champ, focus dessus. Test :
      `TypeEditorView.test.ts` (409).
- [ ] **U-049 — Noms des champs** : prop `aria-label` d'`ElSlider` dans `ReviewForm`, libellé de la zone de
      modification d'un commentaire. Tests.
- [ ] **U-053 — Champs JSON** : exemple tiré des `properties` sous le champ, position de l'erreur de syntaxe.
- [ ] **U-054 — Clavier numérique** : `inputmode="numeric"` quand le `pattern` n'accepte que des chiffres (fonction de
      `lib/`, testée par cas).

## Lot 6 — Confirmations et état dans l'URL

- [ ] **U-023, U-040, U-041, U-051 — Confirmations** (décision 6) : ignorer une recommandation (et `:loading`), bloquer
      par nom, révoquer un lien d'ami, supprimer un champ du schéma (focus sur la carte voisine, sur « Descendre » quand
      « Monter » se désactive), promouvoir vers administrateur ou modérateur et retirer le rôle administrateur, refuser
      une proposition (bouton à l'écart, commentaire requis marqué sur le champ). Tests, vus en échec : refus de la
      confirmation → aucun appel.
- [ ] **U-052 — « Rendu aujourd'hui »** : confirmation (décision 6). Test, vu en échec : refus → aucun appel.
- [ ] **U-029 — État dans l'URL.** Composable `useQueryState(clé, défaut)` (lit `route.query`, écrit par
      `router.replace`) : collection (`q`, `sort`, `page`, `tab`), fiche (`tab`, `rpage`), modération (`tab`, `page`),
      listes de types (`page`, et retour de l'éditeur à la page d'origine). Tests : composable par cas ; dans chaque vue,
      état lu au montage et écrit au changement.
- [ ] **U-030 — Page « Scanner »** : entrées dans un store doublé de `sessionStorage`, bouton « Vider la liste ».
      Test : entrées retrouvées après remontage.

## Lot 7 — Sémantique et finitions

- [ ] **U-034** — nom accessible du résumé des avis qui contient la note.
- [ ] **U-035** — sens d'une relation en texte `sr-only`.
- [ ] **U-036** — « · En retard » en texte visible dans `LoanFlag`.
- [ ] **U-037** — résumé des chronologies sur les 12 derniers mois, tableau des valeurs repliable.
- [ ] **U-046** — un `h2` par panneau d'onglet de la fiche ; `h3` dans les dialogues restants.
- [ ] **U-047** — `aria-current` calculé par `isNavActive` dans les trois navigations.
- [ ] **U-048** — noms accessibles qui commencent par le texte visible et nomment leur objet ; groupes nommés ;
      `:loading` sur « Lien de réinitialisation ».
- [ ] **U-050** — lien stylé en bouton, message « lien incomplet » sans jeton.
- [ ] **U-055** — « Aucune décision pour l'instant » dans le journal.
- [ ] **U-057** — bloc `@media (prefers-reduced-motion: reduce)` dans `main.css`, et dans la visionneuse.
- [ ] **U-058** — `applyTheme` met à jour la balise `theme-color`.

Chaque point a son test de montage (nom, texte, attribut), sauf U-057, vérifié à la main (réglage du système).

## Constats sans test automatique

Les contrôles Playwright (décision 3) voient U-002, U-006, U-008, U-009, U-011, U-012 et U-013. Restent sans test
automatique :
- la zone de sécurité de l'iPhone (U-002, U-043), vérifiée dans un simulateur ;
- `prefers-reduced-motion` (U-057), vérifié en changeant le réglage du système ;
- le rendu de la bordure (U-014), validé sur captures par le mainteneur.

Chacun est vérifié à la main (règle commune 6) et le lot consigne ce qui a été vu.

## Hors de ces lots

- **Sources externes** (décision du 2026-11-15) : U-007, U-060 à U-063, à reprendre à leur ouverture aux membres ; G9
  garde l'entrée `ExternalWorkSearch` jusque-là.
- **Dans [`idées.md`](../idées.md)** (décisions 1 et 7) : la dimension « ergonomie » de `/audit`, et les sorties
  d'une recherche d'ajout sans résultat (« Chercher dans tous les types », « Créer cet item »).
- **Lecteurs d'écran réels** : un passage NVDA, VoiceOver et TalkBack sur les parcours principaux (connexion, ajout à
  une collection, fiche, prêt) avant l'ouverture publique ; l'audit déduit les annonces des rôles et attributs.
- **Couleurs d'Element Plus non surchargées** (`success`, `warning`, `info`) : non mesurées ; à ajouter à G10 si elles
  servent à du texte.
