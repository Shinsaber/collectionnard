# Frontend Vue — conventions

Vue 3 `<script setup lang="ts">` · Element Plus 2 (MIT, composants globaux `El*` enregistrés **un à un** avec leur style dans `src/plugins/elementPlus.ts` — jamais `app.use(ElementPlus)` ni `dist/index.css` dans l'application ; le test `elementPlus.test.ts` compare la liste aux gabarits —, locale suivant la langue de l'app via `ElConfigProvider`, mode sombre via `html.dark`) · Tailwind 4 (`@tailwindcss/vite`, thème et variante `dark` dans `src/assets/main.css`, pas de `tailwind.config.js`) ·
Pinia · Vue Router (lazy imports) · alias `@` → `src/`.

## Organisation

| Chemin                                | Rôle                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/api/types.ts`                    | Types TS **miroir des structs Go** (`server/internal/model`)                                                                                |
| `src/api/client.ts`                   | **Seul** point d'appel HTTP (axios, `baseURL: /api/v1`, JWT)                                                                                |
| `src/stores/auth.ts`                  | Store Pinia d'authentification                                                                                                              |
| `src/router/index.ts`                 | Routes ; `meta: { public: true }` pour les pages sans auth                                                                                  |
| `src/views/`, `views/admin/`          | Pages (admin = gestion des méta-types). Listes `ItemTypesView` / `RelationTypesView` / `CollectionTypesView` (via `components/admin/AdminTypeList.vue`) ; édition sur une page dédiée commune `TypeEditorView` (`/admin/<item\|relation\|collection>-types/<id\|new>`, configuration par sorte dans `typeKinds.ts`, identité dans `components/admin/TypeIdentityCard.vue`, nom refusé dit sous le champ, garde de sortie si non enregistré) |
| `components/common/DynamicForm.vue`   | Formulaire généré depuis un JSON Schema (+ `ImageGalleryField.vue` — tuile « Photo » sur écran tactile ouvrant `CameraCaptureDialog.vue` (caméra dans la page via `composables/useCamera.ts`, `ImageCapture.takePhoto` sinon image vidéo, repli sur l'appareil du téléphone) et `ImageCropDialog.vue` (boutons du cadre : `ImageCropToolbar.vue`, audit U-024) : sélecteur d'étapes « Redresser | Recadrer » en tête du dialogue (`ImageCropDialog`), étape « Redresser » (`PerspectiveEditor.vue` + `PerspectiveToolbar.vue` + `PerspectiveLoupe.vue` + `lib/perspective.ts` : détection des bords et homographie en JS pur, d'office pour une photo ; loupe pendant le déplacement d'un coin, rotation par quarts de tour) puis recadrage cropperjs au ratio de la catégorie, réduction à 2000 px par `lib/images.ts` (formats hors `UPLOAD_TYPES` réencodés en JPEG), proposé aussi à la place d'un refus `strict`, pour chaque fichier si la case « Recadrer avant l'envoi » est cochée (choix mémorisé), et par le bouton « Recadrer » d'une image déjà envoyée (`uploadApi.file`, le résultat s'ajoute comme nouvelle image) ; vignette d'une image : `GalleryImageTile.vue` ; envoi en échec repris par « Réessayer » avec le dernier fichier préparé, audit U-018 —, `I18nTextField.vue`, `LinksField.vue`) ; vérification avant l'envoi (`composables/useSchemaValidation.ts` + `lib/validateValue.ts` : requis, `pattern`, longueurs, bornes, formats, éléments de liste, propriétés des objets JSON, clés non prévues) à la sortie d'un champ puis à chaque saisie tant qu'il est en erreur, et pour tous les champs dans `validate()`, qui place le focus sur le premier champ en erreur (`focusFirstError()` exposé pour les erreurs du serveur) ; chaque contrôle porte `aria-required`, `aria-invalid` et son message relié, posés sur l'`input` même par la directive `v-control-aria` (`lib/controlAria.ts`, audit U-016) ; champs lus par `lib/formFields.ts` (pavé numérique pour un motif en chiffres, exemple d'un champ JSON) ; JSON invalide gardé et signalé avec sa ligne et sa colonne                                                                         |
| `components/common/SchemaBuilder.vue` | Éditeur visuel de JSON Schema (admin) : deux colonnes (champs à gauche ; slot `aside` pour l'identité, puis `SchemaRootCard.vue` (x-label, x-title, x-description) et JSON à droite) + `SchemaFieldCard.vue` (ligne repliable ; identifiants stables dans `ids`) + `SchemaFieldConstraints.vue` (+ `SchemaEnumLabels.vue`), types dans `schemaBuilderTypes.ts`, conversion schéma ↔ champs dans `schemaBuilderConvert.ts` |
| `components/item/`                    | `ItemsSearchBar` et `ItemsFilterBar` (recherche, scanner, tri, puces et interrupteur des filtres du catalogue, découpage de `ItemsView`), `ItemGallery`, `RelationTree` (vignette `ItemCover` de l'item lié, menu « ⋮ » modifier / supprimer par ligne), dialogues `ItemEditDialog`, `AddToCollectionDialog`, `RelationCreateDialog`, `RelationEditDialog` |
| `components/graph/`                   | `GraphNodeDialog` ; palette, badges SVG et styles Cytoscape dans `lib/graphStyle.ts`                                                                                                                           |
| `components/collection/`              | `CollectionImportDialog` (import d'un export de collection : simulation, rapport, application), `CollectionAddItemDialog` (ajout d'un item en étapes Trouver / Exemplaires / Détails, audit U-003 ; étape 1 :
`ItemSearchPicker`, résultats en cartes radio natives et annonce en `role="status"`), `CollectionItemList` (colonnes = attributs du CollectionType ; cartes sur mobile ; galeries du type — photos de l'exemplaire, lot M5 — en vignettes via `common/GalleryThumbs.vue` et `galleryUrls`, comme `item/ItemCollectionsCard`), `CollectionAddItemDialog`, lots (P7-1 : `LotTargetPicker` — choix du lot qui reçoit les exemplaires quand l'item est déjà dans la collection, aussi dans `item/AddToCollectionDialog` —, `LotEditDialog`, `LotSplitDialog`, `LotMergeDialog`, `LotActionsMenu`, `CollectionItemsToolbar` — recherche, type, « Plusieurs exemplaires », tri ; aides dans `lib/lots.ts`), réglages P7-1b (`CollectionSettingsFields` : types d'item acceptés et tri par défaut, dans la création et `CollectionEditDialog` ; aides `lib/collections.ts`), cadeaux P7-4 (dossier `components/gifts/`, à la racine de `components/` : `ReservationBlock` sous chaque lot d'une liste d'un ami, `ReserveDialog`, `GiftCard` dans l'onglet « À offrir » de `LoansView` ; aides `lib/gifts.ts`, `isReservable` ; remise P7-4b : `GivenGiftsBlock` et `ReceiveGiftDialog` côté propriétaire, « Pas reçu » par `composables/useGiftDecline` ; onglet « Reçus » P7-4c : `ReceivedGiftsPanel` + `ReceivedGiftCard`), dialogues d'un lot regroupés dans `LotDialogs` (`open(kind, lot, gift?)`, `decline`), prêts P7-3 (`LoanDialog`, `LotLoansDialog` — paginé : `usePagination`, `loanApi.listLot(collectionId, lotId, params)` —, `LoanFlag` — drapeau « prêté » —, `components/loans/LoanCard`, page `views/LoansView.vue` `/loans` à onglets Prêtés / Empruntés ; aides `lib/loans.ts`, `isLendable` dans `lib/schema.ts`), `CollectionMoreMenu` (menu « Plus » de la page d'une collection : export JSON / CSV, modifier nom et description, supprimer — la liste des collections n'a plus ces boutons) |
| `components/external/`                | Import depuis les sources externes : `ExternalWorkSearch` (Wikidata, MusicBrainz), `ExternalEditionSearch` (titre, ISBN ou code-barres selon `edition_code`, éditions d'une œuvre si `editions_by_work`), `ExternalPlanView` + `ExternalNodeTable` (aperçu à cocher) + `ExternalNodeEditDialog` (correction d'un nœud via `DynamicForm`, envoyée en `overrides`) ; page `views/admin/ExternalImportView.vue` (étapes recherche → sélection → simulation → import). Textes propres à chaque connecteur (titres, intro, attribution, groupes) : `admin.external.connectors.<id>.*` ; identifiants génériques `id` des résultats |
| `components/layout/`                  | Coquille : `AppLayout` (menu latéral `AppSidebar` dès `lg`, sinon `AppTopBar` + `AppTabBar` fixe + feuille `AppMoreSheet`), `AppUserCard` (lien vers le profil, langue, thème, déconnexion), `AppLogo`, `NavIcon`, `AuthShell` (carte des pages publiques : connexion, inscription, réinitialisation), `ThemeToggle` (bascule clair / sombre des pages publiques ; `useTheme` est importé par `main.ts` pour appliquer le thème mémorisé dès le démarrage, carte utilisateur ou non) ; liens et onglet actif dans `navigation.ts`. Le contenu laisse `pb-28` sous `lg` pour la barre d'onglets |
| `components/account/`                | Comptes (P4-0) : `PasswordFields` (saisie double, n'émet qu'un mot de passe valide et confirmé), `OneTimeLinkDialog` (lien d'invitation ou de réinitialisation montré une fois, copie), `InvitationsCard`, `UserAvatar` (vignette `?w=240` ou initiale) ; vues `ProfileView` (`/profile`), `RegisterView` / `ResetPasswordView` (publiques), `admin/UsersView` |
| `components/stats/`                  | Statistiques (P4-1) : `StatsChart` (ECharts à la carte, rendu SVG, couleurs lues dans les jetons `--c-*`, redessiné au changement de thème, résumé `aria-label` — les 12 derniers mois d'une courbe —, toutes les valeurs dans un tableau replié, audit U-037), `ChartCard`, `StatTile`, `CompletenessList` (« 30 sur 42 »), `CollectionStatsPanel` (onglet d'une collection, chargé par `defineAsyncComponent`) ; page `views/StatsView.vue` (`/stats`) ; mise en forme dans `lib/stats.ts`. Ne jamais importer `StatsChart` de façon statique depuis une vue chargée au démarrage (ECharts ≈ 190 ko gzip) |
| `components/sharing/`                | Partage (P4-2) : `VisibilitySelect`, `CollectionShareDialog` (visibilité, champs cachés : défaut du type `x-private` envoyé comme `null`, ou liste propre), `ShareLinksCard`, `PublicCollectionPage` (lecture seule, chargeurs en props) ; vues `views/public/` (`/u/:username`, `/c/:id`, `/share`) dans `layout/PublicLayout.vue` (+ `LangSwitch`), `views/MembersView.vue` (`/members`, onglets « Amis » — `account/FriendsPanel` + `FriendLinksCard`, P7-2 — et « Annuaire », `?tab=directory`), `views/FriendLinkView.vue` (`/friend?token=…`, jeton lu dans la chaîne de requête et passé en prop par la route, jamais dans un chemin que les journaux gardent — audit S-010 ; l'ancienne forme `/friend/:token` est retirée depuis le 2026-11-14 ; ouverture d'un lien d'ami ; après connexion, `LoginView` revient au chemin `?redirect=`) ; niveau `friends` dans `VisibilitySelect` et les avis. Appels `publicApi` / `sharedApi` marqués `publicRead` : rejoués sans jeton si la session ne se renouvelle pas. Le front ne filtre rien : les champs cachés sont retirés par le serveur |
| `components/item/ItemHistoryCard.vue` | Historique d'une fiche (P4-3a) : attribution, versions de la fiche et de ses relations, différences champ par champ (`lib/history.ts`), retour à une version. Droits : `auth.canEditCatalog` (admin ou contributeur) pour écrire dans le catalogue, `auth.isAdmin` pour supprimer un item ; route `meta.catalog` pour les pages ouvertes aux contributeurs (sources externes) |
| `components/proposals/`              | Propositions (P4-3b) : `ProposalChanges` (items créés / modifiés, différences avec l'instantané de départ, correction), `ProposalConflicts` (choix actuel / proposé par champ), `ProposalDiscussion` ; vues `ProposalsView` (`/proposals` : les miennes, « À relire »), `ProposalDetailView` (`/proposals/:id`) ; fusion et charge dans `lib/proposals.ts`. `ItemEditDialog` en mode `propose` (membre) et avertissement de doublons (`x-identifier`) ; la page des sources externes propose la sélection pour un membre |
| `stores/notifications.ts`, `layout/NotificationBell.vue` | Notifications (P4-3c) : non lues et propositions à relire (modérateurs), une seule requête partagée par les deux cloches, relue à chaque changement de page. `proposals/TextProposalDialog` (signalement, suggestion de champ) |
| Fiche d'un item (`views/ItemDetailView.vue`) | Relations paginées par l'API (100 par page, `ElPagination` au-delà) et complétées de leurs méta-types depuis `useMetaTypes` (`lib/relations.ts`, `withTypes`) : l'API ne joint plus les types (audit Q-001). En-tête compact (type, pastille « Dans N de mes collections » qui ouvre l'onglet, titre, appartenance déduite des relations entrantes `x-completeness` et de leur rang (`x-sort`, « n° » par `t()`), tags, « Ajouter à une collection… » et menu `item/ItemMoreMenu` : modifier ou suggérer, items liés, graphe, signaler), bloc unique `item/ItemAttributes` (rendu par `lib/attributeView.ts` + `AttributeValue` : liens par leur libellé, objets en clé : valeur, tableaux d'objets en liste, `x-identifier` en chasse fixe, tout passe à la ligne), puis onglets Relations / Dans vos collections / Images (si la galerie a des images) / Historique. Rien de métier codé en dur |
| `src/stores/metaTypes.ts`             | Cache des ItemTypes / RelationTypes / CollectionTypes (`invalidate()` après toute écriture admin)                                           |
| `src/composables/`                    | `useItemRelations` (relations paginées de la fiche, complétées de leurs méta-types, et son appartenance lue à part : `part_of=true`, audit Q-022), `useRelationActions` (dialogues, suppression confirmée et pagination des relations de la fiche), `useItemReviews` (résumé des notes, avis du lecteur, nombre d'articles), `useItemCollections` (collections de l'utilisateur qui contiennent l'item), `useSubRelations` (sous-relations dépliées de `RelationTree`, « … et n de plus » au-delà de la page), `useReasonPrompt` (motif demandé avant un masquage ou un refus), `useItemImages` (couverture, ratio, visionneuse, compteur d'images de la fiche), `useLightboxGestures` (gestes de la visionneuse), `useTheme` (classe `dark` et balises `theme-color` du thème choisi, audit U-058), `useMediaQuery` (`prefersReducedMotion()` : défilement doux et animation des graphiques coupés, audit U-057), `useLang`, `useNotify` (ElMessage), `useConfirmDialog` (ElMessageBox → promesse booléenne), `useCloseGuard` (fermeture d'un dialogue confirmée quand un choix ou une saisie serait perdu : `:before-close` et « Annuler » ; question propre en troisième argument, lien montré une fois), `useImageVerdict` (contrôles d'une image avant l'envoi, mis en mots pour `ImageGalleryField`), `usePageTitle` (titre de l'onglet, posé par le routeur et précisé par la page), `useQueryState` (état d'une page dans la requête de l'URL : onglet, page, recherche, tri ; `useLotQueryUrl` pour les lots d'une collection, audit U-029), `useAnnounce` (annonces aux lecteurs d'écran), `usePagination`, `useDirty` (bouton « Enregistrer » grisé sans modification)                   |
| `src/pwa.ts`, `vite.config.ts` (VitePWA) | Application installable (lot E5a) : manifeste, icônes `public/pwa-*.png`, service worker Workbox (application seule, aucune réponse d'API) ; mise à jour proposée à l'utilisateur. nginx sert `sw.js` et le manifeste en `no-cache` |
| `stores/offline.ts`, `lib/offlineDb.ts`, `lib/offlineSearch.ts`, `views/OfflineView.vue` | Consultation hors ligne (lot E5) : copie `GET /me/offline` dans IndexedDB, `reachable` (faux sur erreur réseau → le garde du routeur mène à `/offline`), recherche sans accents (ISBN avec ou sans tirets) ; copie effacée à la déconnexion **et quand le serveur ferme la session** (`redirectToLogin` dans `api/client.ts` : session expirée, révoquée, compte désactivé ; pas sur une coupure de réseau) ; `load()` ignore et efface la copie d'un autre compte (`accessTokenSubject()` de `api/tokens.ts`, audit S-012). `fetchMe` ne déconnecte plus sur une erreur réseau ; couvertures : `lib/offlineCovers.ts` (vignettes `?w=240` dans Cache Storage, plafond réglable, éviction des moins récemment consultées) |
| `components/common/AppSpinner.vue`    | Indicateur de chargement                                                                                                                    |
| `components/common/DateField.vue`     | Champ date enregistré à la sortie ou à Entrée, jamais à chaque segment saisi ; date incomplète annulée (prêts, cadeaux ; audit U-021) |
| `components/common/ImageLightbox.vue` | Visionneuse plein écran maison (`Teleport` vers `body`, gestes pointeur : pincer / molette autour du point visé, double-tap, glisser borné par `lib/lightbox.ts` — l'image ne sort jamais de l'écran —, balayage entre images, rotation, clavier) ; ouverte depuis la couverture de la fiche (`ItemDetailView`), l'onglet « Images » (`item/ItemGallery`) et les vignettes `GalleryThumbs` ; aria-label `common.enlarge` sur chaque déclencheur. Seule surface en `bg-black` / `text-white` volontairement hors thème (table lumineuse) |
| `components/common/ScanButton.vue`, `BarcodeScannerDialog.vue`, `lib/barcode.ts` | Scanner de codes-barres (lot M2, `docs/phases/mobile.md`) : `createDetector()` (natif `BarcodeDetector` s'il lit l'EAN-13, sinon ponyfill barcode-detector + zxing-wasm chargés à la demande, `.wasm` local précaché), `ScanConfirmer` (code 1D lu deux fois, délai de garde) ; dialogue caméra arrière (`composables/useCamera.ts`) + torche + repli « depuis une photo ». Bouton présent dans la recherche du catalogue, `CollectionAddItemDialog`, `OfflineView`, `ExternalEditionSearch` (mode code) et les champs `x-identifier` de `DynamicForm` (slot `append`). Les codes sont cherchés via `search` (identifiants en chiffres seuls, indexés) |
| `views/ScanView.vue` (`/scan`)        | Page « Scanner » (lot M3 ; codes lus gardés pour la session de l'onglet dans `sessionStorage`, `lib/scanEntries.ts`, effacés à la déconnexion, audit U-030) : scanner en mode `continuous` (slot par défaut du dialogue = dernier résultat), entrées par code (catalogue via `search`, « dans N de mes collections » via `itemApi.collections`), ajout à une collection, sources externes avec `?code=` (et `?connector=`, `ExternalEditionSearch` prop `initialCode`), création avec `ItemEditDialog` prop `prefillCode` (`identifierPrefill` : propriétés `x-identifier` dont le `pattern` accepte le code) |
| `views/admin/ImportExportView.vue` | Import / export du catalogue (JSON, simulation puis import, rapport) ; exports CSV/JSON via `components/common/ExportButton.vue` et `lib/csv.ts` (séparateur selon la langue) ; `ImagesView.vue` : purge des images inutilisées (simulation puis suppression) |
| `src/lib/schema.ts`                   | Lecture des schémas et extensions x-* (pendant de `server/internal/label`)                                                                  |
| `src/lib/markdown.ts`, `components/review/` | Avis (I-0) : Markdown restreint (markdown-it sans HTML brut, puis DOMPurify en liste blanche) ; **le seul `v-html` du projet est dans `review/MarkdownBody.vue`**, par lequel passe tout texte d'un membre rendu en Markdown (avis, commentaires — audit S-014, garde G7), étoiles, formulaire, section de la fiche, liste d'un profil |
| `views/admin/TypesLayout.vue` | Page « Types » : un lien de menu, un onglet par sorte de méta-type, onglets liés à l'URL (`isNavActive` garde le lien actif) |
| `views/ModerationView.vue`, `components/review/ReviewReactions.vue`, `ReportDialog.vue` | Modération des avis (I-1) : file des signalements, journal, historique d'un membre (route `meta.moderation`, `auth.canModerate`) ; l'onglet « Articles à valider » est `components/moderation/PendingArticles.vue` (paginé, émet `total` pour le libellé de l'onglet), et depuis le lot G (Q-014) `ModerationTargetCard` (carte d'une cible signalée), `ModerationLog` (journal), `ModerationHistoryDialog` (historique d'un membre) ; la vue assemble et recharge (dernière cible d'une page traitée : page précédente) ; réactions et bouton « Signaler » sur un avis ; pastille de la cloche (`toModerate`) |
| `components/review/CommentThread.vue` | Fil de commentaires d'un avis (I-2), déplié depuis le pied de l'avis ; styles du texte Markdown partagés (`.review-body` dans `main.css`) |
| `components/review/ArticleSection.vue`, `ArticleCard.vue` | Onglet « Actualités » d'une fiche (I-3) : partage d'un article, état (en attente, refusé, masqué) pour son auteur, fil de commentaires (`CommentThread` avec `target-kind="article"`) |
| `views/RecommendationsView.vue`, `item/RecommendDialog.vue`, `review/BlockButton.vue`, `account/BlocksCard.vue` | Recommandations et blocages (I-4) : page des recommandations reçues (`/recommendations`, marquées lues à la visite), envoi depuis le menu « Plus » de la fiche (annuaire en `ElAutocomplete`), bouton « Bloquer » à côté de « Signaler » (avis, commentaire, article, recommandation, profil public, demande d'ami reçue dans `FriendsPanel`), **rendu seulement quand la réponse nomme l'auteur** (`author` présent : un avis anonyme ou un contenu « Un membre » se signale, il ne se bloque pas — audit S-008), réglage et liste des membres bloqués sur le profil |
| `src/lib/itemSearch.ts`               | Recherche du catalogue : champs filtrables / triables d'un schéma, état ↔ query (URL = paramètres de `GET /items`) |
| `src/lib/externalPlan.ts`             | Aperçu d'un import externe : regroupement par édition (et par saison d'une série : rôle `season`), sélection par défaut, relation au parent (`role` = vocabulaire du connecteur, jamais un ItemType) |
| `src/i18n/`                          | vue-i18n : registre des langues (`langs.ts`), instance + locales Element Plus (`index.ts`), catalogues `locales/<lang>/<ns>.ts` (fr = référence typée) |
| `e2e/`, `playwright.config.ts`, `tsconfig.e2e.json` | Contrôles dans un navigateur (Playwright, audit d'ergonomie du 2026-11-14) : pile jetable `stack.sh`, données `donnees.setup.ts`, mesures `mesures.ts`, contrôles `layout.spec.ts` (écarts connus `connus.json`), captures `captures.spec.ts` ; voir « Règles » |

## Règles

- Pas d'`axios` direct dans les vues/composants : ajouter une fonction dans `client.ts`.
- Quand un modèle Go change, mettre `types.ts` à jour dans le même changement.
- Ne jamais coder en dur un ItemType/champ métier (« Series », « title »…) dans une vue :
  tout affichage d'attributs passe par `src/lib/schema.ts` (`itemLabel`, `fieldLabel`, `displayValue`,
  `orderedKeys`, `isImageGallery`, `defaultImage`) qui lit `x-label`, `x-order`, `x-labels`, `x-widget`.
- Aucun texte d'interface en dur : `const { t } = useI18n()` et une clé dans `src/i18n/locales/fr/<ns>.ts` **et** `en/<ns>.ts`
  (le compilateur et `i18n.test.ts` exigent les mêmes clés). Hors composant : `i18n.global.t`. Listes d'options ou libellés
  dépendant de la langue : `computed`. Ne pas nommer `t` une variable de boucle.
- Langue courante : `useLang()` (`lang`, `setLang` ; persistée, sinon langue du navigateur). Noms de méta-types affichés :
  `typeTitle` / `typeDescription` ; valeurs d'attributs : `fieldValue` (libellés d'enum) — jamais `name` brut à l'écran.
  Dates et nombres : `toLocale…(lang.value)`. Les tests tournent en français (`tests/setup.ts`).
- Erreurs : jamais de `catch {}` silencieux — `const { notifyError } = useNotify()` puis `notifyError(e)`
  (affiche le message de l'API, y compris le 413 d'un upload). Un **chargement** de page qui échoue montre
  `common/LoadError` (alerte, « Réessayer », 404 « introuvable ») à la place du contenu, jamais un toast suivi d'un
  état vide (audit U-027). Un résultat que la page affiche sans le dire (nombre de résultats, rapport) passe par
  `useAnnounce` (région `AnnounceRegion` des deux coquilles, audit U-028). Un état qu'on veut retrouver au retour sur la
  page (onglet, page, recherche, tri) vit dans l'URL par `useQueryState`, jamais dans un `ref` local (audit U-029). Une route nommée a son titre dans
  `layout.titles.<nom>` (le test du routeur l'exige) ; une page au titre propre appelle `usePageTitle` (audit U-026).
- Accessibilité : un `aria-label` sur tout bouton sans texte (icônes `pi pi-*` dans le slot d'`ElButton`,
  `aria-hidden`), un `alt` sur toute image, `label for` / `id` sur les champs (DynamicForm génère ses ids
  avec `useId()`). Les lignes d'`ElTable` ne prennent pas le focus (Element Plus 2.14 : ni `tbody` ni les lignes,
  aucune touche gérée ; `highlight-current-row` ne fait que surligner) : une ligne cliquable porte un `RouterLink`, un
  choix parmi des résultats se fait par radios (garde G9, audit U-003). Couleurs : un couple de jetons ajouté à
  l'interface se déclare dans `tests/contrast-pairs.json` (garde G10). Cibles (décision 4 de l'audit d'ergonomie) :
  44 px sur écran tactile, 24 px à la souris. Element Plus est réglé une fois pour toutes par le bloc
  `@media (pointer: coarse)` de `main.css` ; le sélecteur, dont Element Plus fixe la hauteur, suit
  `--el-component-size` par une règle de `main.css`, à la souris comme au toucher, et le grand bouton la hauteur du grand
  champ (même hauteur que le champ voisin, retour du 2026-11-18) ; une cible
  maison prend la variante `pointer-coarse:` (`pointer-coarse:size-11`, `pointer-coarse:min-h-11`), jamais un
  agrandissement sous `md` seul (une tablette en paysage est tactile) ; pas de nombre à flèches empilées
  (`controls-position="right"`, 15 px de haut). La navigation pose `aria-current` par `isNavActive` (sous-pages comprises), jamais par le seul RouterLink (audit U-047) ;
  un nom accessible commence par le texte visible et nomme l'objet d'un bouton répété (« Simuler : Livres », audit U-048) ;
  une carte montrée dans un onglet de la fiche (`bare`) garde son `h2` en `sr-only` (un h2 par panneau, audit U-046) ;
  `main.css` ramène transitions et animations à 0,01 ms sous `prefers-reduced-motion: reduce` (audit U-057). Un bouton flottant porte `data-fab` (`scroll-padding` qui le
  réserve) ; des onglets nombreux prennent `tabs-wrap` (à la ligne sous `sm`, audit U-064). Un bouton collé à un champ
  (recherche, scanner : `ScanButton` la porte d'office) prend `field-btn` : bordure du champ au lieu de l'ombre, sans
  la marge d'Element Plus entre deux boutons (choix du mainteneur sur les captures du lot 2) ; les autres boutons
  gardent l'ombre.
- Composants UI : Element Plus uniquement (MIT). Lignes d'`ElTable` : le slot `#default="{ row }"` n'est
  pas générique, caster `(row as Item)`. Pagination serveur : `ElPagination` + `pag.goToPage(p)`.
  Jamais de dépendance UI sous licence non libre (PrimeVue ≥ 5 est sous PrimeUI License : exclu).
- Identité graphique « Étiquette » : couleurs et ombres
  **sémantiques** définies dans `main.css` (`bg-canvas`, `bg-surface`, `bg-bar`, `bg-soft`, `text-ink`, `text-muted`,
  `bg-primary` / `text-primary-ink`, `text-link`, `bg-tint` / `text-tint-ink`, `bg-accent`, `shadow-card`, `shadow-bar`,
  `shadow-cover`…), redéfinies sous `html.dark` : pas de variante `dark:` pour ces utilitaires. Le relief passe par les
  ombres, pas par des bordures grises. Polices : `font-sans` (Schibsted Grotesk) et `font-mono` (IBM Plex Mono, pour les
  numéros, références et libellés en capitales), servies par `@fontsource` (aucune requête externe). Logo :
  `components/layout/AppLogo.vue` (même tracé que `public/favicon.svg`). Pas de couleur Tailwind brute (`gray-*`, `indigo-*`…) ni de variante
  `dark:` dans les vues : uniquement les utilitaires sémantiques.
- Dialogues (`ElDialog`) et confirmations (`ElMessageBox`) : mise en forme globale dans `main.css` (corps qui défile,
  en-tête et pied fixes ; feuille du bas sous 768 px). Ne pas leur donner de hauteur ni de marges propres ; une `width`
  reste permise (ignorée sur mobile). Actions dans `#footer` : bouton texte « Annuler » puis bouton principal.
  `DynamicForm` passe en deux colonnes (container query) dès que son conteneur le permet.
- Taille : un fichier `.vue` ne dépasse pas ~400 lignes ; extraire un composant au-delà.
- Tests (politique commune : `docs/tests.md`, règle 8 du `CLAUDE.md` racine) : toute nouvelle vue et tout nouveau
  composant arrive avec un test de montage (rendu nominal, une interaction, un cas d'erreur), toute fonction de `lib/`
  avec ses cas. Un composant remplacé par un bouchon dans le test de son parent n'est pas testé : il lui faut le sien.
  Seule frontière simulée : `api/client.ts` (plus ce que jsdom n'a pas : presse-papiers, caméra, `indexedDB`, canvas) ;
  la sortie vers `/login` passe par `navigation.toLogin`, à espionner (jsdom ne navigue pas). Un bug corrigé a son test
  de non-régression, écrit avant le correctif et vu en échec. Pièges vus au lot E : `Array.prototype.at` n'est pas dans
  la cible TS (`.slice(-1)[0]`) ; `beforeEach(() => mock.mockReset())` sans accolades renvoie le mock, que vitest
  appelle comme nettoyage ; la recherche différée d'`ElAutocomplete` (300 ms) survit au démontage et atteint le test
  suivant ; `setValue` déclenche aussi `change` ; un bouchon par nom ne remplace pas un composant
  `defineAsyncComponent` (son `import()` survit au fichier, erreur non gérée « Vite module runner has been closed ») :
  remplacer le module qui l'exporte (`vi.mock("@/components/review/lazy")`, 2026-11-15). Planchers de couverture
  (fournisseur **istanbul**, le v8 compte pour zéro les fichiers qu'aucun test ne charge) : ensemble 84 / 81 / 75 /
  85 % (instructions / branches / fonctions / lignes), `src/lib/**` 90 / 87 / 92 / 92 % (relevés au lot 5 de l'audit d'ergonomie) ;
  jamais baissés sans décision du mainteneur. Les seuils sont dans `test.coverage.thresholds` de
  `vite.config.ts` ; `npm run test:coverage` les vérifie (la CI le lance
  à la place de `npm test`, rapport détaillé dans `coverage/index.html`).
- Tests de garde (`src/conventions.test.ts`, aides dans `tests/conventions.ts`, `docs/tests.md` § 4), lancés avec les
  autres tests : **G5** tout `.vue` de `views/` et `components/` est importé directement par un `*.test.ts`
  (`tests/untested.json` : seuls 21 composants sans fonctionnel, rendus par le test d'un parent qu'ils nomment,
  décision 6) ; **G6** aucun `.vue` au-dessus de 400 lignes, et un fichier en exception ne grandit pas
  (`tests/oversized.json`) ; **G9** un `ElTable` qui choisit une ligne (`@current-change`, `@row-click`) porte un
  `RouterLink` (`tests/row-selection.json`) ; **G10** les couples de `tests/contrast-pairs.json` atteignent leur seuil
  (4,5:1 texte, 3:1 graphique ou contour de contrôle) dans les deux thèmes, jetons lus dans `main.css` (Vitest rend
  vide un CSS importé : `test.css.include` laisse passer celui-ci) ; **G11** un `.vue` qui appelle `usePagination`
  contient une `ElPagination` (`tests/pagination.json`) ; **G12** aucun `text-[Npx]` sous 11 px hors d'une icône
  `<i>` (12 px pour du contenu, 11 px pour une étiquette en capitales) ; **G7** `v-html` (dans `review/MarkdownBody.vue` seulement), `axios` hors `isAxiosError`, lecture d'une clé `x-*` et noms ou UUID des
  types des paquets seulement aux endroits prévus (`tests/single-points.json`) ; **G8** la fixture des schémas
  correspond aux paquets (`tests/fixtures-missing.json`) ; **version de Node** : l'image de build (`Dockerfile`),
  `@types/node` et le Node qui lance les tests (celui du flake) ont la même version majeure — une montée se fait
  aux trois endroits (audit C-011) ; **budget du bundle** (`npm run budget` après `npm run build`,
  `scripts/bundle-budget.mjs`, en CI) : chargement initial ≤ 280 KiB gzip, précache ≤ 4 100 KiB sans la police SVG de
  primeicons, fiche d'un item sans markdown-it (avis et articles chargés par `components/review/lazy.ts`, audit Q-021). Chaque liste associe un écart connu à son constat : une
  entrée devenue inutile ou sans raison fait échouer le garde, en ajouter une est une décision du mainteneur.
- Accessibilité dans les tests de montage (décision 2 de l'audit d'ergonomie, `docs/tests.md` § 1) :
  `await expectAccessible(wrapper, "Sujet")` (`tests/a11y.ts`, axe-core) ; `document.body` pour un contenu téléporté
  (dialogue, popover). Violations connues dans `tests/a11y-known.json` (sujet → règle → constat), liste qui ne fait que
  fondre. Règles de mise en page coupées (jsdom). Tout composant touché par un lot de l'audit d'ergonomie gagne un appel. Une confirmation
  (`useConfirmDialog`) se répond par `answerConfirm(ok)` de `tests/messageBox.ts` ; son effet s'attend par `vi.waitFor`
  (la promesse de la boîte se résout après sa transition de sortie).
- Contrôles dans un navigateur (`e2e/`, Playwright ; décision 3, `docs/tests.md` § 1) : `layout.spec.ts` contrôle huit
  scènes dans les projets `mobile` (375 px, tactile), `tablette` (768 px, tactile) et `bureau` (1 280 px) avec les
  règles de `mesures.ts` (défilement en largeur de la page et d'un dialogue, cibles de 44 px au toucher et 24 px à la
  souris, rien sous une barre fixe, ni amenée par le focus, aucune cible rognée par un ancêtre en `overflow: hidden`,
  textes désignés par `entiers` lus en entier) ; champs, sélecteurs et boutons d'une même rangée (`rangees`) de même
  hauteur ; une page peut ouvrir un dialogue (`ouvrir`) et ne mesurer que lui
  (`racine`, scène « cadeau reçu » : compte `camille` invité par `donnees.setup.ts` ; scène « recadrage » : image d'un pixel choisie dans la fiche, audit U-024) ; écarts connus dans `e2e/connus.json` ; `donnees.setup.ts` (projet `données`) crée par l'API ce que le seed
  n'a pas et écrit les sessions (`e2e/.auth/`) ; `stack.sh` est la pile jetable (PostgreSQL 55440, serveur 18080),
  `vite preview` sert le bundle (4180, `API_TARGET`) ; `captures.spec.ts` (projet `captures`) produit les images avant
  / après d'un changement visuel. Commandes, depuis `web/` : `nix develop .#e2e -c npm run e2e` ;
  `CAPTURES=avant nix develop .#e2e -c npm run e2e:captures` (images dans `e2e/captures/avant/`). Chromium vient de
  nixpkgs, jamais de `npx playwright install` ; `@playwright/test` est épinglé sur la version de nixpkgs (garde
  « Playwright » ; une montée de nixpkgs change les deux). Pièges vus en l'écrivant : `browsers-chromium` de nixpkgs
  n'a pas le « headless shell », d'où `channel: "chromium"` ; sans `gracefulShutdown`, Playwright tue la pile par
  SIGKILL et le PostgreSQL lancé par `pg_ctl` survit en gardant son port ; la fonction passée à `page.evaluate` est
  sérialisée (rien d'importé, tout dedans) ; `pgrep postgres` montre aussi les conteneurs Docker (autre uid) : ne
  jamais les arrêter ; Vitest rend vide un CSS importé, même en `?raw` (`test.css.include` laisse passer `main.css`
  pour G10) ; un projet TypeScript référencé (`tsconfig.e2e.json`) ne peut pas être en `noEmit` : déclarations dans
  `node_modules/.tmp`. Pièges vus au lot 1 : `ElPopover` transmet `role` et `aria-label` (attribut) mais pas
  `focus-on-show` ni `trapping` (Element Plus 2.14) : le focus d'un panneau se gère dans le composant
  (`NotificationBell`) ; @vue/test-utils remplace les transitions par un bouchon, `after-enter` / `show` n'arrivent
  donc jamais sans `stubs: { transition: false }` ; une prop nommée `ariaLabel` n'est pas remplie par `aria-label`
  aux yeux de vue-tsc (attribut HTML) : la nommer autrement (`label`, `DateField`).
- Versions liées : `vitest` et `@vitest/coverage-istanbul` montent ensemble. `vue-tsc` est **épinglé en 3.3.13** :
  la 3.3.14 refuse du code valide (`ArticleSection.vue`, `auth.isAuthenticated` dans un gabarit : TS2339) ; à
  réessayer à chaque audit, sans toucher au code pour la contourner.
- `npm audit --audit-level=high` (CI) : les avis sous ce seuil sans correctif publié sont acceptés quand ils ne
  touchent que l'outillage — minimatch < 11.0.1 (modéré, GHSA-g3hv-75wg-m249, déni de service par motif) via
  editorconfig et glob (plus par eslint depuis le 2026-11-15, ni par typescript-eslint depuis le 2026-11-17) ; glob ≤
  14.0.1 (modéré, GHSA-3g3m-2fjr-6pw4) via @vue/test-utils → js-beautify et vite-plugin-pwa → workbox-build. Rien de
  tout cela n'est embarqué dans l'application. Avis retirés par GitHub : deepmerge ≤ 4.3.1 (faible, GHSA-gcqx-w48m-w2h4)
  le 2026-11-16 ; picomatch ≤ 4.0.7 (élevé, GHSA-fc5q-39xc-vjpf, ReDoS, via vite, vitest, vue-router et vue-tsc, hors
  du bundle) le 2026-11-18, le jour où le mainteneur en acceptait le risque : s'il est republié, il reste accepté, et
  picomatch se met à jour dès qu'une version corrigée paraît. À réévaluer à chaque audit, **sans**
  `npm audit fix --force` (vérifié à blanc le 2026-11-13 : il rétrograderait eslint, @eslint/js, typescript-eslint, eslint-plugin-vue, vite-plugin-pwa et @vue/test-utils, changements qu'npm annonce majeurs) ;
  `npm audit fix` seul reste permis (le 2026-10-31 : follow-redirects 1.16.2 sous axios, avis élevé ; le 2026-11-15 :
  eslint 10.15, @eslint/config-array 0.23.6 et @vue/test-utils 2.6.0, qui sortent eslint de la chaîne de minimatch ; le
  2026-11-17 : typescript-eslint 8.73.0 et minimatch 11.0.9).
- Après modification : `npm run lint && npm run format:check && npm run type-check && npm run test:coverage`
  (`npm run lint:fix` et `npm run format` corrigent automatiquement ; `npm test` pendant le développement). Tests unitaires : `vitest`,
  fichiers `src/**/*.test.ts` (environnement jsdom partagé par worker — `pool: "vmThreads"` —, stubs `matchMedia`, `ResizeObserver` et canvas 2D (`getContext` → `null`, sans bruit) dans
  `tests/setup.ts`). Les composants se montent avec `global.plugins: [ElementPlus]` (vue-i18n est ajouté globalement par `tests/setup.ts`) ; les 54 schémas (types d'avis compris) des paquets de domaine sont disponibles dans
  `tests/fixtures/seed-schemas.json` (régénérer si un paquet de domaine change : `node scripts/seed-fixtures.mjs tests/fixtures/seed-schemas.json ../server/internal/domains/packages/{collections,tv,people,video,books,music,games}.json`, puis `npx prettier --write tests/fixtures/seed-schemas.json`).
